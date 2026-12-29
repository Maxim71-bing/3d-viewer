import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import type { SectionPlaneState, SolidEntity, StepperState } from '../types/scene';
import {
  buildSolidWorldMatrix,
  computeExactDualHLR,
  type DualHLRResult,
} from './hlrProjection';

export interface StageVertexMap {
  id: string;
  label: string;
  x: number;
  yFront: number;
  yTop: number;
}

export interface ComputedStageColumn {
  stageIndex: number;
  title: string;
  offsetX: number;
  minX: number;
  maxX: number;
  hlr: DualHLRResult;
  vertices: StageVertexMap[];
}

export interface MultiStageLayout {
  columns: ComputedStageColumn[];
  totalMinX: number;
  totalMaxX: number;
  maxFrontY: number;
  maxTopZ: number;
  locusLinesFront: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  locusLinesTop: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export function computeMultiStageLayout(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  stepper: StepperState
): MultiStageLayout {
  const columns: ComputedStageColumn[] = [];
  let maxFrontY = 75;
  let maxTopZ = 75;

  for (let i = 0; i < stepper.stages.length; i++) {
    const stage = stepper.stages[i];
    const stageSolids = solids.map((s) =>
      s.id === stage.solidId
        ? {
            ...s,
            transform: {
              position: [...stage.transform.position] as [number, number, number],
              rotationDeg: [...stage.transform.rotationDeg] as [number, number, number],
              pivotMode: stage.transform.pivotMode,
            },
          }
        : s
    );

    const sec = stage.sectionPlane ?? sectionPlane;
    const hlr = computeExactDualHLR(stageSolids, sec);

    const rawMinX = Math.min(hlr.front.bounds.minX, hlr.top.bounds.minX);
    const rawMaxX = Math.max(hlr.front.bounds.maxX, hlr.top.bounds.maxX);
    const safeMinX = Number.isFinite(rawMinX) ? rawMinX : -30;
    const safeMaxX = Number.isFinite(rawMaxX) ? rawMaxX : 30;

    let offsetX = 0;
    if (i > 0) {
      const prev = columns[i - 1];
      offsetX = prev.maxX - safeMinX + 35; // 35 mm gap between stages
    }

    const vertices: StageVertexMap[] = [];
    for (const s of stageSolids) {
      if (!s.visible) continue;
      const asset = buildSolidAsset(s);
      const mat = buildSolidWorldMatrix(s);
      for (const fv of asset.featureVertices) {
        const wp = fv.localPos.clone().applyMatrix4(mat);
        vertices.push({
          id: fv.id,
          label: fv.baseLabel,
          x: wp.x + offsetX,
          yFront: wp.y,
          yTop: wp.z,
        });
      }
      disposeSolidAsset(asset);
    }

    if (Number.isFinite(hlr.front.bounds.maxY)) {
      maxFrontY = Math.max(maxFrontY, hlr.front.bounds.maxY);
    }
    if (Number.isFinite(hlr.top.bounds.maxY)) {
      maxTopZ = Math.max(maxTopZ, hlr.top.bounds.maxY);
    }

    columns.push({
      stageIndex: i,
      title: stage.title,
      offsetX,
      minX: safeMinX + offsetX,
      maxX: safeMaxX + offsetX,
      hlr,
      vertices,
    });
  }

  const totalMinX = columns.length > 0 ? columns[0].minX : -40;
  const totalMaxX = columns.length > 0 ? columns[columns.length - 1].maxX : 40;

  // Horizontal locus projectors connecting matching vertices between Stage k and k+1
  const locusLinesFront: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const locusLinesTop: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (let i = 0; i < columns.length - 1; i++) {
    const c1 = columns[i];
    const c2 = columns[i + 1];
    const map2 = new Map<string, StageVertexMap>();
    for (const v of c2.vertices) {
      map2.set(v.id, v);
    }
    for (const v1 of c1.vertices) {
      const v2 = map2.get(v1.id);
      if (!v2) continue;
      if (Math.abs(v1.yFront - v2.yFront) < 1.5) {
        locusLinesFront.push({
          x1: v1.x,
          y1: v1.yFront,
          x2: v2.x,
          y2: v2.yFront,
        });
      }
      if (Math.abs(v1.yTop - v2.yTop) < 1.5) {
        locusLinesTop.push({
          x1: v1.x,
          y1: v1.yTop,
          x2: v2.x,
          y2: v2.yTop,
        });
      }
    }
  }

  void THREE.MathUtils.clamp; // keep THREE import clean if needed
  return {
    columns,
    totalMinX,
    totalMaxX,
    maxFrontY,
    maxTopZ,
    locusLinesFront,
    locusLinesTop,
  };
}
