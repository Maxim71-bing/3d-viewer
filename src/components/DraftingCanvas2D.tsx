import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { computeHatchSegments } from '../geometry2d/hatchClip';
import { useSceneStore } from '../store/useSceneStore';
import type {
  CadLayer2D,
  DraftingPrimitive2D,
  SolvedConstruction2D,
} from '../types/construction2d';

const LAYER_STYLES: Record<
  CadLayer2D,
  { stroke: string; width: number; dasharray?: string }
> = {
  xy_line: { stroke: '#0f172a', width: 0.75 },
  final_outline: { stroke: '#111827', width: 0.7 },
  hidden_outline: { stroke: '#334155', width: 0.45, dasharray: '3 2' },
  section_trace: { stroke: '#dc2626', width: 0.65, dasharray: '6 1.5 1 1.5 1 1.5' },
  hatch: { stroke: '#dc2626', width: 0.28 },
  true_length: { stroke: '#0284c7', width: 0.5 },
  locus: { stroke: '#6366f1', width: 0.3, dasharray: '4 1.5 1 1.5' },
  projector: { stroke: '#94a3b8', width: 0.25, dasharray: '1.6 1.6' },
  compass_arc: { stroke: '#0ea5e9', width: 0.3, dasharray: '2.4 1.6' },
  construction: { stroke: '#94a3b8', width: 0.25 },
  tangent_normal: { stroke: '#dc2626', width: 0.55 },
  dimension: { stroke: '#475569', width: 0.25 },
};

function catmullRomToSvgPath(pts: Array<[number, number]>, closed?: boolean): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0][0].toFixed(2)} ${(-pts[0][1]).toFixed(2)}`;
  if (pts.length === 2) {
    return `M ${pts[0][0].toFixed(2)} ${(-pts[0][1]).toFixed(2)} L ${pts[1][0].toFixed(2)} ${(-pts[1][1]).toFixed(2)}`;
  }

  const mapped = pts.map(([x, y]) => [x, -y] as [number, number]);
  const n = mapped.length;
  let d = `M ${mapped[0][0].toFixed(2)} ${mapped[0][1].toFixed(2)}`;
  const segCount = closed ? n : n - 1;

  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? mapped[(i - 1 + n) % n] : mapped[Math.max(0, i - 1)];
    const p1 = mapped[i];
    const p2 = closed ? mapped[(i + 1) % n] : mapped[i + 1];
    const p3 = closed ? mapped[(i + 2) % n] : mapped[Math.min(n - 1, i + 2)];

    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }

  if (closed) d += ' Z';
  return d;
}

function buildArcPath(
  cx: number,
  cy: number,
  r: number,
  startRad: number,
  endRad: number,
  ccw = true
): string {
  const x1 = cx + r * Math.cos(startRad);
  const y1 = -(cy + r * Math.sin(startRad));
  const x2 = cx + r * Math.cos(endRad);
  const y2 = -(cy + r * Math.sin(endRad));

  let sweep = endRad - startRad;
  if (ccw && sweep < 0) sweep += Math.PI * 2;
  if (!ccw && sweep > 0) sweep -= Math.PI * 2;

  const absSweep = Math.abs(sweep);
  if (absSweep >= Math.PI * 2 - 1e-4) {
    // Full circle fallback via two 180° arcs
    const xm = cx + r * Math.cos(startRad + Math.PI);
    const ym = -(cy + r * Math.sin(startRad + Math.PI));
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 ${ccw ? 0 : 1} ${xm.toFixed(2)} ${ym.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 ${ccw ? 0 : 1} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  const largeArc = absSweep > Math.PI ? 1 : 0;
  // Since SVG +Y is downward, math CCW corresponds to SVG sweepFlag = 0
  const svgSweep = ccw ? 0 : 1;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${svgSweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function DraftingCanvas2D({
  solvedOverride,
  compactHud = false,
}: {
  solvedOverride?: SolvedConstruction2D;
  compactHud?: boolean;
} = {}) {
  const storeConstruction2D = useSceneStore((s) => s.construction2D);
  const construction2DSpec = useSceneStore((s) => s.construction2DSpec);
  const stepsPanel = useSceneStore((s) => s.stepsPanel);
  const updateStepsPanel = useSceneStore((s) => s.updateStepsPanel);
  const construction2D = solvedOverride ?? storeConstruction2D;

  const topicKey = solvedOverride
    ? `override:${solvedOverride.title}`
    : construction2DSpec.topic === 'conic_curve'
      ? `conic:${construction2DSpec.kind}`
      : construction2DSpec.topic === 'rolling_curve'
        ? `rolling:${construction2DSpec.kind}`
        : construction2DSpec.topic === 'involute'
          ? `involute:${construction2DSpec.baseKind}`
          : 'straight_line';

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);

  const baseViewBox = useMemo(() => {
    if (!construction2D) {
      return { x: -100, y: -100, w: 200, h: 200 };
    }
    const { minX, maxX, minY, maxY } = construction2D.bounds;
    const margin = 24;
    const w = Math.max(60, maxX - minX + margin * 2);
    const h = Math.max(60, maxY - minY + margin * 2);
    // In SVG coords, Y is flipped: math maxY -> svg -maxY
    return {
      x: minX - margin,
      y: -maxY - margin,
      w,
      h,
    };
  }, [construction2D]);

  const labelScale = Math.max(
    0.85,
    Math.min(1.6, Math.max(baseViewBox.w, baseViewBox.h) / 180)
  );

  const viewBoxStr = useMemo(() => {
    const w = baseViewBox.w / zoom;
    const h = baseViewBox.h / zoom;
    const cx = baseViewBox.x + baseViewBox.w / 2 - pan.x;
    const cy = baseViewBox.y + baseViewBox.h / 2 - pan.y;
    return `${(cx - w / 2).toFixed(2)} ${(cy - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
  }, [baseViewBox, zoom, pan]);

  // Auto-reset pan/zoom only when switching topics/sub-kinds
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [topicKey]);

  // Non-passive wheel listener so preventDefault works without browser warnings
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((z) => Math.max(0.25, Math.min(8, z * factor)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [construction2D]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      pinchRef.current = null;
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
    } else if (pointersRef.current.size === 2) {
      dragRef.current.active = false;
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchRef.current = {
        startDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        startZoom: zoom,
        startMidX: (p1.x + p2.x) * 0.5,
        startMidY: (p1.y + p2.y) * 0.5,
        startPanX: pan.x,
        startPanY: pan.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointersRef.current.has(e.pointerId) || !svgRef.current) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const rect = svgRef.current.getBoundingClientRect();
    const mmPerPx = Math.max(
      (baseViewBox.w / zoom) / Math.max(1, rect.width),
      (baseViewBox.h / zoom) / Math.max(1, rect.height)
    );

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const nextZoom = Math.max(
        0.25,
        Math.min(8, pinchRef.current.startZoom * (dist / pinchRef.current.startDist))
      );
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5;
      const dxMm = (midX - pinchRef.current.startMidX) * mmPerPx;
      const dyMm = (midY - pinchRef.current.startMidY) * mmPerPx;
      setZoom(nextZoom);
      setPan({
        x: pinchRef.current.startPanX + dxMm,
        y: pinchRef.current.startPanY + dyMm,
      });
    } else if (pointersRef.current.size === 1 && dragRef.current.active) {
      const dx = (e.clientX - dragRef.current.startX) * mmPerPx;
      const dy = (e.clientY - dragRef.current.startY) * mmPerPx;
      setPan({
        x: dragRef.current.origPanX + dx,
        y: dragRef.current.origPanY + dy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 0) dragRef.current.active = false;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const totalSteps = construction2D?.steps.length ?? 0;
  const activeStep =
    totalSteps === 0
      ? 0
      : Math.max(1, Math.min(totalSteps, stepsPanel.activeStepIndex || 1));

  if (!construction2D) {
    return (
      <div className="flex-1 h-full flex items-center justify-center bg-slate-50 text-slate-500 text-sm px-4 text-center">
        Select a 2D Construction topic or load a JSON file to begin drafting.
      </div>
    );
  }

  return (
    <div className="flex-1 h-full relative bg-slate-100 overflow-hidden select-none">
      {/* Subtle drafting paper grid background */}
      <svg
        ref={svgRef}
        viewBox={viewBoxStr}
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={resetView}
        className="w-full h-full bg-white cursor-grab active:cursor-grabbing"
      >
        <defs>
          <pattern
            id="cad-grid-minor"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 10 0 L 0 0 0 10"
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="0.35"
            />
          </pattern>
          <pattern
            id="cad-grid-major"
            width="50"
            height="50"
            patternUnits="userSpaceOnUse"
          >
            <rect width="50" height="50" fill="url(#cad-grid-minor)" />
            <path
              d="M 50 0 L 0 0 0 50"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="0.5"
            />
          </pattern>
          <marker
            id="cad-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="context-stroke" />
          </marker>
        </defs>

        {/* Infinite-feel grid backdrop */}
        <rect
          x={baseViewBox.x - 1000}
          y={baseViewBox.y - 1000}
          width={baseViewBox.w + 2000}
          height={baseViewBox.h + 2000}
          fill="url(#cad-grid-major)"
        />

        {/* Render ISO 128 primitives */}
        {construction2D.primitives.map((prim) => {
          if (!stepsPanel.showAllSteps && prim.stepIndex > activeStep) {
            return null;
          }
          const isCurrent =
            !stepsPanel.showAllSteps && prim.stepIndex === activeStep;
          const isPast =
            !stepsPanel.showAllSteps && prim.stepIndex < activeStep;
          const opacity = isPast ? 0.72 : 1;

          return (
            <PrimitiveNode
              key={prim.id}
              prim={prim}
              isCurrent={isCurrent}
              opacity={opacity}
              labelScale={labelScale}
            />
          );
        })}
      </svg>

      {compactHud ? (
        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 z-20">
          <button
            type="button"
            onClick={resetView}
            className="px-2.5 py-1.5 rounded-lg bg-white/92 backdrop-blur border border-slate-200 shadow-sm text-[11px] font-semibold text-slate-700 active:scale-95"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() =>
              updateStepsPanel({
                showAllSteps: !stepsPanel.showAllSteps,
                isPlaying: false,
              })
            }
            className={`px-2.5 py-1.5 rounded-lg border shadow-sm text-[11px] font-semibold active:scale-95 ${
              stepsPanel.showAllSteps
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white/92 backdrop-blur text-indigo-700 border-indigo-200'
            }`}
          >
            {stepsPanel.showAllSteps ? 'All' : 'Step'}
          </button>
        </div>
      ) : (
        <>
          {/* Top-left Sheet Title Pill */}
          <div className="absolute top-3 left-3 pointer-events-none bg-white/90 backdrop-blur border border-slate-200 rounded-lg px-3 py-1.5 shadow-xs">
            <div className="text-[11.5px] font-bold text-slate-900">
              {construction2D.title}
            </div>
            <div className="text-[10px] text-slate-500">
              {construction2D.subtitle} • 1:1 mm
            </div>
          </div>

          {/* Bottom-left Zoom / Fit Controls */}
          <div className="absolute bottom-3 left-3 flex items-center gap-1 bg-white/95 backdrop-blur border border-slate-200 rounded-lg p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z / 1.2))}
              title="Zoom Out"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[10.5px] font-mono-num font-semibold text-slate-700 min-w-[44px] text-center">
              {(zoom * 100).toFixed(0)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(8, z * 1.2))}
              title="Zoom In"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title="Fit Sheet"
              className="px-2 py-1 rounded hover:bg-slate-100 text-[10.5px] font-medium text-slate-700 flex items-center gap-1 border-l border-slate-200 ml-0.5"
            >
              <Maximize2 className="w-3 h-3" /> Fit
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function PrimitiveNode({
  prim,
  isCurrent,
  opacity,
  labelScale,
}: {
  prim: DraftingPrimitive2D;
  isCurrent: boolean;
  opacity: number;
  labelScale: number;
}) {
  const highlightColor = '#4f46e5';

  if (prim.kind === 'line') {
    const st = LAYER_STYLES[prim.layer];
    const stroke = isCurrent ? highlightColor : st.stroke;
    const width = isCurrent ? Math.max(st.width, 0.7) : st.width;
    return (
      <g opacity={opacity}>
        {isCurrent && (
          <line
            x1={prim.x1}
            y1={-prim.y1}
            x2={prim.x2}
            y2={-prim.y2}
            stroke={highlightColor}
            strokeWidth={width + 1.4}
            strokeOpacity={0.22}
            strokeLinecap="round"
          />
        )}
        <line
          x1={prim.x1}
          y1={-prim.y1}
          x2={prim.x2}
          y2={-prim.y2}
          stroke={stroke}
          strokeWidth={width}
          strokeDasharray={st.dasharray}
          strokeLinecap="round"
          markerEnd={prim.arrowEnd ? 'url(#cad-arrow)' : undefined}
        />
      </g>
    );
  }

  if (prim.kind === 'arc') {
    const st = LAYER_STYLES[prim.layer];
    const stroke = isCurrent ? highlightColor : st.stroke;
    const width = isCurrent ? Math.max(st.width, 0.65) : st.width;
    const d = buildArcPath(
      prim.cx,
      prim.cy,
      prim.r,
      prim.startRad,
      prim.endRad,
      prim.ccw ?? true
    );
    return (
      <g opacity={opacity}>
        {isCurrent && (
          <path
            d={d}
            fill="none"
            stroke={highlightColor}
            strokeWidth={width + 1.4}
            strokeOpacity={0.22}
            strokeLinecap="round"
          />
        )}
        <path
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth={width}
          strokeDasharray={st.dasharray}
          strokeLinecap="round"
        />
        {isCurrent && prim.showCenterMark && (
          <g transform={`translate(${prim.cx}, ${-prim.cy})`}>
            <circle
              r={3.2}
              fill="none"
              stroke={highlightColor}
              strokeWidth={0.4}
              strokeOpacity={0.7}
            >
              <animate
                attributeName="r"
                values="2.2;4.5;2.2"
                dur="1.4s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="stroke-opacity"
                values="0.9;0.2;0.9"
                dur="1.4s"
                repeatCount="indefinite"
              />
            </circle>
            <line
              x1={-2.5}
              y1={0}
              x2={2.5}
              y2={0}
              stroke={highlightColor}
              strokeWidth={0.45}
            />
            <line
              x1={0}
              y1={-2.5}
              x2={0}
              y2={2.5}
              stroke={highlightColor}
              strokeWidth={0.45}
            />
          </g>
        )}
      </g>
    );
  }

  if (prim.kind === 'circle') {
    const st = LAYER_STYLES[prim.layer];
    const stroke = isCurrent ? highlightColor : st.stroke;
    const width = isCurrent ? Math.max(st.width, 0.65) : st.width;
    return (
      <g opacity={opacity}>
        {isCurrent && (
          <circle
            cx={prim.cx}
            cy={-prim.cy}
            r={prim.r}
            fill="none"
            stroke={highlightColor}
            strokeWidth={width + 1.4}
            strokeOpacity={0.22}
          />
        )}
        <circle
          cx={prim.cx}
          cy={-prim.cy}
          r={prim.r}
          fill="none"
          stroke={stroke}
          strokeWidth={width}
          strokeDasharray={st.dasharray}
        />
      </g>
    );
  }

  if (prim.kind === 'polyline') {
    const st = LAYER_STYLES[prim.layer];
    const stroke = isCurrent ? highlightColor : st.stroke;
    const width = isCurrent ? Math.max(st.width, 0.75) : st.width;
    const d = prim.smooth
      ? catmullRomToSvgPath(prim.points, prim.closed)
      : prim.points
          .map(
            ([x, y], i) =>
              `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${(-y).toFixed(2)}`
          )
          .join(' ') + (prim.closed ? ' Z' : '');

    return (
      <g opacity={opacity}>
        {isCurrent && (
          <path
            d={d}
            fill="none"
            stroke={highlightColor}
            strokeWidth={width + 1.5}
            strokeOpacity={0.22}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <path
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth={width}
          strokeDasharray={st.dasharray}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (prim.kind === 'point') {
    const color = isCurrent ? highlightColor : '#0f172a';
    const dx = prim.dx ?? 2.2;
    const dy = prim.dy ?? 2.2;
    return (
      <g opacity={opacity}>
        <circle cx={prim.x} cy={-prim.y} r={isCurrent ? 1.15 : 0.85} fill={color} />
        {prim.label && (
          <text
            x={prim.x + dx}
            y={-prim.y - dy}
            fill={color}
            stroke="#ffffff"
            strokeWidth={1.2 * labelScale}
            paintOrder="stroke"
            fontSize={(3.6 * labelScale).toFixed(2)}
            fontFamily="'IBM Plex Mono', monospace"
            fontWeight={isCurrent ? 700 : 600}
          >
            {prim.label}
          </text>
        )}
      </g>
    );
  }

  if (prim.kind === 'angle_arc') {
    const st = LAYER_STYLES[prim.layer];
    const color = isCurrent ? highlightColor : st.stroke;
    const d = buildArcPath(prim.cx, prim.cy, prim.r, prim.startRad, prim.endRad, true);
    let sweep = prim.endRad - prim.startRad;
    if (sweep < 0) sweep += Math.PI * 2;
    const mid = prim.startRad + sweep * 0.5;
    const tx = prim.cx + (prim.r + 3.5) * Math.cos(mid);
    const ty = -(prim.cy + (prim.r + 3.5) * Math.sin(mid));
    return (
      <g opacity={opacity}>
        <path d={d} fill="none" stroke={color} strokeWidth={0.35} />
        <text
          x={tx}
          y={ty}
          fill={color}
          stroke="#ffffff"
          strokeWidth={1.2 * labelScale}
          paintOrder="stroke"
          fontSize={(3.3 * labelScale).toFixed(2)}
          fontFamily="'IBM Plex Mono', monospace"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {prim.label}
        </text>
      </g>
    );
  }

  if (prim.kind === 'dimension') {
    const color = isCurrent ? highlightColor : '#475569';
    const dx = prim.x2 - prim.x1;
    const dy = prim.y2 - prim.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const ox1 = prim.x1 + nx * prim.offset;
    const oy1 = prim.y1 + ny * prim.offset;
    const ox2 = prim.x2 + nx * prim.offset;
    const oy2 = prim.y2 + ny * prim.offset;
    const mx = (ox1 + ox2) / 2 + nx * 2.4;
    const my = (oy1 + oy2) / 2 + ny * 2.4;

    return (
      <g opacity={opacity}>
        <line
          x1={prim.x1}
          y1={-prim.y1}
          x2={ox1}
          y2={-oy1}
          stroke={color}
          strokeWidth={0.22}
        />
        <line
          x1={prim.x2}
          y1={-prim.y2}
          x2={ox2}
          y2={-oy2}
          stroke={color}
          strokeWidth={0.22}
        />
        <line
          x1={ox1}
          y1={-oy1}
          x2={ox2}
          y2={-oy2}
          stroke={color}
          strokeWidth={0.3}
          markerStart="url(#cad-arrow)"
          markerEnd="url(#cad-arrow)"
        />
        <text
          x={mx}
          y={-my}
          fill={color}
          stroke="#ffffff"
          strokeWidth={1.2 * labelScale}
          paintOrder="stroke"
          fontSize={(3.3 * labelScale).toFixed(2)}
          fontFamily="'IBM Plex Mono', monospace"
          fontWeight={600}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {prim.text}
        </text>
      </g>
    );
  }

  if (prim.kind === 'step_badge') {
    const accentMap = {
      emerald: '#059669',
      indigo: '#4f46e5',
      rose: '#e11d48',
    };
    const fill = isCurrent
      ? highlightColor
      : accentMap[prim.accent ?? 'emerald'];
    const r = 3.2 * labelScale;
    return (
      <g opacity={opacity}>
        <circle
          cx={prim.x}
          cy={-prim.y}
          r={r}
          fill={fill}
          stroke="#ffffff"
          strokeWidth={0.55 * labelScale}
        />
        <text
          x={prim.x}
          y={-prim.y}
          fill="#ffffff"
          fontSize={(3.1 * labelScale).toFixed(2)}
          fontFamily="'IBM Plex Sans', sans-serif"
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {prim.label}
        </text>
      </g>
    );
  }

  if (prim.kind === 'hatch_region') {
    return (
      <HatchRegionNode
        prim={prim}
        isCurrent={isCurrent}
        opacity={opacity}
        highlightColor={highlightColor}
      />
    );
  }

  if (prim.kind === 'callout_leader') {
    const accentMap = {
      crimson: '#dc2626',
      emerald: '#059669',
      slate: '#334155',
    };
    const color = isCurrent
      ? highlightColor
      : accentMap[prim.accent ?? 'crimson'];
    const anchor = prim.endX >= prim.elbowX ? 'start' : 'end';
    const textX = prim.endX + (anchor === 'start' ? 1.5 : -1.5);
    return (
      <g opacity={opacity}>
        <polyline
          points={`${prim.targetX},${-prim.targetY} ${prim.elbowX},${-prim.elbowY} ${prim.endX},${-prim.elbowY}`}
          fill="none"
          stroke={color}
          strokeWidth={0.38}
          markerStart="url(#cad-arrow)"
        />
        <text
          x={textX}
          y={-prim.elbowY}
          fill={color}
          stroke="#ffffff"
          strokeWidth={1.2 * labelScale}
          paintOrder="stroke"
          fontSize={(3.4 * labelScale).toFixed(2)}
          fontFamily="'IBM Plex Sans', sans-serif"
          fontWeight={600}
          textAnchor={anchor}
          dominantBaseline="middle"
        >
          {prim.text}
        </text>
      </g>
    );
  }

  if (prim.kind === 'text_label') {
    const color = isCurrent ? highlightColor : prim.color ?? '#0f172a';
    const sz = (prim.size ?? 3.6) * labelScale;
    const rot = prim.angleDeg ? `rotate(${-prim.angleDeg} ${prim.x} ${-prim.y})` : undefined;
    return (
      <g opacity={opacity}>
        <text
          x={prim.x}
          y={-prim.y}
          fill={color}
          stroke="#ffffff"
          strokeWidth={1.2 * labelScale}
          paintOrder="stroke"
          fontSize={sz.toFixed(2)}
          fontFamily="'IBM Plex Mono', monospace"
          fontWeight={prim.weight === 'bold' ? 700 : 600}
          textAnchor={prim.anchor ?? 'middle'}
          dominantBaseline="middle"
          transform={rot}
        >
          {prim.text}
        </text>
      </g>
    );
  }

  return null;
}

function HatchRegionNode({
  prim,
  isCurrent,
  opacity,
  highlightColor,
}: {
  prim: Extract<DraftingPrimitive2D, { kind: 'hatch_region' }>;
  isCurrent: boolean;
  opacity: number;
  highlightColor: string;
}) {
  const segs = useMemo(
    () =>
      computeHatchSegments(
        prim.loops,
        prim.spacingMm ?? 3.2,
        prim.angleDeg ?? 45
      ),
    [prim.loops, prim.spacingMm, prim.angleDeg]
  );
  const stroke = isCurrent ? highlightColor : prim.stroke ?? '#dc2626';
  return (
    <g opacity={opacity}>
      {segs.map((seg, i) => (
        <line
          key={`${prim.id}-h-${i}`}
          x1={seg.x1}
          y1={-seg.y1}
          x2={seg.x2}
          y2={-seg.y2}
          stroke={stroke}
          strokeWidth={0.28}
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}
