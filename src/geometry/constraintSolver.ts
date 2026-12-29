import * as THREE from 'three';
import type {
  PivotMode,
  ProjectionStage,
  SectionPlaneState,
  SolidEntity,
} from '../types/scene';
import { buildSolidAsset, disposeSolidAsset } from './parametricSolids';
import { clampSolidToFirstQuadrant } from './quadrantClamp';

export interface SolidConstraintInput {
  restingOn:
    | 'base_hp'
    | 'base_edge_hp'
    | 'base_corner_hp'
    | 'slant_edge_hp'
    | 'triangular_face_hp'
    | 'rectangular_face_hp'
    | 'generator_hp';
  axisInclinationHPDeg?: number | null;
  apexHeightAboveHPMm?: number | null;
  axisInclinationVPDeg?: number | null;      // True angle φ to VP (locus equation)
  topViewAxisAngleVPDeg?: number | null;     // Apparent angle β in Top View (direct rotY)
  distanceInFrontOfVPMm?: number | null;
  heightAboveHPMm?: number | null;
}

export interface SolvedConstraintsResult {
  stages: ProjectionStage[];
  activeSectionPlane?: SectionPlaneState;
  summary: {
    thetaDeg: number;
    phiDeg: number;
    betaDeg: number;
    slantLengthMm: number;
  };
}

function buildLocalWorldMatrix(solid: SolidEntity): THREE.Matrix4 {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[0]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[1]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[2]),
    'YXZ'
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const pos = new THREE.Vector3(...solid.transform.position);
  return new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
}

export function computeCircumradius(solid: SolidEntity): number {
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

export function computeAxisCutOrigin(
  solid: SolidEntity,
  axisCutRatio = 0.5
): [number, number, number] {
  const asset = buildSolidAsset(solid);
  const mat = buildLocalWorldMatrix(solid);
  const baseW = asset.meta.baseCenterLocal.clone().applyMatrix4(mat);
  const topW = asset.meta.topCenterLocal.clone().applyMatrix4(mat);
  const t = Math.min(1, Math.max(0, axisCutRatio));
  const cutOrigin = baseW.lerp(topW, t);
  disposeSolidAsset(asset);
  return [
    Math.round(cutOrigin.x * 100) / 100,
    Math.round(cutOrigin.y * 100) / 100,
    Math.round(cutOrigin.z * 100) / 100,
  ];
}

export function solveSolidConstraints(
  solid: SolidEntity,
  constraints: SolidConstraintInput,
  sectionPlane?: SectionPlaneState,
  axisCutRatio?: number | null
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

  const baseZ = Math.max(20, constraints.distanceInFrontOfVPMm ?? solid.transform.position[2] ?? 55);
  const baseY = Math.max(0, constraints.heightAboveHPMm ?? 0);
  const baseX = solid.transform.position[0] ?? 0;

  // Use consistent pivotMode across Stage 1 -> Stage 2 -> Stage 3 to prevent sideways jumps
  const pivotMode: PivotMode =
    constraints.restingOn === 'base_corner_hp'
      ? 'base_corner'
      : constraints.restingOn === 'base_hp'
        ? 'base_center'
        : 'base_edge';

  // For odd-sided polygons or corner resting, align edge/corner cleanly
  const stage1RotY = constraints.restingOn === 'base_corner_hp' ? 180 / N : 0;

  const disabledSection: SectionPlaneState | undefined = sectionPlane
    ? { ...sectionPlane, enabled: false }
    : undefined;

  const stage1Solid = clampSolidToFirstQuadrant(
    {
      ...solid,
      transform: {
        position: [baseX, baseY, baseZ],
        rotationDeg: [0, stage1RotY, 0],
        pivotMode,
      },
    },
    { minHP: baseY, minVP: 15, snapToHP: true }
  );

  // Stage 2: Solve Tilt Z from vertical (+Y).
  // Upright solid has axis at 90 deg to HP, so axis inclination θ to HP requires tilting (90 - θ) from vertical.
  let thetaDeg = 90;
  let tiltZDeg = 0;

  if (constraints.restingOn === 'slant_edge_hp' && isPyramidOrCone) {
    tiltZDeg = (Math.atan2(h, rBot) * 180) / Math.PI;
    thetaDeg = 90 - tiltZDeg;
  } else if (constraints.restingOn === 'triangular_face_hp' && isPyramidOrCone) {
    tiltZDeg = (Math.atan2(h, rIn) * 180) / Math.PI;
    thetaDeg = 90 - tiltZDeg;
  } else if (constraints.restingOn === 'rectangular_face_hp') {
    tiltZDeg = 90;
    thetaDeg = 0;
  } else if (constraints.restingOn === 'generator_hp') {
    if (solid.kind === 'cylinder') {
      tiltZDeg = 90;
      thetaDeg = 0;
    } else {
      tiltZDeg = (Math.atan2(h, rBot) * 180) / Math.PI;
      thetaDeg = 90 - tiltZDeg;
    }
  } else if (
    constraints.apexHeightAboveHPMm !== null &&
    constraints.apexHeightAboveHPMm !== undefined &&
    isPyramidOrCone
  ) {
    const sinTheta = Math.min(
      1,
      Math.max(0, constraints.apexHeightAboveHPMm / Math.max(1, slantLengthMm))
    );
    thetaDeg = (Math.asin(sinTheta) * 180) / Math.PI;
    tiltZDeg = 90 - thetaDeg;
  } else if (
    constraints.axisInclinationHPDeg !== null &&
    constraints.axisInclinationHPDeg !== undefined
  ) {
    thetaDeg = Math.min(90, Math.max(0, constraints.axisInclinationHPDeg));
    tiltZDeg = 90 - thetaDeg;
  }

  tiltZDeg = Math.round(tiltZDeg * 10) / 10;
  thetaDeg = Math.round(thetaDeg * 10) / 10;

  const stage2Solid = clampSolidToFirstQuadrant(
    {
      ...solid,
      transform: {
        position: [baseX, baseY, baseZ],
        rotationDeg: [0, stage1RotY, tiltZDeg],
        pivotMode,
      },
    },
    { minHP: baseY, minVP: 15, snapToHP: true }
  );

  // Stage 3: Solve Spin Y (β = apparent angle in Top View, or locus equation sin(β) = sin(φ)/cos(θ))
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
      const thetaRad = (thetaDeg * Math.PI) / 180;
      const phiRad = (phiDeg * Math.PI) / 180;
      const cosTheta = Math.max(0.05, Math.cos(thetaRad));
      const sinRatio = Math.min(1, Math.max(-1, Math.sin(phiRad) / cosTheta));
      betaDeg = Math.round(((Math.asin(sinRatio) * 180) / Math.PI) * 10) / 10;
    }
  } else {
    phiDeg = betaDeg;
  }

  const stage3Solid = clampSolidToFirstQuadrant(
    {
      ...solid,
      transform: {
        position: [baseX, baseY, baseZ],
        rotationDeg: [0, Math.round((stage1RotY + betaDeg) * 10) / 10, tiltZDeg],
        pivotMode,
      },
    },
    { minHP: baseY, minVP: 15, snapToHP: true }
  );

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
      sectionPlane: disabledSection,
    },
    {
      id: `stage-2-${ts}`,
      index: 2,
      title: `Stage 2: Inclined to HP (θ=${thetaDeg}°)`,
      caption:
        constraints.restingOn === 'slant_edge_hp'
          ? `Resting on slant edge on HP (tilt ${tiltZDeg}°)`
          : constraints.restingOn === 'triangular_face_hp'
            ? `Resting on triangular face on HP (tilt ${tiltZDeg}°)`
            : constraints.restingOn === 'rectangular_face_hp'
              ? 'Lying on rectangular face on HP (tilt 90°)'
              : constraints.restingOn === 'generator_hp'
                ? `Lying on generator on HP (tilt ${tiltZDeg}°)`
                : `Axis inclined ${thetaDeg}° to HP (tilt ${tiltZDeg}°, ${pivotMode})`,
      solidId: solid.id,
      transform: stage2Solid.transform,
      solidsSnapshot: [stage2Solid],
      sectionPlane: disabledSection,
    },
  ];

  let finalSolid = stage2Solid;

  if (Math.abs(betaDeg) > 0.1) {
    finalSolid = stage3Solid;
    stages.push({
      id: `stage-${stages.length + 1}-${ts}`,
      index: stages.length + 1,
      title: `Stage ${stages.length + 1}: Inclined to VP (β=${betaDeg}°)`,
      caption: `Top view rotated ${betaDeg}° to VP (φ=${phiDeg}°)`,
      solidId: solid.id,
      transform: stage3Solid.transform,
      solidsSnapshot: [stage3Solid],
      sectionPlane: disabledSection,
    });
  }

  let activeSectionPlane: SectionPlaneState | undefined = sectionPlane;
  if (sectionPlane?.enabled) {
    const cutOrigin = computeAxisCutOrigin(finalSolid, axisCutRatio ?? 0.5);
    activeSectionPlane = {
      ...sectionPlane,
      enabled: true,
      originWorld: cutOrigin,
    };
    stages.push({
      id: `stage-${stages.length + 1}-${ts}`,
      index: stages.length + 1,
      title: `Stage ${stages.length + 1}: Section Cut & True Shape`,
      caption: `Cut by ${sectionPlane.axis.replace('_', ' ')} plane (${sectionPlane.tiltDeg}°)`,
      solidId: solid.id,
      transform: finalSolid.transform,
      solidsSnapshot: [finalSolid],
      sectionPlane: activeSectionPlane,
    });
  }

  return {
    stages,
    activeSectionPlane,
    summary: {
      thetaDeg,
      phiDeg,
      betaDeg,
      slantLengthMm: Math.round(slantLengthMm * 10) / 10,
    },
  };
}
