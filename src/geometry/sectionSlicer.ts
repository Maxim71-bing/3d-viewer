import * as THREE from 'three';
import type { SectionPlaneState } from '../types/scene';

export interface SectionPlaneInfo {
  enabled: boolean;
  origin: THREE.Vector3;
  normal: THREE.Vector3; // Points toward the DISCARDED side
}

export function resolveSectionPlane(state: SectionPlaneState): SectionPlaneInfo {
  if (!state.enabled) {
    return {
      enabled: false,
      origin: new THREE.Vector3(0, 0, 0),
      normal: new THREE.Vector3(0, 1, 0),
    };
  }

  let origin: THREE.Vector3;
  let normal: THREE.Vector3;

  if (state.axis === 'horizontal') {
    origin = new THREE.Vector3(0, state.positionMm, 0);
    normal = new THREE.Vector3(0, 1, 0);
  } else if (state.axis === 'vertical_vp') {
    origin = new THREE.Vector3(0, 0, state.positionMm);
    normal = new THREE.Vector3(0, 0, 1);
  } else {
    // Inclined cutting plane (perpendicular to VP, inclined to HP at tiltDeg around Z)
    const rad = THREE.MathUtils.degToRad(state.tiltDeg);
    origin = new THREE.Vector3(0, state.positionMm, 0);
    normal = new THREE.Vector3(-Math.sin(rad), Math.cos(rad), 0).normalize();
  }

  if (state.flip) {
    normal.negate();
  }

  return { enabled: true, origin, normal };
}

export interface SectionSliceResult {
  boundaryLinesGeometry: THREE.BufferGeometry;
  hatchLinesGeometry: THREE.BufferGeometry;
  capMeshGeometry: THREE.BufferGeometry;
}

/**
 * Slices a list of world-transformed geometries against a cutting plane,
 * producing exact cut-boundary segments, 45-degree engineering hatch lines,
 * and a semi-transparent section cap mesh.
 */
export function computeSectionSlice(
  worldGeometries: THREE.BufferGeometry[],
  planeOrigin: THREE.Vector3,
  planeNormal: THREE.Vector3
): SectionSliceResult {
  const n = planeNormal.clone().normalize();
  // Build orthonormal basis (u, v) on the cutting plane
  const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(ref, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();

  const boundaryPts: number[] = [];
  const hatchPts: number[] = [];
  const capPositions: number[] = [];
  const capNormals: number[] = [];

  const to2D = (p: THREE.Vector3): [number, number] => {
    const d = p.clone().sub(planeOrigin);
    return [d.dot(u), d.dot(v)];
  };

  const to3D = (x: number, y: number): THREE.Vector3 => {
    return planeOrigin
      .clone()
      .addScaledVector(u, x)
      .addScaledVector(v, y)
      .addScaledVector(n, -0.05); // Tiny inward offset to avoid z-fighting
  };

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();

  for (const geom of worldGeometries) {
    const pos = geom.getAttribute('position');
    if (!pos || pos.count < 3) continue;

    const segments2D: Array<[[number, number], [number, number]]> = [];

    for (let i = 0; i + 2 < pos.count; i += 3) {
      pA.fromBufferAttribute(pos, i);
      pB.fromBufferAttribute(pos, i + 1);
      pC.fromBufferAttribute(pos, i + 2);

      const dA = pA.clone().sub(planeOrigin).dot(n);
      const dB = pB.clone().sub(planeOrigin).dot(n);
      const dC = pC.clone().sub(planeOrigin).dot(n);

      const eps = 1e-4;
      const hits: THREE.Vector3[] = [];

      const checkEdge = (v1: THREE.Vector3, v2: THREE.Vector3, d1: number, d2: number) => {
        if ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) {
          const t = d1 / (d1 - d2);
          hits.push(new THREE.Vector3().lerpVectors(v1, v2, t));
        } else if (Math.abs(d1) <= eps && Math.abs(d2) > eps) {
          hits.push(v1.clone());
        }
      };

      checkEdge(pA, pB, dA, dB);
      checkEdge(pB, pC, dB, dC);
      checkEdge(pC, pA, dC, dA);

      if (hits.length >= 2) {
        const a3 = hits[0];
        const b3 = hits[1];
        if (a3.distanceToSquared(b3) > 1e-5) {
          const a2 = to2D(a3);
          const b2 = to2D(b3);
          segments2D.push([a2, b2]);
          const wa = to3D(a2[0], a2[1]);
          const wb = to3D(b2[0], b2[1]);
          boundaryPts.push(wa.x, wa.y, wa.z, wb.x, wb.y, wb.z);
        }
      }
    }

    if (segments2D.length < 3) continue;

    // Order segments into closed loops for cap triangulation and clean hatch scanlines
    // Compute 2D bounding box and scanline 45-degree hatch lines using odd-even rule!
    let minS = Infinity;
    let maxS = -Infinity;
    const cos45 = Math.SQRT1_2;
    const sin45 = Math.SQRT1_2;

    const rotSegments = segments2D.map(([p0, p1]) => {
      const r0: [number, number] = [
        p0[0] * cos45 + p0[1] * sin45,
        -p0[0] * sin45 + p0[1] * cos45,
      ];
      const r1: [number, number] = [
        p1[0] * cos45 + p1[1] * sin45,
        -p1[0] * sin45 + p1[1] * cos45,
      ];
      minS = Math.min(minS, r0[1], r1[1]);
      maxS = Math.max(maxS, r0[1], r1[1]);
      return [r0, r1] as const;
    });

    const hatchStep = 4.5; // 4.5 mm engineering hatch spacing
    for (let y = minS + hatchStep * 0.5; y < maxS; y += hatchStep) {
      const xs: number[] = [];
      for (const [a, b] of rotSegments) {
        const y0 = a[1];
        const y1 = b[1];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          const t = (y - y0) / (y1 - y0);
          xs.push(a[0] + t * (b[0] - a[0]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = xs[k];
        const x1 = xs[k + 1];
        if (x1 - x0 < 0.4) continue;
        const u0 = x0 * cos45 - y * sin45;
        const v0 = x0 * sin45 + y * cos45;
        const u1 = x1 * cos45 - y * sin45;
        const v1 = x1 * sin45 + y * cos45;
        const p0 = to3D(u0, v0);
        const p1 = to3D(u1, v1);
        hatchPts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }

    // Build cap fill via scanline quads or centroid fan per connected loop
    // Stitch loops greedily by endpoint proximity for accurate concave/convex cap fill
    const used = new Array<boolean>(segments2D.length).fill(false);
    const epsSq = 0.08 * 0.08;
    const distSq2 = (a: [number, number], b: [number, number]) =>
      (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);

    for (let startIdx = 0; startIdx < segments2D.length; startIdx++) {
      if (used[startIdx]) continue;
      used[startIdx] = true;
      const poly: [number, number][] = [segments2D[startIdx][0], segments2D[startIdx][1]];

      let progress = true;
      while (progress) {
        progress = false;
        const tail = poly[poly.length - 1];
        if (poly.length > 2 && distSq2(tail, poly[0]) < epsSq) break;

        let bestIdx = -1;
        let bestDist = epsSq;
        let flipSeg = false;

        for (let j = 0; j < segments2D.length; j++) {
          if (used[j]) continue;
          const d0 = distSq2(tail, segments2D[j][0]);
          const d1 = distSq2(tail, segments2D[j][1]);
          if (d0 < bestDist) {
            bestDist = d0;
            bestIdx = j;
            flipSeg = false;
          }
          if (d1 < bestDist) {
            bestDist = d1;
            bestIdx = j;
            flipSeg = true;
          }
        }

        if (bestIdx !== -1) {
          used[bestIdx] = true;
          poly.push(flipSeg ? segments2D[bestIdx][0] : segments2D[bestIdx][1]);
          progress = true;
        }
      }

      if (poly.length >= 3) {
        // Use THREE.ShapeUtils.triangulateShape for exact concave/convex 2D polygon triangulation
        const contour = poly.map((p) => new THREE.Vector2(p[0], p[1]));
        const tris = THREE.ShapeUtils.triangulateShape(contour, []);
        for (const [i0, i1, i2] of tris) {
          const v0 = to3D(poly[i0][0], poly[i0][1]);
          const v1 = to3D(poly[i1][0], poly[i1][1]);
          const v2 = to3D(poly[i2][0], poly[i2][1]);
          capPositions.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
          capNormals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
        }
      }
    }
  }

  const boundaryLinesGeometry = new THREE.BufferGeometry();
  boundaryLinesGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(boundaryPts, 3)
  );

  const hatchLinesGeometry = new THREE.BufferGeometry();
  hatchLinesGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(hatchPts, 3)
  );

  const capMeshGeometry = new THREE.BufferGeometry();
  capMeshGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(capPositions, 3)
  );
  capMeshGeometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(capNormals, 3)
  );

  return { boundaryLinesGeometry, hatchLinesGeometry, capMeshGeometry };
}
