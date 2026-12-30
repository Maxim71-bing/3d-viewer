import { PrimitivesBuilder2D } from '../geometry2d/primitivesBuilder';
import { computeMultiStageLayout } from '../projection/multiStageLayout';
import type {
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
  StepperState,
} from '../types/scene';
import type { SolvedConstruction2D } from '../types/construction2d';
import { DimensionTrackManager } from './shared/dimensionPlacer';
import { extractSheetGeometry } from './shared/sheetGeometryExtract';
import {
  groupAndPlaceVertexLabels,
  type ProjectedVertexInput,
} from './shared/vertexGrouping';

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

  const isMultiStage = stepper.enabled && stepper.stages.length > 1;
  const activeSolids = solids.filter((s) => s.visible);
  if (activeSolids.length === 0) {
    b.addWarning('No visible solids in scene.');
    return b.build('Orthographic & Section Sheet', 'No visible solids');
  }

  // If Multi-Stage is active, extract each stage; otherwise extract single active scene
  const stageColumns = isMultiStage
    ? computeMultiStageLayout(solids, sectionPlane, stepper).columns
    : null;

  const mainExtract = extractSheetGeometry(activeSolids, sectionPlane);
  const { bounds3D, dualHLR, worldVertices, trueShape2D, cutLoops3D, solidSummaries } =
    mainExtract;
  const primary = solidSummaries[0];

  const xyMinX = stageColumns
    ? Math.min(...stageColumns.map((c) => c.offsetX + c.hlr.front.bounds.minX)) - 22
    : bounds3D.minX - 24;
  const xyMaxX = stageColumns
    ? Math.max(...stageColumns.map((c) => c.offsetX + c.hlr.front.bounds.maxX)) + 70
    : bounds3D.maxX + (sectionPlane.enabled ? 90 : 28);

  // =========================================================================
  // STEP 1: x-y Reference Line & Top View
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

  if (stageColumns) {
    for (let idx = 0; idx < stageColumns.length; idx++) {
      const col = stageColumns[idx];
      for (const seg of col.hlr.top.segments) {
        b.line(
          s1,
          seg.hidden ? 'hidden_outline' : 'final_outline',
          col.offsetX + seg.x1,
          -seg.y1,
          col.offsetX + seg.x2,
          -seg.y2
        );
      }
      b.textLabel(
        s1,
        col.offsetX + (col.hlr.top.bounds.minX + col.hlr.top.bounds.maxX) * 0.5,
        -col.hlr.top.bounds.maxY - 9,
        `Stage ${idx + 1}`,
        { size: 3.2, color: '#4f46e5', weight: 'bold' }
      );
    }
  } else {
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
  }

  // =========================================================================
  // STEP 2: Vertical Projectors & Front View
  // =========================================================================
  const s2 = b.addStep({
    phase: 'Front View',
    title: 'Project Vertically to Draw Front View',
    instruction:
      'Project vertical construction lines upward from the Top View across x–y to construct the Front View of height h.',
    formulaNote: 'FV(x, +y) above x–y',
  });

  if (showBadges && !stageColumns) {
    b.stepBadge(s2, bounds3D.minX - 10, bounds3D.maxY + 6, '2', 'emerald');
  }

  if (stageColumns) {
    for (let idx = 0; idx < stageColumns.length; idx++) {
      const col = stageColumns[idx];
      for (const seg of col.hlr.front.segments) {
        b.line(
          s2,
          seg.hidden ? 'hidden_outline' : 'final_outline',
          col.offsetX + seg.x1,
          seg.y1,
          col.offsetX + seg.x2,
          seg.y2
        );
      }
      if (showConst) {
        for (const fv of col.hlr.featureVertices) {
          b.line(
            s2,
            'projector',
            col.offsetX + fv.worldPos.x,
            -fv.worldPos.z,
            col.offsetX + fv.worldPos.x,
            fv.worldPos.y
          );
        }
        // Connect matching vertices horizontally to previous stage
        if (idx > 0) {
          const prev = stageColumns[idx - 1];
          for (
            let v = 0;
            v < Math.min(prev.hlr.featureVertices.length, col.hlr.featureVertices.length);
            v++
          ) {
            const pv = prev.hlr.featureVertices[v];
            const cv = col.hlr.featureVertices[v];
            b.line(
              s2,
              'locus',
              prev.offsetX + pv.worldPos.x,
              pv.worldPos.y,
              col.offsetX + cv.worldPos.x,
              cv.worldPos.y
            );
          }
        }
      }
    }
  } else {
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
      depthToViewer: fv.worldPos.z,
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
  // STEP 3 & 4: Section Trace, Cutting-Circle Method (r1..r4) & x1-y1 True Shape
  // =========================================================================
  const finalStageCol = stageColumns ? stageColumns[stageColumns.length - 1] : null;
  const stageOffsetX = finalStageCol ? finalStageCol.offsetX : 0;

  if (sectionPlane.enabled && trueShape2D && cutLoops3D.length > 0) {
    const isAVP =
      sectionPlane.axis === 'inclined_vp' || sectionPlane.axis === 'vertical_vp';
    const isHoriz = sectionPlane.axis === 'horizontal';
    const s3 = b.addStep({
      phase: 'Section Trace & Sectional View',
      title: isAVP
        ? 'Draw HT Cutting Trace & Sectional Front View'
        : 'Draw VT Cutting Trace, Level Circles & Sectional Top View',
      instruction: isAVP
        ? `Mark the AVP cutting trace (HT) at ${trueShape2D.planeAngleDeg.toFixed(1)}° to VP in the Top View, project cut points vertically to Front View, and hatch the cut surface at 45°.`
        : `Mark the AIP cutting trace (VT) at ${trueShape2D.planeAngleDeg.toFixed(1)}° to HP in the Front View, project cut points (and level circles r₁..r₄ for curved solids) to Top View, and hatch at 45°.`,
      formulaNote: `Cut Angle = ${trueShape2D.planeAngleDeg.toFixed(1)}° • Area = ${trueShape2D.areaMm2.toFixed(1)} mm²`,
    });

    if (showBadges) {
      b.stepBadge(
        s3,
        stageOffsetX + bounds3D.maxX + 10,
        isAVP ? -bounds3D.minZ : bounds3D.maxY * 0.6,
        '3',
        'emerald'
      );
    }

    // 2D trace points & sectional loops
    const cutLoop = cutLoops3D[0];
    if (!isAVP) {
      // AIP / Horizontal: Trace in Front View, Hatch in Top View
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
      // Compute trace direction from angle
      const angRad =
        ((isHoriz ? 0 : sectionPlane.tiltDeg) * Math.PI) / 180;
      const tX = Math.cos(angRad);
      const tY = Math.sin(angRad);
      const midX = (minTx + maxTx) * 0.5 + stageOffsetX;
      const midY = (minTy + maxTy) * 0.5;
      const halfTrace = Math.max(25, Math.hypot(maxTx - minTx, maxTy - minTy) * 0.65 + 12);
      b.line(
        s3,
        'section_trace',
        midX - tX * halfTrace,
        midY - tY * halfTrace,
        midX + tX * halfTrace,
        midY + tY * halfTrace
      );

      if (!isHoriz) {
        b.angleArc(
          s3,
          'dimension',
          midX - tX * halfTrace * 0.7,
          midY - tY * halfTrace * 0.7,
          10,
          Math.min(0, angRad),
          Math.max(0, angRad),
          `${trueShape2D.planeAngleDeg.toFixed(0)}°`
        );
      }

      // Sectional Top View hatch
      const tvCutLoops = cutLoops3D.map((lp) =>
        lp.map(([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number])
      );
      b.hatchRegion(s3, tvCutLoops, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      // Projectors from FV cut points down to TV + horizontal level circles r1..r4 for upright curved solids
      if (showConst) {
        for (let k = 0; k < cutLoop.length; k += Math.max(1, Math.floor(cutLoop.length / 8))) {
          const [cx, cy, cz] = cutLoop[k];
          b.line(s3, 'projector', cx + stageOffsetX, cy, cx + stageOffsetX, -cz);
        }

        if (primary?.isCurved && !isHoriz) {
          const levelCount = 4;
          for (let lv = 1; lv <= levelCount; lv++) {
            const frac = lv / (levelCount + 1);
            const ly = minTy + (maxTy - minTy) * frac;
            const tH = Math.max(0, Math.min(1, (ly - primary.baseCenterWorld[1]) / Math.max(1, primary.height)));
            const rLv = primary.baseRadius + (primary.topRadius - primary.baseRadius) * tH;
            if (rLv > 2) {
              const cx0 = primary.baseCenterWorld[0] + stageOffsetX;
              const cz0 = primary.baseCenterWorld[2];
              b.line(s3, 'construction', cx0 - rLv, ly, cx0 + rLv, ly);
              b.textLabel(s3, cx0 + rLv + 3, ly, `r${lv}`, { size: 2.8, color: '#0284c7' });
              b.circle(s3, 'compass_arc', cx0, -cz0, rLv);
            }
          }
        }
      }
    } else {
      // AVP: Trace in Top View, Hatch in Front View
      const tvPts = cutLoop.map(([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number]);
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
        s3,
        'section_trace',
        midX - ux * halfTrace,
        midY - uy * halfTrace,
        midX + ux * halfTrace,
        midY + uy * halfTrace
      );

      const fvCutLoops = cutLoops3D.map((lp) =>
        lp.map(([cx, cy]) => [cx + stageOffsetX, cy] as [number, number])
      );
      b.hatchRegion(s3, fvCutLoops, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });
    }

    // =========================================================================
    // STEP 4: Auxiliary Reference x1-y1 & Connected True Shape
    // =========================================================================
    const s4 = b.addStep({
      phase: 'True Shape of Section',
      title: 'Project Perpendiculars Across x₁–y₁ to Construct True Shape',
      instruction: isAVP
        ? 'Draw auxiliary reference line x₁–y₁ parallel to HT, project perpendiculars from Top View cut points, and transfer Front View heights to obtain the True Shape.'
        : 'Draw auxiliary reference line x₁–y₁ parallel to VT, project perpendiculars from Front View cut points, and transfer Top View distances from x–y to obtain the True Shape.',
      formulaNote: `True Shape Area = ${trueShape2D.areaMm2.toFixed(1)} mm²`,
    });

    if (!isAVP) {
      // AIP / Horizontal: project from FV (x, y) across x1-y1
      const angRad = ((isHoriz ? 0 : sectionPlane.tiltDeg) * Math.PI) / 180;
      let tX = Math.cos(angRad);
      let tY = Math.sin(angRad);
      // Outward normal pointing into upper-right sheet space (+X, +Y)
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

      // Anchor x1-y1 parallel to cut trace, shifted outward by clearance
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
      const clearance = 24;
      const lineOffsetN = maxProjN + clearance;

      b.line(
        s4,
        'xy_line',
        tX * (minProjT - 12) + nX * lineOffsetN,
        tY * (minProjT - 12) + nY * lineOffsetN,
        tX * (maxProjT + 12) + nX * lineOffsetN,
        tY * (maxProjT + 12) + nY * lineOffsetN
      );
      b.textLabel(
        s4,
        tX * (minProjT - 14) + nX * lineOffsetN,
        tY * (minProjT - 14) + nY * lineOffsetN,
        'x₁',
        { weight: 'bold' }
      );
      b.textLabel(
        s4,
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
              b.line(s4, 'projector', fx, fy, txPt, tyPt);
            }
            b.point(s4, 'final_outline', txPt, tyPt, `${lblIdx}₁`, nX * 3.0, nY * 3.0);
          }
        }
        tsLoops2D.push(poly);
        b.polyline(s4, 'final_outline', poly, { closed: true });
      }
      b.hatchRegion(s4, tsLoops2D, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      const firstPoly = tsLoops2D[0];
      if (firstPoly && firstPoly.length > 0) {
        const topPt = firstPoly.reduce((best, p) => (p[1] > best[1] ? p : best), firstPoly[0]);
        b.calloutLeader(
          s4,
          topPt[0],
          topPt[1],
          topPt[0] + 10,
          topPt[1] + 10,
          topPt[0] + 22,
          'True section',
          'crimson'
        );
        if (showBadges) {
          b.stepBadge(s4, topPt[0] - 8, topPt[1] + depthSpan * 0.25 + 8, '4', 'emerald');
        }
      }
    } else {
      // AVP: project from TV (x, -z) across x1-y1 parallel to HT trace
      const tvCutPts = cutLoop.map(([cx, , cz]) => [cx + stageOffsetX, -cz] as [number, number]);
      let minTx = Infinity, maxTx = -Infinity, minTy = Infinity, maxTy = -Infinity;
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
        s4,
        'xy_line',
        tX * (minProjT - 12) + nX * lineOffsetN,
        tY * (minProjT - 12) + nY * lineOffsetN,
        tX * (maxProjT + 12) + nX * lineOffsetN,
        tY * (maxProjT + 12) + nY * lineOffsetN
      );
      b.textLabel(
        s4,
        tX * (minProjT - 14) + nX * lineOffsetN,
        tY * (minProjT - 14) + nY * lineOffsetN,
        'x₁',
        { weight: 'bold' }
      );
      b.textLabel(
        s4,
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
              b.line(s4, 'projector', tvX, tvY, txPt, tyPt);
            }
            b.point(s4, 'final_outline', txPt, tyPt, `${lblIdx}₁`, nX * 3.0, nY * 3.0);
          }
        }
        tsLoops2D.push(poly);
        b.polyline(s4, 'final_outline', poly, { closed: true });
      }
      b.hatchRegion(s4, tsLoops2D, { spacingMm: 3.2, angleDeg: 45, stroke: '#dc2626' });

      const firstPoly = tsLoops2D[0];
      if (firstPoly && firstPoly.length > 0) {
        const topPt = firstPoly.reduce((best, p) => (p[1] > best[1] ? p : best), firstPoly[0]);
        b.calloutLeader(
          s4,
          topPt[0],
          topPt[1],
          topPt[0] + 10,
          topPt[1] + 8,
          topPt[0] + 22,
          'True section',
          'crimson'
        );
        if (showBadges) {
          b.stepBadge(s4, topPt[0] - 8, topPt[1] + (maxYCut - minYCut) * 0.25 + 8, '4', 'emerald');
        }
      }
    }

    b.addResult('Section Plane Angle', `${trueShape2D.planeAngleDeg.toFixed(1)}°`, true);
    b.addResult('True Section Area', `${trueShape2D.areaMm2.toFixed(1)} mm²`, true);
  }

  b.addResult(
    'Projection Method',
    stageColumns ? `Multi-Stage (${stageColumns.length} stages)` : 'First-Angle Orthographic (FV + TV)',
    true
  );

  return b.build(
    sectionPlane.enabled
      ? 'Orthographic & Section True Shape Sheet'
      : 'Orthographic Projection Sheet (FV + TV)',
    `${primary?.label ?? 'Solid'}${sectionPlane.enabled ? ` • Cut ${sectionPlane.tiltDeg}°` : ''}`
  );
}
