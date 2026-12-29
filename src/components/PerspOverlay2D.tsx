import type { PerspectiveHLRResult } from '../projection/hlrProjection';
import type { DraftingSettings } from '../types/scene';

interface PerspOverlay2DProps {
  width: number;
  height: number;
  drafting: DraftingSettings;
  hlrResult: PerspectiveHLRResult | null;
  showVectorsOverride?: boolean;
  showLabelsOverride?: boolean;
  showHiddenOverride?: boolean;
}

export function PerspOverlay2D({
  width,
  height,
  drafting,
  hlrResult,
  showVectorsOverride,
  showLabelsOverride,
  showHiddenOverride,
}: PerspOverlay2DProps) {
  if (!hlrResult || width < 10 || height < 10) return null;

  const showVectors = showVectorsOverride ?? drafting.useExactVectorHLR;
  const showLabels =
    showLabelsOverride ??
    (drafting.showLabels && drafting.perspViewMode === 'drafting_2d');

  if (!showVectors && !showLabels) return null;

  const showHidden =
    showHiddenOverride ??
    (drafting.showHiddenEdges &&
      (drafting.perspViewMode === 'shaded_hidden' ||
        drafting.perspViewMode === 'drafting_2d'));

  return (
    <svg
      className="pointer-events-none absolute inset-0 w-full h-full z-10"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      {showVectors && (
        <g>
          {hlrResult.hatchSegments.map((h, idx) => (
            <line
              key={`ph-${idx}`}
              x1={h.x1}
              y1={h.y1}
              x2={h.x2}
              y2={h.y2}
              stroke="#dc2626"
              strokeWidth={0.95}
            />
          ))}
          {showHidden &&
            hlrResult.segments
              .filter((s) => s.hidden)
              .map((s, idx) => (
                <line
                  key={`phs-${idx}`}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke="#475569"
                  strokeWidth={1.25}
                  strokeDasharray="5 3.5"
                  strokeLinecap="round"
                />
              ))}
          {hlrResult.segments
            .filter((s) => !s.hidden)
            .map((s, idx) => (
              <line
                key={`pvs-${idx}`}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#0f172a"
                strokeWidth={1.85}
                strokeLinecap="round"
              />
            ))}
        </g>
      )}

      {showLabels && (
        <g>
          {hlrResult.labels.map((l) => (
            <g key={l.key}>
              <circle cx={l.x} cy={l.y} r={2} fill="#0284c7" />
              <text
                x={l.x + 4.5}
                y={l.y - 4.5}
                className="font-mono-num fill-slate-900"
                fontSize={10.5}
                fontWeight={600}
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {l.text}
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
