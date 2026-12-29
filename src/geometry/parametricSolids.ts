import * as THREE from 'three';
import type { PivotMode, SolidEntity } from '../types/scene';
import { buildCsgGeometry } from './csgBuilder';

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

  // Put leftmost base edge (vertices 0 and 1) parallel to Z axis at x = -rBot * cos(PI/N)
  // so shifting by +rBot * cos(PI/N) places that edge at X = 0 for clean positive tiltZ onto HP.
  const startAngle = Math.PI - Math.PI / N;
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
    solid.kind === 'cylinder'
      ? rBot
      : solid.kind === 'cone'
        ? 0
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

function buildRectangularSolid(solid: SolidEntity): BuiltSolidAsset {
  const w = Math.max(4, solid.params.baseEdge ?? 42);
  const d = Math.max(4, solid.params.baseDepth ?? 26);
  const h = Math.max(4, solid.params.height ?? 62);
  const isPyramid = solid.kind === 'rectangular_pyramid';

  const hw = w * 0.5;
  const hd = d * 0.5;
  const pivotOffset =
    solid.transform.pivotMode === 'centroid'
      ? new THREE.Vector3(0, isPyramid ? -h * 0.25 : -h * 0.5, 0)
      : solid.transform.pivotMode === 'base_edge' ||
          solid.transform.pivotMode === 'base_corner'
        ? new THREE.Vector3(-hw, 0, 0)
        : new THREE.Vector3(0, 0, 0);

  const botVerts = [
    new THREE.Vector3(-hw, 0, hd).add(pivotOffset),
    new THREE.Vector3(hw, 0, hd).add(pivotOffset),
    new THREE.Vector3(hw, 0, -hd).add(pivotOffset),
    new THREE.Vector3(-hw, 0, -hd).add(pivotOffset),
  ];

  const positions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  // Bottom cap (CCW looking from -Y: 0 -> 2 -> 1, 0 -> 3 -> 2)
  pushTri(botVerts[0], botVerts[2], botVerts[1]);
  pushTri(botVerts[0], botVerts[3], botVerts[2]);

  const featureVertices: LabeledFeatureVertex[] = botVerts.map((v, i) => ({
    id: `${solid.id}-b-${i}`,
    baseLabel: String.fromCharCode(97 + i),
    localPos: v.clone(),
    isTop: false,
  }));

  if (isPyramid) {
    const apex = new THREE.Vector3(0, h, 0).add(pivotOffset);
    for (let i = 0; i < 4; i++) {
      pushTri(botVerts[i], botVerts[(i + 1) % 4], apex);
    }
    featureVertices.push({
      id: `${solid.id}-apex`,
      baseLabel: 'o',
      localPos: apex.clone(),
      isTop: true,
    });
  } else {
    const topVerts = [
      new THREE.Vector3(-hw, h, hd).add(pivotOffset),
      new THREE.Vector3(hw, h, hd).add(pivotOffset),
      new THREE.Vector3(hw, h, -hd).add(pivotOffset),
      new THREE.Vector3(-hw, h, -hd).add(pivotOffset),
    ];
    pushTri(topVerts[0], topVerts[1], topVerts[2]);
    pushTri(topVerts[0], topVerts[2], topVerts[3]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      pushTri(botVerts[i], botVerts[j], topVerts[j]);
      pushTri(botVerts[i], topVerts[j], topVerts[i]);
    }
    topVerts.forEach((v, i) => {
      featureVertices.push({
        id: `${solid.id}-t-${i}`,
        baseLabel: `${i + 1}`,
        localPos: v.clone(),
        isTop: true,
      });
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const edgesGeometry = new THREE.EdgesGeometry(geometry, 1);

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry: null,
    featureVertices,
    meta: {
      isConeLike: false,
      isSphere: false,
      baseCenterLocal: new THREE.Vector3(0, 0, 0).add(pivotOffset),
      topCenterLocal: new THREE.Vector3(0, h, 0).add(pivotOffset),
      baseRadius: Math.hypot(hw, hd),
      topRadius: isPyramid ? 0 : Math.hypot(hw, hd),
    },
  };
}

function buildCsgSolid(solid: SolidEntity): BuiltSolidAsset {
  const geometry = buildCsgGeometry(
    solid.params.csgOps ?? [],
    solid.transform.pivotMode
  );
  const edgesGeometry = new THREE.EdgesGeometry(geometry, 20);
  const box = geometry.boundingBox ?? new THREE.Box3();
  const center = box.getCenter(new THREE.Vector3());

  return {
    geometry,
    edgesGeometry,
    wireOverlayGeometry: null,
    featureVertices: [
      {
        id: `${solid.id}-base-center`,
        baseLabel: 'c',
        localPos: new THREE.Vector3(center.x, box.min.y, center.z),
        isTop: false,
      },
      {
        id: `${solid.id}-top-center`,
        baseLabel: 'o',
        localPos: new THREE.Vector3(center.x, box.max.y, center.z),
        isTop: true,
      },
    ],
    meta: {
      isConeLike: false,
      isSphere: false,
      baseCenterLocal: new THREE.Vector3(center.x, box.min.y, center.z),
      topCenterLocal: new THREE.Vector3(center.x, box.max.y, center.z),
      baseRadius: Math.max(10, (box.max.x - box.min.x) * 0.5),
      topRadius: Math.max(10, (box.max.x - box.min.x) * 0.5),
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
    case 'rectangular_prism':
    case 'rectangular_pyramid':
      return buildRectangularSolid(solid);
    case 'cylinder':
    case 'cone':
    case 'cone_frustum':
      return buildConeOrFrustum(solid);
    case 'csg_block':
      return buildCsgSolid(solid);
    case 'sphere':
      return buildSphere(solid);
  }
}

export function disposeSolidAsset(asset: BuiltSolidAsset | null | undefined): void {
  if (!asset) return;
  asset.geometry.dispose();
  asset.edgesGeometry.dispose();
  asset.wireOverlayGeometry?.dispose();
}
