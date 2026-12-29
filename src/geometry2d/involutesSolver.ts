import type {
  Involute2DSpec,
  SolvedConstruction2D,
} from '../types/construction2d';
import { PrimitivesBuilder2D } from './primitivesBuilder';

export function solveInvolute2D(spec: Involute2DSpec): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();

  if (spec.baseKind === 'circle') {
    const d = Math.max(10, Math.min(120, spec.diameterOrSideMm || 40));
    const r = d / 2;
    const unwindDeg = Math.max(60, Math.min(720, spec.unwindAngleDeg || 360));
    const unwindRad = (unwindDeg * Math.PI) / 180;
    const L = Math.PI * d * (unwindDeg / 360);
    const numDiv = Math.max(6, Math.round(12 * (unwindDeg / 360)));

    // Step 1: Base Circle & Radial Divisions
    const s1 = b.addStep({
      phase: 'Setup',
      title: `Draw Base Circle (Ø${d.toFixed(0)} mm) & Divide into ${numDiv} Sectors`,
      instruction: `Draw base circle of radius r = ${r.toFixed(1)} mm centered at O(0, 0). Divide the unwinding arc (${unwindDeg.toFixed(0)}°) into ${numDiv} equal sectors.`,
    });
    b.circle(s1, 'xy_line', 0, 0, r);
    b.point(s1, 'xy_line', 0, 0, 'O', -4, -3);

    const startPhi = -Math.PI / 2;
    for (let k = 0; k < numDiv; k++) {
      const phi = startPhi - (unwindRad * k) / numDiv;
      const px = r * Math.cos(phi);
      const py = r * Math.sin(phi);
      b.line(s1, 'construction', 0, 0, px, py);
      const ldx = k === 0 ? -6.5 : 3.2 * Math.cos(phi);
      const ldy = k === 0 ? -4.2 : 3.2 * Math.sin(phi);
      b.point(s1, 'construction', px, py, k === 0 ? 'P₀' : `${k}`, ldx, ldy);
    }

    // Step 2: Unwound String Length L + tick marks
    const s2 = b.addStep({
      phase: 'String Length',
      title: `Draw Tangent Line of Length L = ${L.toFixed(1)} mm`,
      instruction: `From the starting point P₀(0, -${r.toFixed(1)}), draw a horizontal tangent of length L = π × ${d.toFixed(0)} × (${unwindDeg.toFixed(0)}°/360°) = ${L.toFixed(1)} mm and divide it into ${numDiv} equal parts.`,
      formulaNote: `L = π·d·(θ/360°) = ${L.toFixed(1)} mm`,
    });
    b.line(s2, 'true_length', 0, -r, L, -r);
    for (let k = 1; k <= numDiv; k++) {
      const xk = (L * k) / numDiv;
      b.line(s2, 'construction', xk, -r - 1.5, xk, -r + 1.5);
      if (k % 2 === 0 || k === 1 || k === numDiv) {
        b.point(s2, 'construction', xk, -r, `${k}'`, -1.2, 2.5);
      }
    }
    b.dimension(s2, 0, -r, L, -r, -10, `L = ${L.toFixed(1)} mm`);

    // Step 3: Draw Tangents at each division point
    const s3 = b.addStep({
      phase: 'Tangent Construction',
      title: 'Draw Tangents of Length k·(L/N) at Each Division',
      instruction: `At each circle division point k, draw a tangent in the unwinding direction of length k × (${(L / numDiv).toFixed(1)} mm) to locate curve points P₁, P₂, ..., P_${numDiv}.`,
    });

    for (let k = 1; k <= numDiv; k++) {
      const t = (unwindRad * k) / numDiv;
      const phi = startPhi - t;
      const bx = r * Math.cos(phi);
      const by = r * Math.sin(phi);
      const tx = -Math.sin(phi);
      const ty = Math.cos(phi);
      const segLen = r * t;
      const px = bx + segLen * tx;
      const py = by + segLen * ty;

      b.line(s3, 'construction', bx, by, px, py);
      b.point(s3, 'final_outline', px, py, `P${k}`, 2.4 * tx, 2.4 * ty);
    }

    // Step 4: Dense 72-point analytical involute spiral
    const s4 = b.addStep({
      phase: 'Final Curve',
      title: 'Join Smooth Circle Involute',
      instruction: `Join P₀ → P₁ → ... → P_${numDiv} with a smooth dark French-curve stroke.`,
    });
    const denseInv: Array<[number, number]> = [];
    for (let i = 0; i <= 72; i++) {
      const t = (unwindRad * i) / 72;
      const phi = startPhi - t;
      denseInv.push([
        r * (Math.cos(phi) - t * Math.sin(phi)),
        r * (Math.sin(phi) + t * Math.cos(phi)),
      ]);
    }
    b.polyline(s4, 'final_outline', denseInv, { smooth: false });

    // Step 5: Tangent & Normal at P
    const tanDeg = spec.tangentAtAngleDeg ?? Math.min(240, unwindDeg * 0.65);
    const tP = Math.max(0.4, Math.min(unwindRad - 0.15, (tanDeg * Math.PI) / 180));
    const phiP = startPhi - tP;
    const txP = -Math.sin(phiP);
    const tyP = Math.cos(phiP);
    const px = r * Math.cos(phiP) + r * tP * txP;
    const py = r * Math.sin(phiP) + r * tP * tyP;
    const bx = r * Math.cos(phiP);
    const by = r * Math.sin(phiP);

    const mx = px / 2;
    const my = py / 2;
    const opR = Math.hypot(px, py) / 2;
    const angO = Math.atan2(-my, -mx);
    const angP = Math.atan2(py - my, px - mx);

    const s5 = b.addStep({
      phase: 'Tangent & Normal',
      title: 'Construct Tangent & Normal via Semicircle on OP',
      instruction: `Join P to center O. Bisect OP and draw a semicircle on diameter OP intersecting the base circle at tangency point T. Draw Normal PT and Tangent ⊥ PT.`,
      formulaNote: 'Angle ∠OTP = 90° (angle in a semicircle) ⇒ PT is tangent to base circle',
    });
    b.point(s5, 'tangent_normal', px, py, 'P', 1.5, 2);
    b.line(s5, 'projector', 0, 0, px, py);
    b.arc(s5, 'compass_arc', mx, my, opR, angO, angP, {
      ccw: true,
      showCenterMark: true,
    });
    b.point(s5, 'tangent_normal', bx, by, 'T', -3.5, 1.5);

    const nx = px - bx;
    const ny = py - by;
    const nLen = Math.hypot(nx, ny) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    b.line(s5, 'tangent_normal', bx, by, px + ux * 16, py + uy * 16);
    const tanX = -uy;
    const tanY = ux;
    b.line(
      s5,
      'tangent_normal',
      px - tanX * 22,
      py - tanY * 22,
      px + tanX * 22,
      py + tanY * 22
    );

    b.addResult('Base Shape', `Circle Ø${d.toFixed(1)} mm`, true);
    b.addResult('Unwind Angle', `${unwindDeg.toFixed(1)}°`, true);
    b.addResult('Unwound Length (L)', `${L.toFixed(1)} mm`, true);

    return b.build(
      'Circle Involute Construction',
      `Ø${d.toFixed(0)} mm • Unwind ${unwindDeg.toFixed(0)}° (L = ${L.toFixed(1)} mm)`
    );
  }

  // POLYGON INVOLUTE (Hexagon, Pentagon, Square, Triangle)
  const N = Math.max(3, Math.min(8, Math.round(spec.sides || 6)));
  const a = Math.max(10, Math.min(60, spec.diameterOrSideMm || 25));
  const perimeter = N * a;
  const totalString =
    spec.stringLengthMm && spec.stringLengthMm > 0
      ? Math.min(perimeter * 1.5, spec.stringLengthMm)
      : perimeter;

  const circumR = a / (2 * Math.sin(Math.PI / N));
  const vertices: Array<[number, number]> = [];
  for (let i = 0; i < N; i++) {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / N;
    vertices.push([circumR * Math.cos(ang), circumR * Math.sin(ang)]);
  }

  const polyName =
    N === 3
      ? 'Triangle'
      : N === 4
        ? 'Square'
        : N === 5
          ? 'Pentagon'
          : N === 6
            ? 'Hexagon'
            : `${N}-gon`;

  // Step 1: Draw Polygon & Extended Edges
  const s1 = b.addStep({
    phase: 'Setup',
    title: `Draw Regular ${polyName} (Side = ${a.toFixed(0)} mm) & Extend Edges`,
    instruction: `Construct a regular ${N}-sided polygon of side a = ${a.toFixed(1)} mm with vertices 1..${N}. Extend each edge outward in the unwinding direction.`,
  });
  b.polyline(s1, 'xy_line', vertices, { closed: true });
  vertices.forEach(([vx, vy], idx) => {
    b.point(s1, 'xy_line', vx, vy, `${idx + 1}`, 1.2, 1.5);
  });

  // Unwind continuously around vertices 1, 2, ..., N
  let remaining = totalString;
  let stepIdx = 0;
  let lastArcInfo: { cx: number; cy: number; r: number; midAng: number } | null = null;

  while (remaining > 1e-3 && stepIdx < N * 2) {
    stepIdx += 1;
    const pivotIdx = stepIdx % N;
    const prevIdx = (pivotIdx - 1 + N) % N;
    const nextIdx = (pivotIdx + 1) % N;
    const [cx, cy] = vertices[pivotIdx];
    const [pxPrev, pyPrev] = vertices[prevIdx];
    const [nx, ny] = vertices[nextIdx];

    // Backward vector from pivot to previous vertex (Arc 1 starts at V0, distance a from V1)
    const startAng = Math.atan2(pyPrev - cy, pxPrev - cx);
    // Backward extension of outgoing edge (next -> pivot)
    const backOutX = cx - nx;
    const backOutY = cy - ny;
    const endAng = Math.atan2(backOutY, backOutX);

    const arcRadius = Math.min(totalString, stepIdx * a);
    const fullSweep = (endAng - startAng + Math.PI * 2) % (Math.PI * 2);
    const clampedSweep = remaining < a ? fullSweep * (remaining / a) : fullSweep;
    const finalEndAng = startAng + clampedSweep;

    const stepStep = b.addStep({
      phase: `Arc ${stepIdx}`,
      title: `Swing Arc ${stepIdx} Centered at Vertex ${pivotIdx + 1} (R = ${arcRadius.toFixed(1)} mm)`,
      instruction: `With center at vertex ${pivotIdx + 1} and radius R = ${stepIdx} × ${a.toFixed(1)} = ${arcRadius.toFixed(1)} mm, swing an arc through ${((clampedSweep * 180) / Math.PI).toFixed(1)}° to meet the next extended edge.`,
      compassHint: { centerLabel: `V${pivotIdx + 1}`, radiusMm: arcRadius },
    });

    const outLen = Math.hypot(backOutX, backOutY) || 1;
    b.line(
      stepStep,
      'construction',
      cx,
      cy,
      cx + (backOutX / outLen) * (arcRadius + 6),
      cy + (backOutY / outLen) * (arcRadius + 6)
    );
    b.arc(stepStep, 'final_outline', cx, cy, arcRadius, startAng, finalEndAng, {
      ccw: true,
      showCenterMark: true,
    });

    lastArcInfo = { cx, cy, r: arcRadius, midAng: startAng + clampedSweep * 0.5 };
    remaining -= a;
  }

  if (lastArcInfo) {
    const px = lastArcInfo.cx + lastArcInfo.r * Math.cos(lastArcInfo.midAng);
    const py = lastArcInfo.cy + lastArcInfo.r * Math.sin(lastArcInfo.midAng);
    const sTan = b.addStep({
      phase: 'Tangent & Normal',
      title: 'Construct Normal & Tangent on Polygon Involute',
      instruction: `At point P on the active arc, the Normal is the straight line joining P to the active polygon corner. Draw Tangent ⊥ Normal at P.`,
      formulaNote: 'Each arc is circular ⇒ radius from active corner is the exact Normal',
    });
    b.point(sTan, 'tangent_normal', px, py, 'P', 1.5, 2);
    const ux = Math.cos(lastArcInfo.midAng);
    const uy = Math.sin(lastArcInfo.midAng);
    b.line(sTan, 'tangent_normal', lastArcInfo.cx, lastArcInfo.cy, px + ux * 14, py + uy * 14);
    b.line(sTan, 'tangent_normal', px + uy * 20, py - ux * 20, px - uy * 20, py + ux * 20);
  }

  b.addResult('Base Polygon', `Regular ${polyName} (N = ${N})`, true);
  b.addResult('Side Length (a)', `${a.toFixed(1)} mm`, true);
  b.addResult('Perimeter (N·a)', `${perimeter.toFixed(1)} mm`, true);
  b.addResult('String Length', `${totalString.toFixed(1)} mm`, true);

  return b.build(
    `${polyName} Involute Construction`,
    `N = ${N}, Side = ${a.toFixed(0)} mm • String = ${totalString.toFixed(0)} mm`
  );
}
