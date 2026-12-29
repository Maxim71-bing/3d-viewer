import { solveSolidConstraints } from '../geometry/constraintSolver';
import type {
  CsgOp,
  PerspectiveRigState,
  ProjectionStage,
  PseudoViewerState,
  SectionPlaneState,
  SolidEntity,
} from '../types/scene';
import type { QuestionSolution } from './questionSchema';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface SanitizedHydrationPayload {
  solids: SolidEntity[];
  stages: ProjectionStage[];
  sectionPlane: SectionPlaneState;
  viewer?: Partial<PseudoViewerState>;
  perspectiveRig?: PerspectiveRigState;
  showSideView: boolean;
  aiMeta: {
    parsedQuestion: string;
    finalAnswer: string;
    usedModel: string;
    archetype: string;
  };
}

export function sanitizeSolution(
  raw: QuestionSolution,
  usedModel: string
): SanitizedHydrationPayload {
  const sides = raw.solid.sides != null ? Math.round(clamp(raw.solid.sides, 3, 12)) : 6;
  const baseEdge =
    raw.solid.baseEdgeMm != null ? clamp(raw.solid.baseEdgeMm, 6, 120) : 30;
  const baseDepth =
    raw.solid.baseDepthMm != null ? clamp(raw.solid.baseDepthMm, 6, 120) : 26;
  const topEdge =
    raw.solid.topEdgeMm != null
      ? clamp(raw.solid.topEdgeMm, 4, Math.max(4, baseEdge - 2))
      : undefined;
  const baseRadius =
    raw.solid.baseRadiusMm != null ? clamp(raw.solid.baseRadiusMm, 4, 80) : 25;
  const topRadius =
    raw.solid.topRadiusMm != null
      ? clamp(raw.solid.topRadiusMm, 2, Math.max(2, baseRadius - 2))
      : undefined;
  const height = clamp(raw.solid.heightMm, 8, 160);

  const sanitizedCsgOps: CsgOp[] | undefined = raw.csgOps?.length
    ? raw.csgOps.map((op) => ({
        op: op.op,
        shape: op.shape,
        dims: [
          clamp(op.dims[0], 2, 160),
          clamp(op.dims[1], 2, 160),
          clamp(op.dims[2], 0, 160),
        ],
        position: [
          clamp(op.position[0], -120, 120),
          clamp(op.position[1], -120, 120),
          clamp(op.position[2], -120, 120),
        ],
        rotationDeg: [
          clamp(op.rotationDeg[0], -180, 180),
          clamp(op.rotationDeg[1], -180, 180),
          clamp(op.rotationDeg[2], -180, 180),
        ],
      }))
    : undefined;

  const solid: SolidEntity = {
    id: `ai-solid-${Date.now().toString(36)}`,
    label: raw.solid.label || 'AI Solid',
    kind: sanitizedCsgOps?.length ? 'csg_block' : raw.solid.kind,
    params: {
      sides,
      baseEdge,
      baseDepth,
      topEdge,
      baseRadius,
      topRadius,
      height,
      csgOps: sanitizedCsgOps,
    },
    transform: {
      position: [
        0,
        clamp(raw.constraints?.heightAboveHPMm ?? 0, 0, 80),
        clamp(raw.constraints?.distanceInFrontOfVPMm ?? 55, 20, 120),
      ],
      rotationDeg: [0, 0, 0],
      pivotMode: 'base_center',
    },
    visible: true,
  };

  const sectionPlane: SectionPlaneState = raw.sectionPlane
    ? {
        enabled: raw.sectionPlane.enabled,
        axis: raw.sectionPlane.axis,
        positionMm: clamp(raw.sectionPlane.positionMm, -40, 130),
        tiltDeg: clamp(raw.sectionPlane.tiltDeg, -75, 75),
        flip: raw.sectionPlane.flip,
      }
    : {
        enabled: false,
        axis: 'inclined',
        positionMm: Math.round(height * 0.5),
        tiltDeg: 45,
        flip: false,
      };

  let stages: ProjectionStage[] = [];
  let computedAnswer = raw.finalAnswerSummary;

  if (raw.constraints) {
    const solved = solveSolidConstraints(
      solid,
      {
        restingOn: raw.constraints.restingOn,
        axisInclinationHPDeg:
          raw.constraints.axisInclinationHPDeg != null
            ? clamp(raw.constraints.axisInclinationHPDeg, 0, 90)
            : null,
        apexHeightAboveHPMm:
          raw.constraints.apexHeightAboveHPMm != null
            ? clamp(raw.constraints.apexHeightAboveHPMm, 0, 160)
            : null,
        axisInclinationVPDeg:
          raw.constraints.axisInclinationVPDeg != null
            ? clamp(raw.constraints.axisInclinationVPDeg, 0, 90)
            : null,
        topViewAxisAngleVPDeg:
          raw.constraints.topViewAxisAngleVPDeg != null
            ? clamp(raw.constraints.topViewAxisAngleVPDeg, -90, 90)
            : null,
        distanceInFrontOfVPMm: raw.constraints.distanceInFrontOfVPMm,
        heightAboveHPMm: raw.constraints.heightAboveHPMm,
      },
      sectionPlane
    );
    stages = solved.stages;
    computedAnswer = `${raw.finalAnswerSummary} (θ=${solved.summary.thetaDeg}°, β=${solved.summary.betaDeg}°, L=${solved.summary.slantLengthMm} mm)`;
  }

  const perspectiveRig: PerspectiveRigState | undefined = raw.perspectiveRig
    ? {
        enabled: raw.perspectiveRig.enabled,
        ppOffsetZ: clamp(raw.perspectiveRig.ppOffsetZ, -40, 80),
        groundY: clamp(raw.perspectiveRig.groundY, -20, 40),
        horizonY: clamp(raw.perspectiveRig.horizonY, 10, 140),
        showVisualRays: raw.perspectiveRig.showVisualRays,
      }
    : undefined;

  const viewer: Partial<PseudoViewerState> | undefined = raw.perspectiveRig
    ? {
        position: [
          clamp(raw.perspectiveRig.stationPoint[0], -180, 180),
          clamp(raw.perspectiveRig.stationPoint[1], 10, 180),
          clamp(raw.perspectiveRig.stationPoint[2], 20, 220),
        ],
        showSightRays: raw.perspectiveRig.showVisualRays,
      }
    : undefined;

  return {
    solids: [solid],
    stages,
    sectionPlane,
    viewer,
    perspectiveRig,
    showSideView: Boolean(raw.showSideView),
    aiMeta: {
      parsedQuestion: raw.parsedQuestion,
      finalAnswer: computedAnswer,
      usedModel,
      archetype: raw.archetype,
    },
  };
}
