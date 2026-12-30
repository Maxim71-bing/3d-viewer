import * as THREE from 'three';
import type { PivotMode, SolidEntity } from '../types/scene';

export interface LabeledFeatureVertex {
  id: string;
  baseLabel: string; // e.g. 'a', 'b', 'c' or '1', '2', 'o'
  localPos: THREE.Vector3;
  isTop: boolean;
}

export interface ConeAnalyticalMeta {
  isConeLike: boolean;
  isSphere: boolean;
  baseCenterLocal: THREE.Vector3;
  topCenterLocal: THREE.Vector3;
  baseRadius: number;
  topRadius: number;
}

export interface BuiltSolidAsset {
  geometry: THREE.BufferGeometry;
  edgesGeometry: THREE.BufferGeometry;
  wireOverlayGeometry: THREE.BufferGeometry | null; // Sphere equator/meridians
  featureVertices: LabeledFeatureVertex[];
  meta: ConeAnalyticalMeta;
}

function getPivotOffset(
  pivotMode: PivotMode,
  height: number,
  rBot: number,
  rTop: number,
  edgeOffsetX: number
): THREE.Vector3 {
  if (pivotMode === 'centroid') {
    const denom = rBot * rBot + rBot * rTop + rTop * rTop;
    const cy = denom > 1e-6
      ? (height * (rBot * rBot + 2 * rBot * rTop + 3 * rTop * rTop)) / (4 * denom)
      : height * 0.5;
    return new THREE.Vector3(0, -cy, 0);
  }
  if (pivotMode === 'base_edge') {
    return new THREE.Vector3(edgeOffsetX, 0, 0);
  }
  if (pivotMode === 'base_corner') {
    return new THREE.Vector3(rBot, 0, 0);
  }
  return new THREE.Vector3(0, 0, 0);
}

function buildPolygonalSolid(solid: SolidEntity): BuiltSolidAsset {
  const isCube = solid.kind === 'cube';
  const N = isCube ? 4 : Math.max(3, Math.min(24, Math.round(solid.params.sides ?? 6)));
  const aBot = Math.max(2, solid.params.baseEdge ?? (isCube ? 40 : 30));
  const h = isCube ? aBot : Math.max(2, solid.params.height ?? 65);

  let aTop = aBot;
  if (solid.kind === 'pyramid') {
    aTop = 0;
  } else if (solid.kind === 'pyramid_frustum') {
    aTop = Math.max(0.5, solid.params.topEdge ?? aBot * 0.5);
  }

  const sinHalf = Math.sin(Math.PI / N);
  const cosHalf = Math.cos(Math.PI / N);
  const rBot = aBot / (2 * sinHalf);
  const rTop = aTop > 0 ? aTop / (2 * sinHalf) : 0;

  // For base_corner, bake the azimuth offset directly into startAngle so vertex 0 is at (-rBot, 0, 0)
  // and rotationDeg[1] stays 0 during Stage 1 & 2.
  const isCornerPivot = solid.transform.pivotMode === 'base_corner';
  const startAngle = isCornerPivot ? Math.PI : Math.PI - Math.PI / N;
  const edgeOffsetX = rBot * cosHalf;
  const pivotOffset = getPivotOffset(
    solid.transform.pivotMode,
    h,
    rBot,
    rTop,
    edgeOffsetX
  );

  const botRing: THREE.Vector3[] = [];
  const topRing: THREE.Vector3[] = [];

  for (let i = 0; i < N; i++) {
    const theta = startAngle + (i * 2 * Math.PI) / N;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    botRing.push(new THREE.Vector3(rBot * c, 0, rBot * s).add(pivotOffset));
    if (rTop > 0) {
      topRing.push(new THREE.Vector3(rTop * c, h, rTop * s).add(pivotOffset));
    }
  }

  const botCenter = new THREE.Vector3(0, 0, 0).add(pivotOffset);
  const apex = new THREE.Vector3(0, h, 0).add(pivotOffset);

  const positions: number[] = [];
  const pushTri = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3) => {
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  };

  // Bottom cap (outward normal = -Y)
  for (let i = 0; i < N; i++) {
    const b0 = botRing[i];
    const b1 = botRing[(i + 1) % N];
    pushTri(botCenter, b0, b1);
  }

  if (rTop === 0) {
    // Pyramid side faces: single apex vertex -> no degenerate zero-area triangles
    for (let i = 0; i < N; i++) {
      const b0 = botRing[i];
      const b1 = botRing[(i + 1) % N];
      pushTri(b0, apex, b1);
    }
  } else {
    // Side quads split into two triangles (outward normals)
    for (let i = 0; i < N; i++) {
      const next = (i + 1) % N;
      const b0 = botRing[i];
      const b1 = botRing[next];
      const t0 = topRing[i];
      const t1 = topRing[next];
      pushTri(b0, t0, b1);
      pushTri(b1, t0, t1);
    }
    // Top cap (outward normal = +Y)
    for (let i = 0; i < N; i++) {
      const t0 = topRing[i];
      const t1 = topRing[(i + 1) % N];
      pushTri(apex, t1, t0);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Already non-indexed; compute crisp flat face normals per triangle
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const edgesGeometry = new THREE.EdgesGeometry(geometry, 1);

  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const featureVertices: LabeledFeatureVertex[] = [];
  for (let i = 0; i < N; i++) {
    const baseChar = i < letters.length ? letters[i] : `v${i + 1}`;
    featureVertices.push({
      id: `${solid.id}-bot-${i}`,
      baseLabel: baseChar,
      localPos: botRing[i].clone(),
      isTop: false,
    });
  }
  if (rTop === 0) {
    featureVertices.push({
      id: `${solid.id}-apex`,
      baseLabel: 'o',
      localPos: apex.clone(),
      isTop: true,
    });
  } else {
    for (let i = 0; i < N; i++) {
      featureVertices.push({
        id: `${solid.id}-top-${i}`,
        baseLabel: `${i + 1}`,
        localPos: topRing[i].clone(),
        isTop: true,
      });
    }
  }

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry: null,
    featureVertices,
    meta: {
      isConeLike: false,
      isSphere: false,
      baseCenterLocal: botCenter,
      topCenterLocal: apex,
      baseRadius: rBot,
      topRadius: rTop,
    },
  };
}

function buildConeOrFrustum(solid: SolidEntity): BuiltSolidAsset {
  const segs = 72;
  const rBot = Math.max(2, solid.params.baseRadius ?? 28);
  const rTop =
    solid.kind === 'cone'
      ? 0
      : solid.kind === 'cylinder'
        ? rBot
        : Math.max(0.5, solid.params.topRadius ?? rBot * 0.45);
  const h = Math.max(2, solid.params.height ?? 70);

  const pivotOffset = getPivotOffset(solid.transform.pivotMode, h, rBot, rTop, rBot);

  const positions: number[] = [];
  const normals: number[] = [];

  const pushVert = (p: THREE.Vector3, n: THREE.Vector3) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
  };

  // Analytical slope for outward side normal
  const dr = rBot - rTop;
  const slantLen = Math.hypot(h, dr);
  const ny = slantLen > 1e-6 ? dr / slantLen : 0;
  const nr = slantLen > 1e-6 ? h / slantLen : 1;

  const botCenter = new THREE.Vector3(0, 0, 0).add(pivotOffset);
  const topCenter = new THREE.Vector3(0, h, 0).add(pivotOffset);
  const downN = new THREE.Vector3(0, -1, 0);
  const upN = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < segs; i++) {
    const t0 = (i * 2 * Math.PI) / segs;
    const t1 = ((i + 1) * 2 * Math.PI) / segs;
    const c0 = Math.cos(t0);
    const s0 = Math.sin(t0);
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);

    const b0 = new THREE.Vector3(rBot * c0, 0, rBot * s0).add(pivotOffset);
    const b1 = new THREE.Vector3(rBot * c1, 0, rBot * s1).add(pivotOffset);

    // Bottom cap (flat normal -Y)
    pushVert(botCenter, downN);
    pushVert(b0, downN);
    pushVert(b1, downN);

    const n0 = new THREE.Vector3(nr * c0, ny, nr * s0).normalize();
    const n1 = new THREE.Vector3(nr * c1, ny, nr * s1).normalize();

    if (rTop === 0) {
      // Cone side triangle with smooth radial normals at base and averaged apex normal
      const tMid = (t0 + t1) * 0.5;
      const nApex = new THREE.Vector3(
        nr * Math.cos(tMid),
        ny,
        nr * Math.sin(tMid)
      ).normalize();
      pushVert(b0, n0);
      pushVert(topCenter, nApex);
      pushVert(b1, n1);
    } else {
      const top0 = new THREE.Vector3(rTop * c0, h, rTop * s0).add(pivotOffset);
      const top1 = new THREE.Vector3(rTop * c1, h, rTop * s1).add(pivotOffset);

      pushVert(b0, n0);
      pushVert(top0, n0);
      pushVert(b1, n1);

      pushVert(b1, n1);
      pushVert(top0, n0);
      pushVert(top1, n1);

      // Top cap (flat normal +Y)
      pushVert(topCenter, upN);
      pushVert(top1, upN);
      pushVert(top0, upN);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Sharp circular rims (top & bottom) via threshold 25 deg
  const edgesGeometry = new THREE.EdgesGeometry(geometry, 25);

  const featureVertices: LabeledFeatureVertex[] = [
    {
      id: `${solid.id}-base-center`,
      baseLabel: 'c',
      localPos: botCenter.clone(),
      isTop: false,
    },
    {
      id: `${solid.id}-top-center`,
      baseLabel: rTop === 0 ? 'o' : 'o₁',
      localPos: topCenter.clone(),
      isTop: true,
    },
  ];

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry: null,
    featureVertices,
    meta: {
      isConeLike: true,
      isSphere: false,
      baseCenterLocal: botCenter,
      topCenterLocal: topCenter,
      baseRadius: rBot,
      topRadius: rTop,
    },
  };
}

function buildSphere(solid: SolidEntity): BuiltSolidAsset {
  const r = Math.max(3, solid.params.baseRadius ?? 24);
  const pivotOffset =
    solid.transform.pivotMode === 'centroid'
      ? new THREE.Vector3(0, 0, 0)
      : solid.transform.pivotMode === 'base_edge'
        ? new THREE.Vector3(r, r, 0)
        : new THREE.Vector3(0, r, 0);

  const indexed = new THREE.SphereGeometry(r, 48, 32);
  indexed.translate(pivotOffset.x, pivotOffset.y, pivotOffset.z);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Empty sharp-edge geometry; curved silhouette contour + meridian wireframe handle 2D/3D legibility
  const edgesGeometry = new THREE.BufferGeometry();
  edgesGeometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));

  // Equator + Prime Meridian + Cross Meridian overlay so rotation is visually legible
  const ringPts: number[] = [];
  const segs = 64;
  for (let i = 0; i < segs; i++) {
    const a0 = (i * 2 * Math.PI) / segs;
    const a1 = ((i + 1) * 2 * Math.PI) / segs;
    // Equator (XZ)
    ringPts.push(
      r * Math.cos(a0) + pivotOffset.x,
      pivotOffset.y,
      r * Math.sin(a0) + pivotOffset.z,
      r * Math.cos(a1) + pivotOffset.x,
      pivotOffset.y,
      r * Math.sin(a1) + pivotOffset.z
    );
    // Prime Meridian (XY)
    ringPts.push(
      r * Math.cos(a0) + pivotOffset.x,
      r * Math.sin(a0) + pivotOffset.y,
      pivotOffset.z,
      r * Math.cos(a1) + pivotOffset.x,
      r * Math.sin(a1) + pivotOffset.y,
      pivotOffset.z
    );
    // Secondary Meridian (YZ)
    ringPts.push(
      pivotOffset.x,
      r * Math.cos(a0) + pivotOffset.y,
      r * Math.sin(a0) + pivotOffset.z,
      pivotOffset.x,
      r * Math.cos(a1) + pivotOffset.y,
      r * Math.sin(a1) + pivotOffset.z
    );
  }
  const wireOverlayGeometry = new THREE.BufferGeometry();
  wireOverlayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry,
    featureVertices: [
      {
        id: `${solid.id}-center`,
        baseLabel: 'o',
        localPos: pivotOffset.clone(),
        isTop: true,
      },
    ],
    meta: {
      isConeLike: false,
      isSphere: true,
      baseCenterLocal: pivotOffset.clone(),
      topCenterLocal: pivotOffset.clone(),
      baseRadius: r,
      topRadius: r,
    },
  };
}

function buildHemisphere(solid: SolidEntity): BuiltSolidAsset {
  const r = Math.max(4, solid.params.baseRadius ?? 30);
  const inverted = solid.params.inverted ?? false;
  const segs = 36;
  const latSegs = 16;

  // Profile in XY (x >= 0) revolved around Y axis
  const profile: THREE.Vector2[] = [];
  if (inverted) {
    // Bowl resting on bottom pole (0, 0) with flat circular rim at y = r
    for (let i = 0; i <= latSegs; i++) {
      const phi = -Math.PI * 0.5 + (i * Math.PI * 0.5) / latSegs;
      profile.push(new THREE.Vector2(r * Math.cos(phi), r + r * Math.sin(phi)));
    }
    profile.push(new THREE.Vector2(0, r));
  } else {
    // Standard dome resting on flat circular base at y = 0, pole at y = r
    profile.push(new THREE.Vector2(0, 0));
    for (let i = 0; i <= latSegs; i++) {
      const phi = (i * Math.PI * 0.5) / latSegs;
      profile.push(new THREE.Vector2(r * Math.cos(phi), r * Math.sin(phi)));
    }
  }

  const indexed = new THREE.LatheGeometry(profile, segs);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  const pivotOffset = getPivotOffset(solid.transform.pivotMode, r, r, r, -r);
  geometry.translate(pivotOffset.x, pivotOffset.y, pivotOffset.z);
  geometry.computeVertexNormals();

  const edgesGeometry = new THREE.EdgesGeometry(geometry, 35);

  const rimY = (inverted ? r : 0) + pivotOffset.y;
  const ringPts: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i * 2 * Math.PI) / segs;
    const a1 = ((i + 1) * 2 * Math.PI) / segs;
    ringPts.push(
      r * Math.cos(a0) + pivotOffset.x,
      rimY,
      r * Math.sin(a0) + pivotOffset.z,
      r * Math.cos(a1) + pivotOffset.x,
      rimY,
      r * Math.sin(a1) + pivotOffset.z
    );
  }
  const wireOverlayGeometry = new THREE.BufferGeometry();
  wireOverlayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry,
    featureVertices: [
      {
        id: `${solid.id}-center`,
        baseLabel: 'o',
        localPos: new THREE.Vector3(pivotOffset.x, rimY, pivotOffset.z),
        isTop: inverted,
      },
    ],
    meta: {
      isConeLike: true,
      isSphere: false,
      baseCenterLocal: new THREE.Vector3(pivotOffset.x, pivotOffset.y, pivotOffset.z),
      topCenterLocal: new THREE.Vector3(pivotOffset.x, pivotOffset.y + r, pivotOffset.z),
      baseRadius: inverted ? 0 : r,
      topRadius: inverted ? r : 0,
    },
  };
}

export function buildSolidAsset(solid: SolidEntity): BuiltSolidAsset {
  switch (solid.kind) {
    case 'cube':
    case 'prism':
    case 'pyramid':
    case 'pyramid_frustum':
      return buildPolygonalSolid(solid);
    case 'cone':
    case 'cone_frustum':
    case 'cylinder':
      return buildConeOrFrustum(solid);
    case 'sphere':
      return buildSphere(solid);
    case 'hemisphere':
      return buildHemisphere(solid);
    default:
      // Never return undefined on malformed/legacy JSON imports
      return buildPolygonalSolid({ ...solid, kind: 'cube' });
  }
}

export function disposeSolidAsset(asset: BuiltSolidAsset | null | undefined): void {
  if (!asset) return;
  asset.geometry.dispose();
  asset.edgesGeometry.dispose();
  asset.wireOverlayGeometry?.dispose();
}
