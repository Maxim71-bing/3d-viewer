import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  getOpenRouterStrictJsonSchema,
  getQuestionResponseJsonSchema,
  type QuestionSolution,
  QuestionSolutionSchema,
} from '../src/ai/questionSchema.js';

type ProviderPriority = 'openrouter_first' | 'gemini_first' | 'openrouter_only';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

interface OpenRouterSlot {
  model: string;
  supportsJsonSchema: boolean;
}

const OPENROUTER_FREE_SLOTS: OpenRouterSlot[] = [
  { model: 'nvidia/nemotron-3.5-super-vl:free', supportsJsonSchema: true },
  { model: 'google/gemma-4-31b-it:free', supportsJsonSchema: false },
  { model: 'google/gemma-4-26b-a4b-it:free', supportsJsonSchema: false },
  { model: 'openrouter/free', supportsJsonSchema: true },
];

interface ModelSlot {
  model: string;
  thinkingLevel?: ThinkingLevel;
}

// Active high-capability Gemini lineup (excluding deprecated 3.5-flash/2.5-pro and weak 3.1-flash-lite)
const MODEL_SLOTS: ModelSlot[] = [
  { model: 'gemini-3.8-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.6-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.LOW },
];

const orModelCooldown = new Map<string, number>();
const orKeyCooldown = new Map<string, number>();
let orModelCursor = 0;
let orKeyCursor = 0;

const keyCooldownMap = new Map<string, number>();
const modelCooldownMap = new Map<string, number>();
let keyCursor = 0;

const SYSTEM_PROMPT = `You are an expert Engineering Graphics & Descriptive Geometry solver.
Analyze the uploaded textbook question image and extract a structured JSON specification matching the provided schema.

CRITICAL COORDINATE & UNIT RULES:
1. Units: Always use millimeters (mm) and degrees (°).
2. Diameter to Radius: Whenever a question specifies a diameter (e.g., "base diameter 50 mm", "Ø40 cylinder", "top diameter 30 mm"), ALWAYS halve it for \`baseRadiusMm\` / \`topRadiusMm\` (e.g., diameter 50 mm -> baseRadiusMm: 25).
3. Multiple Solids (\`solids[]\`):
   - Always return at least 1 solid in \`solids\`.
   - For \`isometric_combined\` questions (e.g., "frustum of a cone placed centrally on a square slab"), emit multiple entries in \`solids[]\` and set \`positionMm: [x, y, z]\` so upper solids rest on top of lower solids.
4. Symbolic Constraints (\`constraints\`):
   - Do NOT compute inverse trigonometry yourself; emit exact symbolic constraints in \`constraints\`:
     * \`restingOn\`: 'base_hp' | 'base_edge_hp' | 'base_corner_hp' | 'slant_edge_hp' | 'triangular_face_hp' | 'rectangular_face_hp' | 'generator_hp'
     * \`axisInclinationHPDeg\`: angle of axis to HP (e.g., "axis inclined at 30° to HP" -> 30, "axis parallel to HP" -> 0).
     * \`apexHeightAboveHPMm\`: if apex height above HP is given instead of axis angle.
     * \`axisInclinationVPDeg\` vs \`topViewAxisAngleVPDeg\`: ONLY set these when the axis is inclined to VP. If the axis is parallel to VP ("parallel to both HP and VP"), set BOTH \`axisInclinationVPDeg: null\` and \`topViewAxisAngleVPDeg: null\` (never emit 0).
     * \`distanceInFrontOfVPMm\`: always leave enough clearance in front of VP (>= circumradius + 18 mm, e.g., 55 mm) so the solid does not touch the XY line.
5. Section Plane (\`sectionPlane\`):
   - \`axis: 'inclined'\`: cutting plane is perpendicular to VP and inclined at \`tiltDeg\` to HP.
   - \`axis: 'inclined_vp'\`: cutting plane is perpendicular to HP and inclined at \`tiltDeg\` to VP.
   - \`axisCutRatio\`: fraction along the solid's 3D axis from base (0.0) to top/apex (1.0). Use \`0.5\` when the plane "bisects the axis", or \`offsetFromBase / heightMm\` (e.g., "20 mm from apex" -> \`(heightMm - 20) / heightMm\`).
   - \`flip\`: use \`false\` by default so the front/top half facing the observer is removed to expose the hatched cut face.
6. CSG Operations (\`csgOps\`):
   - \`box\`: \`dims: [widthX, heightY, depthZ]\`, \`position: [x, y, z]\` is the box CENTER (so a box of height 40 resting on HP has \`position: [0, 20, 0]\`).
   - \`cylinder\`: \`dims: [radius, height, 0]\`, \`position: [x, y, z]\` is the cylinder CENTER (halve any diameter!).
   - \`wedge\` / \`slot\`: \`dims: [widthX, heightY, depthZ]\`, \`position: [x, y, z]\` is the CENTER.
   - Always start \`csgOps\` with \`op: 'base'\`, followed by \`'union'\` or \`'subtract'\`.
7. Visual-Ray Perspective, Side View & Result Panels:
   - For \`perspective_visual_ray\`, populate \`perspectiveRig\` and set \`stationPoint\`.
   - For 3-view \`pictorial_block\`, set \`showSideView: true\`.
   - Set \`openTrueShape: true\` if the question asks for a true shape of section or sectional view.
   - Set \`openDevelopment: true\` if the question asks for development of surfaces.
   - Set \`openIsometric: true\` for isometric / combined isometric questions.`;

function getErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const status = (err as { status?: unknown }).status;
  if (typeof status === 'number') return status;
  const msg = String((err as { message?: unknown }).message ?? '');
  if (msg.includes('503') || msg.toLowerCase().includes('unavailable')) return 503;
  if (msg.includes('429') || msg.toLowerCase().includes('resource_exhausted')) return 429;
  return null;
}

function getConfiguredKeys(
  multiEnv: string | undefined,
  singleEnv: string | undefined
): string[] {
  return `${multiEnv ?? ''},${singleEnv ?? ''}`
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

type ApiRes = {
  status?: (code: number) => { json: (body: unknown) => void };
  statusCode?: number;
  setHeader?: (name: string, value: string) => void;
  end?: (chunk: string) => void;
};

function sendJson(res: ApiRes, code: number, body: unknown) {
  if (typeof res.status === 'function') {
    res.status(code).json(body);
    return;
  }
  res.statusCode = code;
  res.setHeader?.('Content-Type', 'application/json');
  res.end?.(JSON.stringify(body));
}

async function tryOpenRouterPool(
  keys: string[],
  imageBase64: string,
  mimeType: string,
  promptHint: string,
  strictSchema: Record<string, unknown>,
  diagnostics: string[]
): Promise<{ solution: QuestionSolution; modelId: string; usedModel: string } | null> {
  if (keys.length === 0) return null;

  const startKey = orKeyCursor % keys.length;
  orKeyCursor = (orKeyCursor + 1) % keys.length;
  const startModel = orModelCursor % OPENROUTER_FREE_SLOTS.length;
  orModelCursor = (orModelCursor + 1) % OPENROUTER_FREE_SLOTS.length;

  const now = Date.now();

  for (let kStep = 0; kStep < keys.length; kStep++) {
    const kIdx = (startKey + kStep) % keys.length;
    const apiKey = keys[kIdx];
    if ((orKeyCooldown.get(apiKey) ?? 0) > now) continue;

    for (let mStep = 0; mStep < OPENROUTER_FREE_SLOTS.length; mStep++) {
      const slot =
        OPENROUTER_FREE_SLOTS[(startModel + mStep) % OPENROUTER_FREE_SLOTS.length];
      if ((orModelCooldown.get(slot.model) ?? 0) > Date.now()) continue;

      const systemContent = slot.supportsJsonSchema
        ? SYSTEM_PROMPT
        : `${SYSTEM_PROMPT}\n\nReturn ONLY a valid JSON object strictly matching this JSON Schema (no markdown fences, no extra text):\n${JSON.stringify(strictSchema)}`;

      const buildRequestBody = (includeResponseFormat: boolean) => {
        const reqBody: Record<string, unknown> = {
          model: slot.model,
          max_tokens: 4096,
          messages: [
            { role: 'system', content: systemContent },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: promptHint
                    ? `Extract the engineering drawing specification from this image.\nHint: ${promptHint}`
                    : 'Extract the engineering drawing specification from this image.',
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType};base64,${imageBase64}` },
                },
              ],
            },
          ],
        };

        if (includeResponseFormat) {
          reqBody.plugins = [{ id: 'response-healing' }];
          reqBody.response_format = slot.supportsJsonSchema
            ? {
                type: 'json_schema',
                json_schema: {
                  name: 'orthosight_question_solution',
                  strict: true,
                  schema: strictSchema,
                },
              }
            : { type: 'json_object' };
        }

        // Only enforce require_parameters when using strict json_schema
        if (slot.supportsJsonSchema) {
          reqBody.provider = { require_parameters: true };
        }

        return reqBody;
      };

      try {
        let res = await fetch(OPENROUTER_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.APP_URL ?? 'https://orthosight-3d.local',
            'X-Title': 'OrthoSight 3D',
          },
          body: JSON.stringify(buildRequestBody(true)),
        });

        // Fallback if a !supportsJsonSchema model rejects json_object with 404
        if (!res.ok && res.status === 404 && !slot.supportsJsonSchema) {
          res = await fetch(OPENROUTER_URL, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': process.env.APP_URL ?? 'https://orthosight-3d.local',
              'X-Title': 'OrthoSight 3D',
            },
            body: JSON.stringify(buildRequestBody(false)),
          });
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as {
            error?: { message?: string; metadata?: { limit_source?: string } };
          };
          const limitSource = errBody.error?.metadata?.limit_source ?? '';
          const msg = errBody.error?.message ?? `HTTP ${res.status}`;
          diagnostics.push(
            `${slot.model}[OR#${kIdx + 1}]: ${res.status}${limitSource ? `/${limitSource}` : ''} ${msg.slice(0, 100)}`
          );

          if (res.status === 429 && limitSource === 'openrouter_free_tier_per_minute') {
            const resetMs = Number(res.headers.get('X-RateLimit-Reset') || 0);
            orKeyCooldown.set(apiKey, resetMs > Date.now() ? resetMs : Date.now() + 60_000);
            break; // Shared account cap hit -> skip remaining :free models on this key
          }
          if (res.status === 402 || res.status === 401) {
            orKeyCooldown.set(apiKey, Date.now() + 300_000);
            break; // Credit/auth issue on this key
          }
          if (res.status === 429 || res.status === 502 || res.status === 503) {
            orModelCooldown.set(slot.model, Date.now() + 45_000);
            continue; // Upstream provider saturated -> rotate to next model
          }
          // 404 (require_parameters unsatisfied) or 400 -> skip model slot
          continue;
        }

        const data = (await res.json()) as {
          model?: string;
          choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
        };
        const choice = data.choices?.[0];
        if (!choice?.message?.content || choice.finish_reason === 'length') {
          diagnostics.push(
            `${slot.model}[OR#${kIdx + 1}]: ${choice?.finish_reason === 'length' ? 'truncated(length)' : 'empty'}`
          );
          continue;
        }

        const cleaned = choice.message.content
          .replace(/^```(?:json)?\s*|\s*```$/g, '')
          .trim();
        const solution = QuestionSolutionSchema.parse(JSON.parse(cleaned));
        const resolvedModel = data.model ?? slot.model;
        return {
          solution,
          modelId: resolvedModel,
          usedModel: `${resolvedModel} (OR #${kIdx + 1})`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push(`${slot.model}[OR#${kIdx + 1}]: ERR ${msg.slice(0, 100)}`);
        continue;
      }
    }
  }
  return null;
}

async function tryGeminiPool(
  geminiKeys: string[],
  imageBase64: string,
  mimeType: string,
  promptHint: string,
  preferredModel: string | undefined,
  diagnostics: string[]
): Promise<{ solution: QuestionSolution; modelId: string; usedModel: string } | null> {
  if (geminiKeys.length === 0) return null;

  const preferredSlot = preferredModel
    ? MODEL_SLOTS.find((s) => s.model === preferredModel)
    : undefined;
  const orderedSlots = preferredSlot
    ? [preferredSlot, ...MODEL_SLOTS.filter((s) => s.model !== preferredSlot.model)]
    : MODEL_SLOTS;

  const jsonSchema = getQuestionResponseJsonSchema();
  const startKeyIdx = keyCursor % geminiKeys.length;
  keyCursor = (keyCursor + 1) % geminiKeys.length;
  const now = Date.now();

  for (let mAttempt = 0; mAttempt < orderedSlots.length; mAttempt++) {
    const slot = orderedSlots[mAttempt];
    if ((modelCooldownMap.get(slot.model) ?? 0) > now) {
      continue;
    }

    for (let kAttempt = 0; kAttempt < geminiKeys.length; kAttempt++) {
      const kIdx = (startKeyIdx + kAttempt) % geminiKeys.length;
      const cooldownKey = `${kIdx}:${slot.model}`;
      if ((keyCooldownMap.get(cooldownKey) ?? 0) > now) {
        continue;
      }

      try {
        const ai = new GoogleGenAI({ apiKey: geminiKeys[kIdx] });
        const response = await ai.models.generateContent({
          model: slot.model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64,
                  },
                },
                {
                  text: promptHint
                    ? `Extract the engineering drawing problem specification from this image.\nAdditional hint from user: ${promptHint}`
                    : 'Extract the engineering drawing problem specification from this image.',
                },
              ],
            },
          ],
          config: {
            systemInstruction: SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchema as Record<string, unknown>,
            ...(slot.thinkingLevel
              ? { thinkingConfig: { thinkingLevel: slot.thinkingLevel } }
              : {}),
          },
        });

        const rawText = response.text ?? '';
        const parsedJson = JSON.parse(rawText);
        const solution = QuestionSolutionSchema.parse(parsedJson);

        return {
          solution,
          modelId: slot.model,
          usedModel: `${slot.model} (key #${kIdx + 1})`,
        };
      } catch (err) {
        const status = getErrorStatus(err);
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push(
          `${slot.model}[key#${kIdx + 1}]: ${status ?? 'ERR'} ${msg.slice(0, 120)}`
        );
        console.error('[solve-question]', slot.model, `key#${kIdx + 1}`, status, msg);

        if (status === 503) {
          modelCooldownMap.set(slot.model, Date.now() + 60_000);
          break;
        }
        if (status === 429) {
          keyCooldownMap.set(cooldownKey, Date.now() + 60_000);
          continue;
        }
        break;
      }
    }
  }

  return null;
}

export default async function handler(
  req: {
    method?: string;
    body?: {
      imageBase64?: string;
      mimeType?: string;
      promptHint?: string;
      providerPriority?: ProviderPriority;
      openRouterKeys?: string[];
      geminiKeys?: string[];
      apiKeys?: string[];
      preferredModel?: string;
    };
  },
  res: ApiRes
) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const providerPriority: ProviderPriority =
    req.body?.providerPriority === 'gemini_first' ||
    req.body?.providerPriority === 'openrouter_only'
      ? req.body.providerPriority
      : 'openrouter_first';

  const clientOpenRouterKeys = Array.isArray(req.body?.openRouterKeys)
    ? req.body.openRouterKeys
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
    : [];
  const openRouterKeys =
    clientOpenRouterKeys.length > 0
      ? clientOpenRouterKeys
      : getConfiguredKeys(
          process.env.OPENROUTER_API_KEYS,
          process.env.OPENROUTER_API_KEY
        );

  const rawClientGemini = Array.isArray(req.body?.geminiKeys)
    ? req.body.geminiKeys
    : Array.isArray(req.body?.apiKeys)
      ? req.body.apiKeys
      : [];
  const clientGeminiKeys = rawClientGemini
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim())
    .filter(Boolean);
  const geminiKeys =
    clientGeminiKeys.length > 0
      ? clientGeminiKeys
      : getConfiguredKeys(process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY);

  if (providerPriority === 'openrouter_only' && openRouterKeys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No OpenRouter API keys configured. Click "API Keys" in the top toolbar to add your sk-or-v1- key(s).',
    });
  }
  if (openRouterKeys.length === 0 && geminiKeys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No OpenRouter or Gemini API keys configured. Click "API Keys" in the top toolbar to add your key(s).',
    });
  }

  const {
    imageBase64,
    mimeType = 'image/webp',
    promptHint = '',
    preferredModel,
  } = req.body ?? {};
  if (!imageBase64) {
    return sendJson(res, 400, { error: 'Missing imageBase64 in request body.' });
  }

  const diagnostics: string[] = [];
  const strictSchema = getOpenRouterStrictJsonSchema();

  if (providerPriority === 'gemini_first') {
    const geminiResult = await tryGeminiPool(
      geminiKeys,
      imageBase64,
      mimeType,
      promptHint,
      preferredModel,
      diagnostics
    );
    if (geminiResult) return sendJson(res, 200, geminiResult);

    const orResult = await tryOpenRouterPool(
      openRouterKeys,
      imageBase64,
      mimeType,
      promptHint,
      strictSchema,
      diagnostics
    );
    if (orResult) return sendJson(res, 200, orResult);
  } else {
    const orResult = await tryOpenRouterPool(
      openRouterKeys,
      imageBase64,
      mimeType,
      promptHint,
      strictSchema,
      diagnostics
    );
    if (orResult) return sendJson(res, 200, orResult);

    if (providerPriority !== 'openrouter_only') {
      const geminiResult = await tryGeminiPool(
        geminiKeys,
        imageBase64,
        mimeType,
        promptHint,
        preferredModel,
        diagnostics
      );
      if (geminiResult) return sendJson(res, 200, geminiResult);
    }
  }

  return sendJson(res, 502, {
    error: 'All AI solver slots failed or are in cooldown.',
    diagnostics,
  });
}
