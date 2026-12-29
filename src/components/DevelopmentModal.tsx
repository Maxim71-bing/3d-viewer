import { useEffect, useMemo, useRef, useState } from 'react';
import { FileCode2, FileText, Maximize2, X } from 'lucide-react';
import { computeSurfaceDevelopment } from '../geometry/surfaceDevelopment';
import {
  buildDevelopmentSVGString,
  downloadDevelopmentPDF,
} from '../projection/exportDrafting';
import { useSceneStore } from '../store/useSceneStore';

export function DevelopmentModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const solids = useSceneStore((s) => s.solids);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);

  const visibleSolids = useMemo(() => solids.filter((s) => s.visible), [solids]);
  const [targetSolidId, setTargetSolidId] = useState<string | null>(null);
  const [includeCaps, setIncludeCaps] = useState(false);
  const [showFoldLines, setShowFoldLines] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const sheetContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const el = sheetContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((z) => Math.min(6, Math.max(0.3, z * factor)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen]);

  const activeSolid = useMemo(() => {
    const id = targetSolidId ?? selectedSolidId;
    return (
      visibleSolids.find((s) => s.id === id) ?? visibleSolids[0] ?? solids[0] ?? null
    );
  }, [visibleSolids, solids, targetSolidId, selectedSolidId]);

  const dev = useMemo(() => {
    if (!isOpen || !activeSolid) return null;
    return computeSurfaceDevelopment(activeSolid, sectionPlane, { includeCaps });
  }, [isOpen, activeSolid, sectionPlane, includeCaps]);

  if (!isOpen) return null;

  const pad = 22;
  const minX = (dev && Number.isFinite(dev.bounds.minX) ? dev.bounds.minX : -60) - pad;
  const maxX = (dev && Number.isFinite(dev.bounds.maxX) ? dev.bounds.maxX : 60) + pad;
  const minY = (dev && Number.isFinite(dev.bounds.minY) ? dev.bounds.minY : -60) - pad;
  const maxY = (dev && Number.isFinite(dev.bounds.maxY) ? dev.bounds.maxY : 60) + pad;
  const rawW = Math.max(40, maxX - minX);
  const rawH = Math.max(40, maxY - minY);
  const cx = (minX + maxX) * 0.5 - pan.x;
  const cy = (minY + maxY) * 0.5 + pan.y;
  const vbW = rawW / zoom;
  const vbH = rawH / zoom;
  const sy = (y: number) => maxY + minY - y;

  const handleDownloadSVG = () => {
    if (!dev) return;
    const svg = buildDevelopmentSVGString(dev, showFoldLines);
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `development_${dev.solidLabel.toLowerCase().replace(/\s+/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-6"
      onClick={onClose}
    >
      <div
        className="flex flex-col w-full max-w-5xl h-[82vh] rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
            <h2 className="text-[13px] font-bold text-slate-900 tracking-tight">
              Development of Surfaces (2D Unfolding)
            </h2>
            {dev?.isApproximate && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                Approximate Development (Non-Developable)
              </span>
            )}
            {sectionPlane.enabled && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                Truncated by Section Plane
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {visibleSolids.length > 1 && (
              <select
                value={activeSolid?.id ?? ''}
                onChange={(e) => setTargetSolidId(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
              >
                {visibleSolids.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}

            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer px-2 py-1 rounded border border-slate-200 bg-white">
              <input
                type="checkbox"
                checked={includeCaps}
                onChange={(e) => setIncludeCaps(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Include Caps
            </label>

            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer px-2 py-1 rounded border border-slate-200 bg-white">
              <input
                type="checkbox"
                checked={showFoldLines}
                onChange={(e) => setShowFoldLines(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Fold Lines
            </label>

            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              <Maximize2 className="w-3 h-3" />
              Fit
            </button>

            <button
              type="button"
              onClick={handleDownloadSVG}
              disabled={!dev}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              SVG
            </button>

            <button
              type="button"
              onClick={() => dev && downloadDevelopmentPDF(dev, showFoldLines)}
              disabled={!dev}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-white"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2D CAD Sheet */}
        <div
          ref={sheetContainerRef}
          className="relative flex-1 bg-[#fafbfd] overflow-hidden cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging({ x: e.clientX, y: e.clientY });
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            const rect = svgRef.current?.getBoundingClientRect();
            const wPx = rect && rect.width > 0 ? rect.width : 800;
            const hPx = rect && rect.height > 0 ? rect.height : 500;
            const scale = Math.max(vbW / wPx, vbH / hPx);
            const dx = (e.clientX - dragging.x) * scale;
            const dy = (e.clientY - dragging.y) * scale;
            setPan((p) => ({ x: p.x + dx, y: p.y - dy }));
            setDragging({ x: e.clientX, y: e.clientY });
          }}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
        >
          {dev ? (
            <svg
              ref={svgRef}
              viewBox={`${cx - vbW * 0.5} ${cy - vbH * 0.5} ${vbW} ${vbH}`}
              className="w-full h-full select-none"
            >
              {showFoldLines &&
                dev.foldLines.map((s, idx) => (
                  <line
                    key={`fold-${idx}`}
                    x1={s.x1}
                    y1={sy(s.y1)}
                    x2={s.x2}
                    y2={sy(s.y2)}
                    stroke="#64748b"
                    strokeWidth={0.45 / zoom}
                    strokeDasharray={`${2.8 / zoom} ${1.8 / zoom}`}
                  />
                ))}

              {dev.outerPerimeter.map((s, idx) => (
                <line
                  key={`perim-${idx}`}
                  x1={s.x1}
                  y1={sy(s.y1)}
                  x2={s.x2}
                  y2={sy(s.y2)}
                  stroke="#0f172a"
                  strokeWidth={0.85 / zoom}
                  strokeLinecap="round"
                />
              ))}

              {dev.cutCurve.map((s, idx) => (
                <line
                  key={`cut-${idx}`}
                  x1={s.x1}
                  y1={sy(s.y1)}
                  x2={s.x2}
                  y2={sy(s.y2)}
                  stroke="#dc2626"
                  strokeWidth={1.15 / zoom}
                  strokeLinecap="round"
                />
              ))}

              {dev.labels.map((l, idx) => (
                <text
                  key={`lbl-${idx}`}
                  x={l.x}
                  y={sy(l.y)}
                  fontSize={3.8 / zoom}
                  fontWeight={600}
                  fill="#0f172a"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {l.text}
                </text>
              ))}

              {dev.annotations.map((a, idx) => (
                <text
                  key={`ann-${idx}`}
                  x={a.x}
                  y={sy(a.y)}
                  fontSize={3.5 / zoom}
                  fill="#475569"
                  textAnchor="middle"
                >
                  {a.text}
                </text>
              ))}
            </svg>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              No solid available to unfold.
            </div>
          )}

          <div className="pointer-events-none absolute bottom-3 left-4 rounded-md bg-white/90 border border-slate-200 px-2.5 py-1 text-[10.5px] text-slate-600 shadow-xs">
            Drag to pan • Scroll to zoom ({Math.round(zoom * 100)}%) • Solid black = perimeter, Dashed = fold lines, Red = section cut curve
          </div>
        </div>
      </div>
    </div>
  );
}
