import type {
  CadLayer2D,
  ConstructionStep,
  DraftingPrimitive2D,
  SolvedConstruction2D,
  VerificationResult,
} from '../types/construction2d';

export class PrimitivesBuilder2D {
  private primitives: DraftingPrimitive2D[] = [];
  private steps: ConstructionStep[] = [];
  private results: VerificationResult[] = [];
  private warnings: string[] = [];
  private idCounter = 0;
  private bounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private expandBounds(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.bounds.minX) this.bounds.minX = x;
    if (x > this.bounds.maxX) this.bounds.maxX = x;
    if (y < this.bounds.minY) this.bounds.minY = y;
    if (y > this.bounds.maxY) this.bounds.maxY = y;
  }

  line(
    stepIndex: number,
    layer: CadLayer2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    arrowEnd?: boolean
  ): this {
    this.primitives.push({
      kind: 'line',
      id: this.nextId('ln'),
      stepIndex,
      layer,
      x1,
      y1,
      x2,
      y2,
      arrowEnd,
    });
    this.expandBounds(x1, y1);
    this.expandBounds(x2, y2);
    return this;
  }

  arc(
    stepIndex: number,
    layer: CadLayer2D,
    cx: number,
    cy: number,
    r: number,
    startRad: number,
    endRad: number,
    opts?: { ccw?: boolean; showCenterMark?: boolean }
  ): this {
    this.primitives.push({
      kind: 'arc',
      id: this.nextId('arc'),
      stepIndex,
      layer,
      cx,
      cy,
      r,
      startRad,
      endRad,
      ccw: opts?.ccw,
      showCenterMark: opts?.showCenterMark,
    });
    // Sample arc points for accurate bounds
    const steps = 16;
    const ccw = opts?.ccw ?? true;
    let sweep = endRad - startRad;
    if (ccw && sweep < 0) sweep += Math.PI * 2;
    if (!ccw && sweep > 0) sweep -= Math.PI * 2;
    for (let i = 0; i <= steps; i++) {
      const a = startRad + (sweep * i) / steps;
      this.expandBounds(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    this.expandBounds(cx, cy);
    return this;
  }

  circle(
    stepIndex: number,
    layer: CadLayer2D,
    cx: number,
    cy: number,
    r: number
  ): this {
    this.primitives.push({
      kind: 'circle',
      id: this.nextId('cir'),
      stepIndex,
      layer,
      cx,
      cy,
      r,
    });
    this.expandBounds(cx - r, cy - r);
    this.expandBounds(cx + r, cy + r);
    return this;
  }

  polyline(
    stepIndex: number,
    layer: CadLayer2D,
    points: Array<[number, number]>,
    opts?: { closed?: boolean; smooth?: boolean }
  ): this {
    if (points.length === 0) return this;
    this.primitives.push({
      kind: 'polyline',
      id: this.nextId('pl'),
      stepIndex,
      layer,
      points,
      closed: opts?.closed,
      smooth: opts?.smooth,
    });
    for (const [x, y] of points) {
      this.expandBounds(x, y);
    }
    return this;
  }

  point(
    stepIndex: number,
    layer: CadLayer2D,
    x: number,
    y: number,
    label: string,
    dx = 2.5,
    dy = 2.5
  ): this {
    this.primitives.push({
      kind: 'point',
      id: this.nextId('pt'),
      stepIndex,
      layer,
      x,
      y,
      label,
      dx,
      dy,
    });
    this.expandBounds(x, y);
    return this;
  }

  angleArc(
    stepIndex: number,
    layer: CadLayer2D,
    cx: number,
    cy: number,
    r: number,
    startRad: number,
    endRad: number,
    label: string
  ): this {
    this.primitives.push({
      kind: 'angle_arc',
      id: this.nextId('ang'),
      stepIndex,
      layer,
      cx,
      cy,
      r,
      startRad,
      endRad,
      label,
    });
    this.expandBounds(cx - r, cy - r);
    this.expandBounds(cx + r, cy + r);
    return this;
  }

  hiddenLine(
    stepIndex: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): this {
    return this.line(stepIndex, 'hidden_outline', x1, y1, x2, y2);
  }

  dimension(
    stepIndex: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    offset: number,
    text: string
  ): this {
    this.primitives.push({
      kind: 'dimension',
      id: this.nextId('dim'),
      stepIndex,
      x1,
      y1,
      x2,
      y2,
      offset,
      text,
    });
    this.expandBounds(x1, y1);
    this.expandBounds(x2, y2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    this.expandBounds(x1 + nx * offset, y1 + ny * offset);
    this.expandBounds(x2 + nx * offset, y2 + ny * offset);
    return this;
  }

  dimHorizontal(
    stepIndex: number,
    x1: number,
    x2: number,
    y: number,
    offset: number,
    text: string
  ): this {
    return this.dimension(stepIndex, x1, y, x2, y, offset, text);
  }

  dimVertical(
    stepIndex: number,
    x: number,
    y1: number,
    y2: number,
    offset: number,
    text: string
  ): this {
    return this.dimension(stepIndex, x, y1, x, y2, offset, text);
  }

  dimAligned(
    stepIndex: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    offset: number,
    text: string
  ): this {
    return this.dimension(stepIndex, x1, y1, x2, y2, offset, text);
  }

  stepBadge(
    stepIndex: number,
    x: number,
    y: number,
    label: string,
    accent?: 'emerald' | 'indigo' | 'rose'
  ): this {
    this.primitives.push({
      kind: 'step_badge',
      id: this.nextId('badge'),
      stepIndex,
      x,
      y,
      label,
      accent,
    });
    this.expandBounds(x - 4, y - 4);
    this.expandBounds(x + 4, y + 4);
    return this;
  }

  hatchRegion(
    stepIndex: number,
    loops: Array<Array<[number, number]>>,
    opts?: { spacingMm?: number; angleDeg?: number; stroke?: string }
  ): this {
    if (loops.length === 0) return this;
    this.primitives.push({
      kind: 'hatch_region',
      id: this.nextId('hatch'),
      stepIndex,
      loops,
      spacingMm: opts?.spacingMm,
      angleDeg: opts?.angleDeg,
      stroke: opts?.stroke,
    });
    for (const loop of loops) {
      for (const [x, y] of loop) {
        this.expandBounds(x, y);
      }
    }
    return this;
  }

  calloutLeader(
    stepIndex: number,
    targetX: number,
    targetY: number,
    elbowX: number,
    elbowY: number,
    endX: number,
    text: string,
    accent?: 'crimson' | 'emerald' | 'slate'
  ): this {
    this.primitives.push({
      kind: 'callout_leader',
      id: this.nextId('call'),
      stepIndex,
      targetX,
      targetY,
      elbowX,
      elbowY,
      endX,
      text,
      accent,
    });
    this.expandBounds(targetX, targetY);
    this.expandBounds(elbowX, elbowY);
    this.expandBounds(endX, elbowY);
    return this;
  }

  textLabel(
    stepIndex: number,
    x: number,
    y: number,
    text: string,
    opts?: {
      anchor?: 'start' | 'middle' | 'end';
      size?: number;
      weight?: 'normal' | 'bold';
      color?: string;
      angleDeg?: number;
    }
  ): this {
    this.primitives.push({
      kind: 'text_label',
      id: this.nextId('lbl'),
      stepIndex,
      x,
      y,
      text,
      anchor: opts?.anchor,
      size: opts?.size,
      weight: opts?.weight,
      color: opts?.color,
      angleDeg: opts?.angleDeg,
    });
    this.expandBounds(x, y);
    return this;
  }

  addStep(step: Omit<ConstructionStep, 'index' | 'id'> & { id?: string }): number {
    const index = this.steps.length + 1;
    this.steps.push({
      index,
      id: step.id ?? `step-${index}`,
      phase: step.phase,
      title: step.title,
      instruction: step.instruction,
      formulaNote: step.formulaNote,
      compassHint: step.compassHint,
    });
    return index;
  }

  addResult(label: string, value: string, passed?: boolean): this {
    this.results.push({ label, value, passed });
    return this;
  }

  addWarning(msg: string): this {
    this.warnings.push(msg);
    return this;
  }

  build(title: string, subtitle: string): SolvedConstruction2D {
    const safeBounds =
      this.bounds.minX === Infinity
        ? { minX: -50, maxX: 50, minY: -50, maxY: 50 }
        : this.bounds;

    return {
      title,
      subtitle,
      primitives: this.primitives,
      steps: this.steps,
      results: this.results,
      bounds: safeBounds,
      warnings: this.warnings.length > 0 ? this.warnings : undefined,
    };
  }
}
