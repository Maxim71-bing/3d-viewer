export interface HatchSegment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Computes 2D scanline hatch segments clipped against closed polygon loops
 * in math coordinates (Y-up). Supports outer loops + holes via even-odd rule.
 */
export function computeHatchSegments(
  loops: Array<Array<[number, number]>>,
  spacingMm = 3.2,
  angleDeg = 45
): HatchSegment2D[] {
  if (loops.length === 0 || spacingMm <= 0.1) return [];

  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  // Unit vector along hatch direction (u) and perpendicular scanline normal (v)
  // Rotate point (x, y) by -angleDeg: u = x*cos + y*sin, v = -x*sin + y*cos
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  const rotLoops: Array<Array<[number, number]>> = [];
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const rl: Array<[number, number]> = [];
    for (const [x, y] of loop) {
      const u = x * cosA + y * sinA;
      const v = -x * sinA + y * cosA;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      rl.push([u, v]);
    }
    rotLoops.push(rl);
  }

  if (!Number.isFinite(minV) || rotLoops.length === 0) return [];

  const segments: HatchSegment2D[] = [];
  const startV = Math.ceil(minV / spacingMm) * spacingMm;

  for (let v = startV; v < maxV - 1e-4; v += spacingMm) {
    const intersections: number[] = [];
    for (const rl of rotLoops) {
      const n = rl.length;
      for (let i = 0; i < n; i++) {
        const [u1, v1] = rl[i];
        const [u2, v2] = rl[(i + 1) % n];
        if ((v1 <= v && v2 > v) || (v2 <= v && v1 > v)) {
          const t = (v - v1) / (v2 - v1);
          intersections.push(u1 + t * (u2 - u1));
        }
      }
    }
    if (intersections.length < 2) continue;
    intersections.sort((a, b) => a - b);

    for (let i = 0; i + 1 < intersections.length; i += 2) {
      const uA = intersections[i];
      const uB = intersections[i + 1];
      if (uB - uA < 0.25) continue;
      // Rotate back: x = u*cos - v*sin, y = u*sin + v*cos
      segments.push({
        x1: uA * cosA - v * sinA,
        y1: uA * sinA + v * cosA,
        x2: uB * cosA - v * sinA,
        y2: uB * sinA + v * cosA,
      });
    }
  }

  return segments;
}
