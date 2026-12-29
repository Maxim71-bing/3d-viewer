import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  getOpenAIStrictJsonSchema,
  getQuestionResponseJsonSchema,
  type QuestionSolution,
  QuestionSolutionSchema,
} from '../src/ai/questionSchema.js';

type ProviderMode = 'orcarouter_first' | 'orcarouter_only' | 'gemini_only';

const ORCAROUTER_ENDPOINT = 'https://api.orcarouter.ai/v1/chat/completions';
const ORCAROUTER_FREE_MODEL = 'deepseek/deepseek-v4.1-flash-1214-free';

interface ModelSlot {
  model: string;
  thinkingLevel?: ThinkingLevel;
}

// Active high-capability lineup (excluding deprecated 3.5-flash/2.5-pro and weak 3.1-flash-lite)
const MODEL_SLOTS: ModelSlot[] = [
  { model: 'gemini-3.8-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.6-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.LOW },
];

const keyCooldownMap = new Map<string, number>();
const modelCooldownMap = new Map<string, number>();
let keyCursor = 0;

const orcaKeyCooldownMap = new Map<string, number>();
let orcaGlobalCooldownUntil = 0;
let orcaKeyCursor = 0;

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

interface OrcaErrorBody {
  error?: {
    code?: string;
    message?: string;
    metadata?: {
      reason?: string;
      retry_after_seconds?: number;
      buy_credits_url?: string;
    };
  };
}

class OrcaRouterError extends Error {
  status: number;
  reason: string;
  retryAfterSec: number;

  constructor(message: string, status: number, reason: string, retryAfterSec: number) {
    super(message);
    this.status = status;
    this.reason = reason;
    this.retryAfterSec = retryAfterSec;
  }
}

async function callOrcaRouter(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
  promptHint: string,
  strictSchema: Record<string, unknown>
): Promise<QuestionSolution> {
  if (!ORCAROUTER_FREE_MODEL.endsWith('-free')) {
    throw new Error('Safety guard: OrcaRouter model ID must end with -free.');
  }

  const res = await fetch(ORCAROUTER_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: ORCAROUTER_FREE_MODEL,
      reasoning_effort: 'medium',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'orthosight_question_solution',
          strict: true,
          schema: strictSchema,
        },
      },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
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
    }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as OrcaErrorBody;
    const reason = body.error?.metadata?.reason ?? '';
    const retryAfter =
      body.error?.metadata?.retry_after_seconds ??
      Number(res.headers.get('Retry-After') || 0);
    throw new OrcaRouterError(
      body.error?.message || `OrcaRouter HTTP ${res.status}`,
      res.status,
      reason,
      Number.isFinite(retryAfter) ? retryAfter : 0
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = json.choices?.[0]?.message?.content ?? '';
  const cleaned = rawContent.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  return QuestionSolutionSchema.parse(JSON.parse(cleaned));
}

function getErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const status = (err as { status?: unknown }).status;
  if (typeof status === 'number') return status;
  const msg = String((err as { message?: unknown }).message ?? '');
  if (msg.includes('503') || msg.toLowerCase().includes('unavailable')) return 503;
  if (msg.includes('429') || msg.toLowerCase().includes('resource_exhausted')) return 429;
  return null;
}

function getConfiguredKeys(multiEnv: string | undefined, singleEnv: string | undefined): string[] {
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

export default async function handler(
  req: {
    method?: string;
    body?: {
      imageBase64?: string;
      mimeType?: string;
      promptHint?: string;
      providerMode?: ProviderMode;
      orcaKeys?: string[];
      apiKeys?: string[];
      preferredModel?: string;
    };
  },
  res: ApiRes
) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const providerMode: ProviderMode =
    req.body?.providerMode === 'orcarouter_only' ||
    req.body?.providerMode === 'gemini_only'
      ? req.body.providerMode
      : 'orcarouter_first';

  const clientOrcaKeys = Array.isArray(req.body?.orcaKeys)
    ? req.body.orcaKeys
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
    : [];
  const orcaKeys =
    clientOrcaKeys.length > 0
      ? clientOrcaKeys
      : getConfiguredKeys(process.env.ORCAROUTER_API_KEYS, process.env.ORCAROUTER_API_KEY);

  const clientGeminiKeys = Array.isArray(req.body?.apiKeys)
    ? req.body.apiKeys
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
    : [];
  const geminiKeys =
    clientGeminiKeys.length > 0
      ? clientGeminiKeys
      : getConfiguredKeys(process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY);

  if (providerMode === 'orcarouter_only' && orcaKeys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No OrcaRouter API keys configured. Click "API Keys" in the top toolbar to add your OrcaRouter key(s).',
    });
  }
  if (providerMode === 'gemini_only' && geminiKeys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No Gemini API keys configured. Click "API Keys" in the top toolbar to add your Gemini key(s).',
    });
  }
  if (orcaKeys.length === 0 && geminiKeys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No OrcaRouter or Gemini API keys configured. Click "API Keys" in the top toolbar to add your key(s).',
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

  let lastError: unknown = null;
  const diagnostics: string[] = [];
  const now = Date.now();
  let accessDeniedNotice: string | null = null;

  // --- Provider 1: OrcaRouter Adapter (Free DeepSeek V4.1 Flash) ---
  if (providerMode !== 'gemini_only' && orcaKeys.length > 0 && orcaGlobalCooldownUntil <= now) {
    const strictSchema = getOpenAIStrictJsonSchema();
    const startOrcaIdx = orcaKeyCursor % orcaKeys.length;
    orcaKeyCursor = (orcaKeyCursor + 1) % orcaKeys.length;

    for (let attempt = 0; attempt < orcaKeys.length; attempt++) {
      const kIdx = (startOrcaIdx + attempt) % orcaKeys.length;
      const key = orcaKeys[kIdx];
      if ((orcaKeyCooldownMap.get(key) ?? 0) > Date.now()) {
        continue;
      }

      try {
        const solution = await callOrcaRouter(
          key,
          imageBase64,
          mimeType,
          promptHint,
          strictSchema
        );
        return sendJson(res, 200, {
          solution,
          modelId: ORCAROUTER_FREE_MODEL,
          usedModel: `${ORCAROUTER_FREE_MODEL} (key #${kIdx + 1})`,
        });
      } catch (err) {
        lastError = err;
        const orcaErr = err instanceof OrcaRouterError ? err : null;
        const reason = orcaErr?.reason ?? '';
        const status = orcaErr?.status ?? getErrorStatus(err) ?? 'ERR';
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push(
          `${ORCAROUTER_FREE_MODEL}[key#${kIdx + 1}]: ${status}${reason ? `/${reason}` : ''} ${msg.slice(0, 120)}`
        );
        console.error(
          '[solve-question][orcarouter]',
          `key#${kIdx + 1}`,
          status,
          reason,
          msg
        );

        if (reason === 'err_free_rate') {
          if (orcaErr && orcaErr.retryAfterSec > 0) {
            orcaKeyCooldownMap.set(key, Date.now() + orcaErr.retryAfterSec * 1000);
            continue;
          }
          // Upstream free channel saturated: 15s global cooldown and fail over to Gemini
          orcaGlobalCooldownUntil = Date.now() + 15_000;
          break;
        }

        if (reason === 'err_free_prompt_cap' || status === 400) {
          const canFallbackToGemini =
            providerMode === 'orcarouter_first' && geminiKeys.length > 0;
          if (canFallbackToGemini) {
            break;
          }
          return sendJson(res, 400, {
            error: 'Image exceeded OrcaRouter free prompt cap.',
            retryWithSmallerImage: true,
            diagnostics,
          });
        }

        if (reason === 'err_free_access_denied') {
          orcaKeyCooldownMap.set(key, Date.now() + 3_600_000);
          accessDeniedNotice =
            'Link an established GitHub account in OrcaRouter to unlock free DeepSeek V4.1 Flash access.';
          continue;
        }

        if (status === 429) {
          orcaKeyCooldownMap.set(key, Date.now() + 60_000);
          continue;
        }
      }
    }
  }

  if (providerMode === 'orcarouter_only') {
    return sendJson(res, 502, {
      error:
        accessDeniedNotice ??
        (lastError instanceof Error
          ? lastError.message
          : 'All OrcaRouter free slots failed or are in cooldown.'),
      diagnostics,
    });
  }

  // --- Provider 2: Gemini Fallback Pool ---
  if (geminiKeys.length === 0) {
    return sendJson(res, 502, {
      error:
        accessDeniedNotice ??
        (lastError instanceof Error
          ? lastError.message
          : 'OrcaRouter failed and no Gemini fallback keys are configured.'),
      diagnostics,
    });
  }

  const preferredSlot = preferredModel
    ? MODEL_SLOTS.find((s) => s.model === preferredModel)
    : undefined;
  const orderedSlots = preferredSlot
    ? [preferredSlot, ...MODEL_SLOTS.filter((s) => s.model !== preferredSlot.model)]
    : MODEL_SLOTS;

  const jsonSchema = getQuestionResponseJsonSchema();
  const startKeyIdx = keyCursor % geminiKeys.length;
  keyCursor = (keyCursor + 1) % geminiKeys.length;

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

        return sendJson(res, 200, {
          solution,
          modelId: slot.model,
          usedModel: `${slot.model} (key #${kIdx + 1})`,
        });
      } catch (err) {
        lastError = err;
        const status = getErrorStatus(err);
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push(`${slot.model}[key#${kIdx + 1}]: ${status ?? 'ERR'} ${msg.slice(0, 120)}`);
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

  return sendJson(res, 502, {
    error:
      lastError instanceof Error
        ? lastError.message
        : 'All AI solver slots failed or are in cooldown.',
    diagnostics,
  });
}
