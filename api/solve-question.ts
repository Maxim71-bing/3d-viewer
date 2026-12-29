import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  getQuestionResponseJsonSchema,
  QuestionSolutionSchema,
} from '../src/ai/questionSchema.js';

interface ModelSlot {
  model: string;
  thinkingLevel?: ThinkingLevel;
}

const MODEL_SLOTS: ModelSlot[] = [
  { model: 'gemini-3.1-flash-lite' },
  { model: 'gemini-3.6-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.5-flash' },
  { model: 'gemini-3.8-flash', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.LOW },
];

const keyCooldownMap = new Map<string, number>();
const modelCooldownMap = new Map<string, number>();
let keyCursor = 0;
let modelCursor = 0;

const SYSTEM_PROMPT = `You are an expert Engineering Graphics & Descriptive Geometry solver.
Analyze the uploaded textbook question image and extract a structured JSON specification matching the provided schema.
Rules:
- Use millimeters (mm) and degrees (°).
- Classify archetype accurately: solid_projection, section_development, isometric_combined, perspective_visual_ray, or pictorial_block.
- Do NOT compute inverse trigonometry yourself; emit exact symbolic constraints in \`constraints\` (restingOn, axisInclinationHPDeg, apexHeightAboveHPMm, axisInclinationVPDeg, topViewAxisAngleVPDeg).
- For drilled holes or pictorial mechanical blocks, emit ordered boolean steps in \`csgOps\` (start with op: 'base', then 'union' or 'subtract').
- For visual-ray perspective questions, populate \`perspectiveRig\` and set \`stationPoint\`.
- For 3-view pictorial blocks, set \`showSideView: true\`.`;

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

  const { imageBase64, mimeType = 'image/webp', promptHint = '' } = req.body ?? {};
  if (!imageBase64) {
    return sendJson(res, 400, { error: 'Missing imageBase64 in request body.' });
  }

  const jsonSchema = getQuestionResponseJsonSchema();
  const startModelIdx = modelCursor % MODEL_SLOTS.length;
  modelCursor = (modelCursor + 1) % MODEL_SLOTS.length;
  const startKeyIdx = keyCursor % keys.length;
  keyCursor = (keyCursor + 1) % keys.length;

  let lastError: unknown = null;
  const now = Date.now();

  for (let mAttempt = 0; mAttempt < MODEL_SLOTS.length; mAttempt++) {
    const slot = MODEL_SLOTS[(startModelIdx + mAttempt) % MODEL_SLOTS.length];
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
                    ? `${SYSTEM_PROMPT}\nAdditional hint from user: ${promptHint}`
                    : SYSTEM_PROMPT,
                },
              ],
            },
          ],
          config: {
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
          usedModel: `${slot.model} (key #${kIdx + 1})`,
        });
      } catch (err) {
        lastError = err;
        const status = getErrorStatus(err);
        if (status === 503) {
          // Model-wide overload -> cooldown entire model and fail over immediately
          modelCooldownMap.set(slot.model, Date.now() + 60_000);
          break;
        }
        if (status === 429) {
          // Per-key rate limit -> cooldown this key+model and rotate key
          keyCooldownMap.set(cooldownKey, Date.now() + 60_000);
          continue;
        }
        // Other model error -> try next model
        break;
      }
    }
  }

  return sendJson(res, 502, {
    error:
      lastError instanceof Error
        ? lastError.message
        : 'All Gemini solver slots failed or are in cooldown.',
  });
}
