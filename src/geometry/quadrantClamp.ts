import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from './parametricSolids';
import type { SolidEntity } from '../types/scene';

export interface QuadrantClampOptions {
  minHP?: number;
  minVP?: number;
  snapToHP?: boolean;
}

/**
 * Clamps a solid's world position so that every rotated vertex remains
 * inside the First Quadrant (Y >= minHP above HP, Z >= minVP in front of VP).
 */
export function clampSolidToFirstQuadrant(
  solid: SolidEntity,
  opts: QuadrantClampOptions = {}
): SolidEntity {
  const minHP = opts.minHP ?? 0;
  const minVP = opts.minVP ?? 0.5;
  const snapToHP = opts.snapToHP ?? false;

  const asset = buildSolidAsset(solid);
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[0]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[1]),
    THREE.MathUtils.degToRad(solid.transform.rotationDeg[2]),
    'YXZ'
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const pos = new THREE.Vector3(...solid.transform.position);
  const mat = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));

  const posAttr = asset.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  let minY = Infinity;
  let minZ = Infinity;

  if (posAttr && posAttr.count > 0) {
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
    }
  } else {
    minY = pos.y;
    minZ = pos.z;
  }

  disposeSolidAsset(asset);

  let dy = 0;
  if (snapToHP) {
    dy = minHP - minY;
  } else if (minY < minHP) {
    dy = minHP - minY;
  }

  let dz = 0;
  if (minZ < minVP) {
    dz = minVP - minZ;
  }

  if (Math.abs(dy) < 1e-5 && Math.abs(dz) < 1e-5) {
    return solid;
  }

  return {
    ...solid,
    transform: {
      ...solid.transform,
      position: [
        solid.transform.position[0],
        Math.round((solid.transform.position[1] + dy) * 100) / 100,
        Math.round((solid.transform.position[2] + dz) * 100) / 100,
      ],
    },
  };
}
