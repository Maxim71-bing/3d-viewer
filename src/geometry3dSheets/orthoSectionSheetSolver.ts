import { clampSolidToFirstQuadrant } from '../geometry/quadrantClamp';
import { PrimitivesBuilder2D } from '../geometry2d/primitivesBuilder';
import {
  computeMultiStageLayout,
  type ComputedStageColumn,
  type StageVertexMap,
} from '../projection/multiStageLayout';
import type { SolvedConstruction2D } from '../types/construction2d';
import type {
  ProjectionStage,
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
  StepperState,
} from '../types/scene';
import { DimensionTrackManager } from './shared/dimensionPlacer';
import { extractSheetGeometry } from './shared/sheetGeometryExtract';
import {
  groupAndPlaceVertexLabels,
  type ProjectedVertexInput,
} from './shared/vertexGrouping';

function resolveEffectiveStepper(
  solids: SolidEntity[],
  stepper: StepperState,
  sectionPlane: SectionPlaneState
): StepperState {
  if (stepper.enabled && stepper.stages.length > 1) {
    return stepper;
  }

  const primary = solids.find((s) => s.visible);
  if (!primary) return stepper;

  const [rx, ry, rz] = primary.transform.rotationDeg;
  const hasHPTilt = Math.abs(rx) > 0.5 || Math.abs(rz) > 0.5;
  const hasVPRot = Math.abs(ry) > 0.5;
  if (!hasHPTilt && !hasVPRot) return stepper;

  const unsectioned: SectionPlaneState = { ...sectionPlane, enabled: false };
  const stages: ProjectionStage[] = [];

  // Stage 1: Simple Position (upright on HP)
  const s1Solid = clampSolidToFirstQuadrant(
    {
      ...primary,
      transform: { ...primary.transform, rotationDeg: [0, 0, 0] },
    },
    { minHP: 0, minVP: 15, snapToHP: true }
  );
  stages.push({
    id: 'auto-stage-1',
    index: 1,
    title: 'Stage 1: Simple Position',
    caption: 'Resting on HP with axis perpendicular to HP',
    solidId: primary.id,
    transform: s1Solid.transform,
    solidsSnapshot: [s1Solid],
    sectionPlane: unsectioned,
  });

  // Stage 2: Inclined to HP
  if (hasHPTilt) {
    const s2Solid = clampSolidToFirstQuadrant(
      {
        ...primary,
        transform: { ...primary.transform, rotationDeg: [rx, 0, rz] },
      },
      { minHP: 0, minVP: 15, snapToHP: true }
    );
    const axisHpDeg = Math.abs(90 - Math.abs(rz));
    stages.push({
      id: 'auto-stage-2',
      index: stages.length + 1,
      title: 'Stage 2: Inclined to HP',
      caption: `Axis inclined at ${axisHpDeg.toFixed(0)}° to HP`,
      solidId: primary.id,
      transform: s2Solid.transform,
      solidsSnapshot: [s2Solid],
      sectionPlane: hasVPRot ? unsectioned : sectionPlane,
    });
  }

  // Stage 3: Rotated to VP
  if (hasVPRot) {
    stages.push({
      id: 'auto-stage-3',
      index: stages.length + 1,
      title: 'Stage 3: Inclined to VP',
      caption: `Top view rotated ${Math.abs(ry).toFixed(1)}° to VP`,
      solidId: primary.id,
      transform: primary.transform,
      solidsSnapshot: [primary],
      sectionPlane,
    });
  }

  return {
    enabled: true,
    stages,
    activeStageIndex: stages.length - 1,
    showAllStagesIn2D: true,
    animateTransition: true,
  };
}

function getStageSolids(
  baseSolids: SolidEntity[],
  stage: ProjectionStage | undefined
): SolidEntity[] {
  if (!stage) return baseSolids;
  if (stage.solidsSnapshot && stage.solidsSnapshot.length > 0) {
    return stage.solidsSnapshot;
  }
  return baseSolids.map((s) =>
    s.id === stage.solidId
      ? {
          ...s,
          transform: {
            position: [...stage.transform.position] as [number, number, number],
            rotationDeg: [...stage.transform.rotationDeg] as [number, number, number],
            pivotMode: stage.transform.pivotMode,
          },
        }
      : s
  );
}

function emitColumnLabels(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  col: ComputedStageColumn,
  view: 'tv' | 'fv',
  stageIdx: number
) {
  const suffix = stageIdx === 0 ? '' : `${stageIdx}`;
  const inputs: ProjectedVertexInput[] = col.vertices.map((v) => ({
    id: `${v.id}-${view}-st${stageIdx}`,
    rawLabel: view === 'fv' ? `${v.label}${suffix}'` : `${v.label}${suffix}`,
    x2d: v.x,
    y2d: view === 'fv' ? v.yFront : -v.yTop,
    // Front view observer looks from +Z toward -Z -> larger yTop (Z) is closer
    // Top view observer looks from +Y toward -Y -> larger yFront (Y) is closer
    depthToViewer: view === 'fv' ? -v.yTop : -v.yFront,
  }));

  for (const lbl of groupAndPlaceVertexLabels(inputs, { outwardOffsetMm: 3.6 })) {
    b.point(stepIndex, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
  }
}

function emitHorizontalLoci(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  prevCol: ComputedStageColumn,
  currCol: ComputedStageColumn,
  view: 'tv' | 'fv'
) {
  const prevById = new Map<string, StageVertexMap>();
  for (const v of prevCol.vertices) prevById.set(v.id, v);

  const drawnY: number[] = [];
  for (const vCurr of currCol.vertices) {
    const vPrev = prevById.get(vCurr.id);
    if (!vPrev) continue;
    const yPrev = view === 'fv' ? vPrev.yFront : -vPrev.yTop;
    const yCurr = view === 'fv' ? vCurr.yFront : -vCurr.yTop;
    if (Math.abs(yPrev - yCurr) > 1.5) continue;
    if (drawnY.some((y) => Math.abs(y - yCurr) < 0.8)) continue;
    drawnY.push(yCurr);
    b.line(stepIndex, 'locus', vPrev.x, yPrev, vCurr.x, yCurr);
  }
}

function emitVerticalProjectors(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  col: ComputedStageColumn
) {
  const seenX: number[] = [];
  for (const v of col.vertices) {
    if (seenX.some((x) => Math.abs(x - v.x) < 0.9)) continue;
    seenX.push(v.x);
    b.line(stepIndex, 'projector', v.x, v.yFront, v.x, -v.yTop);
  }
}

export function solveOrthoSectionSheet2D(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  stepper: StepperState,
  sheet3D: Sheet3DSettings
): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const dims = new DimensionTrackManager(b, { baseOffsetMm: 10, tierStepMm: 9 });
  const showDims = sheet3D.showDimensions;
  const showBadges = sheet3D.showStepBadges;
  const showConst = sheet3D.showConstructionLines;

  const activeSolids = solids.filter((s) => s.visible);
  if (activeSolids.length === 0) {
    b.addWarning('No visible solids in scene.');
    return b.build('Orthographic & Section Sheet', 'No visible solids');
  }

  const effectiveStepper = resolveEffectiveStepper(solids, stepper, sectionPlane);
  const isMultiStage =
    effectiveStepper.enabled && effectiveStepper.stages.length > 1;

  // Ensure precursor stages remain unsectioned while the final stage gets sectionPlane
  const normalizedStepper: StepperState = isMultiStage
    ? {
        ...effectiveStepper,
        stages: effectiveStepper.stages.map((st, idx) => ({
          ...st,
          sectionPlane:
            idx < effectiveStepper.stages.length - 1
              ? { ...sectionPlane, enabled: false }
              : st.sectionPlane ?? sectionPlane,
        })),
      }
    : effectiveStepper;

  const stageColumns = isMultiStage
    ? computeMultiStageLayout(solids, sectionPlane, normalizedStepper).columns
    : null;

  // Always extract section/bounds from the FINAL stage so stepping back to Stage 1 never shifts True Shape
  const finalStageDef = isMultiStage
    ? normalizedStepper.stages[normalizedStepper.stages.length - 1]
    : undefined;
  const finalStageSolids = getStageSolids(solids, finalStageDef).filter((s) => s.visible);

  const mainExtract = extractSheetGeometry(
    finalStageSolids.length > 0 ? finalStageSolids : activeSolids,
    sectionPlane
  );
  const { bounds3D, dualHLR, worldVertices, trueShape2D, cutLoops3D, solidSummaries } =
    mainExtract;
  const primary = solidSummaries[0];

  const xyMinX = stageColumns
    ? Math.min(...stageColumns.map((c) => c.minX)) - 24
    : bounds3D.minX - 24;
  const xyMaxX = stageColumns
    ? Math.max(...stageColumns.map((c) => c.maxX)) + (sectionPlane.enabled ? 88 : 28)
    : bounds3D.maxX + (sectionPlane.enabled ? 90 : 28);

  // =========================================================================
  // MULTI-STAGE TEXTBOOK STEP SEQUENCE (2 ordered steps per stage)
  // =========================================================================
  if (stageColumns && stageColumns.length > 1) {
    for (let idx = 0; idx < stageColumns.length; idx++) {
      const col = stageColumns[idx];
      const stDef = normalizedStepper.stages[idx];
      const prevCol = idx > 0 ? stageColumns[idx - 1] : null;
      const prevDef = idx > 0 ? normalizedStepper.stages[idx - 1] : null;

      const colFvMaxY = Number.isFinite(col.hlr.front.bounds.maxY)
        ? col.hlr.front.bounds.maxY
        : bounds3D.maxY;
      const colTvMinZ = Number.isFinite(col.hlr.top.bounds.minY)
        ? col.hlr.top.bounds.minY
        : bounds3D.minZ;
      const colTvMaxZ = Number.isFinite(col.hlr.top.bounds.maxY)
        ? col.hlr.top.bounds.maxY
        : bounds3D.maxZ;
      const colMidX = (col.minX + col.maxX) * 0.5;

      const emitFront = (stepIdx: number) => {
        for (const seg of col.hlr.front.segments) {
          b.line(
            stepIdx,
            seg.hidden ? 'hidden_outline' : 'final_outline',
            col.offsetX + seg.x1,
            seg.y1,
            col.offsetX + seg.x2,
            seg.y2
          );
        }
        emitColumnLabels(b, stepIdx, col, 'fv', idx);
      };

      const emitTop = (stepIdx: number) => {
        for (const seg of col.hlr.top.segments) {
          b.line(
            stepIdx,
            seg.hidden ? 'hidden_outline' : 'final_outline',
            col.offsetX + seg.x1,
            -seg.y1,
            col.offsetX + seg.x2,
            -seg.y2
          );
        }
        emitColumnLabels(b, stepIdx, col, 'tv', idx);
      };

      if (idx === 0) {
        // STAGE 1 — Step 1: x–y Reference Line & Upright Top View (True Base Shape)
        const sTv = b.addStep({
          phase: 'Stage 1 — Simple Position (TV)',
          title: 'Draw Reference Line x–y & Initial Top View',
          instruction: `Draw reference line x–y (VP above, HP below). Assume ${primary?.label ?? 'the solid'} rests upright on HP and draw its true base shape in the Top View below x–y.`,
          formulaNote: 'Stage 1 (Simple Position): True base shape appears in Top View',
          linked3DStageIndex: 0,
        });

        b.line(sTv, 'xy_line', xyMinX, 0, xyMaxX, 0);
        b.textLabel(sTv, xyMinX + 2, 3.5, 'VP', { anchor: 'start', weight: 'bold' });
        b.textLabel(sTv, xyMinX + 2, -4.0, 'HP', { anchor: 'start', weight: 'bold' });
        b.textLabel(sTv, xyMinX - 2, 0, 'x', { anchor: 'end', weight: 'bold' });
        b.textLabel(sTv, xyMaxX + 2, 0, 'y', { anchor: 'start', weight: 'bold' });

        emitTop(sTv);
        b.textLabel(sTv, colMidX, -colTvMaxZ - 14, 'Stage 1', {
          size: 3.1,
          color: '#4f46e5',
          weight: 'bold',
        });
        if (showDims) {
          dims.placeHorizontal(
            sTv,
            col.minX,
            col.maxX,
            -colTvMaxZ,
            'bottom',
            `${(col.maxX - col.minX).toFixed(0)}`
          );
        }
        if (showBadges) {
          b.stepBadge(sTv, col.minX - 10, -(colTvMinZ + colTvMaxZ) * 0.5, `${sTv}`, 'emerald');
        }

        // STAGE 1 — Step 2: Vertical Projectors & Upright Front View
        const sFv = b.addStep({
          phase: 'Stage 1 — Simple Position (FV)',
          title: 'Project Vertically to Draw Initial Front View',
          instruction: `Project vertical construction lines upward from every corner of the Stage 1 Top View across x–y to construct the upright Front View of height ${colFvMaxY.toFixed(0)} mm.`,
          formulaNote: `Stage 1 Axis Height = ${colFvMaxY.toFixed(0)} mm (⊥ HP)`,
          linked3DStageIndex: 0,
        });

        if (showConst) {
          emitVerticalProjectors(b, sFv, col);
        }
        emitFront(sFv);
        if (showDims) {
          dims.placeVertical(sFv, 0, colFvMaxY, col.minX, 'left', `${colFvMaxY.toFixed(0)}`);
        }
        if (showBadges) {
          b.stepBadge(sFv, col.minX - 10, colFvMaxY * 0.5, `${sFv}`, 'emerald');
        }
      } else {
        // Determine whether this stage rotates in VP (TV first) or tilts to HP (FV first)
        const dRy = prevDef
          ? Math.abs(stDef.transform.rotationDeg[1] - prevDef.transform.rotationDeg[1])
          : 0;
        const isVpRotationStage = dRy > 0.5;

        if (!isVpRotationStage) {
          // HP INCLINATION STAGE: Redraw Tilted Front View FIRST, then project down to Top View
          const tiltZ = Math.abs(stDef.transform.rotationDeg[2]);
          const axisToHp = Math.abs(90 - tiltZ);

          const sTiltedFv = b.addStep({
            phase: `Stage ${idx + 1} — Tilted Front View`,
            title: `Redraw Front View Inclined (${axisToHp.toFixed(0)}° Axis to HP)`,
            instruction: `Reproduce the Stage ${idx} Front View tilted by ${tiltZ.toFixed(0)}° from vertical on the resting base ${stDef.transform.pivotMode.replace('_', ' ')} on x–y so the axis makes ${axisToHp.toFixed(0)}° with HP.`,
            formulaNote: `Base tilt = ${tiltZ.toFixed(0)}° to HP • Axis inclination θ = ${axisToHp.toFixed(0)}° to HP`,
            linked3DStageIndex: idx,
          });

          emitFront(sTiltedFv);
          b.textLabel(sTiltedFv, colMidX, colFvMaxY + 8, `Stage ${idx + 1}`, {
            size: 3.1,
            color: '#4f46e5',
            weight: 'bold',
          });
          if (showBadges) {
            b.stepBadge(sTiltedFv, col.maxX + 8, colFvMaxY * 0.65, `${sTiltedFv}`, 'emerald');
          }

          const sProjTv = b.addStep({
            phase: `Stage ${idx + 1} — Projected Top View`,
            title: `Project Down from Stage ${idx + 1} FV & Across from Stage ${idx} TV`,
            instruction: `Drop vertical projectors downward from all corners of the tilted Front View and draw horizontal locus lines from matching corners of the Stage ${idx} Top View. Join intersections to complete the Stage ${idx + 1} Top View.`,
            formulaNote: `Projected Top View Span = ${(col.maxX - col.minX).toFixed(1)} mm`,
            linked3DStageIndex: idx,
          });

          if (showConst) {
            emitVerticalProjectors(b, sProjTv, col);
            if (prevCol) emitHorizontalLoci(b, sProjTv, prevCol, col, 'tv');
          }
          emitTop(sProjTv);
          if (showDims) {
            dims.placeHorizontal(
              sProjTv,
              col.minX,
              col.maxX,
              -colTvMaxZ,
              'bottom',
              `${(col.maxX - col.minX).toFixed(0)}`
            );
          }
          if (showBadges) {
            b.stepBadge(sProjTv, col.maxX + 8, -(colTvMinZ + colTvMaxZ) * 0.5, `${sProjTv}`, 'emerald');
          }
        } else {
          // VP ROTATION STAGE: Redraw Rotated Top View FIRST, then project up to Final Front View
          const rotY = Math.abs(stDef.transform.rotationDeg[1]);

          const sRotTv = b.addStep({
            phase: `Stage ${idx + 1} — Rotated Top View`,
            title: `Redraw Top View Rotated ${rotY.toFixed(1)}° to VP`,
            instruction: `Copy the Stage ${idx} Top View rotated by ${rotY.toFixed(1)}° relative to x–y to satisfy the VP inclination condition.`,
            formulaNote: `Top view rotation β = ${rotY.toFixed(1)}° to VP`,
            linked3DStageIndex: idx,
          });

          emitTop(sRotTv);
          b.textLabel(sRotTv, colMidX, -colTvMaxZ - 14, `Stage ${idx + 1}`, {
            size: 3.1,
            color: '#4f46e5',
            weight: 'bold',
          });
          if (showBadges) {
            b.stepBadge(sRotTv, col.maxX + 8, -(colTvMinZ + colTvMaxZ) * 0.5, `${sRotTv}`, 'emerald');
          }

          const sFinalFv = b.addStep({
            phase: `Stage ${idx + 1} — Final Front View`,
            title: `Project Up from Stage ${idx + 1} TV & Across from Stage ${idx} FV`,
            instruction: `Draw vertical projectors upward from every corner of the rotated Top View and horizontal locus projectors across from matching corners of the Stage ${idx} Front View. Join visible and hidden edges.`,
            formulaNote: 'Heights above HP stay constant between Stage 2 FV and Final FV',
            linked3DStageIndex: idx,
          });

          if (showConst) {
            emitVerticalProjectors(b, sFinalFv, col);
            if (prevCol) emitHorizontalLoci(b, sFinalFv, prevCol, col, 'fv');
          }
          emitFront(sFinalFv);
          if (showBadges) {
            b.stepBadge(sFinalFv, col.maxX + 8, colFvMaxY * 0.65, `${sFinalFv}`, 'emerald');
          }
        }
      }
    }
  } else {
    // =========================================================================
    // SINGLE-STAGE UPRIGHT SOLID (e.g. Fig. 15.43 upright cone/prism on HP)
    // =========================================================================
    const s1 = b.addStep({
      phase: 'Top View & x–y',
      title: 'Draw Reference Line x–y and Top View',
      instruction:
        'Draw the horizontal reference line x–y (VP above, HP below) and construct the Top View below x–y.',
      formulaNote: 'First-Angle Projection: TV(x, -z) below x–y',
    });

    b.line(s1, 'xy_line', xyMinX, 0, xyMaxX, 0);
    b.textLabel(s1, xyMinX + 2, 3.5, 'VP', { anchor: 'start', weight: 'bold' });
    b.textLabel(s1, xyMinX + 2, -4.0, 'HP', { anchor: 'start', weight: 'bold' });
    b.textLabel(s1, xyMinX - 2, 0, 'x', { anchor: 'end', weight: 'bold' });
    b.textLabel(s1, xyMaxX + 2, 0, 'y', { anchor: 'start', weight: 'bold' });
    if (showBadges) {
      b.stepBadge(s1, xyMinX + 12, -bounds3D.minZ - 10, '1', 'emerald');
    }

    for (const seg of dualHLR.top.segments) {
      b.line(
        s1,
        seg.hidden ? 'hidden_outline' : 'final_outline',
        seg.x1,
        -seg.y1,
        seg.x2,
        -seg.y2
      );
    }

    const tvVerts: ProjectedVertexInput[] = worldVertices.map((fv) => ({
      id: `${fv.id}-tv`,
      rawLabel: fv.baseLabel,
      x2d: fv.worldPos.x,
      y2d: -fv.worldPos.z,
      depthToViewer: -fv.worldPos.y,
    }));
    for (const lbl of groupAndPlaceVertexLabels(tvVerts)) {
      b.point(s1, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }

    if (showDims) {
      dims.placeHorizontal(
        s1,
        bounds3D.minX,
        bounds3D.maxX,
        -bounds3D.maxZ,
        'bottom',
        primary?.isCurved
          ? `Ø${(bounds3D.maxX - bounds3D.minX).toFixed(0)}`
          : `${(bounds3D.maxX - bounds3D.minX).toFixed(0)}`
      );
    }

    const s2 = b.addStep({
      phase: 'Front View',
      title: 'Project Vertically to Draw Front View',
      instruction:
        'Project vertical construction lines upward from the Top View across x–y to construct the Front View of height h.',
      formulaNote: 'FV(x, +y) above x–y',
    });

    if (showBadges) {
      b.stepBadge(s2, bounds3D.minX - 10, bounds3D.maxY + 6, '2', 'emerald');
    }

    for (const seg of dualHLR.front.segments) {
      b.line(
        s2,
        seg.hidden ? 'hidden_outline' : 'final_outline',
        seg.x1,
        seg.y1,
        seg.x2,
        seg.y2
      );
    }

    if (showConst) {
      const seenX: number[] = [];
      for (const fv of worldVertices) {
        if (seenX.some((x) => Math.abs(x - fv.worldPos.x) < 1.0)) continue;
        seenX.push(fv.worldPos.x);
        b.line(
          s2,
          'projector',
          fv.worldPos.x,
          -fv.worldPos.z,
          fv.worldPos.x,
          fv.worldPos.y
        );
      }
      if (primary) {
        b.line(
          s2,
          'locus',
          primary.baseCenterWorld[0],
          Math.max(0, primary.baseCenterWorld[1] - 3),
          primary.topCenterWorld[0],
          primary.topCenterWorld[1] + 4
        );
      }
    }

    const fvVerts: ProjectedVertexInput[] = worldVertices.map((fv) => ({
      id: `${fv.id}-fv`,
      rawLabel: `${fv.baseLabel}'`,
      x2d: fv.worldPos.x,
      y2d: fv.worldPos.y,
      depthToViewer: -fv.worldPos.z,
    }));
    for (const lbl of groupAndPlaceVertexLabels(fvVerts)) {
      b.point(s2, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }

    if (showDims) {
      dims.placeVertical(
        s2,
        bounds3D.minY,
        bounds3D.maxY,
        bounds3D.minX,
        'left',
        `${(bounds3D.maxY - bounds3D.minY).toFixed(0)}`
      );
    }
  }

  // =========================================================================
  // SECTION TRACE, CUTTING CIRCLES (r₁..r₄) & CONNECTED x₁–y₁ TRUE SHAPE
  // =========================================================================
  const finalStageCol = stageColumns ? stageColumns[stageColumns.length - 1] : null;
  const stageOffsetX = finalStageCol ? finalStageCol.offsetX : 0;

  if (sectionPlane.enabled && trueShape2D && cutLoops3D.length > 0) {
    const isAVP =
      sectionPlane.axis === 'inclined_vp' || sectionPlane.axis === 'vertical_vp';
    const isHoriz = sectionPlane.axis === 'horizontal';
    const finalStageIdx = stageColumns ? stageColumns.length - 1 : undefined;

    const sSec = b.addStep({
      phase: 'Section Trace & Sectional View',
      title: isAVP
        ? 'Draw HT Cutting Trace & Sectional Front View'
        : 'Draw VT Cutting Trace, Level Circles & Sectional Top View',
      instruction: isAVP
        ? `Mark the AVP cutting trace (HT) at ${trueShape2D.planeAngleDeg.toFixed(1)}° to VP in the Top View, project cut points vertically to Front View, and hatch the cut surface at 45°.`
        : `Mark the AIP cutting trace (VT) at ${trueShape2D.planeAngleDeg.toFixed(1)}° to HP in the Front View, project cut points (and level circles r₁..r₄ for curved solids) to Top View, and hatch at 45°.`,
      formulaNote: `Cut Angle = ${trueShape2D.planeAngleDeg.toFixed(1)}° • Area = ${trueShape2D.areaMm2.toFixed(1)} mm²`,
      linked3DStageIndex: finalStageIdx,
    });

    if (showBadges) {
      b.stepBadge(
        sSec,
        stageOffsetX + bounds3D.maxX + 10,
        isAVP ? -bounds3D.minZ : bounds3D.maxY * 0.6,
        `${sSec}`,
        'emerald'
      );
    }

    const cutLoop = cutLoops3D[0];
    if (!isAVP) {
      let minTx = Infinity;
      let maxTx = -Infinity;
      let minTy = Infinity;
      let maxTy = -Infinity;
      for (const [cx, cy] of cutLoop) {
        if (cx < minTx) minTx = cx;
        if (cx > maxTx) maxTx = cx;
        if (cy < minTy) minTy = cy;
        if (cy > maxTy) maxTy = cy;
      }

      const angRad = ((isHoriz ? 0 : sectionPlane.tiltDeg) * Math.PI) / 180;
      const tX = Math.cos(angRad);
      const tY = Math.sin(angRad);
      const midX = (minTx + maxTx) * 0.5 + stageOffsetX;
      const midY = (minTy + maxTy) * 0.5;
      const halfTrace = Math.max(
        25,
        Math.hypot(maxTx - minTx, maxTy - minTy) * 0.65 + 12
      );
      b.line(
        sSec,
        'section_trace',
        midX - tX * halfTrace,
        midY - tY * halfTrace,
        midX + tX * halfTrace,
        midY + tY * halfTrace
      );

      if (!isHoriz) {
        b.angleArc(
          sSec,
          'dimension',
          midX - tX * halfTrace * 0.7,
          midY - tY * halfTrace * 0.7,
          10,
          Math.min(0, angRad),
          Math.max(0, angRad),
          `${trueShape2D.planeAngleDeg.toFixed(0)}°`
        );
      }

      const tvCutLoops = cutLoops3D.map((lp) =>
        lp.map(([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number])
      );
      b.hatchRegion(sSec, tvCutLoops, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      if (showConst) {
        for (
          let k = 0;
          k < cutLoop.length;
          k += Math.max(1, Math.floor(cutLoop.length / 8))
        ) {
          const [cx, cy, cz] = cutLoop[k];
          b.line(sSec, 'projector', cx + stageOffsetX, cy, cx + stageOffsetX, -cz);
        }

        if (primary?.isCurved && !isHoriz) {
          const levelCount = 4;
          for (let lv = 1; lv <= levelCount; lv++) {
            const frac = lv / (levelCount + 1);
            const ly = minTy + (maxTy - minTy) * frac;
            const tH = Math.max(
              0,
              Math.min(
                1,
                (ly - primary.baseCenterWorld[1]) / Math.max(1, primary.height)
              )
            );
            const rLv =
              primary.baseRadius + (primary.topRadius - primary.baseRadius) * tH;
            if (rLv > 2) {
              const cx0 = primary.baseCenterWorld[0] + stageOffsetX;
              const cz0 = primary.baseCenterWorld[2];
              b.line(sSec, 'construction', cx0 - rLv, ly, cx0 + rLv, ly);
              b.textLabel(sSec, cx0 + rLv + 3, ly, `r${lv}`, {
                size: 2.8,
                color: '#0284c7',
              });
              b.circle(sSec, 'compass_arc', cx0, -cz0, rLv);
            }
          }
        }
      }
    } else {
      const tvPts = cutLoop.map(
        ([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number]
      );
      let minTx = Infinity;
      let maxTx = -Infinity;
      let minTy = Infinity;
      let maxTy = -Infinity;
      for (const [x, y] of tvPts) {
        if (x < minTx) minTx = x;
        if (x > maxTx) maxTx = x;
        if (y < minTy) minTy = y;
        if (y > maxTy) maxTy = y;
      }
      const dx = maxTx - minTx;
      const dy = maxTy - minTy;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const midX = (minTx + maxTx) * 0.5;
      const midY = (minTy + maxTy) * 0.5;
      const halfTrace = len * 0.65 + 12;
      b.line(
        sSec,
        'section_trace',
        midX - ux * halfTrace,
        midY - uy * halfTrace,
        midX + ux * halfTrace,
        midY + uy * halfTrace
      );

      const fvCutLoops = cutLoops3D.map((lp) =>
        lp.map(([cx, cy]) => [cx + stageOffsetX, cy] as [number, number])
      );
      b.hatchRegion(sSec, fvCutLoops, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });
    }

    const sTs = b.addStep({
      phase: 'True Shape of Section',
      title: 'Project Perpendiculars Across x₁–y₁ to Construct True Shape',
      instruction: isAVP
        ? 'Draw auxiliary reference line x₁–y₁ parallel to HT, project perpendiculars from Top View cut points, and transfer Front View heights to obtain the True Shape.'
        : 'Draw auxiliary reference line x₁–y₁ parallel to VT, project perpendiculars from Front View cut points, and transfer Top View distances from x–y to obtain the True Shape.',
      formulaNote: `True Shape Area = ${trueShape2D.areaMm2.toFixed(1)} mm²`,
      linked3DStageIndex: finalStageIdx,
      linked3DAction: 'open_true_shape',
    });

    if (!isAVP) {
      const angRad = ((isHoriz ? 0 : sectionPlane.tiltDeg) * Math.PI) / 180;
      let tX = Math.cos(angRad);
      let tY = Math.sin(angRad);
      let nX = -tY;
      let nY = tX;
      if (nX < 0) {
        nX = -nX;
        nY = -nY;
        tX = -tX;
        tY = -tY;
      }

      let minZCut = Infinity;
      let maxZCut = -Infinity;
      for (const [, , cz] of cutLoop) {
        if (cz < minZCut) minZCut = cz;
        if (cz > maxZCut) maxZCut = cz;
      }
      const depthSpan = Math.max(10, maxZCut - minZCut);

      let maxProjN = -Infinity;
      let minProjT = Infinity;
      let maxProjT = -Infinity;
      for (const [cx, cy] of cutLoop) {
        const px = cx + stageOffsetX;
        const pN = px * nX + cy * nY;
        const pT = px * tX + cy * tY;
        if (pN > maxProjN) maxProjN = pN;
        if (pT < minProjT) minProjT = pT;
        if (pT > maxProjT) maxProjT = pT;
      }
      const lineOffsetN = maxProjN + 24;

      b.line(
        sTs,
        'xy_line',
        tX * (minProjT - 12) + nX * lineOffsetN,
        tY * (minProjT - 12) + nY * lineOffsetN,
        tX * (maxProjT + 12) + nX * lineOffsetN,
        tY * (maxProjT + 12) + nY * lineOffsetN
      );
      b.textLabel(
        sTs,
        tX * (minProjT - 14) + nX * lineOffsetN,
        tY * (minProjT - 14) + nY * lineOffsetN,
        'x₁',
        { weight: 'bold' }
      );
      b.textLabel(
        sTs,
        tX * (maxProjT + 14) + nX * lineOffsetN,
        tY * (maxProjT + 14) + nY * lineOffsetN,
        'y₁',
        { weight: 'bold' }
      );

      const tsLoops2D: Array<Array<[number, number]>> = [];
      for (const lp of cutLoops3D) {
        const poly: Array<[number, number]> = [];
        const labelStep = lp.length <= 16 ? 1 : Math.max(1, Math.floor(lp.length / 8));
        let lblIdx = 0;
        for (let i = 0; i < lp.length; i++) {
          const [cx, cy, cz] = lp[i];
          const fx = cx + stageOffsetX;
          const fy = cy;
          const pT = fx * tX + fy * tY;
          const qx = tX * pT + nX * lineOffsetN;
          const qy = tY * pT + nY * lineOffsetN;
          const di = cz - minZCut + 8;
          const txPt = qx + nX * di;
          const tyPt = qy + nY * di;
          poly.push([txPt, tyPt]);

          if (i % labelStep === 0) {
            lblIdx += 1;
            if (showConst) {
              b.line(sTs, 'projector', fx, fy, txPt, tyPt);
            }
            b.point(sTs, 'final_outline', txPt, tyPt, `${lblIdx}₁`, nX * 3.0, nY * 3.0);
          }
        }
        tsLoops2D.push(poly);
        b.polyline(sTs, 'final_outline', poly, { closed: true });
      }
      b.hatchRegion(sTs, tsLoops2D, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      const firstPoly = tsLoops2D[0];
      if (firstPoly && firstPoly.length > 0) {
        const topPt = firstPoly.reduce((best, p) => (p[1] > best[1] ? p : best), firstPoly[0]);
        b.calloutLeader(
          sTs,
          topPt[0],
          topPt[1],
          topPt[0] + 10,
          topPt[1] + 10,
          topPt[0] + 22,
          'True section',
          'crimson'
        );
        if (showBadges) {
          b.stepBadge(sTs, topPt[0] - 8, topPt[1] + depthSpan * 0.25 + 8, `${sTs}`, 'emerald');
        }
      }
    } else {
      const tvCutPts = cutLoop.map(
        ([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number]
      );
      let minTx = Infinity;
      let maxTx = -Infinity;
      let minTy = Infinity;
      let maxTy = -Infinity;
      for (const [x, y] of tvCutPts) {
        if (x < minTx) minTx = x;
        if (x > maxTx) maxTx = x;
        if (y < minTy) minTy = y;
        if (y > maxTy) maxTy = y;
      }
      const dxHT = maxTx - minTx;
      const dyHT = maxTy - minTy;
      const lenHT = Math.hypot(dxHT, dyHT) || 1;
      let tX = dxHT / lenHT;
      let tY = dyHT / lenHT;
      let nX = -tY;
      let nY = tX;
      if (nX < 0) {
        nX = -nX;
        nY = -nY;
        tX = -tX;
        tY = -tY;
      }

      let minYCut = Infinity;
      let maxYCut = -Infinity;
      for (const [, cy] of cutLoop) {
        if (cy < minYCut) minYCut = cy;
        if (cy > maxYCut) maxYCut = cy;
      }

      let maxProjN = -Infinity;
      let minProjT = Infinity;
      let maxProjT = -Infinity;
      for (const [tx, ty] of tvCutPts) {
        const pN = tx * nX + ty * nY;
        const pT = tx * tX + ty * tY;
        if (pN > maxProjN) maxProjN = pN;
        if (pT < minProjT) minProjT = pT;
        if (pT > maxProjT) maxProjT = pT;
      }
      const lineOffsetN = maxProjN + 24;

      b.line(
        sTs,
        'xy_line',
        tX * (minProjT - 12) + nX * lineOffsetN,
        tY * (minProjT - 12) + nY * lineOffsetN,
        tX * (maxProjT + 12) + nX * lineOffsetN,
        tY * (maxProjT + 12) + nY * lineOffsetN
      );
      b.textLabel(
        sTs,
        tX * (minProjT - 14) + nX * lineOffsetN,
        tY * (minProjT - 14) + nY * lineOffsetN,
        'x₁',
        { weight: 'bold' }
      );
      b.textLabel(
        sTs,
        tX * (maxProjT + 14) + nX * lineOffsetN,
        tY * (maxProjT + 14) + nY * lineOffsetN,
        'y₁',
        { weight: 'bold' }
      );

      const tsLoops2D: Array<Array<[number, number]>> = [];
      for (const lp of cutLoops3D) {
        const poly: Array<[number, number]> = [];
        const labelStep = lp.length <= 16 ? 1 : Math.max(1, Math.floor(lp.length / 8));
        let lblIdx = 0;
        for (let i = 0; i < lp.length; i++) {
          const [cx, cy, cz] = lp[i];
          const tvX = cx + stageOffsetX;
          const tvY = -cz;
          const pT = tvX * tX + tvY * tY;
          const qx = tX * pT + nX * lineOffsetN;
          const qy = tY * pT + nY * lineOffsetN;
          const hi = cy - minYCut + 8;
          const txPt = qx + nX * hi;
          const tyPt = qy + nY * hi;
          poly.push([txPt, tyPt]);

          if (i % labelStep === 0) {
            lblIdx += 1;
            if (showConst) {
              b.line(sTs, 'projector', tvX, tvY, txPt, tyPt);
            }
            b.point(sTs, 'final_outline', txPt, tyPt, `${lblIdx}₁`, nX * 3.0, nY * 3.0);
          }
        }
        tsLoops2D.push(poly);
        b.polyline(sTs, 'final_outline', poly, { closed: true });
      }
      b.hatchRegion(sTs, tsLoops2D, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      const firstPoly = tsLoops2D[0];
      if (firstPoly && firstPoly.length > 0) {
        const topPt = firstPoly.reduce((best, p) => (p[1] > best[1] ? p : best), firstPoly[0]);
        b.calloutLeader(
          sTs,
          topPt[0],
          topPt[1],
          topPt[0] + 10,
          topPt[1] + 8,
          topPt[0] + 22,
          'True section',
          'crimson'
        );
        if (showBadges) {
          b.stepBadge(
            sTs,
            topPt[0] - 8,
            topPt[1] + (maxYCut - minYCut) * 0.25 + 8,
            `${sTs}`,
            'emerald'
          );
        }
      }
    }

    b.addResult('Section Plane Angle', `${trueShape2D.planeAngleDeg.toFixed(1)}°`, true);
    b.addResult('True Section Area', `${trueShape2D.areaMm2.toFixed(1)} mm²`, true);
  }

  b.addResult(
    'Projection Method',
    stageColumns
      ? `Multi-Stage (${stageColumns.length} stages)`
      : 'First-Angle Orthographic (FV + TV)',
    true
  );

  return b.build(
    sectionPlane.enabled
      ? 'Orthographic & Section True Shape Sheet'
      : 'Orthographic Projection Sheet (FV + TV)',
    `${primary?.label ?? 'Solid'}${sectionPlane.enabled ? ` • Cut ${sectionPlane.tiltDeg}°` : ''}`
  );
}
