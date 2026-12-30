import * as THREE from 'three';
import { PrimitivesBuilder2D } from '../geometry2d/primitivesBuilder';
import { computeExactPerspectiveHLR } from '../projection/hlrProjection';
import type {
  IsometricViewSettings,
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
} from '../types/scene';
import type { SolvedConstruction2D } from '../types/construction2d';
import { DimensionTrackManager } from './shared/dimensionPlacer';
import {
  emitFourCenterEllipse,
  emitIsometricScaleWidget,
  ISO_SCALE_FACTOR,
  projectIsoPoint,
} from './shared/isoMath';
import { extractSheetGeometry } from './shared/sheetGeometryExtract';
import {
  groupAndPlaceVertexLabels,
  type ProjectedVertexInput,
} from './shared/vertexGrouping';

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
  const orthoShiftX = -spanX * 1.15 - 45;
  const orthoXY = spanZ + 25;
  const isoShiftX = spanX * 0.65 + 45;
  const isoShiftY = 0;

  // =========================================================================
  // STEP 1: Orthographic Reference ((i) Orthographic Projections)
  // =========================================================================
  const s1 = b.addStep({
    phase: 'Orthographic Reference',
    title: 'Draw Reference Front & Top Views on Left',
    instruction:
      'Draw the orthographic Front View (above x–y) and Top View (below x–y) on the left to extract true heights, widths, and depths.',
    formulaNote: sheet3D.isoUseScale
      ? 'Isometric Scale = √(2/3) ≈ 0.8165'
      : 'Isometric View = 1:1 True Lengths',
  });

  const oMinX = bounds3D.minX - originX + orthoShiftX;
  const oMaxX = bounds3D.maxX - originX + orthoShiftX;
  b.line(s1, 'xy_line', oMinX - 14, orthoXY, oMaxX + 14, orthoXY);
  b.textLabel(s1, oMinX - 12, orthoXY + 3.2, 'x', { anchor: 'start', weight: 'bold' });
  b.textLabel(s1, oMaxX + 12, orthoXY + 3.2, 'y', { anchor: 'end', weight: 'bold' });
  b.textLabel(s1, (oMinX + oMaxX) * 0.5, orthoXY - spanZ - 20, '(i) Orthographic Projections', {
    size: 3.1,
    color: '#475569',
  });

  for (const seg of dualHLR.front.segments) {
    b.line(
      s1,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      seg.x1 - originX + orthoShiftX,
      orthoXY + (seg.y1 - bounds3D.minY) + 6,
      seg.x2 - originX + orthoShiftX,
      orthoXY + (seg.y2 - bounds3D.minY) + 6
    );
  }
  for (const seg of dualHLR.top.segments) {
    b.line(
      s1,
      seg.hidden ? 'hidden_outline' : 'final_outline',
      seg.x1 - originX + orthoShiftX,
      orthoXY - (seg.y1 - bounds3D.minZ) - 6,
      seg.x2 - originX + orthoShiftX,
      orthoXY - (seg.y2 - bounds3D.minZ) - 6
    );
  }

  if (showDims) {
    dims.placeVertical(
      s1,
      orthoXY + 6,
      orthoXY + 6 + spanY,
      oMinX,
      'left',
      `${spanY.toFixed(0)}`
    );
    dims.placeHorizontal(
      s1,
      oMinX,
      oMaxX,
      orthoXY - spanZ - 6,
      'bottom',
      `${spanX.toFixed(0)}`
    );
  }

  // =========================================================================
  // STEP 2: Isometric Scale & 30°–30° Base Axes
  // =========================================================================
  const s2 = b.addStep({
    phase: 'Isometric Scale & Axes',
    title: sheet3D.isoUseScale
      ? 'Construct Isometric Scale (45°/30°) & 30° Base Axes'
      : 'Lay Out 30°–30° Isometric Axes & Vertical Axis',
    instruction: sheet3D.isoUseScale
      ? 'Draw the 45° True Length / 30° Isometric Length scale triangle, then set out the 30°–30° receding base axes and vertical axis from origin A₁.'
      : 'Lay out the 30°–30° receding base axes and vertical axis from origin A₁ using 1:1 true lengths.',
    formulaNote: 'u = k·(x - z)·cos30°, v = k·(y + (x + z)·sin30°)',
  });

  if (sheet3D.isoUseScale) {
    emitIsometricScaleWidget(
      b,
      s2,
      oMinX,
      orthoXY + spanY + 26,
      Math.max(40, Math.min(70, spanX))
    );
  }

  const axisOrigin = projectIsoPoint(
    bounds3D.minX,
    bounds3D.minY,
    bounds3D.minZ,
    originX,
    originZ,
    k,
    dir,
    isoShiftX,
    isoShiftY
  );
  const axisXEnd = projectIsoPoint(
    bounds3D.maxX + 12,
    bounds3D.minY,
    bounds3D.minZ,
    originX,
    originZ,
    k,
    dir,
    isoShiftX,
    isoShiftY
  );
  const axisZEnd = projectIsoPoint(
    bounds3D.minX,
    bounds3D.minY,
    bounds3D.maxZ + 12,
    originX,
    originZ,
    k,
    dir,
    isoShiftX,
    isoShiftY
  );
  const axisYEnd = projectIsoPoint(
    bounds3D.minX,
    bounds3D.maxY + 12,
    bounds3D.minZ,
    originX,
    originZ,
    k,
    dir,
    isoShiftX,
    isoShiftY
  );

  b.line(s2, 'xy_line', axisOrigin[0] - 20, axisOrigin[1], axisOrigin[0] + 20, axisOrigin[1]);
  b.line(s2, 'construction', axisOrigin[0], axisOrigin[1], axisXEnd[0], axisXEnd[1]);
  b.line(s2, 'construction', axisOrigin[0], axisOrigin[1], axisZEnd[0], axisZEnd[1]);
  b.line(s2, 'locus', axisOrigin[0], axisOrigin[1], axisYEnd[0], axisYEnd[1]);
  b.point(s2, 'final_outline', axisOrigin[0], axisOrigin[1], 'A₁', -3.5, -3.5);
  b.angleArc(s2, 'dimension', axisOrigin[0], axisOrigin[1], 14, 0, Math.PI / 6, '30°');

  // =========================================================================
  // STEP 3: Enclosing Isometric Boxes & 4-Center Rhombuses (Bottom to Top)
  // =========================================================================
  const s3 = b.addStep({
    phase: 'Enclosing Boxes & 4-Center Rhombuses',
    title: 'Build Enclosing Isometric Boxes & 4-Center Ellipse Rhombuses',
    instruction:
      'Construct the enclosing isometric bounding boxes from bottom to top and draw the 4-center rhombuses (O₁, O₂, ...) for any upright circular rims.',
    formulaNote: '4-Center Method: obtuse corners B, D + minor centers E₁, E₂',
  });

  // Sort solids bottom-to-top for stacked assemblies (Fig. 17.64)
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
  // STEP 4: Isometric Curves, Truncations & Final Outline
  // =========================================================================
  const s4 = b.addStep({
    phase: 'Isometric Outline & Curves',
    title: 'Trace Isometric Outlines, Ellipses & Hidden Edges',
    instruction:
      'Trace the 4-center elliptical arcs, tangent generators, and visible/hidden edges in bold outline. Spheres/hemispheres retain their true radius R.',
    formulaNote: 'True Sphere/Hemisphere Silhouette Radius = R (unshortened)',
  });

  if (showBadges) {
    b.stepBadge(s4, isoShiftX + spanX * 0.55, isoShiftY + spanY + 12, '4', 'emerald');
  }

  // Emit enclosing boxes & 4-center rhombuses per upright curved solid
  if (showConst || !isTiltedOrSectioned) {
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
        const center2D = projectIsoPoint(
          sum.baseCenterWorld[0],
          cyRim,
          sum.baseCenterWorld[2],
          originX,
          originZ,
          k,
          dir,
          isoShiftX,
          isoShiftY
        );

        if (sum.kind === 'hemisphere') {
          emitFourCenterEllipse(
            b,
            s3,
            s4,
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
            {
              showConstruction: showConst,
              centerLabel: `O${idx + 1}`,
            }
          );
          // Textbook rule: hemispherical outer arc uses TRUE radius r (unshortened)
          const inv = solidObj?.params.inverted ?? false;
          b.arc(
            s4,
            'final_outline',
            center2D[0],
            center2D[1],
            r,
            inv ? Math.PI : 0,
            inv ? Math.PI * 2 : Math.PI,
            { ccw: true }
          );
        } else {
          // Full sphere: true radius R circle
          b.circle(s4, 'final_outline', center2D[0], center2D[1], r);
          b.point(s3, 'locus', center2D[0], center2D[1], `O${idx + 1}`, 2.2, 2.0);
        }
      } else if (sum.isCurved && !sectionPlane.enabled) {
        // Upright cylinder, cone, or cone frustum
        if (sum.baseRadius > 0.5) {
          emitFourCenterEllipse(
            b,
            s3,
            s4,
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
              hiddenBackHalf: !isometric.showHiddenEdges ? false : true,
              centerLabel: `O${idx + 1}`,
            }
          );
        }
        if (sum.topRadius > 0.5) {
          emitFourCenterEllipse(
            b,
            s3,
            s4,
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
            {
              showConstruction: showConst,
              centerLabel: `O${idx + 1}'`,
            }
          );
        }
        // Extreme tangent generators
        const cBot = projectIsoPoint(
          sum.baseCenterWorld[0],
          sum.baseCenterWorld[1],
          sum.baseCenterWorld[2],
          originX,
          originZ,
          k,
          dir,
          isoShiftX,
          isoShiftY
        );
        const cTop = projectIsoPoint(
          sum.topCenterWorld[0],
          sum.topCenterWorld[1],
          sum.topCenterWorld[2],
          originX,
          originZ,
          k,
          dir,
          isoShiftX,
          isoShiftY
        );
        const rBProj = sum.baseRadius * k * Math.sqrt(1.5);
        const rTProj = sum.topRadius * k * Math.sqrt(1.5);
        b.line(s4, 'final_outline', cBot[0] - rBProj, cBot[1], cTop[0] - rTProj, cTop[1]);
        b.line(s4, 'final_outline', cBot[0] + rBProj, cBot[1], cTop[0] + rTProj, cTop[1]);
      }
    }
  }

  // Also run exact BVH HLR with orthographic isometric camera for polygonal / tilted / sectioned solids
  const curvedSet = new Set(['cylinder', 'cone', 'cone_frustum', 'sphere', 'hemisphere']);
  const hlrSolids = isTiltedOrSectioned
    ? visibleSolids
    : visibleSolids.filter((s) => !curvedSet.has(s.kind));

  if (hlrSolids.length > 0) {
    const camSpan = Math.max(spanX, spanY, spanZ) * 2.4;
    const half = camSpan * 0.5;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2500);
    const sx = dir === 'NW' || dir === 'SW' ? -1 : 1;
    const sz = dir === 'SE' || dir === 'SW' ? -1 : 1;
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

    // Orthographic camera already foreshortens by ISO_SCALE_FACTOR; rescale by k / ISO_SCALE_FACTOR
    const hlrScale = k / ISO_SCALE_FACTOR;
    const centerIso = projectIsoPoint(
      centerWorld.x,
      centerWorld.y,
      centerWorld.z,
      originX,
      originZ,
      k,
      dir,
      isoShiftX,
      isoShiftY
    );
    for (const seg of isoHLR.segments) {
      if (seg.hidden && !isometric.showHiddenEdges) continue;
      const x1 = centerIso[0] + (seg.x1 - half) * hlrScale;
      const y1 = centerIso[1] + (half - seg.y1) * hlrScale;
      const x2 = centerIso[0] + (seg.x2 - half) * hlrScale;
      const y2 = centerIso[1] + (half - seg.y2) * hlrScale;
      b.line(s4, seg.hidden ? 'hidden_outline' : 'final_outline', x1, y1, x2, y2);
    }
  }

  // Isometric vertex labels
  if (isometric.showLabels && worldVertices.length > 0) {
    const isoVerts: ProjectedVertexInput[] = worldVertices.map((fv) => {
      const [u, v] = projectIsoPoint(
        fv.worldPos.x,
        fv.worldPos.y,
        fv.worldPos.z,
        originX,
        originZ,
        k,
        dir,
        isoShiftX,
        isoShiftY
      );
      const depth = -(fv.worldPos.x + fv.worldPos.y + fv.worldPos.z);
      return {
        id: `${fv.id}-iso`,
        rawLabel: fv.baseLabel.toUpperCase(),
        x2d: u,
        y2d: v,
        depthToViewer: depth,
      };
    });
    for (const lbl of groupAndPlaceVertexLabels(isoVerts)) {
      b.point(s4, 'final_outline', lbl.x, lbl.y, lbl.label, lbl.dx, lbl.dy);
    }
  }

  b.addResult(
    'Isometric Mode',
    sheet3D.isoUseScale
      ? 'True Isometric Projection (×0.8165)'
      : 'Isometric View (1:1 True Lengths)',
    true
  );
  b.addResult(
    'Assembly Dimensions',
    `${spanX.toFixed(0)} × ${spanY.toFixed(0)} × ${spanZ.toFixed(0)} mm`,
    true
  );

  return b.build(
    sheet3D.isoUseScale ? 'Isometric Projection Sheet' : 'Isometric View Sheet',
    `${primary?.label ?? 'Assembly'} • ${dir} • ${sheet3D.isoUseScale ? 'Iso Scale ×0.816' : '1:1'}`
  );
}
