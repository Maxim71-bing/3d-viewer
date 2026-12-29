import type {
  PivotMode,
  ProjectionStage,
  SectionPlaneState,
  SolidEntity,
} from '../types/scene';

export interface SolidConstraintInput {
  restingOn:
    | 'base_hp'
    | 'base_edge_hp'
    | 'base_corner_hp'
    | 'slant_edge_hp'
    | 'triangular_face_hp';
  axisInclinationHPDeg?: number | null;
  apexHeightAboveHPMm?: number | null;
  axisInclinationVPDeg?: number | null;      // True angle φ to VP (locus equation)
  topViewAxisAngleVPDeg?: number | null;     // Apparent angle β in Top View (direct rotY)
  distanceInFrontOfVPMm?: number | null;
  heightAboveHPMm?: number | null;
}

export interface SolvedConstraintsResult {
  stages: ProjectionStage[];
  summary: {
    thetaDeg: number;
    phiDeg: number;
    betaDeg: number;
    slantLengthMm: number;
  };
}

function computeCircumradius(solid: SolidEntity): number {
  if (solid.kind === 'cone' || solid.kind === 'cone_frustum' || solid.kind === 'cylinder') {
    return Math.max(2, solid.params.baseRadius ?? 25);
  }
  if (solid.kind === 'sphere') {
    return Math.max(2, solid.params.baseRadius ?? 24);
  }
  if (solid.kind === 'rectangular_prism' || solid.kind === 'rectangular_pyramid') {
    const w = solid.params.baseEdge ?? 40;
    const d = solid.params.baseDepth ?? 26;
    return Math.hypot(w * 0.5, d * 0.5);
  }
  const N = Math.max(3, solid.params.sides ?? 6);
  const a = Math.max(4, solid.params.baseEdge ?? 30);
  return a / (2 * Math.sin(Math.PI / N));
}

export function solveSolidConstraints(
  solid: SolidEntity,
  constraints: SolidConstraintInput,
  sectionPlane?: SectionPlaneState
): SolvedConstraintsResult {
  const N = Math.max(3, solid.params.sides ?? 6);
  const h = Math.max(4, solid.params.height ?? 65);
  const rBot = computeCircumradius(solid);
  const rIn = rBot * Math.cos(Math.PI / N);
  const isPyramidOrCone =
    solid.kind === 'pyramid' ||
    solid.kind === 'rectangular_pyramid' ||
    solid.kind === 'cone';

  const slantLengthMm = isPyramidOrCone ? Math.hypot(rBot, h) : h;
  const faceSlantMm = isPyramidOrCone ? Math.hypot(rIn, h) : h;

  const baseZ = Math.max(20, constraints.distanceInFrontOfVPMm ?? solid.transform.position[2] ?? 55);
  const baseY = Math.max(0, constraints.heightAboveHPMm ?? 0);
  const baseX = solid.transform.position[0] ?? 0;

  // Stage 1: Simple Position resting on HP
  const pivotMode: PivotMode =
    constraints.restingOn === 'base_corner_hp'
      ? 'base_corner'
      : constraints.restingOn === 'base_hp'
        ? 'base_center'
        : 'base_edge';

  // For odd-sided polygons or corner resting, align edge/corner cleanly
  const stage1RotY = constraints.restingOn === 'base_corner_hp' ? 180 / N : 0;

  const stage1Solid: SolidEntity = {
    ...solid,
    transform: {
      position: [baseX, baseY, baseZ],
      rotationDeg: [0, stage1RotY, 0],
      pivotMode: 'base_center',
    },
  };

  // Stage 2: Solve Tilt Z (θ = inclination of axis to HP or derived from apex height / slant edge / face)
  let thetaDeg = constraints.axisInclinationHPDeg ?? 0;
  if (constraints.restingOn === 'slant_edge_hp' && isPyramidOrCone) {
    // Axis tilted so slant edge lies on HP -> tilt = 90° - atan2(h, rBot) = atan2(rBot, h)
    const slantTiltFromVertical = (Math.atan2(rBot, h) * 180) / Math.PI;
    thetaDeg = 90 - slantTiltFromVertical;
  } else if (constraints.restingOn === 'triangular_face_hp' && isPyramidOrCone) {
    const faceTiltFromVertical = (Math.atan2(rIn, h) * 180) / Math.PI;
    thetaDeg = 90 - faceTiltFromVertical;
  } else if (
    constraints.apexHeightAboveHPMm !== null &&
    constraints.apexHeightAboveHPMm !== undefined &&
    isPyramidOrCone
  ) {
    const sinAlpha = Math.min(
      1,
      Math.max(0, constraints.apexHeightAboveHPMm / Math.max(1, slantLengthMm))
    );
    thetaDeg = (Math.asin(sinAlpha) * 180) / Math.PI;
  }

  // Note: in our Y-up coordinates, tilting axis by (90 - θ) from vertical tilts base by tiltZ
  const tiltZDeg =
    constraints.restingOn === 'slant_edge_hp'
      ? Math.round((90 - (Math.asin(h / slantLengthMm) * 180) / Math.PI + 90) * 10) / 10
      : constraints.restingOn === 'triangular_face_hp'
        ? Math.round((90 - (Math.asin(h / faceSlantMm) * 180) / Math.PI + 90) * 10) / 10
        : Math.round(thetaDeg * 10) / 10;

  const stage2Solid: SolidEntity = {
    ...solid,
    transform: {
      position: [baseX, baseY, baseZ],
      rotationDeg: [0, stage1RotY, tiltZDeg],
      pivotMode,
    },
  };

  // Stage 3: Solve Spin Y (β = apparent angle in Top View, or locus equation cos(β) = cos(φ)/cos(θ))
  let betaDeg = constraints.topViewAxisAngleVPDeg ?? 0;
  let phiDeg = constraints.axisInclinationVPDeg ?? 0;

  if (
    constraints.topViewAxisAngleVPDeg === null ||
    constraints.topViewAxisAngleVPDeg === undefined
  ) {
    if (
      constraints.axisInclinationVPDeg !== null &&
      constraints.axisInclinationVPDeg !== undefined
    ) {
      phiDeg = constraints.axisInclinationVPDeg;
      const cosTheta = Math.max(0.05, Math.cos((thetaDeg * Math.PI) / 180));
      const cosPhi = Math.cos((phiDeg * Math.PI) / 180);
      const ratio = Math.min(1, Math.max(-1, cosPhi / cosTheta));
      betaDeg = Math.round(((Math.acos(ratio) * 180) / Math.PI) * 10) / 10;
    }
  } else {
    phiDeg = betaDeg;
  }

  const stage3Solid: SolidEntity = {
    ...solid,
    transform: {
      position: [baseX, baseY, baseZ],
      rotationDeg: [0, Math.round((stage1RotY + betaDeg) * 10) / 10, tiltZDeg],
      pivotMode,
    },
  };

  const ts = Date.now().toString(36);
  const stages: ProjectionStage[] = [
    {
      id: `stage-1-${ts}`,
      index: 1,
      title: 'Stage 1: Simple Position',
      caption: 'Base resting on HP, axis ⊥ HP',
      solidId: solid.id,
      transform: stage1Solid.transform,
      solidsSnapshot: [stage1Solid],
      sectionPlane,
    },
    {
      id: `stage-2-${ts}`,
      index: 2,
      title: `Stage 2: Inclined to HP (${tiltZDeg}°)`,
      caption:
        constraints.restingOn === 'slant_edge_hp'
          ? 'Resting on slant edge on HP'
          : constraints.restingOn === 'triangular_face_hp'
            ? 'Resting on triangular face on HP'
            : `Axis/edge tilted ${tiltZDeg}° on HP (${pivotMode})`,
      solidId: solid.id,
      transform: stage2Solid.transform,
      solidsSnapshot: [stage2Solid],
      sectionPlane,
    },
  ];

  if (Math.abs(betaDeg) > 0.1 || constraints.axisInclinationVPDeg != null) {
    stages.push({
      id: `stage-3-${ts}`,
      index: 3,
      title: `Stage 3: Inclined to VP (β=${betaDeg}°)`,
      caption: `Top view rotated ${betaDeg}° to VP (φ=${phiDeg}°)`,
      solidId: solid.id,
      transform: stage3Solid.transform,
      solidsSnapshot: [stage3Solid],
      sectionPlane,
    });
  }

  return {
    stages,
    summary: {
      thetaDeg: tiltZDeg,
      phiDeg,
      betaDeg,
      slantLengthMm: Math.round(slantLengthMm * 10) / 10,
    },
  };
}
