import { solveSolidProjectionStages } from '../geometry/constraintSolver';
import { clampSolidToFirstQuadrant } from '../geometry/quadrantClamp';
import { solve2DDispatch } from '../geometry2d/solve2DDispatch';
import { useSceneStore } from '../store/useSceneStore';
import type { Construction2DSpec } from '../types/construction2d';
import type { SectionPlaneState, SolidEntity } from '../types/scene';
import {
  ARCHETYPES_2D,
  QuestionSolutionSchema,
  type QuestionSolution,
} from './questionSchema';

export interface SanitizeResult {
  ok: boolean;
  mode?: '2d' | '3d';
  error?: string;
}

function build2DSpecFromSolution(sol: QuestionSolution): Construction2DSpec | null {
  switch (sol.archetype) {
    case 'conic_curve':
      if (!sol.conic2D) return null;
      return {
        topic: 'conic_curve',
        kind: sol.conic2D.kind,
        focusToDirectrixMm: sol.conic2D.focusToDirectrixMm,
        eccentricityNum: sol.conic2D.eccentricityNum,
        eccentricityDen: sol.conic2D.eccentricityDen,
        tangentAtDistMm: sol.conic2D.tangentAtDistMm ?? undefined,
      };
    case 'rolling_curve':
      if (!sol.rollingCurve2D) return null;
      return {
        topic: 'rolling_curve',
        kind: sol.rollingCurve2D.kind,
        rollingDiameterMm: sol.rollingCurve2D.rollingDiameterMm,
        directingDiameterMm: sol.rollingCurve2D.directingDiameterMm,
        revolutions: sol.rollingCurve2D.revolutions,
        startPointPosition: sol.rollingCurve2D.startPointPosition,
        tangentAtAngleDeg: sol.rollingCurve2D.tangentAtAngleDeg ?? undefined,
        tangentAtDistMm: sol.rollingCurve2D.tangentAtDistMm ?? undefined,
      };
    case 'involute':
      if (!sol.involute2D) return null;
      return {
        topic: 'involute',
        baseKind: sol.involute2D.baseKind,
        sides: sol.involute2D.sides,
        diameterOrSideMm: sol.involute2D.diameterOrSideMm,
        unwindAngleDeg: sol.involute2D.unwindAngleDeg,
        stringLengthMm: sol.involute2D.stringLengthMm ?? undefined,
        tangentAtAngleDeg: sol.involute2D.tangentAtAngleDeg ?? undefined,
      };
    case 'straight_line':
      if (!sol.straightLine2D) return null;
      return {
        topic: 'straight_line',
        ...sol.straightLine2D,
      };
    default:
      return null;
  }
}

export function sanitizeAndApplySolution(raw: unknown): SanitizeResult {
  const parsed = QuestionSolutionSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join('; '),
    };
  }

  const sol = parsed.data;
  const store = useSceneStore.getState();

  store.setAiMeta({
    model: sol.model ?? 'AI Solver',
    archetype: sol.archetype,
    problemSummary: sol.problemSummary,
    steps: sol.steps ?? undefined,
  });

  if (ARCHETYPES_2D.has(sol.archetype)) {
    const spec2D = build2DSpecFromSolution(sol);
    if (!spec2D) {
      return {
        ok: false,
        error: `Missing 2D spec payload for archetype "${sol.archetype}".`,
      };
    }

    const solved = solve2DDispatch(spec2D);
    store.setConstruction2DSpec(spec2D);
    store.setSolvedConstruction2D(solved);
    store.setWorkspaceMode('2d');
    store.updateStepsPanel({
      isOpen: true,
      activeStepIndex: 1,
      showAllSteps: false,
      isPlaying: false,
    });

    return { ok: true, mode: '2d' };
  }

  // 3D Archetype routing
  let entities: SolidEntity[] = [];
  let uniformScale = 1;
  if (sol.solids && sol.solids.length > 0) {
    // Compute uniform scale factor if any exam dimension exceeds viewport limits (140 mm)
    let maxDim = 0;
    for (const s of sol.solids) {
      maxDim = Math.max(
        maxDim,
        s.height ?? 0,
        s.baseEdge ?? 0,
        s.topEdge ?? 0,
        (s.baseRadius ?? 0) * 2,
        (s.topRadius ?? 0) * 2
      );
    }
    uniformScale = maxDim > 140 ? 140 / maxDim : 1;
    const scaleOpt = (v?: number) =>
      v !== undefined ? Math.round(v * uniformScale * 10) / 10 : undefined;

    const baseHeight0 =
      scaleOpt(sol.solids[0].height ?? sol.solids[0].baseEdge) ?? 40;

    entities = sol.solids.map((s, idx) => {
      const defaultPos: [number, number, number] =
        s.positionMm != null
          ? [
              s.positionMm[0] * uniformScale,
              s.positionMm[1] * uniformScale,
              Math.max(15, s.positionMm[2] * uniformScale),
            ]
          : idx > 0 && sol.archetype === 'isometric_combined'
            ? [0, baseHeight0, 55]
            : [idx * 30, 0, 55];

      const rawEntity: SolidEntity = {
        id: `ai-solid-${idx}-${Date.now().toString(36)}`,
        label: s.label ?? `${s.kind.replace('_', ' ')} ${idx + 1}`,
        kind: s.kind,
        params: {
          sides: s.sides,
          baseEdge: scaleOpt(s.baseEdge),
          topEdge: scaleOpt(s.topEdge),
          baseRadius: scaleOpt(s.baseRadius),
          topRadius: scaleOpt(s.topRadius),
          height: scaleOpt(s.height),
          inverted: s.inverted,
        },
        transform: {
          position: defaultPos,
          rotationDeg: [0, s.rotVP ?? 0, s.tiltHP ?? 0],
          pivotMode: s.tiltHP ? 'base_edge' : 'base_center',
        },
        visible: true,
      };
      return clampSolidToFirstQuadrant(rawEntity, { minHP: 0, minVP: 15 });
    });

    useSceneStore.setState({
      solids: entities,
      selectedSolidId: entities[0]?.id ?? null,
      activePresetId: null,
    });
  }

  let nextSectionPlane: SectionPlaneState | undefined;
  if (sol.sectionPlane) {
    nextSectionPlane = {
      enabled: sol.sectionPlane.enabled,
      axis: sol.sectionPlane.axis,
      positionMm: Math.round(sol.sectionPlane.positionMm * uniformScale * 10) / 10,
      tiltDeg: sol.sectionPlane.tiltDeg,
      flip: false,
    };
    store.updateSectionPlane(nextSectionPlane);
  }

  if (sol.constraints && entities.length > 0) {
    const scaledConstraints = {
      ...sol.constraints,
      apexHeightAboveHPMm:
        sol.constraints.apexHeightAboveHPMm != null
          ? Math.round(sol.constraints.apexHeightAboveHPMm * uniformScale * 10) / 10
          : sol.constraints.apexHeightAboveHPMm,
      baseElevationHPMm:
        sol.constraints.baseElevationHPMm != null
          ? Math.round(sol.constraints.baseElevationHPMm * uniformScale * 10) / 10
          : sol.constraints.baseElevationHPMm,
      axisCutRatio: sol.axisCutRatio ?? undefined,
    };
    const solvedStages = solveSolidProjectionStages(
      entities[0],
      scaledConstraints,
      nextSectionPlane ?? store.sectionPlane
    );
    const finalStageIndex = Math.max(0, solvedStages.stages.length - 1);
    const finalStage = solvedStages.stages[finalStageIndex];
    useSceneStore.setState({
      solids: [solvedStages.finalSolid, ...entities.slice(1)],
      ...(finalStage?.sectionPlane ? { sectionPlane: { ...finalStage.sectionPlane } } : {}),
      stepper: {
        ...store.stepper,
        enabled: true,
        stages: solvedStages.stages,
        activeStageIndex: finalStageIndex,
      },
    });
  }

  if (sol.perspectiveRig && entities.length > 0) {
    const p0 = entities[0];
    const centerY =
      p0.transform.position[1] + (p0.params.height ?? p0.params.baseEdge ?? 50) * 0.5;
    store.updateViewer({
      position: sol.perspectiveRig.spPosition ?? store.viewer.position,
      target: [p0.transform.position[0], centerY, p0.transform.position[2]],
      mode: sol.perspectiveRig.mode ?? store.viewer.mode,
      fovDeg: sol.perspectiveRig.fovDeg ?? store.viewer.fovDeg,
    });
    const summaryLower = (sol.problemSummary ?? '').toLowerCase();
    const inferredMethod =
      sol.perspectiveRig.method ??
      (summaryLower.includes('side view') ? 'top_side' : 'top_front');
    store.updatePerspectiveRig({
      method: inferredMethod,
      ...(sol.perspectiveRig.objectBehindPPMm != null
        ? { objectBehindPPMm: sol.perspectiveRig.objectBehindPPMm }
        : {}),
      ...(sol.perspectiveRig.spInFrontOfPPMm != null
        ? { spInFrontOfPPMm: sol.perspectiveRig.spInFrontOfPPMm }
        : {}),
      ...(sol.perspectiveRig.spHeightAboveGLMm != null
        ? { spHeightAboveGLMm: sol.perspectiveRig.spHeightAboveGLMm }
        : {}),
      ...(sol.perspectiveRig.spOffsetRightOfAxisMm != null
        ? { spOffsetRightOfAxisMm: sol.perspectiveRig.spOffsetRightOfAxisMm }
        : {}),
    });
  }

  if (sol.archetype === 'perspective_visual_ray') {
    store.updateSheet3D({ activeSheet: 'perspective_sheet' });
  } else if (sol.archetype === 'section_solid') {
    store.updateSheet3D({ activeSheet: 'ortho_section' });
  } else if (sol.archetype === 'isometric_combined') {
    store.updateSheet3D({ activeSheet: 'isometric_sheet' });
  } else {
    store.updateSheet3D({ activeSheet: 'live_3d' });
  }

  if (sol.openPanels) {
    if (sol.openPanels.isometric) {
      store.updateIsometric({ visible: true });
    }
    if (sol.openPanels.development) {
      store.trigger3DAction('open_development');
    } else if (sol.openPanels.trueShape) {
      store.trigger3DAction('open_true_shape');
    }
  }

  store.setWorkspaceMode('3d');
  store.updateStepsPanel({
    isOpen: true,
    mode: 'docked_right',
    activeStepIndex: 1,
    showAllSteps: false,
    isPlaying: false,
  });

  return { ok: true, mode: '3d' };
}
