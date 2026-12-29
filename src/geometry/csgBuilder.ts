import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import type { CsgOp, PivotMode } from '../types/scene';

function makePrimitiveForCsg(op: CsgOp): THREE.BufferGeometry {
  const [d0, d1, d2] = op.dims;
  let geo: THREE.BufferGeometry;

  if (op.shape === 'cylinder') {
    const radius = Math.max(1, d0);
    const height = Math.max(1, d1);
    geo = new THREE.CylinderGeometry(radius, radius, height, 48);
  } else if (op.shape === 'wedge') {
    const w = Math.max(2, d0);
    const h = Math.max(2, d1);
    const d = Math.max(2, d2);
    const shape = new THREE.Shape();
    shape.moveTo(-w * 0.5, -h * 0.5);
    shape.lineTo(w * 0.5, -h * 0.5);
    shape.lineTo(-w * 0.5, h * 0.5);
    shape.closePath();
    geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d * 0.5);
  } else if (op.shape === 'slot') {
    const w = Math.max(4, d0);
    const h = Math.max(2, d1);
    const d = Math.max(2, d2);
    const r = Math.min(w * 0.25, d * 0.5);
    const shape = new THREE.Shape();
    shape.absarc(-w * 0.5 + r, 0, r, Math.PI * 0.5, Math.PI * 1.5, false);
    shape.absarc(w * 0.5 - r, 0, r, -Math.PI * 0.5, Math.PI * 0.5, false);
    shape.closePath();
    geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI * 0.5);
    geo.translate(0, -h * 0.5, 0);
  } else {
    // box
    const w = Math.max(1, d0);
    const h = Math.max(1, d1);
    const d = Math.max(1, d2);
    geo = new THREE.BoxGeometry(w, h, d);
  }

  return geo;
}

export function buildCsgGeometry(
  ops: CsgOp[],
  pivotMode: PivotMode
): THREE.BufferGeometry {
  if (!ops || ops.length === 0) {
    const fallback = new THREE.BoxGeometry(40, 30, 40);
    fallback.translate(0, 15, 0);
    const nonIdx = fallback.toNonIndexed();
    fallback.dispose();
    nonIdx.computeVertexNormals();
    return nonIdx;
  }

  const evaluator = new Evaluator();
  evaluator.useGroups = false;

  let currentBrush: Brush | null = null;

  for (const op of ops) {
    const prim = makePrimitiveForCsg(op);
    const brush = new Brush(prim);
    brush.position.set(op.position[0], op.position[1], op.position[2]);
    brush.rotation.set(
      THREE.MathUtils.degToRad(op.rotationDeg[0]),
      THREE.MathUtils.degToRad(op.rotationDeg[1]),
      THREE.MathUtils.degToRad(op.rotationDeg[2]),
      'YXZ'
    );
    brush.updateMatrixWorld();

    if (!currentBrush || op.op === 'base') {
      if (currentBrush) currentBrush.geometry.dispose();
      currentBrush = brush;
    } else {
      const mode = op.op === 'subtract' ? SUBTRACTION : ADDITION;
      const nextBrush: Brush = evaluator.evaluate(currentBrush, brush, mode);
      currentBrush.geometry.dispose();
      brush.geometry.dispose();
      currentBrush = nextBrush;
    }
  }

  if (!currentBrush) {
    return new THREE.BufferGeometry();
  }

  const rawGeo = currentBrush.geometry;
  rawGeo.computeBoundingBox();
  const box = rawGeo.boundingBox ?? new THREE.Box3();
  const center = box.getCenter(new THREE.Vector3());

  if (pivotMode === 'centroid') {
    rawGeo.translate(-center.x, -center.y, -center.z);
  } else if (pivotMode === 'base_edge' || pivotMode === 'base_corner') {
    rawGeo.translate(-box.min.x, -box.min.y, -center.z);
  } else {
    // base_center: sit flush on HP (Y = 0)
    rawGeo.translate(-center.x, -box.min.y, -center.z);
  }

  const nonIdx = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  if (nonIdx !== rawGeo) rawGeo.dispose();
  nonIdx.computeVertexNormals();
  nonIdx.computeBoundingBox();
  nonIdx.computeBoundingSphere();
  return nonIdx;
}
