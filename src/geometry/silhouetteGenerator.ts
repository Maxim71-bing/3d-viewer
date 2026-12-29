import * as THREE from 'three';
import type { ConeAnalyticalMeta } from './parametricSolids';

/**
 * Computes exact 3D silhouette/extreme-generator segments in WORLD space
 * for curved solids (cones, cone frustums, spheres) given a view direction `viewDir`
 * (unit vector pointing FROM camera TOWARD scene).
 */
export function computeCurvedSilhouetteSegments(
  meta: ConeAnalyticalMeta,
  worldMatrix: THREE.Matrix4,
  viewDir: THREE.Vector3,
  camPos?: THREE.Vector3
): Float32Array {
  const D = viewDir.clone().normalize();

  if (meta.isSphere) {
    // Extract uniform scale / radius from worldMatrix
    const center = meta.baseCenterLocal.clone().applyMatrix4(worldMatrix);
    const scaleVec = new THREE.Vector3();
    worldMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scaleVec);
    const R = meta.baseRadius * Math.max(scaleVec.x, scaleVec.y, scaleVec.z);

    let silCenter = center.clone();
    let silRadius = R;
    let silAxis = D;

    if (camPos) {
      const toCenter = center.clone().sub(camPos);
      const d = toCenter.length();
      if (d <= R + 1e-4) return new Float32Array(0);
      const dirCamToCenter = toCenter.divideScalar(d);
      const ratio = R / d;
      silRadius = R * Math.sqrt(Math.max(0, 1 - ratio * ratio));
      silCenter = center.clone().addScaledVector(dirCamToCenter, -(R * R) / d);
      silAxis = dirCamToCenter;
    }

    const ref =
      Math.abs(silAxis.y) < 0.9
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(ref, silAxis).normalize();
    const v = new THREE.Vector3().crossVectors(silAxis, u).normalize();

    const segs = 64;
    const pts = new Float32Array(segs * 6);
    for (let i = 0; i < segs; i++) {
      const a0 = (i * 2 * Math.PI) / segs;
      const a1 = ((i + 1) * 2 * Math.PI) / segs;
      const p0 = silCenter
        .clone()
        .addScaledVector(u, silRadius * Math.cos(a0))
        .addScaledVector(v, silRadius * Math.sin(a0));
      const p1 = silCenter
        .clone()
        .addScaledVector(u, silRadius * Math.cos(a1))
        .addScaledVector(v, silRadius * Math.sin(a1));
      pts[i * 6 + 0] = p0.x;
      pts[i * 6 + 1] = p0.y;
      pts[i * 6 + 2] = p0.z;
      pts[i * 6 + 3] = p1.x;
      pts[i * 6 + 4] = p1.y;
      pts[i * 6 + 5] = p1.z;
    }
    return pts;
  }

  if (!meta.isConeLike) {
    return new Float32Array(0);
  }

  const B = meta.baseCenterLocal.clone().applyMatrix4(worldMatrix);
  const T = meta.topCenterLocal.clone().applyMatrix4(worldMatrix);
  const axisVec = T.clone().sub(B);
  const h = axisVec.length();
  if (h < 1e-5) return new Float32Array(0);
  const A = axisVec.clone().divideScalar(h);

  // Orthonormal basis (u, w) in the plane perpendicular to A
  const ref = Math.abs(A.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(ref, A).normalize();
  const w = new THREE.Vector3().crossVectors(A, u).normalize();

  const rBot = meta.baseRadius;
  const rTop = meta.topRadius;
  const dr = rBot - rTop;
  const slant = Math.hypot(h, dr);
  const nr = h / slant;
  const ny = dr / slant;

  // Solve N(theta) . D = 0  =>  nr * ((u.D) cos t + (w.D) sin t) + ny * (A.D) = 0
  const c1 = nr * u.dot(D);
  const c2 = nr * w.dot(D);
  const c3 = ny * A.dot(D);
  const k = Math.hypot(c1, c2);

  if (k < 1e-6 || Math.abs(c3) >= k) {
    // Apex projects inside base ellipse -> no extreme generators
    return new Float32Array(0);
  }

  const baseAngle = Math.atan2(c2, c1);
  const delta = Math.acos(THREE.MathUtils.clamp(-c3 / k, -1, 1));
  const angles = [baseAngle + delta, baseAngle - delta];

  const out: number[] = [];
  for (const theta of angles) {
    const dirRadial = u
      .clone()
      .multiplyScalar(Math.cos(theta))
      .addScaledVector(w, Math.sin(theta));
    const pBot = B.clone().addScaledVector(dirRadial, rBot);
    const pTop = rTop > 0 ? T.clone().addScaledVector(dirRadial, rTop) : T.clone();
    out.push(pBot.x, pBot.y, pBot.z, pTop.x, pTop.y, pTop.z);
  }

  return new Float32Array(out);
}
