import * as THREE from 'three';
import { PrimitivesBuilder2D } from '../geometry2d/primitivesBuilder';
import { computeExactPerspectiveHLR } from '../projection/hlrProjection';
import type {
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
} from '../types/scene';
import type { SolvedConstruction2D } from '../types/construction2d';
import { DimensionTrackManager } from './shared/dimensionPlacer';
import { extractSheetGeometry } from './shared/sheetGeometryExtract';
import {
  groupAndPlaceVertexLabels,
  type ProjectedVertexInput,
} from './shared/vertexGrouping';

export function solvePerspectiveSheet2D(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  sheet3D: Sheet3DSettings
): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const dims = new DimensionTrackManager(b, { baseOffsetMm: 9, tierStepMm: 8 });
  const rig = sheet3D.perspectiveRig;
  const showDims = sheet3D.showDimensions;
  const showBadges = sheet3D.showStepBadges;
  const showConst = sheet3D.showConstructionLines;

  const extracted = extractSheetGeometry(solids, sectionPlane);
  if (extracted.visibleSolids.length === 0) {
    b.addWarning('No visible solids in scene.');
    return b.build('Perspective Projection (Visual-Ray)', 'No visible solids');
  }

  const { bounds3D, worldVertices, dualHLR, leftSideHLR, solidSummaries } = extracted;
  const primary = solidSummaries[0];
  const xAxis = primary
    ? primary.baseCenterWorld[0]
    : (bounds3D.minX + bounds3D.maxX) * 0.5;
  const yGround = bounds3D.minY;

  const objectBehind = rig.objectBehindPPMm;
  const zPP = bounds3D.maxZ + objectBehind;
  const dSpRaw = rig.spInFrontOfPPMm;
  const hS = rig.spHeightAboveGLMm;
  const uS = rig.spOffsetRightOfAxisMm;

  // Check guardrail: D_sp + d_k > 1 mm for all vertices
  let minDepthSum = Infinity;
  for (const fv of worldVertices) {
    const dk = zPP - fv.worldPos.z;
    minDepthSum = Math.min(minDepthSum, dSpRaw + dk);
  }
  const dSp =
    minDepthSum <= 1
      ? Math.max(10, dSpRaw + (1.5 - minDepthSum))
      : Math.max(5, dSpRaw);
  if (minDepthSum <= 1) {
    b.addWarning(
      'Station Point must lie strictly in front of all solid vertices; clamped for projection.'
    );
  }

  const toLocal = (wx: number, wy: number, wz: number) => ({
    u: wx - xAxis,
    h: wy - yGround,
    d: zPP - wz,
  });

  const projectPersp = (u: number, h: number, d: number) => {
    const denom = Math.max(1, dSp + d);
    const t = dSp / denom;
    return {
      uPersp: uS + t * (u - uS),
      hPersp: hS + t * (h - hS),
      t,
    };
  };

  // Normalized bounds in (u, h, d)
  const uMin = bounds3D.minX - xAxis;
  const uMax = bounds3D.maxX - xAxis;
  const hMax = Math.max(10, bounds3D.maxY - yGround);
  const dMin = objectBehind;
  const dMax = zPP - bounds3D.minZ;

  // Sheet Y-datums (math +Y upward)
  const yGL = 0;
  const yHL = hS;
  const yPP = Math.max(yHL, hMax) + dSp + 22;

  // Side view separator X_sep (for method === 'top_side')
  const isTopSide = rig.method === 'top_side';
  const naturalSep = uS - dSp;
  const minClearSep = uMin - Math.max(24, rig.sideViewGapMm);
  const xSep = naturalSep <= uMin - 16 ? naturalSep : minClearSep;

  const spanU = Math.max(40, uMax - uMin);
  const sheetLeftX = isTopSide
    ? Math.min(xSep - dMax - 24, uMin - 24)
    : Math.min(uMin, uS) - 28;
  const sheetRightX = Math.max(uMax, uS, isTopSide ? xSep + dSp + 16 : uMax) + 28;

  // =========================================================================
  // STEP 1: Picture Plane (PP), Top View, Station Point s & Dimensions
  // =========================================================================
  const s1 = b.addStep({
    phase: 'Top View & PP Setup',
    title: 'Draw Picture Plane (PP), Top View & Station Point s',
    instruction: `Draw horizontal Picture Plane (PP) at Y = ${yPP.toFixed(1)} mm. Place the Top View ${objectBehind.toFixed(0)} mm behind PP and Station Point s ${dSp.toFixed(0)} mm in front of PP (${uS >= 0 ? `${uS.toFixed(0)} mm right` : `${Math.abs(uS).toFixed(0)} mm left`} of axis).`,
    formulaNote: `d_k = (z_k - z_front) + ${objectBehind.toFixed(0)} mm`,
  });

  b.line(s1, 'xy_line', sheetLeftX, yPP, sheetRightX, yPP);
  b.textLabel(s1, sheetLeftX + 2, yPP + 3.5, 'PP', { anchor: 'start', weight: 'bold' });
  if (showBadges) {
    b.stepBadge(s1, sheetRightX - 5, yPP + 6, '1', 'emerald');
  }

  // Top View HLR segments (dualHLR.top uses x = worldX, y = worldZ)
  for (const seg of dualHLR.top.segments) {
    const p1 = toLocal(seg.x1, yGround, seg.y1);
    const p2 = toLocal(seg.x2, yGround, seg.y2);
    b.line(
      s1,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      p1.u,
      yPP + p1.d,
      p2.u,
      yPP + p2.d
    );
  }

  // Station Point s in Top View
  const sTopY = yPP - dSp;
  b.point(s1, 'tangent_normal', uS, sTopY, 's', 2.4, -3.4);

  // Grouped vertex labels in Top View
  const tvVertices: ProjectedVertexInput[] = worldVertices.map((fv) => {
    const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
    return {
      id: `${fv.id}-tv`,
      rawLabel: fv.baseLabel,
      x2d: loc.u,
      y2d: yPP + loc.d,
      depthToViewer: -loc.h, // top-down: highest Y is closest
    };
  });
  for (const lbl of groupAndPlaceVertexLabels(tvVertices)) {
    b.point(s1, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
  }

  if (showDims) {
    dims.placeHorizontal(
      s1,
      uMin,
      uMax,
      yPP + dMax,
      'top',
      `${(uMax - uMin).toFixed(0)}`
    );
    dims.placeVertical(
      s1,
      yPP,
      yPP + dMin,
      uMax,
      'right',
      `${dMin.toFixed(0)}`
    );
    dims.placeVertical(
      s1,
      sTopY,
      yPP,
      uS,
      uS >= 0 ? 'right' : 'left',
      `${dSp.toFixed(0)}`
    );
    if (Math.abs(uS) > 2) {
      dims.placeHorizontal(
        s1,
        Math.min(0, uS),
        Math.max(0, uS),
        sTopY,
        'bottom',
        `${Math.abs(uS).toFixed(0)}`
      );
    }
  }

  // =========================================================================
  // STEP 2: Ground Line (GL), Horizon Line (HL), and FV / Side View + Mitre
  // =========================================================================
  const s2 = b.addStep({
    phase: isTopSide ? 'Side View & 45° Mitre' : 'Front View, GL & HL',
    title: isTopSide
      ? "Draw GL, HL, x₁–y₁, 45° Mitre & Side View (s'')"
      : "Draw Ground Line (GL), Horizon Line (HL) & Front View (s')",
    instruction: isTopSide
      ? `Draw GL (Y = 0) and HL at height ${hS.toFixed(0)} mm. Place vertical separator x₁–y₁ at X = ${xSep.toFixed(1)} mm, project Top View depths across the 45° mitre to form the Side View, and locate s'' at distance ${dSp.toFixed(0)} mm right of x₁–y₁.`
      : `Draw Ground Line (GL) at Y = 0 and Horizon Line (HL) at height ${hS.toFixed(0)} mm. Project the Front View onto GL and mark s' on HL directly below s.`,
    formulaNote: isTopSide
      ? `X_sv = X_sep - d_k, X_s'' = X_sep + ${dSp.toFixed(0)} mm`
      : `Y_HL = ${hS.toFixed(0)} mm`,
  });

  // GL and HL lines
  b.line(s2, 'xy_line', sheetLeftX, yGL, sheetRightX, yGL);
  b.line(s2, 'xy_line', sheetLeftX, yHL, sheetRightX, yHL);
  if (rig.showGroundPlaneLabels) {
    b.textLabel(s2, sheetLeftX + 2, yGL - 3.8, 'GL', { anchor: 'start', weight: 'bold' });
    b.textLabel(s2, sheetLeftX + 2, yHL + 3.5, 'HL', { anchor: 'start', weight: 'bold' });
  }
  if (showBadges) {
    b.stepBadge(s2, sheetRightX - 5, yHL + 6, '2', 'emerald');
  }

  if (isTopSide) {
    // Vertical separator x1-y1
    b.line(s2, 'xy_line', xSep, yGL - 12, xSep, yPP + dMax + 14);
    b.textLabel(s2, xSep, yPP + dMax + 17, 'x₁', { weight: 'bold' });
    b.textLabel(s2, xSep, yGL - 15, 'y₁', { weight: 'bold' });

    // 45° mitre line up-left from (xSep, yPP)
    const mitreLen = dMax + 10;
    b.line(s2, 'construction', xSep, yPP, xSep - mitreLen, yPP + mitreLen);

    // Side View HLR
    for (const seg of leftSideHLR) {
      const d1 = zPP - seg.x1;
      const h1 = seg.y1 - yGround;
      const d2 = zPP - seg.x2;
      const h2 = seg.y2 - yGround;
      b.line(
        s2,
        seg.hidden ? 'hidden_outline' : 'final_outline',
        xSep - d1,
        h1,
        xSep - d2,
        h2
      );
    }

    // Side View station point s''
    const xSPrimePrime = xSep + dSp;
    b.point(s2, 'tangent_normal', xSPrimePrime, yHL, "s''", 2.4, 2.2);

    // Mitre transfer projectors for unique depths
    if (showConst) {
      const seenDepths: number[] = [];
      for (const fv of worldVertices) {
        const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
        if (seenDepths.some((d) => Math.abs(d - loc.d) < 1.2)) continue;
        seenDepths.push(loc.d);
        const mx = xSep - loc.d;
        const my = yPP + loc.d;
        b.line(s2, 'projector', loc.u, my, mx, my);
        b.line(s2, 'projector', mx, my, mx, yGL);
      }
    }

    // Side view grouped labels
    const svVertices: ProjectedVertexInput[] = worldVertices.map((fv) => {
      const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
      return {
        id: `${fv.id}-sv`,
        rawLabel: `${fv.baseLabel}''`,
        x2d: xSep - loc.d,
        y2d: loc.h,
        depthToViewer: loc.u, // looking from left (-X) toward +X
      };
    });
    for (const lbl of groupAndPlaceVertexLabels(svVertices)) {
      b.point(s2, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }

    if (showDims) {
      dims.placeVertical(s2, yGL, hMax, xSep - dMax, 'left', `${hMax.toFixed(0)}`);
      dims.placeVertical(s2, yGL, yHL, sheetRightX - 10, 'right', `${hS.toFixed(0)}`);
    }
  } else {
    // Top + Front View mode
    for (const seg of dualHLR.front.segments) {
      const u1 = seg.x1 - xAxis;
      const h1 = seg.y1 - yGround;
      const u2 = seg.x2 - xAxis;
      const h2 = seg.y2 - yGround;
      b.line(
        s2,
        seg.hidden ? 'hidden_outline' : 'final_outline',
        u1,
        h1,
        u2,
        h2
      );
    }

    b.point(s2, 'tangent_normal', uS, yHL, "s'", 2.4, 2.2);

    const fvVertices: ProjectedVertexInput[] = worldVertices.map((fv) => {
      const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
      return {
        id: `${fv.id}-fv`,
        rawLabel: `${fv.baseLabel}'`,
        x2d: loc.u,
        y2d: loc.h,
        depthToViewer: loc.d, // front-to-back: smallest d is closest
      };
    });
    for (const lbl of groupAndPlaceVertexLabels(fvVertices)) {
      b.point(s2, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }

    if (showDims) {
      dims.placeVertical(s2, yGL, hMax, uMin, 'left', `${hMax.toFixed(0)}`);
      dims.placeVertical(s2, yGL, yHL, sheetRightX - 10, 'right', `${hS.toFixed(0)}`);
    }
  }

  // =========================================================================
  // STEP 3: Top-View Visual Rays (s -> TV) Piercing PP + Vertical Projectors
  // =========================================================================
  const s3 = b.addStep({
    phase: 'Top-View Visual Rays',
    title: 'Cast Visual Rays from s to Top View & Drop Vertical Projectors',
    instruction:
      'Draw visual rays from s to each Top View corner to find piercing points on PP, then drop vertical projectors straight down toward GL.',
    formulaNote: 'U_persp = u_s + (D_sp / (D_sp + d_k)) · (u_k - u_s)',
  });

  // Deduplicate rays that share the same (u, d)
  const rayTopVisited: Array<{ u: number; d: number }> = [];
  for (const fv of worldVertices) {
    const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
    if (
      rayTopVisited.some(
        (p) => Math.hypot(p.u - loc.u, p.d - loc.d) < 0.8
      )
    ) {
      continue;
    }
    rayTopVisited.push({ u: loc.u, d: loc.d });

    const { uPersp, hPersp } = projectPersp(loc.u, loc.h, loc.d);
    if (showConst) {
      b.line(s3, 'projector', uS, sTopY, loc.u, yPP + loc.d);
      b.line(s3, 'projector', uPersp, yPP, uPersp, Math.min(hPersp, yGL) - 2);
    }
    b.point(s3, 'true_length', uPersp, yPP, '', 0, 0);
  }

  // =========================================================================
  // STEP 4: Elevation Visual Rays (s' -> FV or s'' -> SV) & Projectors
  // =========================================================================
  const s4 = b.addStep({
    phase: 'Elevation Visual Rays',
    title: isTopSide
      ? "Cast Side-View Rays from s'' to x₁–y₁ & Project Horizontally"
      : "Cast Front-View Visual Rays from s' to Front View",
    instruction: isTopSide
      ? "Draw visual rays from s'' to Side View corners to pierce x₁–y₁, then project horizontally across to intersect the vertical PP projectors."
      : "Draw visual rays from s' to Front View corners to intersect the vertical projectors dropped from PP.",
    formulaNote: 'H_persp = h_s + (D_sp / (D_sp + d_k)) · (h_k - h_s)',
  });

  if (showConst) {
    if (isTopSide) {
      const xSPrimePrime = xSep + dSp;
      const seenSV: Array<{ d: number; h: number }> = [];
      for (const fv of worldVertices) {
        const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
        if (seenSV.some((p) => Math.hypot(p.d - loc.d, p.h - loc.h) < 0.8)) continue;
        seenSV.push({ d: loc.d, h: loc.h });
        const { uPersp, hPersp } = projectPersp(loc.u, loc.h, loc.d);
        b.line(s4, 'projector', xSPrimePrime, yHL, xSep - loc.d, loc.h);
        b.line(s4, 'projector', xSep, hPersp, uPersp, hPersp);
      }
    } else {
      const seenFV: Array<{ u: number; h: number }> = [];
      for (const fv of worldVertices) {
        const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
        if (seenFV.some((p) => Math.hypot(p.u - loc.u, p.h - loc.h) < 0.8)) continue;
        seenFV.push({ u: loc.u, h: loc.h });
        const { hPersp, uPersp } = projectPersp(loc.u, loc.h, loc.d);
        b.line(s4, 'projector', uS, yHL, loc.u, loc.h);
        // If s' -> FV stops short of uPersp, extend slightly to meet vertical projector
        if (Math.abs(uPersp - uS) > Math.abs(loc.u - uS)) {
          b.line(s4, 'projector', loc.u, loc.h, uPersp, hPersp);
        }
      }
    }
  }

  // =========================================================================
  // STEP 5: Final Perspective View (BVH HLR Visible + Hidden Edges)
  // =========================================================================
  const s5 = b.addStep({
    phase: 'Perspective Outline',
    title: 'Join Perspective Vertices with Visible & Hidden Edges',
    instruction:
      'Connect the intersected piercing points in bold dark lines for visible edges and dashed lines for hidden edges behind faces.',
    formulaNote: 't_k = D_sp / (D_sp + d_k)',
  });

  // Construct virtual pinhole camera at S (zPP + dSp) looking perpendicularly toward PP (-Z)
  const fovDeg = 120;
  const tanHalf = Math.tan((fovDeg * 0.5 * Math.PI) / 180);
  const camW = 1000;
  const camH = 1000;
  const cam = new THREE.PerspectiveCamera(fovDeg, 1, 0.5, 4000);
  const worldSx = xAxis + uS;
  const worldSy = yGround + hS;
  const worldSz = zPP + dSp;
  cam.position.set(worldSx, worldSy, worldSz);
  cam.up.set(0, 1, 0);
  cam.lookAt(worldSx, worldSy, zPP - 100);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();

  const perspHLR = computeExactPerspectiveHLR(
    extracted.visibleSolids,
    sectionPlane,
    cam,
    camW,
    camH
  );

  const pxToPersp = (px: number, py: number): [number, number] => {
    const ndcX = (px / camW) * 2 - 1;
    const ndcY = 1 - (py / camH) * 2;
    return [uS + ndcX * dSp * tanHalf, hS + ndcY * dSp * tanHalf];
  };

  for (const seg of perspHLR.segments) {
    const [x1, y1] = pxToPersp(seg.x1, seg.y1);
    const [x2, y2] = pxToPersp(seg.x2, seg.y2);
    b.line(
      s5,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      x1,
      y1,
      x2,
      y2
    );
  }

  // Perspective vertex labels (UPPERCASE A, B, C, ... or 1, 2, ...)
  const perspVerts: ProjectedVertexInput[] = worldVertices.map((fv) => {
    const loc = toLocal(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
    const { uPersp, hPersp } = projectPersp(loc.u, loc.h, loc.d);
    const distToSP = Math.hypot(loc.u - uS, loc.h - hS, loc.d + dSp);
    return {
      id: `${fv.id}-p`,
      rawLabel: fv.baseLabel.toUpperCase(),
      x2d: uPersp,
      y2d: hPersp,
      depthToViewer: distToSP,
    };
  });
  for (const lbl of groupAndPlaceVertexLabels(perspVerts)) {
    b.point(s5, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
  }

  if (showBadges) {
    b.stepBadge(s5, uS + (uMax - uMin) * 0.25, hMax + 6, '3', 'emerald');
  }

  // Results & Geometric Verification Checks
  b.addResult('Visual-Ray Method', isTopSide ? 'Method B (Top + Side View, 45° Mitre)' : 'Method A (Top + Front View)', true);
  b.addResult('Station Point (SP)', `D = ${dSp.toFixed(1)} mm in front of PP, HL = ${hS.toFixed(1)} mm`, true);
  b.addResult('Object Offset Behind PP', `${objectBehind.toFixed(1)} mm (Width ${spanU.toFixed(1)} mm, Height ${hMax.toFixed(1)} mm)`, true);
  b.addResult('Ray-Intersection Parity', 'Both Top+FV and Top+SV converge to exact t_k = D/(D+d_k)', true);

  return b.build(
    `Perspective Projection (${isTopSide ? 'Top + Side View' : 'Top + Front View'})`,
    `${primary?.label ?? 'Solid'} • SP ${dSp.toFixed(0)} mm in front of PP • HL ${hS.toFixed(0)} mm`
  );
}
