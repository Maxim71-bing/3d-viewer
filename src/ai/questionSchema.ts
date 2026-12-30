import { z } from 'zod';

export const ArchetypeEnum = z.enum([
  // 3D Engineering Drawing Archetypes
  'simple_position',
  'inclined_to_hp',
  'inclined_to_vp',
  'inclined_to_both',
  'section_solid',
  'surface_development',
  'perspective_visual_ray',
  'isometric_combined',
  // 2D Engineering Drawing Archetypes
  'conic_curve',
  'rolling_curve',
  'involute',
  'straight_line',
]);

export type QuestionArchetype = z.infer<typeof ArchetypeEnum>;

export const Conic2DSchema = z.object({
  kind: z.enum(['parabola', 'ellipse', 'hyperbola']),
  focusToDirectrixMm: z.number().positive().default(50),
  eccentricityNum: z.number().positive().default(1),
  eccentricityDen: z.number().positive().default(1),
  tangentAtDistMm: z.number().nullable().optional(),
});

export const RollingCurve2DSchema = z.object({
  kind: z.enum(['cycloid', 'epicycloid', 'hypocycloid']),
  rollingDiameterMm: z.number().positive().default(50),
  directingDiameterMm: z.number().positive().default(150),
  revolutions: z.number().positive().default(1),
  startPointPosition: z.enum(['bottom', 'top']).optional().default('bottom'),
  tangentAtAngleDeg: z.number().nullable().optional(),
  tangentAtDistMm: z.number().nullable().optional(),
});

export const Involute2DSchema = z.object({
  baseKind: z.enum(['circle', 'polygon']),
  sides: z.number().int().min(3).max(12).default(6),
  diameterOrSideMm: z.number().positive().default(40),
  unwindAngleDeg: z.number().positive().default(360),
  stringLengthMm: z.number().positive().nullable().optional(),
  tangentAtAngleDeg: z.number().nullable().optional(),
});

export const StraightLine2DSchema = z.object({
  endLabels: z.tuple([z.string(), z.string()]).optional(),
  aAboveHP: z.number().nullable().optional(),
  aInFrontVP: z.number().nullable().optional(),
  bAboveHP: z.number().nullable().optional(),
  bInFrontVP: z.number().nullable().optional(),
  mAboveHP: z.number().nullable().optional(),
  mInFrontVP: z.number().nullable().optional(),
  trueLength: z.number().positive().nullable().optional(),
  fvLength: z.number().positive().nullable().optional(),
  tvLength: z.number().positive().nullable().optional(),
  endProjectorDist: z.number().nonnegative().nullable().optional(),
  thetaHP: z.number().min(0).max(90).nullable().optional(),
  phiVP: z.number().min(0).max(90).nullable().optional(),
  alphaFV: z.number().min(0).max(90).nullable().optional(),
  betaTV: z.number().min(0).max(90).nullable().optional(),
  showTraces: z.boolean().optional().default(false),
  quadrantB: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
});

export const SolidSpecSchema = z.object({
  kind: z.enum([
    'cube',
    'prism',
    'pyramid',
    'pyramid_frustum',
    'cone',
    'cone_frustum',
    'cylinder',
    'sphere',
    'hemisphere',
  ]),
  label: z.string().optional(),
  sides: z.number().int().min(3).max(12).optional(),
  baseEdge: z.number().positive().optional(),
  topEdge: z.number().positive().optional(),
  baseRadius: z.number().positive().optional(),
  topRadius: z.number().positive().optional(),
  height: z.number().positive().optional(),
  inverted: z.boolean().optional(),
  tiltHP: z.number().min(-90).max(90).optional(),
  rotVP: z.number().min(-180).max(180).optional(),
  positionMm: z.tuple([z.number(), z.number(), z.number()]).nullable().optional(),
});

export const SectionSpecSchema = z.object({
  enabled: z.boolean().default(false),
  axis: z.enum(['horizontal', 'vertical_vp', 'inclined', 'inclined_vp']).default('inclined'),
  positionMm: z.number().default(30),
  tiltDeg: z.number().default(45),
});

export const SolidConstraintsSchema = z.object({
  restingOn: z
    .enum([
      'base_hp',
      'base_edge_hp',
      'base_corner_hp',
      'slant_edge_hp',
      'generator_hp',
      'triangular_face_hp',
      'rectangular_face_hp',
    ])
    .optional(),
  axisInclinationHPDeg: z.number().nullable().optional(),
  axisInclinationVPDeg: z.number().nullable().optional(),
  topViewAxisAngleVPDeg: z.number().nullable().optional(),
  apexHeightAboveHPMm: z.number().nullable().optional(),
  baseElevationHPMm: z.number().nullable().optional(),
});

export const PerspectiveRigSchema = z.object({
  method: z.enum(['top_front', 'top_side']).optional(),
  objectBehindPPMm: z.number().optional(),
  spInFrontOfPPMm: z.number().optional(),
  spHeightAboveGLMm: z.number().optional(),
  spOffsetRightOfAxisMm: z.number().optional(),
  spPosition: z.tuple([z.number(), z.number(), z.number()]).optional(),
  mode: z.enum(['omnidirectional', 'cone_fov']).optional(),
  fovDeg: z.number().min(20).max(120).optional(),
});

export const OpenPanelsSchema = z.object({
  trueShape: z.boolean(),
  development: z.boolean(),
  isometric: z.boolean(),
});

export const QuestionSolutionSchema = z.object({
  archetype: ArchetypeEnum,
  problemSummary: z.string().optional(),
  model: z.string().optional(),
  // 3D fields (optional/nullable when archetype is 2D)
  solids: z.array(SolidSpecSchema).nullable().optional(),
  constraints: SolidConstraintsSchema.nullable().optional(),
  sectionPlane: SectionSpecSchema.nullable().optional(),
  axisCutRatio: z.number().min(0).max(1).nullable().optional(),
  perspectiveRig: PerspectiveRigSchema.nullable().optional(),
  openPanels: OpenPanelsSchema.nullable().optional(),
  steps: z
    .array(
      z.object({
        title: z.string(),
        instruction: z.string(),
      })
    )
    .nullable()
    .optional(),
  // 2D fields (populated for 2D archetypes)
  conic2D: Conic2DSchema.nullable().optional(),
  rollingCurve2D: RollingCurve2DSchema.nullable().optional(),
  involute2D: Involute2DSchema.nullable().optional(),
  straightLine2D: StraightLine2DSchema.nullable().optional(),
});

export type QuestionSolution = z.infer<typeof QuestionSolutionSchema>;

export const ARCHETYPES_2D: ReadonlySet<QuestionArchetype> = new Set([
  'conic_curve',
  'rolling_curve',
  'involute',
  'straight_line',
]);

/**
 * Recursively enforces OpenAI / OpenRouter strict JSON Schema requirements
 * (additionalProperties: false and all property keys in required),
 * including inside anyOf, oneOf, and allOf (needed for Zod .nullable() sub-objects).
 */
export function enforceStrictSchema(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return (node as Record<string, unknown>) ?? {};
  }
  const obj = { ...(node as Record<string, unknown>) };

  if (obj.type === 'object' && obj.properties && typeof obj.properties === 'object') {
    const props = obj.properties as Record<string, unknown>;
    const nextProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
      nextProps[k] = enforceStrictSchema(v);
    }
    obj.properties = nextProps;
    obj.required = Object.keys(nextProps);
    obj.additionalProperties = false;
  }

  if (obj.items) {
    obj.items = Array.isArray(obj.items)
      ? obj.items.map(enforceStrictSchema)
      : enforceStrictSchema(obj.items);
  }

  for (const compositeKey of ['anyOf', 'oneOf', 'allOf'] as const) {
    const arr = obj[compositeKey];
    if (Array.isArray(arr)) {
      obj[compositeKey] = arr.map(enforceStrictSchema);
    }
  }

  return obj;
}
