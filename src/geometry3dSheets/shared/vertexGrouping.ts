export interface ProjectedVertexInput {
  id: string;
  rawLabel: string;
  x2d: number;
  y2d: number;
  /** Smaller value = closer to the observer */
  depthToViewer: number;
}

export interface GroupedVertexLabel {
  id: string;
  x: number;
  y: number;
  label: string;
  dx: number;
  dy: number;
}

interface LabelBox {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

/**
 * Clusters coincident projected vertices (distance <= 1.8 mm), sorts by
 * depthToViewer (nearest first -> bare, occluded -> inside parentheses),
 * and runs outward + 2-pass AABB repulsion so no two labels collide.
 */
export function groupAndPlaceVertexLabels(
  vertices: ProjectedVertexInput[],
  opts?: {
    clusterRadiusMm?: number;
    outwardOffsetMm?: number;
  }
): GroupedVertexLabel[] {
  if (vertices.length === 0) return [];
  const clusterR = opts?.clusterRadiusMm ?? 1.8;
  const clusterR2 = clusterR * clusterR;
  const outward = opts?.outwardOffsetMm ?? 4.2;

  // Compute view centroid from vertex bounding box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (v.x2d < minX) minX = v.x2d;
    if (v.x2d > maxX) maxX = v.x2d;
    if (v.y2d < minY) minY = v.y2d;
    if (v.y2d > maxY) maxY = v.y2d;
  }
  const centroidX = (minX + maxX) * 0.5;
  const centroidY = (minY + maxY) * 0.5;

  // 1. Spatial clustering
  const clusters: ProjectedVertexInput[][] = [];
  for (const v of vertices) {
    let matched: ProjectedVertexInput[] | null = null;
    for (const c of clusters) {
      const ref = c[0];
      const dx = v.x2d - ref.x2d;
      const dy = v.y2d - ref.y2d;
      if (dx * dx + dy * dy <= clusterR2) {
        matched = c;
        break;
      }
    }
    if (matched) {
      matched.push(v);
    } else {
      clusters.push([v]);
    }
  }

  // 2. Depth ordering & textbook notation formatting: b'(a') or b'(a', c')
  const items: Array<{
    id: string;
    vx: number;
    vy: number;
    label: string;
    dx: number;
    dy: number;
  }> = [];

  for (const c of clusters) {
    c.sort((a, b) => a.depthToViewer - b.depthToViewer);
    const front = c[0];
    const hidden = c.slice(1).map((h) => h.rawLabel).filter(Boolean);
    const formatted =
      hidden.length === 0
        ? front.rawLabel
        : `${front.rawLabel}(${hidden.join(', ')})`;

    const ux = front.x2d - centroidX;
    const uy = front.y2d - centroidY;
    const len = Math.hypot(ux, uy);
    const dirX = len > 1e-4 ? ux / len : 0.707;
    const dirY = len > 1e-4 ? uy / len : 0.707;

    items.push({
      id: front.id,
      vx: front.x2d,
      vy: front.y2d,
      label: formatted,
      dx: dirX * outward,
      dy: dirY * outward,
    });
  }

  // 3. Two-pass 2D AABB repulsion pass on label offsets
  const boxes: LabelBox[] = items.map((it) => ({
    cx: it.vx + it.dx,
    cy: it.vy + it.dy,
    halfW: Math.max(3.5, it.label.length * 1.15),
    halfH: 2.6,
  }));

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = a.halfW + b.halfW - Math.abs(a.cx - b.cx);
        const overlapY = a.halfH + b.halfH - Math.abs(a.cy - b.cy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapY <= overlapX) {
            const sign = b.cy >= a.cy ? 1 : -1;
            const shift = (overlapY + 0.6) * 0.5;
            a.cy -= sign * shift;
            b.cy += sign * shift;
          } else {
            const sign = b.cx >= a.cx ? 1 : -1;
            const shift = (overlapX + 0.6) * 0.5;
            a.cx -= sign * shift;
            b.cx += sign * shift;
          }
        }
      }
    }
  }

  return items.map((it, idx) => ({
    id: it.id,
    x: it.vx,
    y: it.vy,
    label: it.label,
    dx: boxes[idx].cx - it.vx,
    dy: boxes[idx].cy - it.vy,
  }));
}
