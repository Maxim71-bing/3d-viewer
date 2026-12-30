export interface ConstructionStep {
  index: number;                     // 1-based step number
  id: string;
  phase: string;                     // e.g., "Setup", "Locus Construction", "Final Views", "Tangent & Normal"
  title: string;                     // e.g., "Draw Locus of b' and Top View Length"
  instruction: string;               // Textbook instruction with live interpolated mm/deg values
  formulaNote?: string;              // Optional math note, e.g., "cos(β) = cos(φ) / cos(θ)"
  compassHint?: {                    // Rendered as a visual compass cue in 2D mode
    centerLabel: string;
    radiusMm: number;
  };
  linked3DStageIndex?: number;       // For 3D mode: jumps stepper.activeStageIndex on click
  linked3DAction?: 'none' | 'open_true_shape' | 'open_development' | 'open_isometric';
}

export interface VerificationResult {
  label: string;                     // e.g., "True Length (TL)", "θ (to HP)", "Projector Check"
  value: string;                     // e.g., "76.0 mm", "32.0°", "b' and b aligned on X = 42.3 mm"
  passed?: boolean;                  // Renders green checkmark badge for geometric self-checks
}

export type CadLayer2D =
  | 'xy_line'         // Thick dark solid (0.75 mm) — Reference line X–Y, x1–y1, PP, HL, GL
  | 'final_outline'   // Bold dark solid (0.70 mm) — Final curve, FV a'b', TV ab, visible edges
  | 'hidden_outline'  // Medium dark dashed (0.45 mm, dash 3 2) — Hidden edges
  | 'section_trace'   // Heavy chain dash-dot-dot crimson/cyan (0.65 mm) — VT/HT cutting plane trace
  | 'hatch'           // Thin 45° red/slate lines (0.28 mm) — Section hatching
  | 'true_length'     // Medium blue/slate solid (0.50 mm) — a'b1', ab2 true length lines
  | 'locus'           // Thin dash-dot (0.30 mm) — Locus of a', b', a, b, center locus
  | 'projector'       // Very thin dashed (0.25 mm) — Vertical/horizontal projectors & visual rays
  | 'compass_arc'     // Thin curved dashed/solid (0.30 mm) with arrowhead — Compass swings
  | 'construction'    // Thin gray/orange solid (0.25 mm) — Ordinates, isometric rhombuses, mitre
  | 'tangent_normal'  // Medium crimson/emerald solid (0.55 mm) — Tangent & Normal at point P
  | 'dimension';      // Thin dimension arrows & value text

export type DraftingPrimitive2D =
  | {
      kind: 'line';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      arrowEnd?: boolean;
    }
  | {
      kind: 'arc';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      cx: number;
      cy: number;
      r: number;
      startRad: number;
      endRad: number;
      ccw?: boolean;
      showCenterMark?: boolean;
    }
  | {
      kind: 'circle';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      cx: number;
      cy: number;
      r: number;
    }
  | {
      kind: 'polyline';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      points: Array<[number, number]>;
      closed?: boolean;
      smooth?: boolean;
    }
  | {
      kind: 'point';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      x: number;
      y: number;
      label: string;
      dx?: number;
      dy?: number;
    }
  | {
      kind: 'angle_arc';
      id: string;
      stepIndex: number;
      layer: CadLayer2D;
      cx: number;
      cy: number;
      r: number;
      startRad: number;
      endRad: number;
      label: string;
    }
  | {
      kind: 'dimension';
      id: string;
      stepIndex: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      offset: number;
      text: string;
    }
  | {
      kind: 'step_badge';
      id: string;
      stepIndex: number;
      x: number;
      y: number;
      label: string;
      accent?: 'emerald' | 'indigo' | 'rose';
    }
  | {
      kind: 'hatch_region';
      id: string;
      stepIndex: number;
      loops: Array<Array<[number, number]>>;
      spacingMm?: number;
      angleDeg?: number;
      stroke?: string;
    }
  | {
      kind: 'callout_leader';
      id: string;
      stepIndex: number;
      targetX: number;
      targetY: number;
      elbowX: number;
      elbowY: number;
      endX: number;
      text: string;
      accent?: 'crimson' | 'emerald' | 'slate';
    }
  | {
      kind: 'text_label';
      id: string;
      stepIndex: number;
      x: number;
      y: number;
      text: string;
      anchor?: 'start' | 'middle' | 'end';
      size?: number;
      weight?: 'normal' | 'bold';
      color?: string;
      angleDeg?: number;
    };

export interface SolvedConstruction2D {
  title: string;
  subtitle: string;
  primitives: DraftingPrimitive2D[];
  steps: ConstructionStep[];
  results: VerificationResult[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  warnings?: string[];
}

export interface Conic2DSpec {
  topic: 'conic_curve';
  kind: 'parabola' | 'ellipse' | 'hyperbola';
  focusToDirectrixMm: number;
  eccentricityNum: number;
  eccentricityDen: number;
  tangentAtDistMm?: number | null;
}

export interface RollingCurve2DSpec {
  topic: 'rolling_curve';
  kind: 'cycloid' | 'epicycloid' | 'hypocycloid';
  rollingDiameterMm: number;
  directingDiameterMm: number;
  revolutions: number;
  startPointPosition?: 'bottom' | 'top';
  tangentAtAngleDeg?: number | null;
  tangentAtDistMm?: number | null;
}

export interface Involute2DSpec {
  topic: 'involute';
  baseKind: 'circle' | 'polygon';
  sides: number;
  diameterOrSideMm: number;
  unwindAngleDeg: number;
  stringLengthMm?: number | null;
  tangentAtAngleDeg?: number | null;
}

export interface StraightLineSpec {
  topic?: 'straight_line';
  endLabels?: [string, string];
  aAboveHP?: number | null;
  aInFrontVP?: number | null;
  bAboveHP?: number | null;
  bInFrontVP?: number | null;
  mAboveHP?: number | null;
  mInFrontVP?: number | null;
  trueLength?: number | null;
  fvLength?: number | null;
  tvLength?: number | null;
  endProjectorDist?: number | null;
  thetaHP?: number | null;
  phiVP?: number | null;
  alphaFV?: number | null;
  betaTV?: number | null;
  showTraces?: boolean;
  quadrantB?: 1 | 2 | 3 | 4;
}

export type Construction2DSpec =
  | Conic2DSpec
  | RollingCurve2DSpec
  | Involute2DSpec
  | (StraightLineSpec & { topic: 'straight_line' });
