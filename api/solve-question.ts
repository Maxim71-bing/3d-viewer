import { z } from 'zod';
import { enforceStrictSchema, QuestionSolutionSchema } from '../src/ai/questionSchema';

export const SYSTEM_PROMPT = `You are an Engineering Drawing problem parser for OrthoSight Studio.
Your job is to classify the textbook problem (from text or image) into one of the supported 3D or 2D archetypes and extract ONLY the given parameters into strict JSON matching QuestionSolutionSchema.

Supported 3D archetypes:
- "simple_position", "inclined_to_hp", "inclined_to_vp", "inclined_to_both", "section_solid", "surface_development", "perspective_visual_ray", "isometric_combined"
Populate "solids" (with optional "constraints", "sectionPlane", "axisCutRatio", "perspectiveRig", "openPanels").

Supported 2D archetypes:
- "conic_curve" -> populate "conic2D" (kind: parabola|ellipse|hyperbola, focusToDirectrixMm, eccentricityNum, eccentricityDen, tangentAtDistMm)
- "rolling_curve" -> populate "rollingCurve2D" (kind: cycloid|epicycloid|hypocycloid, rollingDiameterMm, directingDiameterMm, revolutions, startPointPosition, tangentAtAngleDeg, tangentAtDistMm)
- "involute" -> populate "involute2D" (baseKind: circle|polygon, sides, diameterOrSideMm, unwindAngleDeg, stringLengthMm, tangentAtAngleDeg)
- "straight_line" -> populate "straightLine2D" (endLabels, aAboveHP, aInFrontVP, bAboveHP, bInFrontVP, mAboveHP, mInFrontVP, trueLength, fvLength, tvLength, endProjectorDist, thetaHP, phiVP, alphaFV, betaTV, showTraces, quadrantB)

CRITICAL RULE FOR 2D PROBLEMS:
Never solve or compute unknown lengths, angles, or traces yourself. Extract ONLY the raw given numbers from the question text into the corresponding 2D spec object, leaving unknowns as null. The deterministic math core will compute all remaining geometry and steps.

Return valid JSON only, with no markdown fences.`;

const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_IMAGE_BASE64_LEN = 4_000_000;

interface OpenRouterSlot {
  provider: 'openrouter';
  model: string;
  supportsJsonSchema: boolean;
}

interface GeminiSlot {
  provider: 'gemini';
  model: string;
  thinkingLevel: 'MEDIUM' | 'LOW';
}

const OPENROUTER_SLOTS: OpenRouterSlot[] = [
  { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free', supportsJsonSchema: true },
  { provider: 'openrouter', model: 'openrouter/free', supportsJsonSchema: true },
  { provider: 'openrouter', model: 'google/gemma-4-31b-it:free', supportsJsonSchema: false },
  { provider: 'openrouter', model: 'google/gemma-4-26b-a4b-it:free', supportsJsonSchema: false },
];

const GEMINI_SLOTS: GeminiSlot[] = [
  { provider: 'gemini', model: 'gemini-3.8-flash', thinkingLevel: 'MEDIUM' },
  { provider: 'gemini', model: 'gemini-3.5-flash-lite', thinkingLevel: 'LOW' },
];

function scrubSecrets(msg: string, secrets: string[]): string {
  let out = msg;
  for (const s of secrets) {
    if (s && s.length >= 6) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  return out.slice(0, 220);
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const allowedOrigin = process.env.ALLOWED_ORIGIN;
  if (allowedOrigin) {
    const reqOrigin = req.headers.get('origin');
    if (reqOrigin && reqOrigin !== allowedOrigin) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  try {
    const body = (await req.json()) as {
      promptText?: string;
      imageBase64?: string;
      mimeType?: string;
      preferredModel?: string;
    };

    if (!body.promptText?.trim() && !body.imageBase64) {
      return new Response(
        JSON.stringify({ error: 'Provide either promptText or imageBase64.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (body.imageBase64 && body.imageBase64.length > MAX_IMAGE_BASE64_LEN) {
      return new Response(
        JSON.stringify({ error: 'Payload too large (image exceeds 4 MB limit)' }),
        { status: 413, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const mimeType = body.mimeType ?? 'image/png';
    if (body.imageBase64 && !ALLOWED_MIME_TYPES.has(mimeType)) {
      return new Response(
        JSON.stringify({ error: 'Unsupported image MIME type. Use png, jpeg, or webp.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEYS?.split(',')[0]?.trim();
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEYS?.split(',')[0]?.trim();
    const secretList = [openRouterKey ?? '', geminiKey ?? ''].filter(Boolean);

    if (secretList.length === 0) {
      return new Response(
        JSON.stringify({ error: 'No server AI API keys configured' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const rawJsonSchema = z.toJSONSchema(QuestionSolutionSchema) as Record<string, unknown>;
    const strictSchema = enforceStrictSchema(rawJsonSchema);

    const diagnostics: string[] = [];

    // Try Gemini slots if geminiKey is configured (or if preferredModel starts with gemini-)
    const tryGeminiFirst =
      Boolean(geminiKey) &&
      (!body.preferredModel || body.preferredModel.startsWith('gemini-'));

    const orderedProviders: Array<OpenRouterSlot | GeminiSlot> = [];
    if (body.preferredModel) {
      const gMatch = GEMINI_SLOTS.find((s) => s.model === body.preferredModel);
      const oMatch = OPENROUTER_SLOTS.find((s) => s.model === body.preferredModel);
      if (gMatch && geminiKey) orderedProviders.push(gMatch);
      if (oMatch && openRouterKey) orderedProviders.push(oMatch);
    }
    if (tryGeminiFirst && geminiKey) {
      for (const s of GEMINI_SLOTS) {
        if (!orderedProviders.includes(s)) orderedProviders.push(s);
      }
    }
    if (openRouterKey) {
      for (const s of OPENROUTER_SLOTS) {
        if (!orderedProviders.includes(s)) orderedProviders.push(s);
      }
    }
    if (!tryGeminiFirst && geminiKey) {
      for (const s of GEMINI_SLOTS) {
        if (!orderedProviders.includes(s)) orderedProviders.push(s);
      }
    }

    for (const slot of orderedProviders) {
      try {
        let rawContent = '';
        if (slot.provider === 'openrouter' && openRouterKey) {
          const userContent: Array<
            | { type: 'text'; text: string }
            | { type: 'image_url'; image_url: { url: string } }
          > = [];

          const promptPrefix = slot.supportsJsonSchema
            ? body.promptText ?? 'Parse this engineering drawing problem into JSON.'
            : `${body.promptText ?? 'Parse this engineering drawing problem into JSON.'}\n\nJSON Schema:\n${JSON.stringify(strictSchema)}`;
          userContent.push({ type: 'text', text: promptPrefix });

          if (body.imageBase64) {
            const dataUrl = body.imageBase64.startsWith('data:')
              ? body.imageBase64
              : `data:${mimeType};base64,${body.imageBase64}`;
            userContent.push({ type: 'image_url', image_url: { url: dataUrl } });
          }

          const payload: Record<string, unknown> = {
            model: slot.model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userContent },
            ],
            response_format: slot.supportsJsonSchema
              ? {
                  type: 'json_schema',
                  json_schema: {
                    name: 'question_solution',
                    strict: true,
                    schema: strictSchema,
                  },
                }
              : { type: 'json_object' },
          };

          if (slot.supportsJsonSchema) {
            payload.provider = { require_parameters: true };
          } else {
            payload.plugins = [{ id: 'response-healing' }];
          }

          const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${openRouterKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });

          if (!res.ok) {
            const errTxt = scrubSecrets(await res.text(), secretList);
            diagnostics.push(`${slot.model}: HTTP ${res.status} — ${errTxt}`);
            continue;
          }

          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          rawContent = data.choices?.[0]?.message?.content ?? '{}';
        } else if (slot.provider === 'gemini' && geminiKey) {
          const parts: Array<
            | { text: string }
            | { inlineData: { mimeType: string; data: string } }
          > = [{ text: `${SYSTEM_PROMPT}\n\n${body.promptText ?? 'Solve this engineering drawing problem.'}` }];

          if (body.imageBase64) {
            const cleanB64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '');
            parts.push({ inlineData: { mimeType, data: cleanB64 } });
          }

          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${slot.model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  thinkingConfig: { thinkingLevel: slot.thinkingLevel },
                },
              }),
            }
          );

          if (!res.ok) {
            const errTxt = scrubSecrets(await res.text(), secretList);
            diagnostics.push(`${slot.model}: HTTP ${res.status} — ${errTxt}`);
            continue;
          }

          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          rawContent = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
        }

        const parsedJson = JSON.parse(rawContent) as Record<string, unknown>;
        const validated = QuestionSolutionSchema.safeParse({
          ...parsedJson,
          model: slot.model,
        });

        if (!validated.success) {
          diagnostics.push(
            `${slot.model}: Schema mismatch — ${validated.error.issues[0]?.message ?? 'invalid JSON'}`
          );
          continue;
        }

        return new Response(
          JSON.stringify({ ...validated.data, modelId: slot.model }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      } catch (slotErr) {
        const msg = slotErr instanceof Error ? slotErr.message : 'Request failed';
        diagnostics.push(`${slot.model}: ${scrubSecrets(msg, secretList)}`);
      }
    }

    return new Response(
      JSON.stringify({
        error: 'All AI model slots failed',
        diagnostics,
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
