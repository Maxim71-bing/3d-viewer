import { z } from 'zod';

export const ArchetypeEnum = z.enum([
  'solid_projection',
  'section_development',
  'isometric_combined',
  'perspective_visual_ray',
  'pictorial_block',
]);

export const SolidKindEnum = z.enum([
  'cube',
  'prism',
  'pyramid',
  'pyramid_frustum',
  'cone',
  'cone_frustum',
  'cylinder',
  'rectangular_prism',
  'rectangular_pyramid',
  'csg_block',
  'sphere',
]);

export const CsgOpSchema = z.object({
  op: z.enum(['base', 'union', 'subtract']),
  shape: z.enum(['box', 'cylinder', 'wedge', 'slot']),
  dims: z.array(z.number()).length(3),
  position: z.array(z.number()).length(3),
  rotationDeg: z.array(z.number()).length(3),
});

export const SolidSpecSchema = z.object({
  label: z.string(),
  kind: SolidKindEnum,
  sides: z.number().nullable(),
  baseEdgeMm: z.number().nullable(),
  baseDepthMm: z.number().nullable(),
  topEdgeMm: z.number().nullable(),
  baseRadiusMm: z.number().nullable(),
  topRadiusMm: z.number().nullable(),
  heightMm: z.number(),
  positionMm: z.array(z.number()).length(3).nullable(),
});

export const QuestionSolutionSchema = z.object({
  archetype: ArchetypeEnum,
  parsedQuestion: z.string(),
  finalAnswerSummary: z.string(),
  solids: z.array(SolidSpecSchema).min(1),
  constraints: z
    .object({
      restingOn: z.enum([
        'base_hp',
        'base_edge_hp',
        'base_corner_hp',
        'slant_edge_hp',
        'triangular_face_hp',
        'rectangular_face_hp',
        'generator_hp',
      ]),
      axisInclinationHPDeg: z.number().nullable(),
      apexHeightAboveHPMm: z.number().nullable(),
      axisInclinationVPDeg: z.number().nullable(),
      topViewAxisAngleVPDeg: z.number().nullable(),
      distanceInFrontOfVPMm: z.number().nullable(),
      heightAboveHPMm: z.number().nullable(),
    })
    .nullable(),
  sectionPlane: z
    .object({
      enabled: z.boolean(),
      axis: z.enum(['horizontal', 'vertical_vp', 'inclined', 'inclined_vp']),
      positionMm: z.number(),
      axisCutRatio: z.number().nullable(),
      tiltDeg: z.number(),
      flip: z.boolean(),
    })
    .nullable(),
  csgOps: z.array(CsgOpSchema).nullable(),
  perspectiveRig: z
    .object({
      enabled: z.boolean(),
      ppOffsetZ: z.number(),
      groundY: z.number(),
      horizonY: z.number(),
      stationPoint: z.array(z.number()).length(3),
      showVisualRays: z.boolean(),
    })
    .nullable(),
  showSideView: z.boolean().nullable(),
  openTrueShape: z.boolean().nullable(),
  openDevelopment: z.boolean().nullable(),
  openIsometric: z.boolean().nullable(),
});

export type QuestionSolution = z.infer<typeof QuestionSolutionSchema>;

export function getQuestionResponseJsonSchema() {
  return z.toJSONSchema(QuestionSolutionSchema);
}

function enforceStrictObjectSchema(node: unknown): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      enforceStrictObjectSchema(node[i]);
    }
    return node;
  }
  const obj = node as Record<string, unknown>;
  if (obj.type === 'object' && obj.properties && typeof obj.properties === 'object') {
    const props = obj.properties as Record<string, unknown>;
    obj.additionalProperties = false;
    obj.required = Object.keys(props);
    for (const key of Object.keys(props)) {
      enforceStrictObjectSchema(props[key]);
    }
  }
  if (obj.items) {
    enforceStrictObjectSchema(obj.items);
  }
  for (const compositeKey of ['anyOf', 'oneOf', 'allOf'] as const) {
    if (Array.isArray(obj[compositeKey])) {
      enforceStrictObjectSchema(obj[compositeKey]);
    }
  }
  return obj;
}

export function getOpenAIStrictJsonSchema(): Record<string, unknown> {
  const raw = structuredClone(z.toJSONSchema(QuestionSolutionSchema)) as Record<
    string,
    unknown
  >;
  delete raw.$schema;
  return enforceStrictObjectSchema(raw) as Record<string, unknown>;
}

export const getOpenRouterStrictJsonSchema = getOpenAIStrictJsonSchema;
