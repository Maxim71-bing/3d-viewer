import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from './parametricSolids';
import { buildSolidWorldMatrix } from '../projection/hlrProjection';
import type { SolidEntity } from '../types/scene';

export interface QuadrantClampOptions {
  /** Minimum allowed world Y (HP = 0). */
  minHP?: number;
  /** Minimum allowed world Z (VP = 0). Use 0.5 for manual edits, ~15 for solver stages. */
  minVP?: number;
  /** If true, snap the lowest vertex exactly to `minHP` (even if floating above it). */
  snapToHP?: boolean;
}

const _v = new THREE.Vector3();

/**
 * Computes exact world-space minimum Y and Z across all transformed vertices of a solid.
 */
export function computeSolidWorldMinYZ(solid: SolidEntity): {
  minY: number;
  minZ: number;
} {
  const asset = buildSolidAsset(solid);
  const mat = buildSolidWorldMatrix(solid);

  let minY = Infinity;
  let minZ = Infinity;

  if (asset.meta.isSphere) {
    const center = asset.meta.baseCenterLocal.clone().applyMatrix4(mat);
    minY = center.y - asset.meta.baseRadius;
    minZ = center.z - asset.meta.baseRadius;
  } else {
    const pos = asset.geometry.getAttribute('position');
    if (pos && pos.count > 0) {
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mat);
        if (_v.y < minY) minY = _v.y;
        if (_v.z < minZ) minZ = _v.z;
      }
    }
  }

  disposeSolidAsset(asset);
  return {
    minY: Number.isFinite(minY) ? minY : solid.transform.position[1],
    minZ: Number.isFinite(minZ) ? minZ : solid.transform.position[2],
  };
}

/**
 * Shifts a solid's world position [x, y, z] so no rotated vertex clips
 * below HP (Y < minHP) or behind VP (Z < minVP).
 */
export function clampSolidToFirstQuadrant(
  solid: SolidEntity,
  options: QuadrantClampOptions = {}
): SolidEntity {
  const { minHP = 0, minVP = 0.5, snapToHP = false } = options;
  const { minY, minZ } = computeSolidWorldMinYZ(solid);

  let [x, y, z] = solid.transform.position;
  let changed = false;

  if (snapToHP) {
    const dy = minHP - minY;
    if (Math.abs(dy) > 1e-3) {
      y += dy;
      changed = true;
    }
  } else if (minY < minHP) {
    y += minHP - minY;
    changed = true;
  }

  if (minZ < minVP) {
    z += minVP - minZ;
    changed = true;
  }

  if (!changed) return solid;

  return {
    ...solid,
    transform: {
      ...solid.transform,
      position: [
        Math.round(x * 10) / 10,
        Math.round(y * 10) / 10,
        Math.round(z * 10) / 10,
      ],
    },
  };
}
