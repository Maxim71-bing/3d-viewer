import type { ConstructionStep, VerificationResult } from '../types/construction2d';
import type {
  AiSolveMeta,
  IsometricViewSettings,
  PseudoViewerState,
  SectionPlaneState,
  SolidEntity,
  StepperState,
} from '../types/scene';

export interface Solved3DSteps {
  title: string;
  subtitle: string;
  steps: ConstructionStep[];
  results: VerificationResult[];
}

function describeSolidDimensions(solid: SolidEntity): string {
  const p = solid.params;
  switch (solid.kind) {
    case 'cube':
      return `Edge ${p.baseEdge ?? 40} mm`;
    case 'prism':
      return `${p.sides ?? 6}-sided prism, base edge ${p.baseEdge ?? 28} mm, axis ${p.height ?? 65} mm`;
    case 'pyramid':
      return `${p.sides ?? 5}-sided pyramid, base edge ${p.baseEdge ?? 32} mm, axis ${p.height ?? 70} mm`;
    case 'pyramid_frustum':
      return `${p.sides ?? 4}-sided pyramid frustum, base ${p.baseEdge ?? 38} mm, top ${p.topEdge ?? 20} mm, height ${p.height ?? 55} mm`;
    case 'cone':
      return `Right circular cone, base Ø${((p.baseRadius ?? 28) * 2).toFixed(0)} mm, axis ${p.height ?? 72} mm`;
    case 'cone_frustum':
      return `Cone frustum, base Ø${((p.baseRadius ?? 32) * 2).toFixed(0)} mm, top Ø${((p.topRadius ?? 15) * 2).toFixed(0)} mm, height ${p.height ?? 56} mm`;
    case 'cylinder':
      return `Right circular cylinder, base Ø${((p.baseRadius ?? 28) * 2).toFixed(0)} mm, axis ${p.height ?? 70} mm`;
    case 'sphere':
      return `Sphere, Ø${((p.baseRadius ?? 24) * 2).toFixed(0)} mm`;
    case 'hemisphere':
      return `Hemisphere, Ø${((p.baseRadius ?? 30) * 2).toFixed(0)} mm`;
    default:
      return `${solid.kind}`;
  }
}

export function generate3DSteps(params: {
  solids: SolidEntity[];
  stepper: StepperState;
  sectionPlane: SectionPlaneState;
  viewer: PseudoViewerState;
  isometric: IsometricViewSettings;
  selectedSolidId: string | null;
  aiMeta?: AiSolveMeta | null;
}): Solved3DSteps {
  const { solids, stepper, sectionPlane, viewer, isometric, selectedSolidId, aiMeta } = params;
  const primary =
    solids.find((s) => s.id === selectedSolidId && s.visible) ??
    solids.find((s) => s.visible) ??
    solids[0];

  const steps: ConstructionStep[] = [];
  const results: VerificationResult[] = [];
  let idx = 1;

  if (!primary) {
    return {
      title: '3D Orthographic & Sight Studio',
      subtitle: 'Add a solid to generate step-by-step projection guidance',
      steps: [
        {
          index: 1,
          id: 'empty-1',
          phase: 'Setup',
          title: 'Add a 3D Solid',
          instruction: 'Select a prism, pyramid, cone, or frustum from the Solids Inspector on the left.',
        },
      ],
      results: [],
    };
  }

  const dimSummary = describeSolidDimensions(primary);

  if (aiMeta?.steps && aiMeta.steps.length > 0) {
    aiMeta.steps.forEach((st, sIdx) => {
      steps.push({
        index: idx++,
        id: `ai-step-${sIdx + 1}`,
        phase: `AI Step ${sIdx + 1}`,
        title: st.title,
        instruction: st.instruction,
        linked3DStageIndex:
          stepper.enabled && sIdx < stepper.stages.length ? sIdx : undefined,
        linked3DAction: 'none',
      });
    });

    results.push({
      label: 'Active Solid',
      value: `${primary.label} (${dimSummary})`,
      passed: true,
    });
    if (stepper.enabled && stepper.stages.length > 0) {
      results.push({
        label: 'Projection Stages',
        value: `${stepper.stages.length} stages active`,
        passed: true,
      });
    }
    if (sectionPlane.enabled) {
      results.push({
        label: 'Section Plane',
        value: `${sectionPlane.axis.replace('_', ' ')} @ ${sectionPlane.positionMm.toFixed(0)} mm`,
        passed: true,
      });
    }

    return {
      title: aiMeta.problemSummary ? aiMeta.problemSummary : `${primary.label} — AI Solution`,
      subtitle: `${solids.filter((s) => s.visible).length} visible solid(s) • First-Angle Orthographic & Sight`,
      steps,
      results,
    };
  }

  // 1. Multi-stage projection steps OR single-stage solid setup
  if (stepper.enabled && stepper.stages.length > 0) {
    stepper.stages.forEach((stage, sIdx) => {
      const [rx, ry, rz] = stage.transform.rotationDeg;
      const [px, py, pz] = stage.transform.position;
      const isSimple = Math.abs(rx) < 0.5 && Math.abs(ry) < 0.5 && Math.abs(rz) < 0.5;
      const phase =
        sIdx === 0
          ? 'Stage 1 — Simple Position'
          : sIdx === 1
            ? 'Stage 2 — HP Inclination'
            : `Stage ${sIdx + 1} — Final Projection`;

      let instruction = stage.caption;
      if (isSimple) {
        instruction = `Place ${primary.label} (${dimSummary}) in simple position at X=${px.toFixed(0)} mm, ${py.toFixed(0)} mm above HP, ${pz.toFixed(0)} mm in front of VP. Draw true base shape first and project the axis.`;
      } else {
        instruction = `${stage.caption}. Orientation: tiltX=${rx.toFixed(1)}°, rotY=${ry.toFixed(1)}°, tiltZ=${rz.toFixed(1)}° (pivot: ${stage.transform.pivotMode.replace('_', ' ')}). Project vertices horizontally from previous stage and vertically between FV & TV.`;
      }

      steps.push({
        index: idx++,
        id: `stage-${stage.id}`,
        phase,
        title: stage.title,
        instruction,
        formulaNote: isSimple
          ? 'True shape appears in the view perpendicular to the axis'
          : 'Heights above HP transfer along horizontal loci in FV; distances in front of VP transfer in TV',
        linked3DStageIndex: sIdx,
        linked3DAction: 'none',
      });
    });

    results.push({
      label: 'Projection Stages',
      value: `${stepper.stages.length} stages active`,
      passed: true,
    });
  } else {
    const [px, py, pz] = primary.transform.position;
    const [rx, ry, rz] = primary.transform.rotationDeg;

    steps.push({
      index: idx++,
      id: 'setup-xy',
      phase: 'Setup',
      title: 'Draw Reference Line X–Y & Locate Solid',
      instruction: `Draw horizontal reference line X–Y for First-Angle Projection (VP above X–Y, HP below X–Y). Position ${primary.label} (${dimSummary}) at ${py.toFixed(0)} mm above HP and ${pz.toFixed(0)} mm in front of VP (X = ${px.toFixed(0)} mm).`,
      formulaNote: 'First-Angle: Front View (a\', b\'...) above X–Y; Top View (a, b...) below X–Y',
      linked3DAction: 'none',
    });

    steps.push({
      index: idx++,
      id: 'ortho-views',
      phase: 'Orthographic Views',
      title: 'Project Front View & Top View',
      instruction: `With solid orientation [${rx.toFixed(1)}°, ${ry.toFixed(1)}°, ${rz.toFixed(1)}°], draw visible outer edges in dark continuous lines and hidden edges in dashed lines, keeping vertical projectors aligned.`,
      linked3DAction: isometric.visible ? 'open_isometric' : 'none',
    });
  }

  // 2. Section Plane & True Shape step
  if (sectionPlane.enabled) {
    const traceLabel =
      sectionPlane.axis === 'horizontal'
        ? `Horizontal cutting plane at y = ${sectionPlane.positionMm.toFixed(1)} mm above HP (VT parallel to X–Y)`
        : sectionPlane.axis === 'vertical_vp'
          ? `Vertical cutting plane at z = ${sectionPlane.positionMm.toFixed(1)} mm in front of VP (HT parallel to X–Y)`
          : sectionPlane.axis === 'inclined_vp'
            ? `Auxiliary vertical plane (AVP) perpendicular to HP, inclined ${sectionPlane.tiltDeg.toFixed(1)}° to VP (HT at z = ${sectionPlane.positionMm.toFixed(1)} mm)`
            : `Auxiliary inclined plane (AIP) at y = ${sectionPlane.positionMm.toFixed(1)} mm, tilted ${sectionPlane.tiltDeg.toFixed(1)}° to HP`;

    steps.push({
      index: idx++,
      id: 'section-plane',
      phase: 'Section & True Shape',
      title: 'Draw Cutting Plane Trace & Project True Shape',
      instruction: `Mark ${traceLabel}. Hatch the cut surface at 45° in the projected view, then draw auxiliary reference line X₁–Y₁ parallel to the cutting plane trace and project perpendiculars to obtain the True Shape of Section.`,
      formulaNote:
        sectionPlane.axis === 'inclined'
          ? `True Shape width = Top View depth; length along X₁–Y₁ = cut length / cos(${sectionPlane.tiltDeg.toFixed(0)}°)`
          : sectionPlane.axis === 'inclined_vp'
            ? `True Shape height = Front View height; width along X₁–Y₁ = cut length / cos(${sectionPlane.tiltDeg.toFixed(0)}°)`
            : 'Cutting plane parallel to HP/VP yields True Shape directly in the opposite view',
      linked3DAction: 'open_true_shape',
    });

    results.push({
      label: 'Section Plane',
      value:
        sectionPlane.axis === 'inclined'
          ? `AIP @ ${sectionPlane.tiltDeg.toFixed(1)}°, y=${sectionPlane.positionMm.toFixed(0)} mm`
          : sectionPlane.axis === 'inclined_vp'
            ? `AVP @ ${sectionPlane.tiltDeg.toFixed(1)}°, z=${sectionPlane.positionMm.toFixed(0)} mm`
            : `${sectionPlane.axis === 'horizontal' ? 'HP-parallel' : 'VP-parallel'} @ ${sectionPlane.positionMm.toFixed(0)} mm`,
      passed: true,
    });
  }

  // 3. Surface Development step (applicable to prisms, pyramids, cones, frustums, cylinders, cubes)
  if (primary.kind !== 'sphere') {
    const isRadial =
      primary.kind === 'cone' ||
      primary.kind === 'cone_frustum' ||
      primary.kind === 'pyramid' ||
      primary.kind === 'pyramid_frustum';
    const h = primary.params.height ?? 65;
    const r =
      primary.kind === 'cone' ||
      primary.kind === 'cone_frustum' ||
      primary.kind === 'cylinder'
        ? primary.params.baseRadius ?? 28
        : ((primary.params.baseEdge ?? 30) / (2 * Math.sin(Math.PI / (primary.params.sides ?? 4))));
    const slantL = isRadial ? Math.hypot(r, h) : h;
    const sectorDeg =
      primary.kind === 'cone' || primary.kind === 'cone_frustum'
        ? (360 * r) / Math.max(1e-3, slantL)
        : null;

    steps.push({
      index: idx++,
      id: 'surface-dev',
      phase: 'Surface Development',
      title: isRadial
        ? 'Unfold Lateral Surface (Radial-Line Method)'
        : 'Unfold Lateral Surface (Parallel-Line Method)',
      instruction: isRadial
        ? `Using true slant length L = ${slantL.toFixed(1)} mm${
            sectorDeg !== null ? ` and sector angle θ = 360° × (r/L) = ${sectorDeg.toFixed(1)}°` : ''
          }, swing an arc of radius L and step off the true base edges along the arc.`
        : `Draw stretch-out base line equal to perimeter of ${primary.label}, erect perpendicular generators of true height ${h.toFixed(1)} mm, and transfer any section cut heights horizontally from Front View.`,
      formulaNote:
        sectorDeg !== null
          ? `θ = (r / L) × 360° = (${r.toFixed(1)} / ${slantL.toFixed(1)}) × 360° = ${sectorDeg.toFixed(1)}°`
          : `True Slant / Generator Length L = ${slantL.toFixed(1)} mm`,
      linked3DAction: 'open_development',
    });

    results.push({
      label: 'Development Method',
      value: isRadial
        ? `Radial-Line (L = ${slantL.toFixed(1)} mm${sectorDeg !== null ? `, θ = ${sectorDeg.toFixed(1)}°` : ''})`
        : `Parallel-Line (H = ${h.toFixed(1)} mm)`,
      passed: true,
    });
  }

  // 4. Visual-Ray Perspective step
  const [sx, sy, sz] = viewer.position;
  steps.push({
    index: idx++,
    id: 'perspective-rays',
    phase: 'Visual-Ray Perspective',
    title: 'Cast Visual Rays from Station Point (SP)',
    instruction: `Locate Station Point SP at (${sx.toFixed(0)}, ${sy.toFixed(0)}, ${sz.toFixed(0)}) mm relative to Picture Plane (PP) and Ground Plane (GP). Cast visual rays from SP to each solid vertex; mark where rays pierce PP in Top & Side views to construct the perspective projection.`,
    formulaNote: `Viewer Mode: ${viewer.mode === 'cone_fov' ? `Cone FOV (${viewer.fovDeg}°)` : 'Omnidirectional'}`,
    linked3DAction: 'none',
  });

  results.unshift({
    label: 'Active Solid',
    value: `${primary.label} (${dimSummary})`,
    passed: true,
  });

  return {
    title: aiMeta?.problemSummary ? aiMeta.problemSummary : `${primary.label} — 3D Projection`,
    subtitle: `${solids.filter((s) => s.visible).length} visible solid(s) • First-Angle Orthographic & Sight`,
    steps,
    results,
  };
}
