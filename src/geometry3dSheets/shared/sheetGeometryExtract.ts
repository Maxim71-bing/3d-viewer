import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from '../../geometry/parametricSolids';
import {
  computeSectionSlice,
  getSectionPlaneBasis,
  resolveSectionPlane,
  type TrueShape2DResult,
} from '../../geometry/sectionSlicer';
import {
  buildSolidWorldMatrix,
  computeExactDualHLR,
  computeExactPerspectiveHLR,
  type DualHLRResult,
  type VectorSegment2D,
  type WorldFeatureVertex,
} from '../../projection/hlrProjection';
import type { SectionPlaneState, SolidEntity, SolidKind } from '../../types/scene';

export interface ExtractedSolidSummary {
  id: string;
  label: string;
  kind: SolidKind;
  baseCenterWorld: [number, number, number];
  topCenterWorld: [number, number, number];
  baseRadius: number;
  topRadius: number;
  height: number;
  isCurved: boolean;
  /** World-space 12-generator rim points for cones/cylinders/frustums */
  generatorRimBase: Array<[number, number, number]>;
  generatorRimTop: Array<[number, number, number]>;
}

export interface ExtractedSheetGeometry {
  visibleSolids: SolidEntity[];
  worldVertices: WorldFeatureVertex[];
  dualHLR: DualHLRResult;
  /** Left-side view segments in world-like (d = z, h = y) coordinates */
  leftSideHLR: VectorSegment2D[];
  trueShape2D: TrueShape2DResult | null;
  cutLoops3D: Array<Array<[number, number, number]>>;
  bounds3D: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  solidSummaries: ExtractedSolidSummary[];
}

/**
 * Extracts unified world-space vertices, 12-generator rims, BVH HLR segments
 * (Front, Top, Left-Side), and active TrueShape2D + 3D cut loops for 3D-to-2D sheets.
 */
export function extractSheetGeometry(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState
): ExtractedSheetGeometry {
  const visibleSolids = solids.filter((s) => s.visible);
  const dualHLR = computeExactDualHLR(visibleSolids, sectionPlane);
  const sec = resolveSectionPlane(sectionPlane);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const expand = (v: THREE.Vector3) => {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  };

  const solidSummaries: ExtractedSolidSummary[] = [];
  const syntheticVertices: WorldFeatureVertex[] = [];
  const worldGeos: THREE.BufferGeometry[] = [];

  for (const solid of visibleSolids) {
    const asset = buildSolidAsset(solid);
    const mat = buildSolidWorldMatrix(solid);
    const posAttr = asset.geometry.getAttribute('position');
    const vTmp = new THREE.Vector3();

    for (let i = 0; i < posAttr.count; i++) {
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
      expand(vTmp);
    }

    if (sec.enabled) {
      const wg = asset.geometry.clone();
      wg.applyMatrix4(mat);
      worldGeos.push(wg);
    }

    const baseW = asset.meta.baseCenterLocal.clone().applyMatrix4(mat);
    const topW = asset.meta.topCenterLocal.clone().applyMatrix4(mat);
    const isCurved = asset.meta.isConeLike || asset.meta.isSphere;

    const generatorRimBase: Array<[number, number, number]> = [];
    const generatorRimTop: Array<[number, number, number]> = [];

    if (asset.meta.isConeLike) {
      const rB = asset.meta.baseRadius;
      const rT = asset.meta.topRadius;
      for (let k = 0; k < 12; k++) {
        const ang = (k * 2 * Math.PI) / 12;
        const pB = asset.meta.baseCenterLocal
          .clone()
          .add(new THREE.Vector3(rB * Math.cos(ang), 0, rB * Math.sin(ang)))
          .applyMatrix4(mat);
        generatorRimBase.push([pB.x, pB.y, pB.z]);
        syntheticVertices.push({
          id: `${solid.id}-genB-${k}`,
          baseLabel: `${k + 1}`,
          worldPos: pB,
        });

        if (rT > 0.5) {
          const pT = asset.meta.topCenterLocal
            .clone()
            .add(new THREE.Vector3(rT * Math.cos(ang), 0, rT * Math.sin(ang)))
            .applyMatrix4(mat);
          generatorRimTop.push([pT.x, pT.y, pT.z]);
        }
      }
    }

    solidSummaries.push({
      id: solid.id,
      label: solid.label,
      kind: solid.kind,
      baseCenterWorld: [baseW.x, baseW.y, baseW.z],
      topCenterWorld: [topW.x, topW.y, topW.z],
      baseRadius: asset.meta.baseRadius,
      topRadius: asset.meta.topRadius,
      height: solid.params.height ?? solid.params.baseEdge ?? 60,
      isCurved,
      generatorRimBase,
      generatorRimTop,
    });

    disposeSolidAsset(asset);
  }

  let trueShape2D: TrueShape2DResult | null = null;
  const cutLoops3D: Array<Array<[number, number, number]>> = [];
  if (sec.enabled && worldGeos.length > 0) {
    const slice = computeSectionSlice(worldGeos, sec.origin, sec.normal);
    trueShape2D = slice.trueShape2D;
    const { u, v } = getSectionPlaneBasis(sec.normal);
    for (const loop of slice.trueShape2D.loops) {
      cutLoops3D.push(
        loop.map(([lx, ly]) => [
          sec.origin.x + u.x * lx + v.x * ly,
          sec.origin.y + u.y * lx + v.y * ly,
          sec.origin.z + u.z * lx + v.z * ly,
        ])
      );
    }
    slice.boundaryLinesGeometry.dispose();
    slice.hatchLinesGeometry.dispose();
    slice.capMeshGeometry.dispose();
    for (const wg of worldGeos) wg.dispose();
  }

  if (!Number.isFinite(minX)) {
    minX = -30;
    maxX = 30;
    minY = 0;
    maxY = 60;
    minZ = 20;
    maxZ = 80;
  }

  // Compute Left-Side View HLR using an orthographic camera looking along +X
  // Screen X maps to -Z (front of VP is right, further behind is left), Screen Y maps to +Y
  const leftSideHLR: VectorSegment2D[] = [];
  if (visibleSolids.length > 0) {
    const midY = (minY + maxY) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;
    const span = Math.max(40, maxY - minY, maxZ - minZ) * 1.5;
    const half = span * 0.5;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2000);
    cam.position.set(minX - 400, midY, midZ);
    cam.up.set(0, 1, 0);
    cam.lookAt(minX, midY, midZ);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const sideRes = computeExactPerspectiveHLR(
      visibleSolids,
      sectionPlane,
      cam,
      span,
      span
    );
    // Convert pixel (0..span) back into world (-Z, +Y) coordinates
    for (const seg of sideRes.segments) {
      leftSideHLR.push({
        x1: midZ - (seg.x1 - half),
        y1: midY + (half - seg.y1),
        x2: midZ - (seg.x2 - half),
        y2: midY + (half - seg.y2),
        hidden: seg.hidden,
      });
    }
  }

  return {
    visibleSolids,
    worldVertices:
      dualHLR.featureVertices.length > 0 ? dualHLR.featureVertices : syntheticVertices,
    dualHLR,
    leftSideHLR,
    trueShape2D,
    cutLoops3D,
    bounds3D: { minX, maxX, minY, maxY, minZ, maxZ },
    solidSummaries,
  };
}
