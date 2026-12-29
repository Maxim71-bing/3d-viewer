import { useMemo, useState } from 'react';
import { Layers, Scissors } from 'lucide-react';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { computeSectionSlice, resolveSectionPlane } from '../geometry/sectionSlicer';
import { computeAuxiliaryView } from '../projection/auxiliaryProjection';
import { buildSolidWorldMatrix } from '../projection/hlrProjection';
import { useSceneStore } from '../store/useSceneStore';

export function TrueShapePanel() {
  const solids = useSceneStore((s) => s.solids);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const updateSectionPlane = useSceneStore((s) => s.updateSectionPlane);

  const [showFullAuxSolid, setShowFullAuxSolid] = useState(true);

  const trueShapeData = useMemo(() => {
    const sec = resolveSectionPlane(sectionPlane);
    if (!sec.enabled) return null;

    const worldGeoms = [];
    for (const s of solids) {
      if (!s.visible) continue;
      const asset = buildSolidAsset(s);
      const wg = asset.geometry.clone();
      wg.applyMatrix4(buildSolidWorldMatrix(s));
      worldGeoms.push(wg);
      disposeSolidAsset(asset);
    }

    const slice = computeSectionSlice(worldGeoms, sec.origin, sec.normal);
    for (const g of worldGeoms) g.dispose();
    slice.boundaryLinesGeometry.dispose();
    slice.hatchLinesGeometry.dispose();
    slice.capMeshGeometry.dispose();

    const aux = showFullAuxSolid
      ? computeAuxiliaryView(solids, sectionPlane, 420, 230)
      : null;

    return {
      ts: slice.trueShape2D,
      aux,
    };
  }, [solids, sectionPlane, showFullAuxSolid]);

  if (!sectionPlane.enabled || !trueShapeData) {
    return (
      <div className="w-full h-full bg-[#fafbfd] flex flex-col items-center justify-center p-4 text-center">
        <Scissors className="w-6 h-6 text-rose-500 mb-2" />
        <div className="text-xs font-semibold text-slate-800">
          Section Cutting Plane is Off
        </div>
        <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
          Enable the Cutting / Section Plane to view the True Shape of Section,
          auxiliary X₁—Y₁ projection, and true cut area (mm²).
        </p>
        <button
          type="button"
          onClick={() => updateSectionPlane({ enabled: true })}
          className="mt-3 px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shadow-xs transition-colors"
        >
          Enable Section Plane
        </button>
      </div>
    );
  }

  const { ts, aux } = trueShapeData;
  const pad = 16;
  const spanX = Math.max(40, ts.bounds.maxX - ts.bounds.minX);
  const spanY = Math.max(40, ts.bounds.maxY - ts.bounds.minY);
  const viewMinX = ts.bounds.minX - pad;
  const viewMinY = -ts.bounds.maxY - pad;
  const viewW = spanX + pad * 2;
  const viewH = spanY + pad * 2;

  return (
    <div className="w-full h-full bg-[#fafbfd] flex flex-col relative overflow-hidden">
      {/* Top Info & Mode Strip */}
      <div className="px-3 py-1.5 bg-white/90 border-b border-slate-200 flex items-center justify-between gap-2 text-[10.5px] shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-rose-700 uppercase tracking-wider">
            True Shape of Section
          </span>
          <span className="font-mono-num bg-rose-50 border border-rose-200 text-rose-800 px-1.5 py-0.5 rounded">
            Area: {ts.areaMm2.toFixed(1)} mm²
          </span>
          <span className="font-mono-num text-slate-500">
            ∠ {ts.planeAngleDeg}° to{' '}
            {sectionPlane.axis === 'inclined_vp' || sectionPlane.axis === 'vertical_vp'
              ? 'VP'
              : 'HP'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowFullAuxSolid((v) => !v)}
          className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors ${
            showFullAuxSolid
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>{showFullAuxSolid ? 'Full Aux View' : 'Cut Cap Only'}</span>
        </button>
      </div>

      {/* SVG Canvas */}
      <div className="flex-1 min-h-0 relative">
        {showFullAuxSolid && aux ? (
          <svg
            className="w-full h-full"
            viewBox="0 0 420 230"
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Auxiliary Reference Line X1 - Y1 */}
            <line
              x1={18}
              y1={208}
              x2={402}
              y2={208}
              stroke="#0f172a"
              strokeWidth={1.1}
              strokeDasharray="6 3"
            />
            <text x={18} y={203} fontSize={9.5} fontWeight={700} fill="#0f172a">
              X₁
            </text>
            <text x={392} y={203} fontSize={9.5} fontWeight={700} fill="#0f172a">
              Y₁
            </text>

            {aux.hlr.hatchSegments.map((h, i) => (
              <line
                key={`ah-${i}`}
                x1={h.x1}
                y1={h.y1}
                x2={h.x2}
                y2={h.y2}
                stroke="#dc2626"
                strokeWidth={0.85}
              />
            ))}
            {aux.hlr.segments
              .filter((s) => s.hidden)
              .map((s, i) => (
                <line
                  key={`ahs-${i}`}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke="#64748b"
                  strokeWidth={1.0}
                  strokeDasharray="4 3"
                />
              ))}
            {aux.hlr.segments
              .filter((s) => !s.hidden)
              .map((s, i) => (
                <line
                  key={`avs-${i}`}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke="#0f172a"
                  strokeWidth={1.6}
                />
              ))}
          </svg>
        ) : (
          <svg
            className="w-full h-full"
            viewBox={`${viewMinX} ${viewMinY} ${viewW} ${viewH}`}
            preserveAspectRatio="xMidYMid meet"
          >
            {/* X1 - Y1 Reference Line */}
            <line
              x1={viewMinX + 4}
              y1={viewMinY + viewH - 5}
              x2={viewMinX + viewW - 4}
              y2={viewMinY + viewH - 5}
              stroke="#0f172a"
              strokeWidth={0.7}
              strokeDasharray="3 1.5"
            />
            <text
              x={viewMinX + 4}
              y={viewMinY + viewH - 7}
              fontSize={3.6}
              fontWeight={700}
              fill="#0f172a"
            >
              X₁
            </text>
            <text
              x={viewMinX + viewW - 4}
              y={viewMinY + viewH - 7}
              textAnchor="end"
              fontSize={3.6}
              fontWeight={700}
              fill="#0f172a"
            >
              Y₁
            </text>
            {ts.loops.map((loop, idx) => (
              <polygon
                key={`loop-${idx}`}
                points={loop.map(([x, y]) => `${x},${-y}`).join(' ')}
                fill="#fef2f2"
                fillOpacity={0.65}
                stroke="#991b1b"
                strokeWidth={0.8}
              />
            ))}
            {ts.hatchSegments.map((h, i) => (
              <line
                key={`tsh-${i}`}
                x1={h.x1}
                y1={-h.y1}
                x2={h.x2}
                y2={-h.y2}
                stroke="#dc2626"
                strokeWidth={0.4}
              />
            ))}
            {ts.cutVertices.map((v) => (
              <g key={v.id}>
                <circle cx={v.x} cy={-v.y} r={0.9} fill="#0284c7" />
                <text
                  x={v.x + 1.8}
                  y={-v.y - 1.5}
                  fontSize={3.6}
                  fontWeight={600}
                  fill="#0f172a"
                >
                  {v.label}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
