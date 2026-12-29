import type { Conic2DSpec, SolvedConstruction2D } from '../types/construction2d';
import { PrimitivesBuilder2D } from './primitivesBuilder';

export function solveConic2D(spec: Conic2DSpec): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const D = Math.max(15, Math.min(150, spec.focusToDirectrixMm || 50));

  let p = Math.max(1, Math.round(spec.eccentricityNum || 1));
  let q = Math.max(1, Math.round(spec.eccentricityDen || 1));

  if (spec.kind === 'parabola') {
    p = 1;
    q = 1;
  } else if (spec.kind === 'ellipse' && p >= q) {
    q = p + 1;
    b.addWarning(`Ellipse requires e < 1; adjusted eccentricity to ${p}/${q}.`);
  } else if (spec.kind === 'hyperbola' && p <= q) {
    p = q + 1;
    b.addWarning(`Hyperbola requires e > 1; adjusted eccentricity to ${p}/${q}.`);
  }

  const e = p / q;
  const xV = (q / (p + q)) * D;
  const vf = D - xV; // = (p / (p + q)) * D

  // Determine x range for ordinates
  let xV2: number | null = null;
  let maxOrdX: number;
  if (spec.kind === 'ellipse') {
    xV2 = D / (1 - e);
    maxOrdX = xV2;
  } else {
    maxOrdX = xV + Math.max(70, D * 1.5);
  }

  const maxCurveY =
    spec.kind === 'ellipse' && xV2 !== null
      ? (() => {
          const aAxis = (xV2 - xV) * 0.5;
          return aAxis * Math.sqrt(Math.max(0.05, 1 - e * e));
        })()
      : Math.sqrt(Math.max(100, (e * maxOrdX) ** 2 - (maxOrdX - D) ** 2));

  const directrixTop = Math.max(maxCurveY + 18, e * maxOrdX * 0.72, 45);
  const directrixBot = Math.max(maxCurveY + 24, 42);

  // Step 1: Directrix DD', Axis, Focus F
  const s1 = b.addStep({
    phase: 'Setup',
    title: "Draw Directrix DD', Axis, and Focus F",
    instruction: `Draw vertical directrix DD' at x = 0 and horizontal axis through C. Mark focus F on the axis at CF = ${D.toFixed(1)} mm from DD'.`,
  });
  b.line(s1, 'xy_line', 0, -directrixBot, 0, directrixTop);
  b.point(s1, 'xy_line', 0, directrixTop, 'D', 2.2, 1.5);
  b.point(s1, 'xy_line', 0, -directrixBot, "D'", 2.2, -3.5);
  b.point(s1, 'xy_line', 0, 0, 'C', -4, 2);
  b.line(s1, 'xy_line', -12, 0, maxOrdX + 20, 0);
  b.point(s1, 'final_outline', D, 0, 'F', 1.5, -4.5);
  b.dimension(s1, 0, 0, D, 0, -(maxCurveY + 14), `D = ${D.toFixed(0)} mm`);

  // Step 2: Locate Vertex V
  const s2 = b.addStep({
    phase: 'Vertex',
    title: `Divide CF into ${p + q} Parts & Locate Vertex V`,
    instruction: `Divide CF (${D.toFixed(1)} mm) into p + q = ${p + q} equal parts. Mark vertex V at CV = ${xV.toFixed(1)} mm (${q} parts from C) and VF = ${vf.toFixed(1)} mm (${p} parts from F).`,
    formulaNote: `e = VF / VC = ${p}/${q} = ${e.toFixed(3)}`,
  });
  for (let i = 1; i < p + q; i++) {
    const xi = (D * i) / (p + q);
    b.line(s2, 'construction', xi, -1.8, xi, 1.8);
  }
  b.point(s2, 'final_outline', xV, 0, 'V', -2, -4.5);

  // Step 3: Erect VE = VF and draw Eccentricity line
  const eccEndX = spec.kind === 'ellipse' && xV2 !== null ? xV2 + 8 : maxOrdX + 8;
  const eccEndY = e * eccEndX;
  const s3 = b.addStep({
    phase: 'Eccentricity Line',
    title: 'Erect VE = VF and Draw Eccentricity Line CE',
    instruction: `At vertex V, erect perpendicular VE = VF = ${vf.toFixed(1)} mm. Draw a straight line from C through E and extend it (slope = e = ${e.toFixed(3)}).`,
    formulaNote: `tan(α) = VE / CV = ${vf.toFixed(1)} / ${xV.toFixed(1)} = ${e.toFixed(3)}`,
  });
  b.line(s3, 'construction', xV, 0, xV, vf);
  b.point(s3, 'construction', xV, vf, 'E', -3, 2);
  b.line(s3, 'true_length', 0, 0, eccEndX, eccEndY);

  // Step 4: Vertical ordinates
  const numOrds = spec.kind === 'ellipse' ? 7 : 6;
  const ordXs: number[] = [];
  if (spec.kind === 'ellipse' && xV2 !== null) {
    for (let i = 1; i <= numOrds; i++) {
      ordXs.push(xV + ((xV2 - xV) * i) / (numOrds + 1));
    }
  } else {
    for (let i = 1; i <= numOrds; i++) {
      ordXs.push(xV + ((maxOrdX - xV) * i) / numOrds);
    }
  }

  const s4 = b.addStep({
    phase: 'Ordinates',
    title: `Draw ${ordXs.length} Vertical Ordinates`,
    instruction: `Mark ${ordXs.length} vertical ordinates 1, 2, ..., ${ordXs.length} along the axis to the right of V, intersecting the eccentricity line at 1', 2', ..., ${ordXs.length}'.${
      xV2 !== null ? ` Note second vertex V' at x = ${xV2.toFixed(1)} mm.` : ''
    }`,
  });
  ordXs.forEach((xi, idx) => {
    const yi = e * xi;
    const disc = yi * yi - (xi - D) * (xi - D);
    const yCurve = disc > 0 ? Math.sqrt(disc) : 0;
    b.line(s4, 'construction', xi, -(yCurve + 5), xi, yi);
    b.point(s4, 'construction', xi, 0, `${idx + 1}`, 1.2, -4.2);
    b.point(s4, 'construction', xi, yi, `${idx + 1}'`, 1.4, 1.8);
  });
  if (xV2 !== null) {
    b.point(s4, 'final_outline', xV2, 0, "V'", 1.5, -4.5);
  }

  // Step 5: Compass swings from F
  const s5 = b.addStep({
    phase: 'Compass Arcs',
    title: 'Cut Ordinates with Compass Centered at Focus F',
    instruction: `For each ordinate i, set compass radius equal to ordinate height i–i' (e·xᵢ) and with center F, swing arcs to cut ordinate i above and below the axis at Pᵢ and Pᵢ'.`,
    compassHint: {
      centerLabel: 'F',
      radiusMm: ordXs.length > 0 ? e * ordXs[Math.floor(ordXs.length / 2)] : vf,
    },
  });

  ordXs.forEach((xi, idx) => {
    const r = e * xi;
    const dx = xi - D;
    const disc = r * r - dx * dx;
    if (disc > 0) {
      const yCurve = Math.sqrt(disc);
      const angUp = Math.atan2(yCurve, dx);
      const angDn = Math.atan2(-yCurve, dx);
      b.arc(s5, 'compass_arc', D, 0, r, angUp - 0.14, angUp + 0.14, {
        ccw: true,
        showCenterMark: idx === 1,
      });
      b.arc(s5, 'compass_arc', D, 0, r, angDn - 0.14, angDn + 0.14, {
        ccw: true,
      });
      b.point(s5, 'final_outline', xi, yCurve, `P${idx + 1}`, 1.2, 1.5);
      b.point(s5, 'final_outline', xi, -yCurve, `P${idx + 1}'`, 1.2, -3.5);
    }
  });

  // Step 6: Dense 64-point analytical curve
  const s6 = b.addStep({
    phase: 'Final Curve',
    title: `Draw Smooth ${spec.kind.charAt(0).toUpperCase() + spec.kind.slice(1)}`,
    instruction: `Join V → P₁ → P₂ → ...${xV2 !== null ? " → V'" : ''} and the symmetric lower half with a smooth dark French-curve stroke.`,
  });
  const denseUpper: Array<[number, number]> = [];
  const denseLower: Array<[number, number]> = [];
  const SAMPLES = 64;

  if (spec.kind === 'ellipse' && xV2 !== null) {
    const xc = (xV + xV2) * 0.5;
    const aSemi = (xV2 - xV) * 0.5;
    const bSemi = aSemi * Math.sqrt(Math.max(1e-4, 1 - e * e));
    for (let i = 0; i <= SAMPLES; i++) {
      const t = Math.PI - (i * Math.PI) / SAMPLES;
      const x = xc + aSemi * Math.cos(t);
      const y = bSemi * Math.sin(t);
      denseUpper.push([x, y]);
      denseLower.push([x, -y]);
    }
  } else {
    for (let i = 0; i <= SAMPLES; i++) {
      const frac = (i / SAMPLES) ** 1.65;
      const x = xV + (maxOrdX - xV) * frac;
      const disc = Math.max(0, (e * x) ** 2 - (x - D) ** 2);
      const y = Math.sqrt(disc);
      denseUpper.push([x, y]);
      denseLower.push([x, -y]);
    }
  }
  b.polyline(s6, 'final_outline', denseUpper, { smooth: true });
  b.polyline(s6, 'final_outline', denseLower, { smooth: true });

  // Step 7: Tangent & Normal at point P
  const defaultTanX =
    spec.kind === 'ellipse' && xV2 !== null
      ? xV + (xV2 - xV) * 0.42
      : D + Math.max(12, D * 0.45);
  let xP = spec.tangentAtDistMm && spec.tangentAtDistMm > xV ? spec.tangentAtDistMm : defaultTanX;
  if (spec.kind === 'ellipse' && xV2 !== null) {
    xP = Math.min(xV2 - 2, Math.max(xV + 2, xP));
  }
  const rP = e * xP;
  const discP = rP * rP - (xP - D) * (xP - D);
  if (discP > 1e-4) {
    const yP = Math.sqrt(discP);
    // FT perpendicular to PF: (0 - D)(xP - D) + (yT - 0)(yP) = 0 => yT = D*(xP - D)/yP
    const yT = (D * (xP - D)) / yP;

    const s7 = b.addStep({
      phase: 'Tangent & Normal',
      title: 'Construct Tangent & Normal at Point P',
      instruction: `Locate P at x = ${xP.toFixed(1)} mm (y = ${yP.toFixed(1)} mm). Join PF and draw FT ⊥ PF at focus F to meet directrix DD' at T. Draw Tangent TP and Normal PN ⊥ TP.`,
      formulaNote: 'FP ⊥ FT at focus F ⇒ TP is the exact tangent to the conic',
    });

    b.point(s7, 'tangent_normal', xP, yP, 'P', 1.5, 2);
    b.line(s7, 'projector', D, 0, xP, yP);
    b.line(s7, 'projector', D, 0, 0, yT);
    b.point(s7, 'tangent_normal', 0, yT, 'T', -4, 1.5);

    // Extend tangent past P
    const tx = xP - 0;
    const ty = yP - yT;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    b.line(s7, 'tangent_normal', 0, yT, xP + ux * 28, yP + uy * 28);

    // Normal PN perpendicular to tangent
    const nx = -uy;
    const ny = ux;
    b.line(s7, 'tangent_normal', xP - nx * 22, yP - ny * 22, xP + nx * 26, yP + ny * 26);
    b.point(s7, 'tangent_normal', xP + nx * 24, yP + ny * 24, 'N', 1.5, 1.5);
  }

  b.addResult('Conic Type', spec.kind.toUpperCase(), true);
  b.addResult('Eccentricity (e)', `${p}/${q} = ${e.toFixed(3)}`, true);
  b.addResult('Focus–Directrix (D)', `${D.toFixed(1)} mm`, true);
  b.addResult('Vertex Distance (CV)', `${xV.toFixed(1)} mm`, true);
  if (xV2 !== null) {
    b.addResult('Major Axis (VV\')', `${(xV2 - xV).toFixed(1)} mm`, true);
  }

  return b.build(
    `${spec.kind.charAt(0).toUpperCase() + spec.kind.slice(1)} (Focus–Directrix)`,
    `D = ${D.toFixed(0)} mm • e = ${p}/${q}`
  );
}
