import {
  computeAxisCutOrigin,
  computeCircumradius,
  solveSolidConstraints,
} from '../geometry/constraintSolver';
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
  openTrueShape: boolean;
  openDevelopment: boolean;
  openIsometric: boolean;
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

  const ts = Date.now().toString(36);
  const defaultY = clamp(raw.constraints?.heightAboveHPMm ?? 0, 0, 80);

  const solids: SolidEntity[] = raw.solids.map((spec, idx) => {
    const sides = spec.sides != null ? Math.round(clamp(spec.sides, 3, 12)) : 6;
    const baseEdge =
      spec.baseEdgeMm != null ? clamp(spec.baseEdgeMm, 6, 120) : 30;
    const baseDepth =
      spec.baseDepthMm != null ? clamp(spec.baseDepthMm, 6, 120) : 26;
    const topEdge =
      spec.topEdgeMm != null
        ? clamp(spec.topEdgeMm, 4, Math.max(4, baseEdge - 2))
        : undefined;
    const baseRadius =
      spec.baseRadiusMm != null ? clamp(spec.baseRadiusMm, 4, 80) : 25;
    const topRadius =
      spec.topRadiusMm != null
        ? clamp(spec.topRadiusMm, 2, Math.max(2, baseRadius - 2))
        : undefined;
    const height = clamp(spec.heightMm, 8, 160);

    const hasBaseCsg =
      idx === 0 &&
      Boolean(sanitizedCsgOps?.length) &&
      (spec.kind === 'csg_block' || sanitizedCsgOps![0].op === 'base');

    const baseEntity: SolidEntity = {
      id: `ai-solid-${ts}-${idx + 1}`,
      label: spec.label || `AI Solid ${idx + 1}`,
      kind: hasBaseCsg ? 'csg_block' : spec.kind,
      params: {
        sides,
        baseEdge,
        baseDepth,
        topEdge,
        baseRadius,
        topRadius,
        height,
        ...(idx === 0 && sanitizedCsgOps?.length ? { csgOps: sanitizedCsgOps } : {}),
      },
      transform: {
        position: [0, defaultY, 55],
        rotationDeg: [0, 0, 0],
        pivotMode: 'base_center',
      },
      visible: true,
    };

    const minClearZ = Math.ceil(computeCircumradius(baseEntity) + 18);
    const defaultZ = Math.max(
      minClearZ,
      clamp(raw.constraints?.distanceInFrontOfVPMm ?? 55, 20, 120)
    );

    const pos: [number, number, number] = spec.positionMm
      ? [
          clamp(spec.positionMm[0], -150, 150),
          clamp(spec.positionMm[1], 0, 150),
          Math.max(minClearZ, clamp(spec.positionMm[2], 10, 150)),
        ]
      : [0, defaultY, defaultZ];

    return {
      ...baseEntity,
      transform: {
        ...baseEntity.transform,
        position: pos,
      },
    };
  });

  const primarySolid = solids[0];
  let sectionPlane: SectionPlaneState = raw.sectionPlane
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
        positionMm: Math.round((primarySolid.params.height ?? 60) * 0.5),
        tiltDeg: 45,
        flip: false,
      };

  const axisCutRatio =
    raw.sectionPlane?.axisCutRatio != null
      ? clamp(raw.sectionPlane.axisCutRatio, 0, 1)
      : 0.5;

  let stages: ProjectionStage[] = [];
  let computedAnswer = raw.finalAnswerSummary;

  if (raw.constraints) {
    const solved = solveSolidConstraints(
      primarySolid,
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
        distanceInFrontOfVPMm: primarySolid.transform.position[2],
        heightAboveHPMm: raw.constraints.heightAboveHPMm,
      },
      sectionPlane,
      axisCutRatio
    );
    if (solved.activeSectionPlane) {
      sectionPlane = solved.activeSectionPlane;
    }
    stages = solved.stages.map((st) => ({
      ...st,
      solidsSnapshot: [
        ...(st.solidsSnapshot ?? [primarySolid]),
        ...solids.slice(1),
      ],
    }));
    computedAnswer = `${raw.finalAnswerSummary} (θ=${solved.summary.thetaDeg}°, β=${solved.summary.betaDeg}°, L=${solved.summary.slantLengthMm} mm)`;
  } else if (sectionPlane.enabled) {
    const cutOrigin = computeAxisCutOrigin(primarySolid, axisCutRatio);
    sectionPlane = {
      ...sectionPlane,
      originWorld: cutOrigin,
    };
    stages = [
      {
        id: `stage-1-${ts}`,
        index: 1,
        title: 'Stage 1: Base Solid(s)',
        caption: 'Unsectioned solid resting on HP',
        solidId: primarySolid.id,
        transform: primarySolid.transform,
        solidsSnapshot: solids,
        sectionPlane: { ...sectionPlane, enabled: false },
      },
      {
        id: `stage-2-${ts}`,
        index: 2,
        title: 'Stage 2: Section Cut & True Shape',
        caption: `Cut by ${sectionPlane.axis.replace('_', ' ')} plane (${sectionPlane.tiltDeg}°)`,
        solidId: primarySolid.id,
        transform: primarySolid.transform,
        solidsSnapshot: solids,
        sectionPlane,
      },
    ];
  } else {
    stages = [
      {
        id: `stage-1-${ts}`,
        index: 1,
        title: 'Stage 1: 3D & Orthographic Setup',
        caption: `${raw.archetype.replace(/_/g, ' ')} (${solids.length} solid${solids.length > 1 ? 's' : ''})`,
        solidId: primarySolid.id,
        transform: primarySolid.transform,
        solidsSnapshot: solids,
        sectionPlane,
      },
    ];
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
    solids,
    stages,
    sectionPlane,
    viewer,
    perspectiveRig,
    showSideView: Boolean(raw.showSideView),
    openTrueShape: Boolean(raw.openTrueShape ?? sectionPlane.enabled),
    openDevelopment: Boolean(raw.openDevelopment),
    openIsometric: Boolean(
      raw.openIsometric ?? raw.archetype === 'isometric_combined'
    ),
    aiMeta: {
      parsedQuestion: raw.parsedQuestion,
      finalAnswer: computedAnswer,
      usedModel,
      archetype: raw.archetype,
    },
  };
}
