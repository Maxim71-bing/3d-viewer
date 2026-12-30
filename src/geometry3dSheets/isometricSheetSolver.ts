import * as THREE from 'three';
import { PrimitivesBuilder2D } from '../geometry2d/primitivesBuilder';
import { computeExactPerspectiveHLR } from '../projection/hlrProjection';
import type { SolvedConstruction2D } from '../types/construction2d';
import type {
  IsometricViewSettings,
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
} from '../types/scene';
import { DimensionTrackManager } from './shared/dimensionPlacer';
import {
  emitFourCenterEllipse,
  emitIsometricScaleWidget,
  getIsoDirectionSigns,
  ISO_SCALE_FACTOR,
  projectIsoPoint,
} from './shared/isoMath';
import { extractSheetGeometry } from './shared/sheetGeometryExtract';
import {
  groupAndPlaceVertexLabels,
  type ProjectedVertexInput,
} from './shared/vertexGrouping';

function emitIsoBoxEdges(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  box: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  },
  proj: (x: number, y: number, z: number) => [number, number],
  layer: 'construction' | 'projector' = 'construction'
) {
  const b0 = proj(box.minX, box.minY, box.minZ);
  const b1 = proj(box.maxX, box.minY, box.minZ);
  const b2 = proj(box.maxX, box.minY, box.maxZ);
  const b3 = proj(box.minX, box.minY, box.maxZ);

  const t0 = proj(box.minX, box.maxY, box.minZ);
  const t1 = proj(box.maxX, box.maxY, box.minZ);
  const t2 = proj(box.maxX, box.maxY, box.maxZ);
  const t3 = proj(box.minX, box.maxY, box.maxZ);

  b.polyline(stepIndex, layer, [b0, b1, b2, b3], { closed: true });
  b.polyline(stepIndex, layer, [t0, t1, t2, t3], { closed: true });
  b.line(stepIndex, layer, b0[0], b0[1], t0[0], t0[1]);
  b.line(stepIndex, layer, b1[0], b1[1], t1[0], t1[1]);
  b.line(stepIndex, layer, b2[0], b2[1], t2[0], t2[1]);
  b.line(stepIndex, layer, b3[0], b3[1], t3[0], t3[1]);
}

export function solveIsometricSheet2D(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  isometric: IsometricViewSettings,
  sheet3D: Sheet3DSettings
): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const dims = new DimensionTrackManager(b, { baseOffsetMm: 9, tierStepMm: 8 });
  const showDims = sheet3D.showDimensions;
  const showBadges = sheet3D.showStepBadges;
  const showConst = sheet3D.showConstructionLines;
  const k = sheet3D.isoUseScale ? ISO_SCALE_FACTOR : 1.0;
  const dir = isometric.direction;
  const [sx, sz] = getIsoDirectionSigns(dir);

  const extracted = extractSheetGeometry(solids, sectionPlane);
  if (extracted.visibleSolids.length === 0) {
    b.addWarning('No visible solids in scene.');
    return b.build('Isometric Projection Sheet', 'No visible solids');
  }

  const { bounds3D, dualHLR, worldVertices, solidSummaries, visibleSolids } = extracted;
  const primary = solidSummaries[0];

  const originX = (bounds3D.minX + bounds3D.maxX) * 0.5;
  const originZ = (bounds3D.minZ + bounds3D.maxZ) * 0.5;
  const spanX = Math.max(20, bounds3D.maxX - bounds3D.minX);
  const spanY = Math.max(20, bounds3D.maxY - bounds3D.minY);
  const spanZ = Math.max(20, bounds3D.maxZ - bounds3D.minZ);

  // Place Orthographic Reference on left, Isometric Drawing on right
  const orthoShiftX = -spanX * 0.95 - 52;
  const orthoXY = spanZ + 28;
  const isoShiftX = spanX * 0.65 + 48;
  const isoShiftY = 8;

  const proj = (wx: number, wy: number, wz: number): [number, number] =>
    projectIsoPoint(wx, wy, wz, originX, originZ, k, dir, isoShiftX, isoShiftY);

  const fvX = (wx: number) => wx - originX + orthoShiftX;
  const fvY = (wy: number) => orthoXY + (wy - bounds3D.minY) + 6;
  const tvX = (wx: number) => wx - originX + orthoShiftX;
  const tvY = (wz: number) => orthoXY - (wz - bounds3D.minZ) - 6;

  const oMinX = fvX(bounds3D.minX);
  const oMaxX = fvX(bounds3D.maxX);
  const oFvBot = fvY(bounds3D.minY);
  const oFvTop = fvY(bounds3D.maxY);
  const oTvTop = tvY(bounds3D.minZ);
  const oTvBot = tvY(bounds3D.maxZ);

  // =========================================================================
  // STEP 1: Orthographic Reference Views (FV + TV)
  // =========================================================================
  const s1 = b.addStep({
    phase: 'Step 1 — Orthographic Reference',
    title: 'Draw Reference Front View & Top View',
    instruction:
      'Draw reference line x–y and construct the First-Angle Front View (above x–y) and Top View (below x–y) with vertex labels.',
    formulaNote: sheet3D.isoUseScale
      ? 'Isometric Scale = √(2/3) ≈ 0.8165'
      : 'Isometric View = 1:1 True Lengths',
  });

  b.line(s1, 'xy_line', oMinX - 16, orthoXY, oMaxX + 16, orthoXY);
  b.textLabel(s1, oMinX - 14, orthoXY + 3.2, 'x', { anchor: 'start', weight: 'bold' });
  b.textLabel(s1, oMaxX + 14, orthoXY + 3.2, 'y', { anchor: 'end', weight: 'bold' });
  b.textLabel(s1, (oMinX + oMaxX) * 0.5, oTvBot - 16, '(i) Orthographic Projections', {
    size: 3.1,
    color: '#475569',
  });
  if (showBadges) {
    b.stepBadge(s1, oMinX - 12, oFvTop + 6, '1', 'emerald');
  }

  for (const seg of dualHLR.front.segments) {
    b.line(
      s1,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      fvX(seg.x1),
      fvY(seg.y1),
      fvX(seg.x2),
      fvY(seg.y2)
    );
  }
  for (const seg of dualHLR.top.segments) {
    b.line(
      s1,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      tvX(seg.x1),
      tvY(seg.y1),
      tvX(seg.x2),
      tvY(seg.y2)
    );
  }

  if (isometric.showLabels && worldVertices.length > 0) {
    const fvInputs: ProjectedVertexInput[] = worldVertices.map((fv) => ({
      id: `${fv.id}-ref-fv`,
      rawLabel: `${fv.baseLabel}'`,
      x2d: fvX(fv.worldPos.x),
      y2d: fvY(fv.worldPos.y),
      depthToViewer: -fv.worldPos.z,
    }));
    for (const lbl of groupAndPlaceVertexLabels(fvInputs, { outwardOffsetMm: 3.4 })) {
      b.point(s1, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }

    const tvInputs: ProjectedVertexInput[] = worldVertices.map((fv) => ({
      id: `${fv.id}-ref-tv`,
      rawLabel: fv.baseLabel,
      x2d: tvX(fv.worldPos.x),
      y2d: tvY(fv.worldPos.z),
      depthToViewer: -fv.worldPos.y,
    }));
    for (const lbl of groupAndPlaceVertexLabels(tvInputs, { outwardOffsetMm: 3.4 })) {
      b.point(s1, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }
  }

  // =========================================================================
  // STEP 2: Enclose Front View & Top View in Construction Boxes (Box Method)
  // =========================================================================
  const s2 = b.addStep({
    phase: 'Step 2 — Orthographic Enclosing Boxes',
    title: 'Enclose Front & Top Views in Rectangular Boxes',
    instruction: `Draw tight rectangular enclosing boxes around the Front View (${spanX.toFixed(1)} × ${spanY.toFixed(1)} mm) and Top View (${spanX.toFixed(1)} × ${spanZ.toFixed(1)} mm). Mark box corners p–q–r–s so every non-isometric solid corner can be measured by its (x, y, z) offset from the box edges.`,
    formulaNote: `Box: L = ${spanX.toFixed(1)} mm • W = ${spanZ.toFixed(1)} mm • H = ${spanY.toFixed(1)} mm`,
  });

  // Front View enclosing rectangle (p' q' r' s')
  b.polyline(
    s2,
    'construction',
    [
      [oMinX, oFvBot],
      [oMaxX, oFvBot],
      [oMaxX, oFvTop],
      [oMinX, oFvTop],
    ],
    { closed: true }
  );
  b.point(s2, 'true_length', oMinX, oFvBot, "p'", -3.6, -2.5);
  b.point(s2, 'true_length', oMaxX, oFvBot, "q'", 2.4, -2.5);
  b.point(s2, 'true_length', oMaxX, oFvTop, "r'", 2.4, 2.2);
  b.point(s2, 'true_length', oMinX, oFvTop, "s'", -3.6, 2.2);

  // Top View enclosing rectangle (p q r s)
  b.polyline(
    s2,
    'construction',
    [
      [oMinX, oTvBot],
      [oMaxX, oTvBot],
      [oMaxX, oTvTop],
      [oMinX, oTvTop],
    ],
    { closed: true }
  );
  b.point(s2, 'true_length', oMinX, oTvBot, 'p', -3.6, -2.5);
  b.point(s2, 'true_length', oMaxX, oTvBot, 'q', 2.4, -2.5);
  b.point(s2, 'true_length', oMaxX, oTvTop, 'r', 2.4, 2.2);
  b.point(s2, 'true_length', oMinX, oTvTop, 's', -3.6, 2.2);

  // Vertical projectors linking enclosing box sides across x-y + internal offset ticks
  b.line(s2, 'projector', oMinX, oFvBot, oMinX, oTvTop);
  b.line(s2, 'projector', oMaxX, oFvBot, oMaxX, oTvTop);
  if (showConst) {
    const seenX: number[] = [];
    for (const fv of worldVertices) {
      const vx = fvX(fv.worldPos.x);
      if (seenX.some((x) => Math.abs(x - vx) < 1.5)) continue;
      seenX.push(vx);
      b.line(s2, 'projector', vx, oFvBot, vx, fvY(fv.worldPos.y));
      b.line(s2, 'projector', vx, oTvTop, vx, tvY(fv.worldPos.z));
    }
  }

  if (showDims) {
    dims.placeVertical(s2, oFvBot, oFvTop, oMinX, 'left', `${spanY.toFixed(1)}`);
    dims.placeHorizontal(s2, oMinX, oMaxX, oTvBot, 'bottom', `${spanX.toFixed(1)}`);
    dims.placeVertical(s2, oTvBot, oTvTop, oMaxX, 'right', `${spanZ.toFixed(1)}`);
  }
  if (showBadges) {
    b.stepBadge(s2, oMaxX + 12, oFvTop + 6, '2', 'emerald');
  }

  // =========================================================================
  // STEP 3: Isometric Scale & 30°–30° Base Axes from Front-Most Corner P₁
  // =========================================================================
  const s3 = b.addStep({
    phase: 'Step 3 — Isometric Scale & 30° Axes',
    title: sheet3D.isoUseScale
      ? 'Construct Isometric Scale (45°/30°) & 30° Base Axes'
      : 'Lay Out 30°–30° Isometric Axes & Vertical Axis',
    instruction: sheet3D.isoUseScale
      ? `Draw the 45°/30° Isometric Scale (×0.8165). From front-most base corner P₁ on a horizontal ground line, draw the left and right receding axes upward at 30° and erect the vertical height axis.`
      : `From front-most base corner P₁ on a horizontal ground line, draw the left and right receding axes upward at 30° and erect the vertical height axis at 1:1 true length.`,
    formulaNote: sheet3D.isoUseScale
      ? `Iso L=${(spanX * k).toFixed(1)}, W=${(spanZ * k).toFixed(1)}, H=${(spanY * k).toFixed(1)} mm`
      : `True L=${spanX.toFixed(1)}, W=${spanZ.toFixed(1)}, H=${spanY.toFixed(1)} mm`,
  });

  if (sheet3D.isoUseScale) {
    emitIsometricScaleWidget(
      b,
      s3,
      oMinX,
      oFvTop + 20,
      Math.max(40, Math.min(75, Math.ceil(Math.max(spanX, spanY) / 10) * 10))
    );
  }

  // Front-most bottom corner maximizes sx*dx + sz*dz so BOTH adjacent box base edges rise UP at +30°
  const frontX = sx > 0 ? bounds3D.maxX : bounds3D.minX;
  const backX = sx > 0 ? bounds3D.minX : bounds3D.maxX;
  const frontZ = sz > 0 ? bounds3D.maxZ : bounds3D.minZ;
  const backZ = sz > 0 ? bounds3D.minZ : bounds3D.maxZ;

  const pOrigin = proj(frontX, bounds3D.minY, frontZ);
  const pAxisX = proj(backX - sx * 10, bounds3D.minY, frontZ);
  const pAxisZ = proj(frontX, bounds3D.minY, backZ - sz * 10);
  const pAxisY = proj(frontX, bounds3D.maxY + 10, frontZ);

  b.line(s3, 'xy_line', pOrigin[0] - 24, pOrigin[1], pOrigin[0] + 24, pOrigin[1]);
  b.line(s3, 'true_length', pOrigin[0], pOrigin[1], pAxisX[0], pAxisX[1]);
  b.line(s3, 'true_length', pOrigin[0], pOrigin[1], pAxisZ[0], pAxisZ[1]);
  b.line(s3, 'locus', pOrigin[0], pOrigin[1], pAxisY[0], pAxisY[1]);
  b.point(s3, 'final_outline', pOrigin[0], pOrigin[1], 'P₁', 0, -4.5);
  b.angleArc(s3, 'dimension', pOrigin[0], pOrigin[1], 14, 0, Math.PI / 6, '30°');
  b.angleArc(s3, 'dimension', pOrigin[0], pOrigin[1], 14, Math.PI - Math.PI / 6, Math.PI, '30°');
  if (showBadges) {
    b.stepBadge(s3, pOrigin[0] + 28, pOrigin[1] - 4, '3', 'emerald');
  }

  // =========================================================================
  // STEP 4: Construct 3D Enclosing Isometric Box (+ 4-Center Rhombuses)
  // =========================================================================
  const s4 = b.addStep({
    phase: 'Step 4 — 3D Enclosing Isometric Box',
    title: 'Construct the 3D Enclosing Isometric Box & Rhombuses',
    instruction: `Step off the box dimensions (${spanX.toFixed(1)} × ${spanZ.toFixed(1)} × ${spanY.toFixed(1)} mm${sheet3D.isoUseScale ? ' using isometric scale' : ''}) along the three axes to complete the 12-edge enclosing isometric box${solidSummaries.some((s) => s.isCurved) ? ' and 4-center ellipse rhombuses (O₁, O₂...)' : ''}.`,
    formulaNote: 'Every solid vertex lies on or inside this 3D isometric box',
  });

  // Always emit the overall 12-edge enclosing isometric box!
  emitIsoBoxEdges(b, s4, bounds3D, proj, 'construction');

  // Label the 3 main box edge corners on the bottom & top of the enclosing box
  const pEdgeX = proj(backX, bounds3D.minY, frontZ);
  const pEdgeZ = proj(frontX, bounds3D.minY, backZ);
  const pTopOrigin = proj(frontX, bounds3D.maxY, frontZ);
  if (showDims) {
    b.dimension(s4, pOrigin[0], pOrigin[1], pEdgeX[0], pEdgeX[1], -8, `${spanX.toFixed(1)}`);
    b.dimension(s4, pOrigin[0], pOrigin[1], pEdgeZ[0], pEdgeZ[1], 8, `${spanZ.toFixed(1)}`);
    b.dimension(
      s4,
      pEdgeZ[0],
      pEdgeZ[1],
      proj(frontX, bounds3D.maxY, backZ)[0],
      proj(frontX, bounds3D.maxY, backZ)[1],
      -8,
      `${spanY.toFixed(1)}`
    );
  }
  b.point(s4, 'construction', pTopOrigin[0], pTopOrigin[1], 'P₂', -3.5, 2.0);
  if (showBadges) {
    const topBack = proj(backX, bounds3D.maxY, backZ);
    b.stepBadge(s4, topBack[0] - 10, topBack[1] + 6, '4', 'emerald');
  }

  // Sort solids bottom-to-top for stacked assemblies
  const sortedSummaries = [...solidSummaries].sort(
    (a, b2) => a.baseCenterWorld[1] - b2.baseCenterWorld[1]
  );
  const isTiltedOrSectioned =
    sectionPlane.enabled ||
    visibleSolids.some(
      (s) =>
        Math.abs(s.transform.rotationDeg[0]) > 1 ||
        Math.abs(s.transform.rotationDeg[2]) > 1
    );

  // =========================================================================
  // STEP 5: Transfer Box Coordinates & Plot Solid Vertices Inside Box
  // =========================================================================
  const s5 = b.addStep({
    phase: 'Step 5 — Transfer Box Coordinates',
    title: 'Transfer (x, y, z) Offsets from Ortho Boxes & Plot Vertices',
    instruction:
      'Measure each solid vertex’s offset from the orthographic box edges (Step 2) and transfer those distances parallel to the 30° and vertical isometric box edges to locate every vertex (A..F, 1..6) inside the box.',
    formulaNote: 'Offset transfer: P_iso(x, y, z) = P₁ + Δx·ê_x + Δz·ê_z + Δy·ê_y',
  });

  if (worldVertices.length > 0) {
    // Emit coordinate drop-lines from elevated vertices down to the box floor & to the front/side box rails
    if (showConst) {
      for (const fv of worldVertices) {
        const pt3 = fv.worldPos;
        const pIso = proj(pt3.x, pt3.y, pt3.z);
        const pFloor = proj(pt3.x, bounds3D.minY, pt3.z);
        if (Math.abs(pt3.y - bounds3D.minY) > 1.5) {
          b.line(s5, 'projector', pFloor[0], pFloor[1], pIso[0], pIso[1]);
        }
        // Floor coordinate tick back to the frontX rail
        const pRail = proj(frontX, bounds3D.minY, pt3.z);
        if (Math.abs(pt3.x - frontX) > 1.5 && Math.abs(pt3.y - bounds3D.minY) <= 1.5) {
          b.line(s5, 'projector', pRail[0], pRail[1], pFloor[0], pFloor[1]);
        }
      }
    }

    const isoVerts: ProjectedVertexInput[] = worldVertices.map((fv) => {
      const [u, v] = proj(fv.worldPos.x, fv.worldPos.y, fv.worldPos.z);
      const depth = -(sx * fv.worldPos.x + fv.worldPos.y + sz * fv.worldPos.z);
      return {
        id: `${fv.id}-iso`,
        rawLabel: fv.baseLabel.toUpperCase(),
        x2d: u,
        y2d: v,
        depthToViewer: depth,
      };
    });
    for (const lbl of groupAndPlaceVertexLabels(isoVerts)) {
      b.point(s5, 'true_length', lbl.x, lbl.y, isometric.showLabels ? lbl.label : '', lbl.dx, lbl.dy);
    }
  }
  if (showBadges) {
    const topRight = proj(frontX, bounds3D.maxY, backZ);
    b.stepBadge(s5, topRight[0] + 10, topRight[1] + 4, '5', 'emerald');
  }

  // =========================================================================
  // STEP 6: Final Isometric Outline (Visible Solid, Hidden Dashed & Curves)
  // =========================================================================
  const s6 = b.addStep({
    phase: 'Step 6 — Final Isometric Projection',
    title: 'Join Located Vertices & Trace Final Isometric Outline',
    instruction:
      'Connect the plotted vertices in bold continuous lines for visible foreground edges, dashed lines for hidden edges, and smooth 4-center / true-radius arcs for curved surfaces.',
    formulaNote: sheet3D.isoUseScale
      ? 'Final True Isometric Projection (×0.8165; Spheres use True R)'
      : 'Final Isometric View (1:1 True Lengths)',
  });

  if (showBadges) {
    const topCenter = proj(originX, bounds3D.maxY, originZ);
    b.stepBadge(s6, topCenter[0] + spanX * 0.48, topCenter[1] + 10, '6', 'emerald');
  }

  // Upright curved solids: 4-center rhombuses in Step 4, final curves & tangent generators in Step 6
  if (!isTiltedOrSectioned) {
    for (let idx = 0; idx < sortedSummaries.length; idx++) {
      const sum = sortedSummaries[idx];
      const solidObj = visibleSolids.find((s) => s.id === sum.id);
      const isUpright =
        solidObj &&
        Math.abs(solidObj.transform.rotationDeg[0]) < 1 &&
        Math.abs(solidObj.transform.rotationDeg[2]) < 1;

      if (!isUpright) continue;

      if (sum.kind === 'hemisphere' || sum.kind === 'sphere') {
        const r = sum.baseRadius > 0 ? sum.baseRadius : sum.topRadius;
        const cyRim =
          sum.kind === 'hemisphere' && solidObj?.params.inverted
            ? sum.baseCenterWorld[1] + r
            : sum.baseCenterWorld[1];
        const center2D = proj(sum.baseCenterWorld[0], cyRim, sum.baseCenterWorld[2]);

        if (sum.kind === 'hemisphere') {
          emitFourCenterEllipse(
            b,
            s4,
            s6,
            sum.baseCenterWorld[0],
            cyRim,
            sum.baseCenterWorld[2],
            r,
            originX,
            originZ,
            k,
            dir,
            isoShiftX,
            isoShiftY,
            { showConstruction: showConst, centerLabel: `O${idx + 1}` }
          );
          const inv = solidObj?.params.inverted ?? false;
          b.arc(
            s6,
            'final_outline',
            center2D[0],
            center2D[1],
            r,
            inv ? Math.PI : 0,
            inv ? Math.PI * 2 : Math.PI,
            { ccw: true }
          );
        } else {
          b.circle(s6, 'final_outline', center2D[0], center2D[1], r);
          b.point(s4, 'locus', center2D[0], center2D[1], `O${idx + 1}`, 2.2, 2.0);
        }
      } else if (sum.isCurved && !sectionPlane.enabled) {
        if (sum.baseRadius > 0.5) {
          emitFourCenterEllipse(
            b,
            s4,
            s6,
            sum.baseCenterWorld[0],
            sum.baseCenterWorld[1],
            sum.baseCenterWorld[2],
            sum.baseRadius,
            originX,
            originZ,
            k,
            dir,
            isoShiftX,
            isoShiftY,
            {
              showConstruction: showConst,
              hiddenBackHalf: isometric.showHiddenEdges,
              centerLabel: `O${idx + 1}`,
            }
          );
        }
        if (sum.topRadius > 0.5) {
          emitFourCenterEllipse(
            b,
            s4,
            s6,
            sum.topCenterWorld[0],
            sum.topCenterWorld[1],
            sum.topCenterWorld[2],
            sum.topRadius,
            originX,
            originZ,
            k,
            dir,
            isoShiftX,
            isoShiftY,
            { showConstruction: showConst, centerLabel: `O${idx + 1}'` }
          );
        }
        const cBot = proj(sum.baseCenterWorld[0], sum.baseCenterWorld[1], sum.baseCenterWorld[2]);
        const cTop = proj(sum.topCenterWorld[0], sum.topCenterWorld[1], sum.topCenterWorld[2]);
        const rBProj = sum.baseRadius * k * Math.sqrt(1.5);
        const rTProj = sum.topRadius * k * Math.sqrt(1.5);
        b.line(s6, 'final_outline', cBot[0] - rBProj, cBot[1], cTop[0] - rTProj, cTop[1]);
        b.line(s6, 'final_outline', cBot[0] + rBProj, cBot[1], cTop[0] + rTProj, cTop[1]);
      }
    }
  }

  // Exact BVH HLR with orthographic isometric camera for polygonal / tilted / sectioned solids
  const curvedSet = new Set(['cylinder', 'cone', 'cone_frustum', 'sphere', 'hemisphere']);
  const hlrSolids = isTiltedOrSectioned
    ? visibleSolids
    : visibleSolids.filter((s) => !curvedSet.has(s.kind));

  if (hlrSolids.length > 0) {
    const camSpan = Math.max(spanX, spanY, spanZ) * 2.4;
    const half = camSpan * 0.5;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2500);
    const camDir = new THREE.Vector3(sx, 1, sz).normalize();
    const centerWorld = new THREE.Vector3(
      originX,
      (bounds3D.minY + bounds3D.maxY) * 0.5,
      originZ
    );
    cam.position.copy(centerWorld).addScaledVector(camDir, 600);
    cam.up.set(0, 1, 0);
    cam.lookAt(centerWorld);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const isoHLR = computeExactPerspectiveHLR(
      hlrSolids,
      sectionPlane,
      cam,
      camSpan,
      camSpan
    );

    const hlrScale = k / ISO_SCALE_FACTOR;
    const centerIso = proj(centerWorld.x, centerWorld.y, centerWorld.z);
    for (const seg of isoHLR.segments) {
      if (seg.hidden && !isometric.showHiddenEdges) continue;
      const x1 = centerIso[0] + (seg.x1 - half) * hlrScale;
      const y1 = centerIso[1] + (half - seg.y1) * hlrScale;
      const x2 = centerIso[0] + (seg.x2 - half) * hlrScale;
      const y2 = centerIso[1] + (half - seg.y2) * hlrScale;
      b.line(s6, seg.hidden ? 'hidden_outline' : 'final_outline', x1, y1, x2, y2);
    }
    for (const h of isoHLR.hatchSegments) {
      const x1 = centerIso[0] + (h.x1 - half) * hlrScale;
      const y1 = centerIso[1] + (half - h.y1) * hlrScale;
      const x2 = centerIso[0] + (h.x2 - half) * hlrScale;
      const y2 = centerIso[1] + (half - h.y2) * hlrScale;
      b.line(s6, 'hatch', x1, y1, x2, y2);
    }
  }

  b.textLabel(s6, pOrigin[0], pOrigin[1] - 14, '(ii) Isometric Projection', {
    size: 3.1,
    color: '#475569',
  });

  b.addResult(
    'Isometric Mode',
    sheet3D.isoUseScale
      ? 'True Isometric Projection (×0.8165)'
      : 'Isometric View (1:1 True Lengths)',
    true
  );
  b.addResult(
    'Enclosing Box (L × W × H)',
    `${spanX.toFixed(1)} × ${spanZ.toFixed(1)} × ${spanY.toFixed(1)} mm`,
    true
  );
  if (sheet3D.isoUseScale) {
    b.addResult(
      'Isometric Box Lengths',
      `${(spanX * k).toFixed(1)} × ${(spanZ * k).toFixed(1)} × ${(spanY * k).toFixed(1)} mm`,
      true
    );
  }

  return b.build(
    sheet3D.isoUseScale ? 'Isometric Projection Sheet' : 'Isometric View Sheet',
    `${primary?.label ?? 'Assembly'} • ${dir} • ${sheet3D.isoUseScale ? 'Iso Scale ×0.816' : '1:1'}`
  );
}
