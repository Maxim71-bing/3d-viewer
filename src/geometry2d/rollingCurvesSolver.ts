import type {
  RollingCurve2DSpec,
  SolvedConstruction2D,
} from '../types/construction2d';
import { PrimitivesBuilder2D } from './primitivesBuilder';

export function solveRollingCurve2D(
  spec: RollingCurve2DSpec
): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const d = Math.max(10, Math.min(120, spec.rollingDiameterMm || 50));
  const r = d / 2;
  const rev = Math.max(0.25, Math.min(2, spec.revolutions || 1));
  const numDiv = Math.max(6, Math.round(12 * rev));
  const startTop = spec.startPointPosition === 'top';

  if (spec.kind === 'cycloid') {
    const baseLen = Math.PI * d * rev;
    const cx0 = 0;
    const cy0 = r;

    // Step 1: Generating Circle & 12 divisions
    const s1 = b.addStep({
      phase: 'Setup',
      title: `Draw Generating Circle (Ø${d.toFixed(0)} mm) & Divide into 12 Parts`,
      instruction: `Draw the generating circle of radius r = ${r.toFixed(1)} mm centered at C₀(0, ${r.toFixed(1)}), resting on the horizontal base line at P₀. Divide the circle into 12 equal 30° sectors.`,
    });
    b.circle(s1, 'construction', cx0, cy0, r);
    b.point(s1, 'construction', cx0, cy0, 'C₀', -5, 1.5);

    const startPhi = startTop ? Math.PI / 2 : -Math.PI / 2;
    for (let k = 0; k < 12; k++) {
      const phi = startPhi - (k * 2 * Math.PI) / 12;
      const px = cx0 + r * Math.cos(phi);
      const py = cy0 + r * Math.sin(phi);
      b.line(s1, 'construction', cx0, cy0, px, py);
      const outX = 4.2 * Math.cos(phi);
      const outY = 4.2 * Math.sin(phi);
      b.point(
        s1,
        k === 0 ? 'final_outline' : 'construction',
        px,
        py,
        k === 0 ? 'P₀' : `${k}`,
        outX,
        outY
      );
    }

    // Step 2: Base line & Center Locus
    const s2 = b.addStep({
      phase: 'Base & Center Locus',
      title: 'Draw Base Line (πd) and Center Locus Line',
      instruction: `Draw horizontal base line of length L = π × ${d.toFixed(0)} × ${rev} = ${baseLen.toFixed(1)} mm. Draw the horizontal locus of centers at height y = r = ${r.toFixed(1)} mm.`,
      formulaNote: `Base Length = π·d·rev = ${baseLen.toFixed(1)} mm`,
    });
    b.line(s2, 'xy_line', -r - 8, 0, baseLen + 12, 0);
    b.line(s2, 'locus', 0, cy0, baseLen, cy0);
    b.dimension(s2, 0, 0, baseLen, 0, -11, `πd = ${baseLen.toFixed(1)} mm`);

    // Step 3: Divide Center Locus & draw horizontal loci
    const s3 = b.addStep({
      phase: 'Locus Lines',
      title: `Divide Center Locus into ${numDiv} Parts & Draw Horizontal Loci`,
      instruction: `Divide the center locus into ${numDiv} equal parts C₁, C₂, ..., C_${numDiv}. Project horizontal locus lines through each circle division point.`,
    });
    for (let k = 1; k <= numDiv; k++) {
      const cxk = (baseLen * k) / numDiv;
      b.point(s3, 'locus', cxk, cy0, `C${k}`, -2.2, -4.6);
    }
    for (let k = 1; k < 12; k++) {
      const phi = startPhi - (k * 2 * Math.PI) / 12;
      const py = cy0 + r * Math.sin(phi);
      b.line(s3, 'projector', cx0 + r * Math.cos(phi), py, baseLen + r, py);
    }

    // Step 4: Compass arcs of radius r from C_k
    const s4 = b.addStep({
      phase: 'Compass Arcs',
      title: 'Swing Compass Arcs of Radius r from Each Center Cₖ',
      instruction: `With compass set to radius r = ${r.toFixed(1)} mm, swing arcs from C₁, C₂, ... to cut the corresponding horizontal locus lines at P₁, P₂, ...`,
      compassHint: { centerLabel: 'Cₖ', radiusMm: r },
    });

    for (let k = 1; k <= numDiv; k++) {
      const t = (k / numDiv) * rev * 2 * Math.PI;
      const cxk = r * t;
      const phi = startPhi - t;
      const px = cxk + r * Math.cos(phi);
      const py = cy0 + r * Math.sin(phi);
      const ang = Math.atan2(py - cy0, px - cxk);
      b.arc(s4, 'compass_arc', cxk, cy0, r, ang - 0.18, ang + 0.18, {
        ccw: true,
        showCenterMark: false,
      });
      const ldx = 4.0 * Math.cos(ang) + (k === numDiv ? 2.5 : 0);
      const ldy = 4.0 * Math.sin(ang) + (Math.abs(py - cy0) < 3 ? 3.5 : 0);
      b.point(s4, 'final_outline', px, py, `P${k}`, ldx, ldy);
    }

    // Step 5: 72-point exact cycloid polyline (sharp cusps at P0 and P12)
    const s5 = b.addStep({
      phase: 'Final Curve',
      title: 'Join Smooth Cycloid Curve',
      instruction: `Join P₀ → P₁ → ... → P_${numDiv} with a smooth dark French-curve stroke.`,
    });
    const denseCycloid: Array<[number, number]> = [];
    for (let i = 0; i <= 72; i++) {
      const t = (i / 72) * rev * 2 * Math.PI;
      denseCycloid.push([
        r * t + r * Math.cos(startPhi - t),
        cy0 + r * Math.sin(startPhi - t),
      ]);
    }
    b.polyline(s5, 'final_outline', denseCycloid, { smooth: false });

    // Step 6: Tangent & Normal at M
    const tanDeg = spec.tangentAtAngleDeg ?? 135;
    const tM = Math.max(
      0.25,
      Math.min(rev * 2 * Math.PI - 0.2, (tanDeg * Math.PI) / 180)
    );
    const cxM = r * tM;
    const phiM = startPhi - tM;
    const mx = cxM + r * Math.cos(phiM);
    const my = cy0 + r * Math.sin(phiM);

    const s6 = b.addStep({
      phase: 'Tangent & Normal',
      title: 'Construct Instantaneous Contact Normal & Tangent at M',
      instruction: `Locate M on the curve. With center M and radius r = ${r.toFixed(1)} mm, cut the center locus at C_M(${cxM.toFixed(1)}, ${cy0.toFixed(1)}). Project C_M vertically to the base line at N(${cxM.toFixed(1)}, 0). Draw Normal NM and Tangent ⊥ NM.`,
      formulaNote: 'N is the instantaneous center of rotation ⇒ NM is the exact Normal',
    });
    b.point(s6, 'tangent_normal', mx, my, 'M', 1.5, 2.5);
    const angMtoCM = Math.atan2(cy0 - my, cxM - mx);
    b.arc(s6, 'compass_arc', mx, my, r, angMtoCM - 0.25, angMtoCM + 0.25, {
      ccw: true,
      showCenterMark: true,
    });
    b.point(s6, 'tangent_normal', cxM, cy0, 'C_M', 1.5, 2);
    b.line(s6, 'projector', cxM, cy0, cxM, 0);
    b.point(s6, 'tangent_normal', cxM, 0, 'N', 1.5, -4);

    // Normal NM
    const nx = mx - cxM;
    const ny = my - 0;
    const nLen = Math.hypot(nx, ny) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    b.line(s6, 'tangent_normal', cxM, 0, mx + ux * 16, my + uy * 16);
    // Tangent perp to Normal
    const tx = -uy;
    const ty = ux;
    b.line(s6, 'tangent_normal', mx - tx * 24, my - ty * 24, mx + tx * 24, my + ty * 24);

    b.addResult('Curve Type', 'Cycloid', true);
    b.addResult('Rolling Diameter (d)', `${d.toFixed(1)} mm`, true);
    b.addResult('Base Length (πd)', `${baseLen.toFixed(1)} mm`, true);
    b.addResult('Max Height', `${(2 * r).toFixed(1)} mm`, true);

    return b.build('Cycloid Construction', `d = ${d.toFixed(0)} mm • ${rev} rev`);
  }

  // EPICYCLOID or HYPOCYCLOID
  const isEpi = spec.kind === 'epicycloid';
  const D = Math.max(d + 20, Math.min(360, spec.directingDiameterMm || 150));
  const R = D / 2;
  const thetaDeg = (r / R) * 360 * rev;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const centerRadius = isEpi ? R + r : R - r;
  const isStraightLineDegenerate = !isEpi && Math.abs(2 * r - R) < 0.5;

  if (isStraightLineDegenerate) {
    b.addWarning(
      'Special case: r = R/2 produces a straight-line hypocycloid (diameter of directing circle).'
    );
  }

  const startAngle = Math.PI / 2 + thetaRad / 2;
  const endAngle = Math.PI / 2 - thetaRad / 2;

  // Step 1: Directing Arc & Sector Angle θ
  const s1 = b.addStep({
    phase: 'Setup',
    title: `Draw Directing Circle Arc (R = ${R.toFixed(1)} mm) & Sector Angle θ`,
    instruction: `Locate directing center O(0, 0) and draw directing arc of radius R = ${R.toFixed(1)} mm spanning included angle θ = (r/R) × 360° = ${thetaDeg.toFixed(1)}°.`,
    formulaNote: `θ = (${r.toFixed(1)} / ${R.toFixed(1)}) × 360° × ${rev} = ${thetaDeg.toFixed(1)}°`,
  });
  b.point(s1, 'xy_line', 0, 0, 'O', -4, -3);
  b.arc(s1, 'xy_line', 0, 0, R, endAngle, startAngle, { ccw: true });
  b.line(
    s1,
    'projector',
    0,
    0,
    (centerRadius + r + 8) * Math.cos(startAngle),
    (centerRadius + r + 8) * Math.sin(startAngle)
  );
  b.line(
    s1,
    'projector',
    0,
    0,
    (centerRadius + r + 8) * Math.cos(endAngle),
    (centerRadius + r + 8) * Math.sin(endAngle)
  );
  b.angleArc(
    s1,
    'dimension',
    0,
    0,
    R * 0.35,
    endAngle,
    startAngle,
    `θ=${thetaDeg.toFixed(1)}°`
  );

  // Step 2: Generating Circle at startAngle & Center Locus Arc
  const cx0 = centerRadius * Math.cos(startAngle);
  const cy0 = centerRadius * Math.sin(startAngle);
  const s2 = b.addStep({
    phase: 'Generating Circle',
    title: `Draw Generating Circle (r = ${r.toFixed(1)} mm) & Center Locus Arc`,
    instruction: `Draw generating circle of radius r = ${r.toFixed(1)} mm at C₀, tangent to the directing arc${isEpi ? ' externally' : ' internally'}. Draw the center locus arc at radius ${isEpi ? 'R + r' : 'R − r'} = ${centerRadius.toFixed(1)} mm.`,
  });
  b.circle(s2, 'construction', cx0, cy0, r);
  b.point(s2, 'construction', cx0, cy0, 'C₀', -5, 2);
  b.arc(s2, 'locus', 0, 0, centerRadius, endAngle, startAngle, { ccw: true });

  // Divide generating circle into 12 parts with labels P0 and 1..11
  const contactAngle0 = isEpi ? startAngle + Math.PI : startAngle;
  const divRadii: number[] = [];
  for (let k = 0; k < 12; k++) {
    const dirSign = isEpi ? -1 : 1;
    const phi = contactAngle0 + dirSign * ((k * 2 * Math.PI) / 12);
    const px = cx0 + r * Math.cos(phi);
    const py = cy0 + r * Math.sin(phi);
    b.line(s2, 'construction', cx0, cy0, px, py);
    b.point(
      s2,
      k === 0 ? 'final_outline' : 'construction',
      px,
      py,
      k === 0 ? 'P₀' : `${k}`,
      3.8 * Math.cos(phi),
      3.8 * Math.sin(phi)
    );
    divRadii.push(Math.hypot(px, py));
  }

  // Step 3: Concentric Locus Arcs (unique k = 1..6) & Center Divisions
  const s3 = b.addStep({
    phase: 'Concentric Loci',
    title: `Divide Center Locus into ${numDiv} Centers & Draw Concentric Arcs`,
    instruction: `Divide the center locus arc into ${numDiv} equal parts C₁..C_${numDiv}. With center O, draw concentric arcs through circle division points 1..11.`,
  });
  for (let k = 1; k <= numDiv; k++) {
    const a = startAngle - (thetaRad * k) / numDiv;
    b.point(
      s3,
      'locus',
      centerRadius * Math.cos(a),
      centerRadius * Math.sin(a),
      `C${k}`,
      1.5,
      -4.2
    );
  }
  for (let k = 1; k <= 6; k++) {
    b.arc(s3, 'projector', 0, 0, divRadii[k], endAngle - 0.04, startAngle + 0.04, {
      ccw: true,
    });
  }

  // Step 4: Compass arcs of radius r from C_k
  const s4 = b.addStep({
    phase: 'Compass Arcs',
    title: 'Swing Compass Arcs of Radius r from Each Center Cₖ',
    instruction: `From each center Cₖ, swing an arc of radius r = ${r.toFixed(1)} mm to cut the corresponding concentric locus arc at Pₖ.`,
    compassHint: { centerLabel: 'Cₖ', radiusMm: r },
  });

  for (let k = 1; k <= numDiv; k++) {
    const frac = k / numDiv;
    const psi = startAngle - thetaRad * frac;
    const cxk = centerRadius * Math.cos(psi);
    const cyk = centerRadius * Math.sin(psi);
    const spin = frac * rev * 2 * Math.PI;
    const phi = isEpi ? psi + Math.PI - spin : psi + spin;
    const px = cxk + r * Math.cos(phi);
    const py = cyk + r * Math.sin(phi);
    const ang = Math.atan2(py - cyk, px - cxk);
    b.arc(s4, 'compass_arc', cxk, cyk, r, ang - 0.18, ang + 0.18, {
      ccw: true,
      showCenterMark: false,
    });
    b.point(
      s4,
      'final_outline',
      px,
      py,
      `P${k}`,
      3.8 * Math.cos(ang),
      3.8 * Math.sin(ang)
    );
  }

  // Step 5: Dense 72-point analytical curve
  const s5 = b.addStep({
    phase: 'Final Curve',
    title: `Draw Smooth ${isEpi ? 'Epicycloid' : 'Hypocycloid'}`,
    instruction: `Join P₀ → P₁ → ... → P_${numDiv} with a smooth dark curve.`,
  });
  const denseEpi: Array<[number, number]> = [];
  for (let i = 0; i <= 72; i++) {
    const frac = i / 72;
    const psi = startAngle - thetaRad * frac;
    const spin = frac * rev * 2 * Math.PI;
    const phi = isEpi ? psi + Math.PI - spin : psi + spin;
    denseEpi.push([
      centerRadius * Math.cos(psi) + r * Math.cos(phi),
      centerRadius * Math.sin(psi) + r * Math.sin(phi),
    ]);
  }
  b.polyline(s5, 'final_outline', denseEpi, { smooth: false });

  // Step 6: Instantaneous Contact Normal & Tangent at M
  const mFrac =
    spec.tangentAtAngleDeg != null
      ? Math.max(0.12, Math.min(0.88, spec.tangentAtAngleDeg / (360 * rev)))
      : 0.42;
  const psiM = startAngle - thetaRad * mFrac;
  const cxM = centerRadius * Math.cos(psiM);
  const cyM = centerRadius * Math.sin(psiM);
  const spinM = mFrac * rev * 2 * Math.PI;
  const phiM = isEpi ? psiM + Math.PI - spinM : psiM + spinM;
  const mx = cxM + r * Math.cos(phiM);
  const my = cyM + r * Math.sin(phiM);
  const nxContact = R * Math.cos(psiM);
  const nyContact = R * Math.sin(psiM);

  const s6 = b.addStep({
    phase: 'Tangent & Normal',
    title: 'Construct Contact Normal & Tangent at M',
    instruction: `With center M and radius r = ${r.toFixed(1)} mm, cut the center locus at C_M. Draw radial line OC_M to intersect the directing arc at instantaneous contact point N. Draw Normal NM and Tangent ⊥ NM.`,
    formulaNote: 'Instantaneous center N lies on the radial line O–C_M',
  });
  b.point(s6, 'tangent_normal', mx, my, 'M', 1.8, 2.2);
  const angEpiCM = Math.atan2(cyM - my, cxM - mx);
  b.arc(s6, 'compass_arc', mx, my, r, angEpiCM - 0.25, angEpiCM + 0.25, {
    ccw: true,
    showCenterMark: true,
  });
  b.point(s6, 'tangent_normal', cxM, cyM, 'C_M', 1.5, 2);
  b.line(s6, 'projector', 0, 0, cxM, cyM);
  b.point(s6, 'tangent_normal', nxContact, nyContact, 'N', 1.5, -3.5);

  const vx = mx - nxContact;
  const vy = my - nyContact;
  const vLen = Math.hypot(vx, vy) || 1;
  const ux = vx / vLen;
  const uy = vy / vLen;
  b.line(s6, 'tangent_normal', nxContact, nyContact, mx + ux * 16, my + uy * 16);
  const tx = -uy;
  const ty = ux;
  b.line(s6, 'tangent_normal', mx - tx * 22, my - ty * 22, mx + tx * 22, my + ty * 22);

  b.addResult('Curve Type', isEpi ? 'Epicycloid' : 'Hypocycloid', true);
  b.addResult('Generating Ø (d)', `${d.toFixed(1)} mm`, true);
  b.addResult('Directing Ø (D)', `${D.toFixed(1)} mm`, true);
  b.addResult('Sector Angle (θ)', `${thetaDeg.toFixed(1)}°`, true);

  return b.build(
    `${isEpi ? 'Epicycloid' : 'Hypocycloid'} Construction`,
    `d = ${d.toFixed(0)} mm, D = ${D.toFixed(0)} mm • θ = ${thetaDeg.toFixed(1)}°`
  );
}
