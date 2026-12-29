import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { computeSectionSlice, resolveSectionPlane } from '../geometry/sectionSlicer';
import { computeCurvedSilhouetteSegments } from '../geometry/silhouetteGenerator';
import type { SectionPlaneState, SolidEntity } from '../types/scene';

export interface VectorSegment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hidden: boolean;
}

export interface HLRViewResult {
  segments: VectorSegment2D[];
  hatchSegments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

export interface DualHLRResult {
  front: HLRViewResult;
  top: HLRViewResult;
  computeMs: number;
}

export function buildSolidWorldMatrix(solid: SolidEntity): THREE.Matrix4 {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[0]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[1]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[2]),
    'YXZ'
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const pos = new THREE.Vector3(...solid.transform.position);
  return new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
}

function clipTriangleByPlane(
  v0: THREE.Vector3,
  v1: THREE.Vector3,
  v2: THREE.Vector3,
  origin: THREE.Vector3,
  normal: THREE.Vector3
): THREE.Vector3[][] {
  // Keep side where dot(p - origin, normal) <= 0
  const pts = [v0, v1, v2];
  const dists = pts.map((p) => p.clone().sub(origin).dot(normal));
  const inside = dists.map((d) => d <= 1e-4);
  const countIn = inside.filter(Boolean).length;

  if (countIn === 0) return [];
  if (countIn === 3) return [[v0, v1, v2]];

  const outPoly: THREE.Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const pA = pts[i];
    const pB = pts[j];
    const dA = dists[i];
    const dB = dists[j];
    const inA = inside[i];
    const inB = inside[j];

    if (inA) outPoly.push(pA);
    if (inA !== inB) {
      const t = dA / (dA - dB);
      outPoly.push(new THREE.Vector3().lerpVectors(pA, pB, t));
    }
  }

  if (outPoly.length === 3) return [[outPoly[0], outPoly[1], outPoly[2]]];
  if (outPoly.length === 4) {
    return [
      [outPoly[0], outPoly[1], outPoly[2]],
      [outPoly[0], outPoly[2], outPoly[3]],
    ];
  }
  return [];
}

export function clipSegmentByPlane(
  a: THREE.Vector3,
  b: THREE.Vector3,
  origin: THREE.Vector3,
  normal: THREE.Vector3
): [THREE.Vector3, THREE.Vector3] | null {
  const da = a.clone().sub(origin).dot(normal);
  const db = b.clone().sub(origin).dot(normal);
  if (da > 1e-4 && db > 1e-4) return null;
  if (da <= 1e-4 && db <= 1e-4) return [a, b];
  const t = da / (da - db);
  const hit = new THREE.Vector3().lerpVectors(a, b, t);
  return da <= 1e-4 ? [a, hit] : [hit, b];
}

function projectToView2D(
  p: THREE.Vector3,
  view: 'front' | 'top' | 'side'
): [number, number] {
  if (view === 'front') {
    // Front view (VP): +X right, +Y up
    return [p.x, p.y];
  }
  if (view === 'side') {
    // Right/Profile Side View (PP): +Z right (or -Z), +Y up
    return [-p.z, p.y];
  }
  // Top view (HP): +X right, +Z downward (returned as positive Z so callers map cleanly)
  return [p.x, p.z];
}

function runSingleViewHLR(
  bvh: MeshBVH | null,
  edges3D: Array<[THREE.Vector3, THREE.Vector3]>,
  hatch3D: Array<[THREE.Vector3, THREE.Vector3]>,
  view: 'front' | 'top' | 'side',
  rayDist: number
): HLRViewResult {
  const viewDir =
    view === 'front'
      ? new THREE.Vector3(0, 0, -1)
      : view === 'side'
        ? new THREE.Vector3(-1, 0, 0)
        : new THREE.Vector3(0, -1, 0);
  const ray = new THREE.Ray();
  const originTmp = new THREE.Vector3();
  const ptTmp = new THREE.Vector3();

  const isPointHidden = (p: THREE.Vector3): boolean => {
    if (!bvh) return false;
    originTmp.copy(p).addScaledVector(viewDir, -rayDist);
    ray.origin.copy(originTmp);
    ray.direction.copy(viewDir);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    if (!hit) return false;
    return hit.distance < rayDist - 0.18;
  };

  const segments: VectorSegment2D[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const updateBounds = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const [a, b] of edges3D) {
    const len = a.distanceTo(b);
    if (len < 1e-4) continue;

    // If edge collapses to a point in this ortho projection, skip zero-length 2D stub
    const [ax2, ay2] = projectToView2D(a, view);
    const [bx2, by2] = projectToView2D(b, view);
    if (Math.hypot(bx2 - ax2, by2 - ay2) < 0.08) continue;

    const steps = Math.max(8, Math.min(64, Math.ceil(len / 2.2)));
    const visSamples: boolean[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      ptTmp.lerpVectors(a, b, t);
      visSamples.push(!isPointHidden(ptTmp));
    }

    // Extract transitions with binary refinement
    const splitTs: Array<{ t: number; visible: boolean }> = [
      { t: 0, visible: visSamples[0] },
    ];
    for (let i = 0; i < steps; i++) {
      if (visSamples[i] !== visSamples[i + 1]) {
        let lo = i / steps;
        let hi = (i + 1) / steps;
        const leftVis = visSamples[i];
        for (let iter = 0; iter < 8; iter++) {
          const mid = (lo + hi) * 0.5;
          ptTmp.lerpVectors(a, b, mid);
          const midVis = !isPointHidden(ptTmp);
          if (midVis === leftVis) lo = mid;
          else hi = mid;
        }
        const tCross = (lo + hi) * 0.5;
        splitTs.push({ t: tCross, visible: visSamples[i + 1] });
      }
    }

    for (let k = 0; k < splitTs.length; k++) {
      const t0 = splitTs[k].t;
      const t1 = k + 1 < splitTs.length ? splitTs[k + 1].t : 1.0;
      if (t1 - t0 < 1e-4) continue;
      const p0 = new THREE.Vector3().lerpVectors(a, b, t0);
      const p1 = new THREE.Vector3().lerpVectors(a, b, t1);
      const [x1, y1] = projectToView2D(p0, view);
      const [x2, y2] = projectToView2D(p1, view);
      if (Math.hypot(x2 - x1, y2 - y1) < 0.08) continue;
      updateBounds(x1, y1);
      updateBounds(x2, y2);
      segments.push({ x1, y1, x2, y2, hidden: !splitTs[k].visible });
    }
  }

  const hatchSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const [a, b] of hatch3D) {
    const [x1, y1] = projectToView2D(a, view);
    const [x2, y2] = projectToView2D(b, view);
    if (Math.hypot(x2 - x1, y2 - y1) < 0.08) continue;
    hatchSegments.push({ x1, y1, x2, y2 });
  }

  if (!Number.isFinite(minX)) {
    minX = -50;
    maxX = 50;
    minY = 0;
    maxY = 80;
  }

  return {
    segments,
    hatchSegments,
    bounds: { minX, maxX, minY, maxY },
  };
}

export interface PreparedHLRScene {
  bvh: MeshBVH | null;
  mergedGeo: THREE.BufferGeometry | null;
  sharedEdges3D: Array<[THREE.Vector3, THREE.Vector3]>;
  hatch3D: Array<[THREE.Vector3, THREE.Vector3]>;
  sceneRadius: number;
  rayDist: number;
  dispose: () => void;
}

export function prepareHLRScene(
  solids: SolidEntity[],
  sectionState: SectionPlaneState
): PreparedHLRScene {
  const sec = resolveSectionPlane(sectionState);
  const mergedTriPositions: number[] = [];
  const worldGeomsForSlice: THREE.BufferGeometry[] = [];
  const sharedEdges3D: Array<[THREE.Vector3, THREE.Vector3]> = [];
  const sceneBox = new THREE.Box3();

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  for (const solid of solids) {
    if (!solid.visible) continue;
    const asset = buildSolidAsset(solid);
    const worldMat = buildSolidWorldMatrix(solid);

    const worldGeo = asset.geometry.clone();
    worldGeo.applyMatrix4(worldMat);
    worldGeo.computeBoundingBox();
    if (worldGeo.boundingBox) sceneBox.union(worldGeo.boundingBox);
    worldGeomsForSlice.push(worldGeo);

    const pos = worldGeo.getAttribute('position');
    if (pos) {
      for (let i = 0; i + 2 < pos.count; i += 3) {
        vA.fromBufferAttribute(pos, i);
        vB.fromBufferAttribute(pos, i + 1);
        vC.fromBufferAttribute(pos, i + 2);
        if (sec.enabled) {
          const clipped = clipTriangleByPlane(vA, vB, vC, sec.origin, sec.normal);
          for (const tri of clipped) {
            mergedTriPositions.push(
              tri[0].x, tri[0].y, tri[0].z,
              tri[1].x, tri[1].y, tri[1].z,
              tri[2].x, tri[2].y, tri[2].z
            );
          }
        } else {
          mergedTriPositions.push(
            vA.x, vA.y, vA.z,
            vB.x, vB.y, vB.z,
            vC.x, vC.y, vC.z
          );
        }
      }
    }

    const edgePos = asset.edgesGeometry.getAttribute('position');
    if (edgePos) {
      for (let i = 0; i + 1 < edgePos.count; i += 2) {
        const p0 = new THREE.Vector3().fromBufferAttribute(edgePos, i).applyMatrix4(worldMat);
        const p1 = new THREE.Vector3().fromBufferAttribute(edgePos, i + 1).applyMatrix4(worldMat);
        if (sec.enabled) {
          const clipped = clipSegmentByPlane(p0, p1, sec.origin, sec.normal);
          if (clipped) sharedEdges3D.push(clipped);
        } else {
          sharedEdges3D.push([p0, p1]);
        }
      }
    }

    disposeSolidAsset(asset);
  }

  const hatch3D: Array<[THREE.Vector3, THREE.Vector3]> = [];
  if (sec.enabled && worldGeomsForSlice.length > 0) {
    const slice = computeSectionSlice(worldGeomsForSlice, sec.origin, sec.normal);
    const bPos = slice.boundaryLinesGeometry.getAttribute('position');
    if (bPos) {
      for (let i = 0; i + 1 < bPos.count; i += 2) {
        sharedEdges3D.push([
          new THREE.Vector3().fromBufferAttribute(bPos, i),
          new THREE.Vector3().fromBufferAttribute(bPos, i + 1),
        ]);
      }
    }
    const hPos = slice.hatchLinesGeometry.getAttribute('position');
    if (hPos) {
      for (let i = 0; i + 1 < hPos.count; i += 2) {
        hatch3D.push([
          new THREE.Vector3().fromBufferAttribute(hPos, i),
          new THREE.Vector3().fromBufferAttribute(hPos, i + 1),
        ]);
      }
    }
    const cPos = slice.capMeshGeometry.getAttribute('position');
    if (cPos) {
      for (let i = 0; i + 2 < cPos.count; i += 3) {
        mergedTriPositions.push(
          cPos.getX(i), cPos.getY(i), cPos.getZ(i),
          cPos.getX(i + 1), cPos.getY(i + 1), cPos.getZ(i + 1),
          cPos.getX(i + 2), cPos.getY(i + 2), cPos.getZ(i + 2)
        );
      }
    }
    slice.boundaryLinesGeometry.dispose();
    slice.hatchLinesGeometry.dispose();
    slice.capMeshGeometry.dispose();
  }

  for (const g of worldGeomsForSlice) g.dispose();

  let bvh: MeshBVH | null = null;
  let mergedGeo: THREE.BufferGeometry | null = null;
  if (mergedTriPositions.length >= 9) {
    mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(mergedTriPositions, 3)
    );
    bvh = new MeshBVH(mergedGeo);
  }

  const size = sceneBox.isEmpty()
    ? new THREE.Vector3(100, 100, 100)
    : sceneBox.getSize(new THREE.Vector3());
  const sceneRadius = Math.max(80, size.length() * 0.6);
  const rayDist = Math.max(500, sceneRadius * 3);

  return {
    bvh,
    mergedGeo,
    sharedEdges3D,
    hatch3D,
    sceneRadius,
    rayDist,
    dispose: () => {
      mergedGeo?.dispose();
    },
  };
}

function collectCurvedSilhouettesForDir(
  solids: SolidEntity[],
  sec: ReturnType<typeof resolveSectionPlane>,
  dir: THREE.Vector3
): Array<[THREE.Vector3, THREE.Vector3]> {
  const out: Array<[THREE.Vector3, THREE.Vector3]> = [];
  for (const solid of solids) {
    if (!solid.visible) continue;
    const asset = buildSolidAsset(solid);
    if (asset.meta.isConeLike || asset.meta.isSphere) {
      const worldMat = buildSolidWorldMatrix(solid);
      const sil = computeCurvedSilhouetteSegments(asset.meta, worldMat, dir);
      for (let i = 0; i + 5 < sil.length; i += 6) {
        const p0 = new THREE.Vector3(sil[i], sil[i + 1], sil[i + 2]);
        const p1 = new THREE.Vector3(sil[i + 3], sil[i + 4], sil[i + 5]);
        if (sec.enabled) {
          const clipped = clipSegmentByPlane(p0, p1, sec.origin, sec.normal);
          if (clipped) out.push(clipped);
        } else {
          out.push([p0, p1]);
        }
      }
    }
    disposeSolidAsset(asset);
  }
  return out;
}

export function computeExactDualHLR(
  solids: SolidEntity[],
  sectionState: SectionPlaneState
): DualHLRResult {
  const tStart = performance.now();
  const sec = resolveSectionPlane(sectionState);
  const prep = prepareHLRScene(solids, sectionState);

  const frontExtraEdges3D = collectCurvedSilhouettesForDir(
    solids,
    sec,
    new THREE.Vector3(0, 0, -1)
  );
  const topExtraEdges3D = collectCurvedSilhouettesForDir(
    solids,
    sec,
    new THREE.Vector3(0, -1, 0)
  );

  const front = runSingleViewHLR(
    prep.bvh,
    [...prep.sharedEdges3D, ...frontExtraEdges3D],
    prep.hatch3D,
    'front',
    prep.rayDist
  );
  const top = runSingleViewHLR(
    prep.bvh,
    [...prep.sharedEdges3D, ...topExtraEdges3D],
    prep.hatch3D,
    'top',
    prep.rayDist
  );

  prep.dispose();

  return {
    front,
    top,
    computeMs: Math.round((performance.now() - tStart) * 10) / 10,
  };
}

export function computeExactSideViewHLR(
  solids: SolidEntity[],
  sectionState: SectionPlaneState
): HLRViewResult {
  const sec = resolveSectionPlane(sectionState);
  const prep = prepareHLRScene(solids, sectionState);
  const sideExtraEdges3D = collectCurvedSilhouettesForDir(
    solids,
    sec,
    new THREE.Vector3(-1, 0, 0)
  );
  const side = runSingleViewHLR(
    prep.bvh,
    [...prep.sharedEdges3D, ...sideExtraEdges3D],
    prep.hatch3D,
    'side',
    prep.rayDist
  );
  prep.dispose();
  return side;
}

export interface PerspectiveHLRResult {
  segments: VectorSegment2D[];
  hatchSegments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  labels: Array<{ key: string; text: string; x: number; y: number }>;
  computeMs: number;
}

export function computeExactPerspectiveHLR(
  solids: SolidEntity[],
  sectionState: SectionPlaneState,
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  width: number,
  height: number
): PerspectiveHLRResult {
  const tStart = performance.now();
  const sec = resolveSectionPlane(sectionState);

  const mergedTriPositions: number[] = [];
  const worldGeomsForSlice: THREE.BufferGeometry[] = [];
  const edges3D: Array<[THREE.Vector3, THREE.Vector3]> = [];
  const labels: Array<{ key: string; text: string; x: number; y: number }> = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  camera.updateMatrixWorld();
  const camPos = camera.position.clone();
  const isOrtho = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
  const orthoViewDir = new THREE.Vector3();
  camera.getWorldDirection(orthoViewDir);

  const projectPx = (wp: THREE.Vector3): [number, number, boolean] => {
    const p = wp.clone().project(camera);
    const visibleInFrustum = p.z >= -1 && p.z <= 1;
    const x = (p.x * 0.5 + 0.5) * width;
    const y = (-p.y * 0.5 + 0.5) * height;
    return [x, y, visibleInFrustum];
  };

  for (const solid of solids) {
    if (!solid.visible) continue;
    const asset = buildSolidAsset(solid);
    const worldMat = buildSolidWorldMatrix(solid);

    const worldGeo = asset.geometry.clone();
    worldGeo.applyMatrix4(worldMat);
    worldGeomsForSlice.push(worldGeo);

    const pos = worldGeo.getAttribute('position');
    if (pos) {
      for (let i = 0; i + 2 < pos.count; i += 3) {
        vA.fromBufferAttribute(pos, i);
        vB.fromBufferAttribute(pos, i + 1);
        vC.fromBufferAttribute(pos, i + 2);
        if (sec.enabled) {
          const clipped = clipTriangleByPlane(vA, vB, vC, sec.origin, sec.normal);
          for (const tri of clipped) {
            mergedTriPositions.push(
              tri[0].x, tri[0].y, tri[0].z,
              tri[1].x, tri[1].y, tri[1].z,
              tri[2].x, tri[2].y, tri[2].z
            );
          }
        } else {
          mergedTriPositions.push(
            vA.x, vA.y, vA.z,
            vB.x, vB.y, vB.z,
            vC.x, vC.y, vC.z
          );
        }
      }
    }

    const edgePos = asset.edgesGeometry.getAttribute('position');
    if (edgePos) {
      for (let i = 0; i + 1 < edgePos.count; i += 2) {
        const p0 = new THREE.Vector3().fromBufferAttribute(edgePos, i).applyMatrix4(worldMat);
        const p1 = new THREE.Vector3().fromBufferAttribute(edgePos, i + 1).applyMatrix4(worldMat);
        if (sec.enabled) {
          const clipped = clipSegmentByPlane(p0, p1, sec.origin, sec.normal);
          if (clipped) edges3D.push(clipped);
        } else {
          edges3D.push([p0, p1]);
        }
      }
    }

    if (asset.meta.isConeLike || asset.meta.isSphere) {
      const solidCenter = asset.meta.baseCenterLocal
        .clone()
        .lerp(asset.meta.topCenterLocal, 0.5)
        .applyMatrix4(worldMat);
      const pViewDir = isOrtho ? orthoViewDir : solidCenter.sub(camPos).normalize();
      const pSil = computeCurvedSilhouetteSegments(asset.meta, worldMat, pViewDir);
      for (let i = 0; i + 5 < pSil.length; i += 6) {
        const p0 = new THREE.Vector3(pSil[i], pSil[i + 1], pSil[i + 2]);
        const p1 = new THREE.Vector3(pSil[i + 3], pSil[i + 4], pSil[i + 5]);
        if (sec.enabled) {
          const clipped = clipSegmentByPlane(p0, p1, sec.origin, sec.normal);
          if (clipped) edges3D.push(clipped);
        } else {
          edges3D.push([p0, p1]);
        }
      }
    }

    for (const fv of asset.featureVertices) {
      const wp = fv.localPos.clone().applyMatrix4(worldMat);
      const [lx, ly, inFrustum] = projectPx(wp);
      if (inFrustum && lx >= 8 && lx <= width - 8 && ly >= 8 && ly <= height - 8) {
        labels.push({ key: `${fv.id}-p3d`, text: fv.baseLabel, x: lx, y: ly });
      }
    }

    disposeSolidAsset(asset);
  }

  const hatch3D: Array<[THREE.Vector3, THREE.Vector3]> = [];
  if (sec.enabled && worldGeomsForSlice.length > 0) {
    const slice = computeSectionSlice(worldGeomsForSlice, sec.origin, sec.normal);
    const bPos = slice.boundaryLinesGeometry.getAttribute('position');
    if (bPos) {
      for (let i = 0; i + 1 < bPos.count; i += 2) {
        edges3D.push([
          new THREE.Vector3().fromBufferAttribute(bPos, i),
          new THREE.Vector3().fromBufferAttribute(bPos, i + 1),
        ]);
      }
    }
    const hPos = slice.hatchLinesGeometry.getAttribute('position');
    if (hPos) {
      for (let i = 0; i + 1 < hPos.count; i += 2) {
        hatch3D.push([
          new THREE.Vector3().fromBufferAttribute(hPos, i),
          new THREE.Vector3().fromBufferAttribute(hPos, i + 1),
        ]);
      }
    }
    const cPos = slice.capMeshGeometry.getAttribute('position');
    if (cPos) {
      for (let i = 0; i + 2 < cPos.count; i += 3) {
        mergedTriPositions.push(
          cPos.getX(i), cPos.getY(i), cPos.getZ(i),
          cPos.getX(i + 1), cPos.getY(i + 1), cPos.getZ(i + 1),
          cPos.getX(i + 2), cPos.getY(i + 2), cPos.getZ(i + 2)
        );
      }
    }
    slice.boundaryLinesGeometry.dispose();
    slice.hatchLinesGeometry.dispose();
    slice.capMeshGeometry.dispose();
  }

  for (const g of worldGeomsForSlice) g.dispose();

  let bvh: MeshBVH | null = null;
  let mergedGeo: THREE.BufferGeometry | null = null;
  if (mergedTriPositions.length >= 9) {
    mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(mergedTriPositions, 3)
    );
    bvh = new MeshBVH(mergedGeo);
  }

  const ray = new THREE.Ray();
  const dirTmp = new THREE.Vector3();
  const ptTmp = new THREE.Vector3();
  const originTmp = new THREE.Vector3();
  const orthoRayDist = 500;

  const isPointHidden = (p: THREE.Vector3): boolean => {
    if (!bvh) return false;
    if (isOrtho) {
      originTmp.copy(p).addScaledVector(orthoViewDir, -orthoRayDist);
      ray.origin.copy(originTmp);
      ray.direction.copy(orthoViewDir);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
      if (!hit) return false;
      return hit.distance < orthoRayDist - 0.18;
    }
    dirTmp.copy(p).sub(camPos);
    const dist = dirTmp.length();
    if (dist < 1e-4) return false;
    dirTmp.divideScalar(dist);
    ray.origin.copy(camPos);
    ray.direction.copy(dirTmp);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    if (!hit) return false;
    return hit.distance < dist - 0.18;
  };

  const segments: VectorSegment2D[] = [];
  for (const [a, b] of edges3D) {
    const len = a.distanceTo(b);
    if (len < 1e-4) continue;

    const steps = Math.max(8, Math.min(64, Math.ceil(len / 2.2)));
    const visSamples: boolean[] = [];
    for (let i = 0; i <= steps; i++) {
      ptTmp.lerpVectors(a, b, i / steps);
      visSamples.push(!isPointHidden(ptTmp));
    }

    const splitTs: Array<{ t: number; visible: boolean }> = [
      { t: 0, visible: visSamples[0] },
    ];
    for (let i = 0; i < steps; i++) {
      if (visSamples[i] !== visSamples[i + 1]) {
        let lo = i / steps;
        let hi = (i + 1) / steps;
        const leftVis = visSamples[i];
        for (let iter = 0; iter < 8; iter++) {
          const mid = (lo + hi) * 0.5;
          ptTmp.lerpVectors(a, b, mid);
          const midVis = !isPointHidden(ptTmp);
          if (midVis === leftVis) lo = mid;
          else hi = mid;
        }
        splitTs.push({ t: (lo + hi) * 0.5, visible: visSamples[i + 1] });
      }
    }

    for (let k = 0; k < splitTs.length; k++) {
      const t0 = splitTs[k].t;
      const t1 = k + 1 < splitTs.length ? splitTs[k + 1].t : 1.0;
      if (t1 - t0 < 1e-4) continue;
      const p0 = new THREE.Vector3().lerpVectors(a, b, t0);
      const p1 = new THREE.Vector3().lerpVectors(a, b, t1);
      const [x1, y1, vis1] = projectPx(p0);
      const [x2, y2, vis2] = projectPx(p1);
      if (!vis1 && !vis2) continue;
      if (Math.hypot(x2 - x1, y2 - y1) < 0.4) continue;
      segments.push({ x1, y1, x2, y2, hidden: !splitTs[k].visible });
    }
  }

  const hatchSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const [a, b] of hatch3D) {
    const [x1, y1, vis1] = projectPx(a);
    const [x2, y2, vis2] = projectPx(b);
    if (!vis1 && !vis2) continue;
    if (Math.hypot(x2 - x1, y2 - y1) < 0.4) continue;
    hatchSegments.push({ x1, y1, x2, y2 });
  }

  mergedGeo?.dispose();

  return {
    segments,
    hatchSegments,
    labels,
    computeMs: Math.round((performance.now() - tStart) * 10) / 10,
  };
}
