import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { FileCode2, FileText, Maximize2, X } from 'lucide-react';
import {
  computeSurfaceDevelopment,
  type SurfaceDevelopment2D,
} from '../geometry/surfaceDevelopment';
import { useSceneStore } from '../store/useSceneStore';

function buildDevelopmentSVGString(
  dev: SurfaceDevelopment2D,
  showFoldLines: boolean
): string {
  const pad = 18;
  const minX = (Number.isFinite(dev.bounds.minX) ? dev.bounds.minX : -50) - pad;
  const maxX = (Number.isFinite(dev.bounds.maxX) ? dev.bounds.maxX : 50) + pad;
  const minY = (Number.isFinite(dev.bounds.minY) ? dev.bounds.minY : -50) - pad;
  const maxY = (Number.isFinite(dev.bounds.maxY) ? dev.bounds.maxY : 50) + pad;
  const w = Math.max(20, maxX - minX);
  const h = Math.max(20, maxY - minY);

  // Flip Y so +Y goes up in SVG
  const sy = (y: number) => maxY + minY - y;

  const perimLines = dev.outerPerimeter
    .map(
      (s) =>
        `<line x1="${s.x1.toFixed(2)}" y1="${sy(s.y1).toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${sy(s.y2).toFixed(2)}" stroke="#0f172a" stroke-width="0.7" stroke-linecap="round" />`
    )
    .join('\n');

  const foldEls = showFoldLines
    ? dev.foldLines
        .map(
          (s) =>
            `<line x1="${s.x1.toFixed(2)}" y1="${sy(s.y1).toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${sy(s.y2).toFixed(2)}" stroke="#64748b" stroke-width="0.4" stroke-dasharray="2.5 1.5" />`
        )
        .join('\n')
    : '';

  const cutEls = dev.cutCurve
    .map(
      (s) =>
        `<line x1="${s.x1.toFixed(2)}" y1="${sy(s.y1).toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${sy(s.y2).toFixed(2)}" stroke="#dc2626" stroke-width="0.9" stroke-linecap="round" />`
    )
    .join('\n');

  const labelEls = dev.labels
    .map(
      (l) =>
        `<text x="${l.x.toFixed(2)}" y="${sy(l.y).toFixed(2)}" font-family="sans-serif" font-size="3.6" font-weight="600" fill="#0f172a" text-anchor="middle" dominant-baseline="middle">${l.text}</text>`
    )
    .join('\n');

  const annEls = dev.annotations
    .map(
      (a) =>
        `<text x="${a.x.toFixed(2)}" y="${sy(a.y).toFixed(2)}" font-family="sans-serif" font-size="3.4" fill="#475569" text-anchor="middle">${a.text}</text>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm">
  <rect x="${minX.toFixed(2)}" y="${minY.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#ffffff" />
  ${foldEls}
  ${perimLines}
  ${cutEls}
  ${labelEls}
  ${annEls}
</svg>`;
}

function downloadDevelopmentPDF(
  dev: SurfaceDevelopment2D,
  showFoldLines: boolean
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const margin = 16;

  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`Development of Surfaces — ${dev.solidLabel}`, margin, 14);

  const minX = Number.isFinite(dev.bounds.minX) ? dev.bounds.minX : -50;
  const maxX = Number.isFinite(dev.bounds.maxX) ? dev.bounds.maxX : 50;
  const minY = Number.isFinite(dev.bounds.minY) ? dev.bounds.minY : -50;
  const maxY = Number.isFinite(dev.bounds.maxY) ? dev.bounds.maxY : 50;

  const spanX = Math.max(20, maxX - minX);
  const spanY = Math.max(20, maxY - minY);
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2 - 16;
  const scale = Math.min(availW / spanX, availH / spanY, 1.5);

  const offsetX = pageW * 0.5 - ((minX + maxX) * 0.5) * scale;
  const offsetY = pageH * 0.5 + 4 + ((minY + maxY) * 0.5) * scale;

  const px = (x: number) => offsetX + x * scale;
  const py = (y: number) => offsetY - y * scale;

  if (showFoldLines) {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([2, 1.5], 0);
    for (const s of dev.foldLines) {
      doc.line(px(s.x1), py(s.y1), px(s.x2), py(s.y2));
    }
    doc.setLineDashPattern([], 0);
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  for (const s of dev.outerPerimeter) {
    doc.line(px(s.x1), py(s.y1), px(s.x2), py(s.y2));
  }

  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(0.7);
  for (const s of dev.cutCurve) {
    doc.line(px(s.x1), py(s.y1), px(s.x2), py(s.y2));
  }

  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  for (const l of dev.labels) {
    doc.text(l.text, px(l.x), py(l.y), { align: 'center' });
  }

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  for (const a of dev.annotations) {
    doc.text(a.text, px(a.x), py(a.y), { align: 'center' });
  }

  doc.save(`development_${dev.solidLabel.toLowerCase().replace(/\s+/g, '_')}.pdf`);
}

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
          className="relative flex-1 bg-[#fafbfd] overflow-hidden cursor-grab active:cursor-grabbing"
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
            setZoom((z) => Math.min(6, Math.max(0.3, z * factor)));
          }}
          onPointerDown={(e) => setDragging({ x: e.clientX, y: e.clientY })}
          onPointerMove={(e) => {
            if (!dragging) return;
            const dx = ((e.clientX - dragging.x) * vbW) / 800;
            const dy = ((e.clientY - dragging.y) * vbH) / 500;
            setPan((p) => ({ x: p.x + dx, y: p.y - dy }));
            setDragging({ x: e.clientX, y: e.clientY });
          }}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
        >
          {dev ? (
            <svg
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
