import type {
  SolvedConstruction2D,
  StraightLineSpec,
} from '../types/construction2d';
import { PrimitivesBuilder2D } from './primitivesBuilder';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function isNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function solveStraightLine2D(
  spec: StraightLineSpec
): SolvedConstruction2D {
  const b = new PrimitivesBuilder2D();
  const [labelA, labelB] = spec.endLabels ?? ['A', 'B'];
  const lA = labelA.toLowerCase();
  const lB = labelB.toLowerCase();

  let yA = isNum(spec.aAboveHP) ? spec.aAboveHP : null;
  let zA = isNum(spec.aInFrontVP) ? spec.aInFrontVP : null;
  let yB = isNum(spec.bAboveHP) ? spec.bAboveHP : null;
  let zB = isNum(spec.bInFrontVP) ? spec.bInFrontVP : null;
  const yM = isNum(spec.mAboveHP) ? spec.mAboveHP : null;
  const zM = isNum(spec.mInFrontVP) ? spec.mInFrontVP : null;

  let TL = isNum(spec.trueLength) ? spec.trueLength : null;
  let FV = isNum(spec.fvLength) ? spec.fvLength : null;
  let TV = isNum(spec.tvLength) ? spec.tvLength : null;
  let dx = isNum(spec.endProjectorDist) ? spec.endProjectorDist : null;

  let theta = isNum(spec.thetaHP) ? spec.thetaHP : null;
  let phi = isNum(spec.phiVP) ? spec.phiVP : null;
  let alpha = isNum(spec.alphaFV) ? spec.alphaFV : null;
  let beta = isNum(spec.betaTV) ? spec.betaTV : null;

  let dy: number | null =
    yA !== null && yB !== null ? Math.abs(yB - yA) : null;
  let dz: number | null =
    zA !== null && zB !== null ? Math.abs(zB - zA) : null;

  const hasMidpoint = yM !== null || zM !== null;

  // Iterative constraint propagation (max 6 iterations)
  for (let iter = 0; iter < 6; iter++) {
    // Midpoint -> yA, yB, dy
    if (yM !== null) {
      if (yA !== null && yB === null) yB = 2 * yM - yA;
      if (yB !== null && yA === null) yA = 2 * yM - yB;
      if (yA !== null && yB !== null && dy === null) dy = Math.abs(yB - yA);
      if (dy !== null && yA === null && yB === null) {
        yA = yM - dy / 2;
        yB = yM + dy / 2;
      }
    }
    if (zM !== null) {
      if (zA !== null && zB === null) zB = 2 * zM - zA;
      if (zB !== null && zA === null) zA = 2 * zM - zB;
      if (zA !== null && zB !== null && dz === null) dz = Math.abs(zB - zA);
      if (dz !== null && zA === null && zB === null) {
        zA = zM - dz / 2;
        zB = zM + dz / 2;
      }
    }

    if (yA !== null && yB !== null && dy === null) dy = Math.abs(yB - yA);
    if (zA !== null && zB !== null && dz === null) dz = Math.abs(zB - zA);

    // dy <-> TL, theta
    if (dy === null && TL !== null && theta !== null) {
      dy = TL * Math.sin(theta * DEG2RAD);
    }
    if (dy === null && FV !== null && alpha !== null) {
      dy = FV * Math.sin(alpha * DEG2RAD);
    }
    if (TL === null && dy !== null && theta !== null && theta > 0.1) {
      TL = dy / Math.sin(theta * DEG2RAD);
    }

    // dz <-> TL, phi
    if (dz === null && TL !== null && phi !== null) {
      dz = TL * Math.sin(phi * DEG2RAD);
    }
    if (dz === null && TV !== null && beta !== null) {
      dz = TV * Math.sin(beta * DEG2RAD);
    }
    if (TL === null && dz !== null && phi !== null && phi > 0.1) {
      TL = dz / Math.sin(phi * DEG2RAD);
    }

    // Cos identities: FV = TL*cos(phi), TV = TL*cos(theta)
    if (FV === null && TL !== null && phi !== null) {
      FV = TL * Math.cos(phi * DEG2RAD);
    }
    if (TV === null && TL !== null && theta !== null) {
      TV = TL * Math.cos(theta * DEG2RAD);
    }
    if (TL === null && FV !== null && phi !== null && phi < 89.9) {
      TL = FV / Math.cos(phi * DEG2RAD);
    }
    if (TL === null && TV !== null && theta !== null && theta < 89.9) {
      TL = TV / Math.cos(theta * DEG2RAD);
    }

    // dx, dy, dz <-> FV, TV, alpha, beta
    if (dy === null && FV !== null && dx !== null && FV >= dx - 1e-4) {
      dy = Math.sqrt(Math.max(0, FV * FV - dx * dx));
    }
    if (dz === null && TV !== null && dx !== null && TV >= dx - 1e-4) {
      dz = Math.sqrt(Math.max(0, TV * TV - dx * dx));
    }
    if (FV === null && dy !== null && alpha !== null && alpha > 0.1) {
      FV = dy / Math.sin(alpha * DEG2RAD);
    }
    if (TV === null && dz !== null && beta !== null && beta > 0.1) {
      TV = dz / Math.sin(beta * DEG2RAD);
    }
    if (FV === null && dx !== null && alpha !== null && alpha < 89.9) {
      FV = dx / Math.cos(alpha * DEG2RAD);
    }
    if (TV === null && dx !== null && beta !== null && beta < 89.9) {
      TV = dx / Math.cos(beta * DEG2RAD);
    }
    if (dx === null && FV !== null && dy !== null && FV >= dy - 1e-4) {
      dx = Math.sqrt(Math.max(0, FV * FV - dy * dy));
    }
    if (dx === null && TV !== null && dz !== null && TV >= dz - 1e-4) {
      dx = Math.sqrt(Math.max(0, TV * TV - dz * dz));
    }
    if (dx === null && FV !== null && alpha !== null) {
      dx = FV * Math.cos(alpha * DEG2RAD);
    }
    if (dx === null && TV !== null && beta !== null) {
      dx = TV * Math.cos(beta * DEG2RAD);
    }

    // FV, TV from dx & dy/dz
    if (FV === null && dx !== null && dy !== null) FV = Math.hypot(dx, dy);
    if (TV === null && dx !== null && dz !== null) TV = Math.hypot(dx, dz);

    // TL from dx, dy, dz
    if (TL === null && dx !== null && dy !== null && dz !== null) {
      TL = Math.hypot(dx, dy, dz);
    }
    if (TL !== null && dy !== null && TV === null && TL >= dy - 1e-4) {
      TV = Math.sqrt(Math.max(0, TL * TL - dy * dy));
    }
    if (TL !== null && dz !== null && FV === null && TL >= dz - 1e-4) {
      FV = Math.sqrt(Math.max(0, TL * TL - dz * dz));
    }

    // Angles from lengths
    if (theta === null && TL !== null && dy !== null && TL > 1e-3 && dy <= TL + 1e-4) {
      theta = Math.asin(Math.min(1, dy / TL)) * RAD2DEG;
    }
    if (phi === null && TL !== null && dz !== null && TL > 1e-3 && dz <= TL + 1e-4) {
      phi = Math.asin(Math.min(1, dz / TL)) * RAD2DEG;
    }
    if (alpha === null && FV !== null && dy !== null && FV > 1e-3 && dy <= FV + 1e-4) {
      alpha = Math.asin(Math.min(1, dy / FV)) * RAD2DEG;
    }
    if (beta === null && TV !== null && dz !== null && TV > 1e-3 && dz <= TV + 1e-4) {
      beta = Math.asin(Math.min(1, dz / TV)) * RAD2DEG;
    }

    // Propagate dy/dz back to yB/zB
    if (yA !== null && dy !== null && yB === null) yB = yA + dy;
    if (zA !== null && dz !== null && zB === null) zB = zA + dz;
  }

  // Fallback defaults if under-constrained
  if (yA === null) yA = yM !== null && dy !== null ? yM - dy / 2 : 15;
  if (zA === null) zA = zM !== null && dz !== null ? zM - dz / 2 : 20;
  if (TL === null) TL = 75;
  if (dy === null) dy = TL * Math.sin((theta ?? 30) * DEG2RAD);
  if (dz === null) dz = TL * Math.sin((phi ?? 45) * DEG2RAD);
  if (yB === null) yB = yA + dy;
  if (zB === null) zB = zA + dz;

  // Recompute consistent invariants
  const dySigned = yB - yA;
  const dzSigned = zB - zA;
  dy = Math.abs(dySigned);
  dz = Math.abs(dzSigned);

  if (theta === null) {
    theta = TL > 1e-3 ? Math.asin(Math.min(1, dy / TL)) * RAD2DEG : 0;
  }
  if (phi === null) {
    phi = TL > 1e-3 ? Math.asin(Math.min(1, dz / TL)) * RAD2DEG : 0;
  }

  // Feasibility checks
  if (theta + phi > 90.05) {
    b.addWarning(
      `Impossible geometry: θ + φ = ${(theta + phi).toFixed(1)}° > 90°. Clamped φ to ${(90 - theta).toFixed(1)}°.`
    );
    phi = Math.max(0, 90 - theta);
    dz = TL * Math.sin(phi * DEG2RAD);
    zB = zA + (dzSigned >= 0 ? dz : -dz);
  }

  const dxSq = Math.max(0, TL * TL - dy * dy - dz * dz);
  dx = Math.sqrt(dxSq);
  FV = Math.hypot(dx, dy);
  TV = Math.hypot(dx, dz);
  alpha = FV > 1e-3 ? Math.asin(Math.min(1, dy / FV)) * RAD2DEG : 90;
  beta = TV > 1e-3 ? Math.asin(Math.min(1, dz / TV)) * RAD2DEG : 90;

  // Strategy selection
  const isProfile90 = Math.abs(theta + phi - 90) < 0.2 || dx < 0.25;
  const strategy = isProfile90
    ? 'profile_plane_90'
    : hasMidpoint
      ? 'midpoint_symmetry'
      : isNum(spec.trueLength) && isNum(spec.thetaHP) && isNum(spec.phiVP)
        ? 'forward_rotating_line'
        : 'reverse_arc_intersection';

  const xA = 20;
  const xB = xA + dx;
  const sy = yB >= yA ? 1 : -1;
  const sz = zB >= zA ? 1 : -1;

  // Sheet XY line
  const xyMin = 0;
  const xyMax = Math.max(xB, xA + TL) + 28;

  if (strategy === 'midpoint_symmetry') {
    const xM = (xA + xB) * 0.5;
    const yMid = (yA + yB) * 0.5;
    const zMid = (zA + zB) * 0.5;
    const halfTV = TV * 0.5;
    const halfFV = FV * 0.5;

    const s1 = b.addStep({
      phase: 'Setup',
      title: `Draw X–Y & Locate Midpoint m', m`,
      instruction: `Draw X–Y reference line. Locate midpoint m'(${yMid.toFixed(1)} mm above XY) and m(${zMid.toFixed(1)} mm below XY) on a vertical projector.`,
    });
    b.line(s1, 'xy_line', xyMin, 0, xyMax, 0);
    b.point(s1, 'xy_line', xyMin, 0, 'X', -4, 1);
    b.point(s1, 'xy_line', xyMax, 0, 'Y', 1.5, 1);
    b.line(s1, 'projector', xM, yMid, xM, -zMid);
    b.point(s1, 'final_outline', xM, yMid, "m'", 1.5, 2);
    b.point(s1, 'final_outline', xM, -zMid, 'm', 1.5, -3.5);

    const s2 = b.addStep({
      phase: 'Half-Length Loci',
      title: `Mark End Loci via Half True Length (TL/2 = ${(TL / 2).toFixed(1)} mm)`,
      instruction: `From m' and m, draw half-length auxiliary lines of ${(TL / 2).toFixed(1)} mm at θ = ${theta.toFixed(1)}° and φ = ${phi.toFixed(1)}° to establish loci of ${lB}'/${lA}' and ${lB}/${lA}.`,
    });
    b.line(s2, 'locus', xA - 12, yA, xyMax - 6, yA);
    b.line(s2, 'locus', xA - 12, yB, xyMax - 6, yB);
    b.line(s2, 'locus', xA - 12, -zA, xyMax - 6, -zA);
    b.line(s2, 'locus', xA - 12, -zB, xyMax - 6, -zB);
    b.line(s2, 'true_length', xM, yMid, xM + halfTV, yB);
    b.point(s2, 'true_length', xM + halfTV, yB, `${lB}₁'`, 1.5, 2);
    b.line(s2, 'true_length', xM, -zMid, xM + halfFV, -zB);
    b.point(s2, 'true_length', xM + halfFV, -zB, `${lB}₂`, 1.5, -3.5);

    const s3 = b.addStep({
      phase: 'Rotating-Line Arcs',
      title: `Construct Right Half m'${lB}' & m${lB} via Compass Arcs`,
      instruction: `Swing half-view lengths FV/2 = ${halfFV.toFixed(1)} mm from m' and TV/2 = ${halfTV.toFixed(1)} mm from m to locate ${lB}' and ${lB}.`,
      compassHint: { centerLabel: "m'", radiusMm: halfFV },
    });
    const angMidFV = Math.atan2(yB - yMid, xB - xM);
    const angMidTV = Math.atan2(-zB - -zMid, xB - xM);
    b.arc(s3, 'compass_arc', xM, yMid, halfFV, Math.min(0, angMidFV), Math.max(0, angMidFV), {
      ccw: true,
      showCenterMark: true,
    });
    b.arc(s3, 'compass_arc', xM, -zMid, halfTV, Math.min(0, angMidTV), Math.max(0, angMidTV), {
      ccw: true,
      showCenterMark: true,
    });

    const s4 = b.addStep({
      phase: 'Symmetry Extension',
      title: `Extend Symmetrically Through m', m to Locate ${lA}', ${lA}`,
      instruction: `Extend ${lB}'m' to ${lA}' and ${lB}m to ${lA} on the opposite loci. Draw final FV ${lA}'${lB}' and TV ${lA}${lB}, verifying vertical projectors ${lA}'${lA} and ${lB}'${lB}.`,
    });
    b.line(s4, 'projector', xA, yA, xA, -zA);
    b.line(s4, 'projector', xB, yB, xB, -zB);
    b.line(s4, 'final_outline', xA, yA, xB, yB);
    b.line(s4, 'final_outline', xA, -zA, xB, -zB);
    b.point(s4, 'final_outline', xA, yA, `${lA}'`, -3.5, 2);
    b.point(s4, 'final_outline', xB, yB, `${lB}'`, 1.5, 2);
    b.point(s4, 'final_outline', xA, -zA, lA, -3.5, -4);
    b.point(s4, 'final_outline', xB, -zB, lB, 1.5, -4);
  } else {
    // Standard Rotating-Line / Reverse-Arc / Profile-90 Construction
    const s1 = b.addStep({
      phase: 'Setup',
      title: `Draw X–Y & Locate End ${labelA} (${lA}', ${lA})`,
      instruction: `Draw horizontal reference line X–Y. Mark ${lA}' at ${yA.toFixed(1)} mm above X–Y and ${lA} at ${zA.toFixed(1)} mm below X–Y on the same vertical projector.`,
    });
    b.line(s1, 'xy_line', xyMin, 0, xyMax, 0);
    b.point(s1, 'xy_line', xyMin, 0, 'X', -4, 1);
    b.point(s1, 'xy_line', xyMax, 0, 'Y', 1.5, 1);
    b.line(s1, 'projector', xA, yA, xA, -zA);
    b.point(s1, 'final_outline', xA, yA, `${lA}'`, -3.5, 2);
    b.point(s1, 'final_outline', xA, -zA, lA, -3.5, -4);

    // Step 2: True Length in FV (a'b1') & Locus of b'
    const xb1 = xA + TV; // TL * cos(theta)
    const yb1 = yB;
    const s2 = b.addStep({
      phase: 'True Length (HP)',
      title: `Draw ${lA}'${lB}₁' = TL (${TL.toFixed(1)} mm) at θ = ${theta.toFixed(1)}° & Locus of ${lB}'`,
      instruction:
        strategy === 'reverse_arc_intersection'
          ? `Draw locus of ${lB}' at ${yB.toFixed(1)} mm above X–Y. With center ${lA}' and radius TL = ${TL.toFixed(1)} mm, cut the locus at ${lB}₁' to measure θ = ${theta.toFixed(1)}°.`
          : `From ${lA}', draw ${lA}'${lB}₁' = ${TL.toFixed(1)} mm inclined at θ = ${theta.toFixed(1)}° to X–Y. Draw horizontal locus of ${lB}' through ${lB}₁'.`,
      formulaNote: `Δy = TL·sin(θ) = ${dy.toFixed(1)} mm • TV length = TL·cos(θ) = ${TV.toFixed(1)} mm`,
    });
    b.line(s2, 'locus', xA - 8, yA, xyMax - 6, yA);
    b.line(s2, 'locus', xA - 8, yB, xyMax - 6, yB);
    b.line(s2, 'true_length', xA, yA, xb1, yb1);
    b.point(s2, 'true_length', xb1, yb1, `${lB}₁'`, 1.5, 2);
    if (theta > 2) {
      const angTheta = Math.atan2(yb1 - yA, xb1 - xA);
      b.angleArc(
        s2,
        'dimension',
        xA,
        yA,
        14,
        Math.min(0, angTheta),
        Math.max(0, angTheta),
        `θ=${theta.toFixed(0)}°`
      );
    }

    // Step 3: Project b1' down to b1 (TV length)
    const s3 = b.addStep({
      phase: 'Top View Length',
      title: `Project ${lB}₁' Vertically to ${lB}₁ (TV Length = ${TV.toFixed(1)} mm)`,
      instruction: `Project ${lB}₁' vertically downward to the horizontal line through ${lA} to obtain ${lB}₁. The segment ${lA}${lB}₁ = ${TV.toFixed(1)} mm is the Top View length.`,
    });
    b.line(s3, 'locus', xA - 8, -zA, xyMax - 6, -zA);
    b.line(s3, 'projector', xb1, yb1, xb1, -zA);
    b.point(s3, 'true_length', xb1, -zA, `${lB}₁`, 1.5, -3.5);

    // Step 4: True Length in TV (ab2) & Locus of b
    const xb2 = xA + FV; // TL * cos(phi)
    const yb2 = -zB;
    const s4 = b.addStep({
      phase: 'True Length (VP)',
      title: `Draw ${lA}${lB}₂ = TL (${TL.toFixed(1)} mm) at φ = ${phi.toFixed(1)}° & Locus of ${lB}`,
      instruction: `From ${lA}, draw ${lA}${lB}₂ = ${TL.toFixed(1)} mm inclined at φ = ${phi.toFixed(1)}° to X–Y. Draw horizontal locus of ${lB} through ${lB}₂. Project ${lB}₂ vertically up to ${lA}'s level to get ${lB}₂' (FV length = ${FV.toFixed(1)} mm).`,
      formulaNote: `Δz = TL·sin(φ) = ${dz.toFixed(1)} mm • FV length = TL·cos(φ) = ${FV.toFixed(1)} mm`,
    });
    b.line(s4, 'locus', xA - 8, -zB, xyMax - 6, -zB);
    b.line(s4, 'true_length', xA, -zA, xb2, yb2);
    b.point(s4, 'true_length', xb2, yb2, `${lB}₂`, 1.5, -3.5);
    b.line(s4, 'projector', xb2, yb2, xb2, yA);
    b.point(s4, 'true_length', xb2, yA, `${lB}₂'`, 1.5, 2);
    if (phi > 2) {
      const angPhi = Math.atan2(yb2 - -zA, xb2 - xA);
      b.angleArc(
        s4,
        'dimension',
        xA,
        -zA,
        14,
        Math.min(0, angPhi),
        Math.max(0, angPhi),
        `φ=${phi.toFixed(0)}°`
      );
    }

    // Step 5: Swing Compass Arcs to locate b and b'
    const s5 = b.addStep({
      phase: 'Final Views',
      title: isProfile90
        ? `Collapse Views onto Single Profile Projector (θ + φ = 90°)`
        : `Swing Compass Arcs to Locate Final ${lB}' and ${lB}`,
      instruction: isProfile90
        ? `Since θ + φ = 90°, Δx = 0 mm: swinging arcs of radius ${lA}'${lB}₂' (${FV.toFixed(1)} mm) and ${lA}${lB}₁ (${TV.toFixed(1)} mm) collapses ${lB}' and ${lB} onto the same vertical projector as ${lA}'${lA}.`
        : `With center ${lA} and radius ${lA}${lB}₁ (${TV.toFixed(1)} mm), swing an arc to cut the locus of ${lB} at ${lB}. With center ${lA}' and radius ${lA}'${lB}₂' (${FV.toFixed(1)} mm), swing an arc to cut the locus of ${lB}' at ${lB}'.`,
      compassHint: { centerLabel: `${lA}'`, radiusMm: FV },
    });
    const angTV = Math.atan2(-zB - -zA, xB - xA);
    const angFV = Math.atan2(yB - yA, xB - xA);
    b.arc(s5, 'compass_arc', xA, -zA, TV, sz > 0 ? angTV : 0, sz > 0 ? 0 : angTV, {
      ccw: true,
      showCenterMark: true,
    });
    b.arc(s5, 'compass_arc', xA, yA, FV, sy > 0 ? 0 : angFV, sy > 0 ? angFV : 0, {
      ccw: true,
      showCenterMark: true,
    });
    b.line(s5, 'projector', xB, yB, xB, -zB);
    b.line(s5, 'final_outline', xA, yA, xB, yB);
    b.line(s5, 'final_outline', xA, -zA, xB, -zB);
    b.point(s5, 'final_outline', xB, yB, `${lB}'`, 1.5, 2);
    b.point(s5, 'final_outline', xB, -zB, lB, 1.5, -4);
  }

  // Traces Add-On (HT & VT)
  if (spec.showTraces) {
    const sT = b.addStep({
      phase: 'Traces (HT & VT)',
      title: 'Locate Horizontal Trace (HT) & Vertical Trace (VT)',
      instruction: `Extend FV ${lA}'${lB}' to meet X–Y at h' and project vertically to extended TV ${lA}${lB} to locate HT. Extend TV ${lA}${lB} to meet X–Y at v and project vertically to extended FV ${lA}'${lB}' to locate VT.`,
    });

    let traceMinX = xyMin;
    let traceMaxX = xyMax;

    if (Math.abs(yB - yA) > 1e-3 && Math.abs(xB - xA) > 1e-3) {
      const tH = -yA / (yB - yA);
      const xH = xA + tH * (xB - xA);
      const yHT = -zA + tH * (-zB - -zA);
      traceMinX = Math.min(traceMinX, xH - 10);
      traceMaxX = Math.max(traceMaxX, xH + 10);
      b.line(sT, 'projector', xA, yA, xH, 0);
      b.line(sT, 'projector', xH, 0, xH, yHT);
      b.line(sT, 'projector', xA, -zA, xH, yHT);
      b.point(sT, 'tangent_normal', xH, 0, "h'", 1, 2);
      b.point(sT, 'tangent_normal', xH, yHT, 'HT', 1.5, -3.5);
    }

    if (Math.abs(zB - zA) > 1e-3 && Math.abs(xB - xA) > 1e-3) {
      const tV = -zA / (zB - zA);
      const xV = xA + tV * (xB - xA);
      const yVT = yA + tV * (yB - yA);
      traceMinX = Math.min(traceMinX, xV - 10);
      traceMaxX = Math.max(traceMaxX, xV + 10);
      b.line(sT, 'projector', xA, -zA, xV, 0);
      b.line(sT, 'projector', xV, 0, xV, yVT);
      b.line(sT, 'projector', xA, yA, xV, yVT);
      b.point(sT, 'tangent_normal', xV, 0, 'v', 1, -3.5);
      b.point(sT, 'tangent_normal', xV, yVT, 'VT', 1.5, 2);
    }

    if (traceMinX < xyMin) b.line(sT, 'xy_line', traceMinX, 0, xyMin, 0);
    if (traceMaxX > xyMax) b.line(sT, 'xy_line', xyMax, 0, traceMaxX, 0);
  }

  // Verification Results
  b.addResult('True Length (TL)', `${TL.toFixed(1)} mm`, true);
  b.addResult('Front View (FV)', `${FV.toFixed(1)} mm`, true);
  b.addResult('Top View (TV)', `${TV.toFixed(1)} mm`, true);
  b.addResult('θ (to HP) / α (FV)', `${theta.toFixed(1)}° / ${alpha.toFixed(1)}°`, true);
  b.addResult('φ (to VP) / β (TV)', `${phi.toFixed(1)}° / ${beta.toFixed(1)}°`, true);
  b.addResult('Projector Δx', `${dx.toFixed(1)} mm`, true);
  b.addResult(
    'Projector Check',
    `${lB}' and ${lB} aligned at X = ${xB.toFixed(1)} mm`,
    true
  );

  return b.build(
    `Line ${labelA}${labelB} — First-Angle Projection`,
    `TL = ${TL.toFixed(1)} mm • θ = ${theta.toFixed(1)}°, φ = ${phi.toFixed(1)}°`
  );
}
