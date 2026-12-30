import type { PrimitivesBuilder2D } from '../../geometry2d/primitivesBuilder';
import type { IsometricDirection } from '../../types/scene';

export const ISO_SCALE_FACTOR = Math.sqrt(2 / 3); // ~0.81649658
const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

export function getIsoDirectionSigns(
  direction: IsometricDirection
): [number, number] {
  switch (direction) {
    case 'NW':
      return [-1, 1];
    case 'SE':
      return [1, -1];
    case 'SW':
      return [-1, -1];
    case 'NE':
    default:
      return [1, 1];
  }
}

export function projectIsoPoint(
  wx: number,
  wy: number,
  wz: number,
  originX: number,
  originZ: number,
  k: number,
  direction: IsometricDirection = 'NE',
  shiftX = 0,
  shiftY = 0
): [number, number] {
  const [sx, sz] = getIsoDirectionSigns(direction);
  const dx = wx - originX;
  const dz = wz - originZ;
  // Exact match to Three.js OrthographicCamera positioned along (sx, 1, sz) looking at origin
  const u = k * (sz * dx - sx * dz) * COS30 + shiftX;
  const v = k * (wy - (sx * dx + sz * dz) * SIN30) + shiftY;
  return [u, v];
}

function lineIntersect2D(
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  p4: [number, number]
): [number, number] {
  const x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1];
  const x3 = p3[0], y3 = p3[1], x4 = p4[0], y4 = p4[1];
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(den) < 1e-6) {
    return [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
  }
  const px =
    ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / den;
  const py =
    ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / den;
  return [px, py];
}

function emitSampledArc(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  layer: 'final_outline' | 'hidden_outline',
  cx: number,
  cy: number,
  pStart: [number, number],
  pEnd: [number, number]
) {
  const r = Math.hypot(pStart[0] - cx, pStart[1] - cy);
  if (r < 0.2) return;
  const a1 = Math.atan2(pStart[1] - cy, pStart[0] - cx);
  const a2 = Math.atan2(pEnd[1] - cy, pEnd[0] - cx);
  let sweep = a2 - a1;
  while (sweep <= -Math.PI) sweep += Math.PI * 2;
  while (sweep > Math.PI) sweep -= Math.PI * 2;

  const pts: Array<[number, number]> = [];
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const a = a1 + (sweep * i) / segs;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  b.polyline(stepIndex, layer, pts);
}

/**
 * Emits a 4-center isometric ellipse construction (rhombus + construction rays + 4 tangent arcs)
 * for a horizontal circle of radius r centered at (cx, cy, cz).
 */
export function emitFourCenterEllipse(
  b: PrimitivesBuilder2D,
  rhombusStep: number,
  curveStep: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
  originX: number,
  originZ: number,
  k: number,
  direction: IsometricDirection,
  shiftX: number,
  shiftY: number,
  opts?: {
    showConstruction?: boolean;
    hiddenBackHalf?: boolean;
    centerLabel?: string;
  }
) {
  const proj = (wx: number, wz: number) =>
    projectIsoPoint(wx, cy, wz, originX, originZ, k, direction, shiftX, shiftY);

  // 4 rhombus corners in order around perimeter
  const c0 = proj(cx - r, cz - r);
  const c1 = proj(cx + r, cz - r);
  const c2 = proj(cx + r, cz + r);
  const c3 = proj(cx - r, cz + r);
  const corners = [c0, c1, c2, c3];

  // Obtuse corners have smaller distance to center (top/bottom of horizontal iso rhombus)
  const center = proj(cx, cz);
  const dists = corners.map((c) => Math.hypot(c[0] - center[0], c[1] - center[1]));
  // Find the two obtuse corners (smallest distances to center, opposite indices)
  let obtIdx = 0;
  for (let i = 1; i < 4; i++) {
    if (dists[i] < dists[obtIdx]) obtIdx = i;
  }
  const B = corners[obtIdx];
  const C = corners[(obtIdx + 1) % 4];
  const D = corners[(obtIdx + 2) % 4];
  const A = corners[(obtIdx + 3) % 4];

  // Side midpoints
  const mid = (p: [number, number], q: [number, number]): [number, number] => [
    (p[0] + q[0]) * 0.5,
    (p[1] + q[1]) * 0.5,
  ];
  const mBC = mid(B, C);
  const mCD = mid(C, D);
  const mDA = mid(D, A);
  const mAB = mid(A, B);

  // Minor centers E1 (near A) and E2 (near C)
  const E1 = lineIntersect2D(B, mDA, D, mAB);
  const E2 = lineIntersect2D(B, mCD, D, mBC);

  if (opts?.showConstruction) {
    b.polyline(rhombusStep, 'construction', [A, B, C, D], { closed: true });
    b.line(rhombusStep, 'construction', B[0], B[1], mCD[0], mCD[1]);
    b.line(rhombusStep, 'construction', B[0], B[1], mDA[0], mDA[1]);
    b.line(rhombusStep, 'construction', D[0], D[1], mBC[0], mBC[1]);
    b.line(rhombusStep, 'construction', D[0], D[1], mAB[0], mAB[1]);
  }

  if (opts?.centerLabel) {
    b.point(rhombusStep, 'locus', center[0], center[1], opts.centerLabel, 2.2, 2.0);
  }

  // Front/Back visibility split: lower V arcs are visible, upper V arcs can be hidden if requested
  const backLayer = opts?.hiddenBackHalf ? 'hidden_outline' : 'final_outline';
  const arcBD1Lower = mCD[1] + mDA[1] < mAB[1] + mBC[1];

  emitSampledArc(
    b,
    curveStep,
    arcBD1Lower ? 'final_outline' : backLayer,
    B[0],
    B[1],
    mCD,
    mDA
  );
  emitSampledArc(
    b,
    curveStep,
    arcBD1Lower ? backLayer : 'final_outline',
    D[0],
    D[1],
    mAB,
    mBC
  );
  emitSampledArc(b, curveStep, 'final_outline', E1[0], E1[1], mDA, mAB);
  emitSampledArc(b, curveStep, 'final_outline', E2[0], E2[1], mBC, mCD);
}

/**
 * Emits the Isometric Scale Widget (45° True Length vs 30° Isometric Length, 15° gap).
 */
export function emitIsometricScaleWidget(
  b: PrimitivesBuilder2D,
  stepIndex: number,
  originX: number,
  originY: number,
  maxLenMm = 60
) {
  const rad45 = Math.PI / 4;
  const rad30 = Math.PI / 6;

  // Baseline AB
  b.line(stepIndex, 'xy_line', originX, originY, originX + maxLenMm + 8, originY);
  b.point(stepIndex, 'xy_line', originX, originY, 'A', -3, -3.5);

  // 45° True Length ray
  const txEnd = originX + maxLenMm * Math.cos(rad45);
  const tyEnd = originY + maxLenMm * Math.sin(rad45);
  b.line(stepIndex, 'true_length', originX, originY, txEnd, tyEnd);
  b.textLabel(stepIndex, txEnd + 2, tyEnd + 2, 'True Length (45°)', {
    anchor: 'start',
    size: 2.8,
    color: '#0284c7',
  });

  // 30° Isometric Length ray
  const isoLen = maxLenMm * ISO_SCALE_FACTOR;
  const ixEnd = originX + isoLen * Math.cos(rad30);
  const iyEnd = originY + isoLen * Math.sin(rad30);
  b.line(stepIndex, 'final_outline', originX, originY, ixEnd, iyEnd);
  b.textLabel(stepIndex, ixEnd + 2, iyEnd - 1.5, 'Isometric length (30°)', {
    anchor: 'start',
    size: 2.8,
    color: '#0f172a',
  });

  // Vertical drops at 10 mm intervals
  const stepMm = Math.max(10, Math.round(maxLenMm / 4 / 5) * 5);
  for (let d = stepMm; d <= maxLenMm; d += stepMm) {
    const px = originX + d * Math.cos(rad45);
    const py = originY + d * Math.sin(rad45);
    const qy = originY + (px - originX) * Math.tan(rad30);
    b.line(stepIndex, 'projector', px, py, px, originY);
    b.point(stepIndex, 'true_length', px, py, `${d}`, -1.5, 2.2);
    b.point(stepIndex, 'final_outline', px, qy, '', 0, 0);
  }

  b.angleArc(stepIndex, 'dimension', originX, originY, 14, 0, rad30, '30°');
  b.angleArc(stepIndex, 'dimension', originX, originY, 22, rad30, rad45, '15°');
}
