import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  getQuestionResponseJsonSchema,
  QuestionSolutionSchema,
} from '../src/ai/questionSchema.js';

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

function getConfiguredKeys(): string[] {
  const multi = process.env.GEMINI_API_KEYS ?? '';
  const single = process.env.GEMINI_API_KEY ?? '';
  return `${multi},${single}`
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
      apiKeys?: string[];
      preferredModel?: string;
    };
  },
  res: ApiRes
) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const clientKeys = Array.isArray(req.body?.apiKeys)
    ? req.body.apiKeys
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
    : [];
  const keys = clientKeys.length > 0 ? clientKeys : getConfiguredKeys();
  if (keys.length === 0) {
    return sendJson(res, 400, {
      error:
        'No Gemini API keys configured. Click "API Keys" in the top toolbar to add your key(s).',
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

  const preferredSlot = preferredModel
    ? MODEL_SLOTS.find((s) => s.model === preferredModel)
    : undefined;
  const orderedSlots = preferredSlot
    ? [preferredSlot, ...MODEL_SLOTS.filter((s) => s.model !== preferredSlot.model)]
    : MODEL_SLOTS;

  const jsonSchema = getQuestionResponseJsonSchema();
  const startKeyIdx = keyCursor % keys.length;
  keyCursor = (keyCursor + 1) % keys.length;

  let lastError: unknown = null;
  const diagnostics: string[] = [];
  const now = Date.now();

  for (let mAttempt = 0; mAttempt < orderedSlots.length; mAttempt++) {
    const slot = orderedSlots[mAttempt];
    if ((modelCooldownMap.get(slot.model) ?? 0) > now) {
      continue;
    }

    for (let kAttempt = 0; kAttempt < keys.length; kAttempt++) {
      const kIdx = (startKeyIdx + kAttempt) % keys.length;
      const cooldownKey = `${kIdx}:${slot.model}`;
      if ((keyCooldownMap.get(cooldownKey) ?? 0) > now) {
        continue;
      }

      try {
        const ai = new GoogleGenAI({ apiKey: keys[kIdx] });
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
        : 'All Gemini solver slots failed or are in cooldown.',
    diagnostics,
  });
}
