import type { PrimitivesBuilder2D } from '../../geometry2d/primitivesBuilder';

type Side = 'top' | 'bottom' | 'left' | 'right';

interface Interval {
  min: number;
  max: number;
}

/**
 * Allocates non-overlapping margin dimension tracks around a view bounding box.
 * Tier 0 = 10 mm outside anchor, Tier 1 = 19 mm, Tier 2 = 28 mm, etc.
 */
export class DimensionTrackManager {
  private builder: PrimitivesBuilder2D;
  private baseOffsetMm: number;
  private tierStepMm: number;
  private occupied: Record<Side, Array<Interval[]>> = {
    top: [],
    bottom: [],
    left: [],
    right: [],
  };

  constructor(
    builder: PrimitivesBuilder2D,
    opts?: { baseOffsetMm?: number; tierStepMm?: number }
  ) {
    this.builder = builder;
    this.baseOffsetMm = opts?.baseOffsetMm ?? 10;
    this.tierStepMm = opts?.tierStepMm ?? 9;
  }

  private allocateTier(side: Side, spanMin: number, spanMax: number): number {
    const a = Math.min(spanMin, spanMax) - 2;
    const b = Math.max(spanMin, spanMax) + 2;
    const tiers = this.occupied[side];

    for (let t = 0; t < tiers.length; t++) {
      const collides = tiers[t].some(
        (iv) => !(b <= iv.min || a >= iv.max)
      );
      if (!collides) {
        tiers[t].push({ min: a, max: b });
        return this.baseOffsetMm + t * this.tierStepMm;
      }
    }

    const tierIdx = tiers.length;
    tiers.push([{ min: a, max: b }]);
    return this.baseOffsetMm + tierIdx * this.tierStepMm;
  }

  placeHorizontal(
    stepIndex: number,
    x1: number,
    x2: number,
    anchorY: number,
    side: 'top' | 'bottom',
    text: string
  ): void {
    const dist = this.allocateTier(side, x1, x2);
    const lx1 = Math.min(x1, x2);
    const lx2 = Math.max(x1, x2);
    // In PrimitivesBuilder2D.dimension: normal nx = -dy/len, ny = dx/len.
    // For lx1 -> lx2 (dx > 0, dy = 0): normal is (0, +1) (upward).
    const offset = side === 'top' ? dist : -dist;
    this.builder.dimension(stepIndex, lx1, anchorY, lx2, anchorY, offset, text);
  }

  placeVertical(
    stepIndex: number,
    y1: number,
    y2: number,
    anchorX: number,
    side: 'left' | 'right',
    text: string
  ): void {
    const dist = this.allocateTier(side, y1, y2);
    const ly1 = Math.min(y1, y2);
    const ly2 = Math.max(y1, y2);
    // For ly1 -> ly2 (dx = 0, dy > 0): normal is (-1, 0) (leftward).
    const offset = side === 'left' ? dist : -dist;
    this.builder.dimension(stepIndex, anchorX, ly1, anchorX, ly2, offset, text);
  }

  placeAligned(
    stepIndex: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    offsetMm: number,
    text: string
  ): void {
    this.builder.dimension(stepIndex, x1, y1, x2, y2, offsetMm, text);
  }

  placeDiameter(
    stepIndex: number,
    cx: number,
    cy: number,
    r: number,
    side: 'left' | 'right' | 'top' | 'bottom',
    text: string
  ): void {
    if (side === 'top' || side === 'bottom') {
      const anchorY = side === 'top' ? cy + r : cy - r;
      this.placeHorizontal(stepIndex, cx - r, cx + r, anchorY, side, text);
    } else {
      const anchorX = side === 'left' ? cx - r : cx + r;
      this.placeVertical(stepIndex, cy - r, cy + r, anchorX, side, text);
    }
  }
}
