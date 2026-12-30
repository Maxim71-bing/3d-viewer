import { buildSolidAsset, disposeSolidAsset } from './parametricSolids';
import { clampSolidToFirstQuadrant } from './quadrantClamp';
import { buildSolidWorldMatrix } from '../projection/hlrProjection';
import type {
  PivotMode,
  ProjectionStage,
  SectionPlaneState,
  SolidEntity,
} from '../types/scene';

export interface SolidConstraintSpec {
  restingOn?:
    | 'base_hp'
    | 'base_edge_hp'
    | 'base_corner_hp'
    | 'slant_edge_hp'
    | 'generator_hp'
    | 'triangular_face_hp'
    | 'rectangular_face_hp';
  axisInclinationHPDeg?: number | null;
  axisInclinationVPDeg?: number | null;
  topViewAxisAngleVPDeg?: number | null;
  apexHeightAboveHPMm?: number | null;
  baseElevationHPMm?: number | null;
  axisCutRatio?: number | null;
}

export interface SolvedMultiStageResult {
  stages: ProjectionStage[];
  finalSolid: SolidEntity;
}

export function solveSolidProjectionStages(
  solid: SolidEntity,
  constraints: SolidConstraintSpec,
  sectionPlane?: SectionPlaneState
): SolvedMultiStageResult {
  const isPyramidOrCone =
    solid.kind === 'pyramid' ||
    solid.kind === 'cone' ||
    solid.kind === 'pyramid_frustum' ||
    solid.kind === 'cone_frustum';

  const N =
    solid.kind === 'cube'
      ? 4
      : Math.max(3, Math.round(solid.params.sides ?? 6));
  const h =
    solid.kind === 'cube'
      ? Math.max(2, solid.params.baseEdge ?? 40)
      : Math.max(2, solid.params.height ?? 65);

  let rBot: number;
  let rIn: number;
  if (
    solid.kind === 'cone' ||
    solid.kind === 'cone_frustum' ||
    solid.kind === 'cylinder' ||
    solid.kind === 'sphere' ||
    solid.kind === 'hemisphere'
  ) {
    rBot = Math.max(2, solid.params.baseRadius ?? 28);
    rIn = rBot;
  } else {
    const aBot = Math.max(2, solid.params.baseEdge ?? 32);
    rBot = aBot / (2 * Math.sin(Math.PI / N));
    rIn = rBot * Math.cos(Math.PI / N);
  }

  // 1. Pivot selection: slant_edge_hp must pivot on base_corner, not base_edge
  const pivotMode: PivotMode =
    constraints.restingOn === 'base_corner_hp' ||
    constraints.restingOn === 'slant_edge_hp'
      ? 'base_corner'
      : constraints.restingOn === 'base_hp'
        ? 'base_center'
        : 'base_edge';

  // Distance from pivot to axis in the local XY plane
  const rPivot =
    pivotMode === 'base_corner' ? rBot : pivotMode === 'base_edge' ? rIn : 0;

  // 2. Stage 2 Tilt Z (CCW around +Z from upright)
  let thetaDeg = 90;
  let tiltZDeg = 0;

  if (
    (constraints.restingOn === 'slant_edge_hp' ||
      constraints.restingOn === 'generator_hp') &&
    isPyramidOrCone
  ) {
    tiltZDeg = 180 - (Math.atan2(h, rBot) * 180) / Math.PI;
    thetaDeg = 90 - (180 - tiltZDeg);
  } else if (constraints.restingOn === 'triangular_face_hp' && isPyramidOrCone) {
    tiltZDeg = 180 - (Math.atan2(h, rIn) * 180) / Math.PI;
    thetaDeg = 90 - (180 - tiltZDeg);
  } else if (
    constraints.restingOn === 'rectangular_face_hp' ||
    (constraints.restingOn === 'generator_hp' && solid.kind === 'prism')
  ) {
    tiltZDeg = 90;
    thetaDeg = 0;
  } else if (constraints.apexHeightAboveHPMm != null && isPyramidOrCone) {
    const L = Math.hypot(rPivot, h);
    const ratio = Math.min(
      1,
      Math.max(0, constraints.apexHeightAboveHPMm / Math.max(1, L))
    );
    const gammaDeg = (Math.atan2(h, rPivot) * 180) / Math.PI;
    tiltZDeg = 180 - (Math.asin(ratio) * 180) / Math.PI - gammaDeg;
    thetaDeg = Math.abs(90 - tiltZDeg);
  } else if (constraints.axisInclinationHPDeg != null) {
    thetaDeg = Math.min(90, Math.max(0, constraints.axisInclinationHPDeg));
    tiltZDeg = 90 - thetaDeg;
  }

  // 3. Stage 3 Apparent Angle β from True VP Inclination φ: sin(β) = sin(φ) / cos(θ)
  let betaDeg = constraints.topViewAxisAngleVPDeg ?? 0;
  let phiDeg = constraints.axisInclinationVPDeg ?? 0;

  if (
    constraints.topViewAxisAngleVPDeg == null &&
    constraints.axisInclinationVPDeg != null
  ) {
    phiDeg = constraints.axisInclinationVPDeg;
    const cosTheta = Math.max(0.05, Math.cos((thetaDeg * Math.PI) / 180));
    const sinPhi = Math.sin((phiDeg * Math.PI) / 180);
    const ratio = Math.min(1, Math.max(-1, sinPhi / cosTheta));
    betaDeg = Math.round(((Math.asin(ratio) * 180) / Math.PI) * 10) / 10;
  }

  const baseY = Math.max(0, constraints.baseElevationHPMm ?? 0);
  const baseZ = Math.max(15, solid.transform.position[2]);
  const baseX = solid.transform.position[0];

  const unsectionedPlane = sectionPlane
    ? { ...sectionPlane, enabled: false }
    : undefined;

  const rawStage1: SolidEntity = {
    ...solid,
    transform: {
      position: [baseX, baseY, baseZ],
      rotationDeg: [0, 0, 0],
      pivotMode,
    },
  };
  const stage1Solid = clampSolidToFirstQuadrant(rawStage1, {
    minHP: baseY,
    minVP: 15,
    snapToHP: true,
  });

  const rawStage2: SolidEntity = {
    ...solid,
    transform: {
      position: [baseX, baseY, baseZ],
      rotationDeg: [0, 0, Math.round(tiltZDeg * 10) / 10],
      pivotMode,
    },
  };
  const stage2Solid = clampSolidToFirstQuadrant(rawStage2, {
    minHP: baseY,
    minVP: 15,
    snapToHP: true,
  });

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
      sectionPlane: unsectionedPlane,
    },
    {
      id: `stage-2-${ts}`,
      index: 2,
      title: 'Stage 2: Inclined to HP',
      caption: `Axis inclined ${thetaDeg.toFixed(1)}° to HP (tiltZ = ${tiltZDeg.toFixed(1)}°)`,
      solidId: solid.id,
      transform: stage2Solid.transform,
      solidsSnapshot: [stage2Solid],
      sectionPlane: unsectionedPlane,
    },
  ];

  // 5. Append Stage 3 ONLY when β is actually non-zero
  let finalSolid = stage2Solid;
  if (Math.abs(betaDeg) > 0.1) {
    const rawStage3: SolidEntity = {
      ...solid,
      transform: {
        position: [baseX, baseY, baseZ],
        rotationDeg: [0, betaDeg, Math.round(tiltZDeg * 10) / 10],
        pivotMode,
      },
    };
    const stage3Solid = clampSolidToFirstQuadrant(rawStage3, {
      minHP: baseY,
      minVP: 15,
      snapToHP: true,
    });
    finalSolid = stage3Solid;
    stages.push({
      id: `stage-3-${ts}`,
      index: stages.length + 1,
      title: 'Stage 3: Inclined to VP',
      caption: `Apparent top-view angle β = ${betaDeg.toFixed(1)}° (φ = ${phiDeg.toFixed(1)}°)`,
      solidId: solid.id,
      transform: stage3Solid.transform,
      solidsSnapshot: [stage3Solid],
      sectionPlane: unsectionedPlane,
    });
  }

  // 6. Anchor cutting plane to finalSolid's real 3D axis if enabled
  if (sectionPlane?.enabled) {
    const asset = buildSolidAsset(finalSolid);
    const mat = buildSolidWorldMatrix(finalSolid);
    const baseW = asset.meta.baseCenterLocal.clone().applyMatrix4(mat);
    const topW = asset.meta.topCenterLocal.clone().applyMatrix4(mat);
    const cutRatio = constraints.axisCutRatio ?? 0.5;
    const cutOrigin = baseW.lerp(topW, cutRatio);
    disposeSolidAsset(asset);

    stages.push({
      id: `stage-sec-${ts}`,
      index: stages.length + 1,
      title: `Stage ${stages.length + 1}: Section Cut & True Shape`,
      caption: `Cut by ${sectionPlane.axis.replace('_', ' ')} plane (${sectionPlane.tiltDeg}°)`,
      solidId: solid.id,
      transform: finalSolid.transform,
      solidsSnapshot: [finalSolid],
      sectionPlane: {
        ...sectionPlane,
        enabled: true,
        originWorld: [cutOrigin.x, cutOrigin.y, cutOrigin.z],
      },
    });
  }

  return { stages, finalSolid };
}
