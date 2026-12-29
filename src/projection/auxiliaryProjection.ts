import * as THREE from 'three';
import { getSectionPlaneBasis, resolveSectionPlane } from '../geometry/sectionSlicer';
import { computeExactPerspectiveHLR, type PerspectiveHLRResult } from './hlrProjection';
import type { SectionPlaneState, SolidEntity } from '../types/scene';

export interface AuxiliaryViewResult {
  hlr: PerspectiveHLRResult;
  planeAngleDeg: number;
}

/**
 * Constructs an OrthographicCamera perpendicular to the active Section Plane
 * (along sec.origin + sec.normal * 400 looking at sec.origin) and computes
 * the full Auxiliary View via BVH Hidden-Line Removal.
 */
export function computeAuxiliaryView(
  solids: SolidEntity[],
  sectionState: SectionPlaneState,
  width: number,
  height: number
): AuxiliaryViewResult | null {
  if (!sectionState.enabled || width < 10 || height < 10) return null;

  const sec = resolveSectionPlane(sectionState);
  const { v, n } = getSectionPlaneBasis(sec.normal);

  const halfH = 72;
  const aspect = width / height;
  const halfW = halfH * aspect;

  const auxCam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 1000);
  auxCam.position.copy(sec.origin).addScaledVector(n, 400);
  auxCam.up.copy(v);
  auxCam.lookAt(sec.origin);
  auxCam.updateProjectionMatrix();
  auxCam.updateMatrixWorld();

  const hlr = computeExactPerspectiveHLR(solids, sectionState, auxCam, width, height);
  const angleCos = Math.abs(n.y) < 0.05 ? Math.abs(n.z) : Math.abs(n.y);
  const planeAngleDeg =
    Math.round(
      THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(angleCos, 0, 1))) *
        10
    ) / 10;

  return { hlr, planeAngleDeg };
}
