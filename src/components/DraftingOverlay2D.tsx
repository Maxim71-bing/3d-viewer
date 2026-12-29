import { useMemo } from 'react';
import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { buildSolidWorldMatrix, type DualHLRResult } from '../projection/hlrProjection';
import { computeMultiStageLayout } from '../projection/multiStageLayout';
import type {
  DraftingSettings,
  SectionPlaneState,
  SolidEntity,
  StepperState,
} from '../types/scene';

export const ORTHO_BASE_HALF_HEIGHT = 82; // mm half-height at zoom = 1.0

export interface SheetGeometryMetrics {
  sheetWidth: number;
  sheetHeight: number;
  frontRect: { left: number; top: number; width: number; height: number };
  topRect: { left: number; top: number; width: number; height: number };
  xyLineY: number;
}

interface DraftingOverlay2DProps {
  solids: SolidEntity[];
  sectionPlane?: SectionPlaneState;
  stepper?: StepperState;
  drafting: DraftingSettings;
  orthoZoom: number;
  orthoPanX: number;
  orthoPanYFront: number;
  orthoPanYTop: number;
  metrics: SheetGeometryMetrics | null;
  hlrResult: DualHLRResult | null;
}

export function DraftingOverlay2D({
  solids,
  sectionPlane,
  stepper,
  drafting,
  orthoZoom,
  orthoPanX,
  orthoPanYFront,
  orthoPanYTop,
  metrics,
  hlrResult,
}: DraftingOverlay2DProps) {
  const isMultiStage2D = Boolean(
    stepper?.enabled && stepper?.showAllStagesIn2D && stepper.stages.length > 0 && sectionPlane
  );

  const multiStageLayout = useMemo(() => {
    if (!isMultiStage2D || !stepper || !sectionPlane) return null;
    return computeMultiStageLayout(solids, sectionPlane, stepper);
  }, [isMultiStage2D, solids, sectionPlane, stepper]);

  const worldFeatureVertices = useMemo(() => {
    if (isMultiStage2D) return [];
    const out: Array<{ id: string; baseLabel: string; x: number; y: number; z: number }> = [];
    for (const solid of solids) {
      if (!solid.visible) continue;
      const asset = buildSolidAsset(solid);
      const mat = buildSolidWorldMatrix(solid);
      for (const fv of asset.featureVertices) {
        const wp = fv.localPos.clone().applyMatrix4(mat);
        out.push({
          id: fv.id,
          baseLabel: fv.baseLabel,
          x: wp.x,
          y: wp.y,
          z: wp.z,
        });
      }
      disposeSolidAsset(asset);
    }
    return out;
  }, [solids, isMultiStage2D]);

  const projectedData = useMemo(() => {
    if (
      isMultiStage2D ||
      !metrics ||
      metrics.frontRect.width < 10 ||
      metrics.topRect.width < 10
    ) {
      return null;
    }

    const halfH = ORTHO_BASE_HALF_HEIGHT / Math.max(0.2, orthoZoom);
    const frontAspect = metrics.frontRect.width / Math.max(1, metrics.frontRect.height);
    const topAspect = metrics.topRect.width / Math.max(1, metrics.topRect.height);
    const frontHalfW = halfH * frontAspect;
    const topHalfW = halfH * topAspect;

    const mapFrontX = (wx: number) =>
      metrics.frontRect.left +
      ((wx - orthoPanX) / (2 * frontHalfW) + 0.5) * metrics.frontRect.width;
    const mapFrontY = (wy: number) =>
      metrics.frontRect.top +
      (0.5 - (wy - orthoPanYFront) / (2 * halfH)) * metrics.frontRect.height;

    const mapTopX = (wx: number) =>
      metrics.topRect.left +
      ((wx - orthoPanX) / (2 * topHalfW) + 0.5) * metrics.topRect.width;
    // Top view: up = (0,0,-1) => +Z goes downward from center
    const mapTopY = (wz: number) =>
      metrics.topRect.top +
      (0.5 + (wz - orthoPanYTop) / (2 * halfH)) * metrics.topRect.height;

    const labelsFront: Array<{ key: string; text: string; x: number; y: number }> = [];
    const labelsTop: Array<{ key: string; text: string; x: number; y: number }> = [];
    const projectors: Array<{ key: string; x: number; y1: number; y2: number }> = [];

    for (const fv of worldFeatureVertices) {
      const fx = mapFrontX(fv.x);
      const fy = mapFrontY(fv.y);
      const tx = mapTopX(fv.x);
      const ty = mapTopY(fv.z);

      const inFrontY =
        fy >= metrics.frontRect.top + 4 &&
        fy <= metrics.frontRect.top + metrics.frontRect.height - 4;
      const inTopY =
        ty >= metrics.topRect.top + 4 &&
        ty <= metrics.topRect.top + metrics.topRect.height - 4;
      const inX = fx >= 6 && fx <= metrics.sheetWidth - 6;

      if (inX && inFrontY) {
        labelsFront.push({
          key: `${fv.id}-f`,
          text: `${fv.baseLabel}'`,
          x: fx,
          y: fy,
        });
      }
      if (inX && inTopY) {
        labelsTop.push({
          key: `${fv.id}-t`,
          text: fv.baseLabel,
          x: tx,
          y: ty,
        });
      }
      if (inX) {
        projectors.push({
          key: `${fv.id}-p`,
          x: fx,
          y1: THREE.MathUtils.clamp(
            fy,
            metrics.frontRect.top + 2,
            metrics.frontRect.top + metrics.frontRect.height
          ),
          y2: THREE.MathUtils.clamp(
            ty,
            metrics.topRect.top,
            metrics.topRect.top + metrics.topRect.height - 2
          ),
        });
      }
    }

    const hpDatumY = mapFrontY(0);
    const vpDatumY = mapTopY(0);

    return {
      mapFrontX,
      mapFrontY,
      mapTopX,
      mapTopY,
      labelsFront,
      labelsTop,
      projectors,
      hpDatumY,
      vpDatumY,
    };
  }, [
    isMultiStage2D,
    worldFeatureVertices,
    orthoZoom,
    orthoPanX,
    orthoPanYFront,
    orthoPanYTop,
    metrics,
  ]);

  if (!metrics) return null;

  if (isMultiStage2D && multiStageLayout) {
    const padX = 28;
    const padY = 24;
    const spanX = Math.max(60, multiStageLayout.totalMaxX - multiStageLayout.totalMinX);
    const midX = (multiStageLayout.totalMinX + multiStageLayout.totalMaxX) * 0.5;
    const halfH = Math.max(multiStageLayout.maxFrontY, multiStageLayout.maxTopZ, 50) + padY;
    const scaleX = (metrics.sheetWidth - padX * 2) / spanX;
    const scaleY = (Math.min(metrics.frontRect.height, metrics.topRect.height) - 18) / halfH;
    const scale = Math.min(scaleX, scaleY, 3.2) * Math.max(0.5, orthoZoom);
    const cx = metrics.sheetWidth * 0.5;
    const xyY = metrics.xyLineY;

    const mx = (wx: number) => cx + (wx - midX - orthoPanX) * scale;
    const mfy = (wy: number) => xyY - (wy - orthoPanYFront) * scale;
    const mty = (wz: number) => xyY + (wz - orthoPanYTop) * scale;

    return (
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
        width={metrics.sheetWidth}
        height={metrics.sheetHeight}
        viewBox={`0 0 ${metrics.sheetWidth} ${metrics.sheetHeight}`}
      >
        {/* Opaque drafting paper background for multi-stage sheet */}
        <rect x={0} y={0} width={metrics.sheetWidth} height={metrics.sheetHeight} fill="#fafbfd" />

        {/* Shared XY Reference Line */}
        <line
          x1={14}
          y1={xyY}
          x2={metrics.sheetWidth - 14}
          y2={xyY}
          stroke="#0f172a"
          strokeWidth={1.6}
        />
        <text x={14} y={xyY - 5} fontSize={10} fontWeight={700} fill="#0f172a">
          X
        </text>
        <text
          x={metrics.sheetWidth - 14}
          y={xyY - 5}
          textAnchor="end"
          fontSize={10}
          fontWeight={700}
          fill="#0f172a"
        >
          Y
        </text>

        {/* Horizontal Locus Projectors connecting matching vertices across stages */}
        {drafting.showProjectors && (
          <g opacity={0.45}>
            {multiStageLayout.locusLinesFront.map((l, idx) => (
              <line
                key={`lf-${idx}`}
                x1={mx(l.x1)}
                y1={mfy(l.y1)}
                x2={mx(l.x2)}
                y2={mfy(l.y2)}
                stroke="#6366f1"
                strokeWidth={0.75}
                strokeDasharray="4 3"
              />
            ))}
            {multiStageLayout.locusLinesTop.map((l, idx) => (
              <line
                key={`lt-${idx}`}
                x1={mx(l.x1)}
                y1={mty(l.y1)}
                x2={mx(l.x2)}
                y2={mty(l.y2)}
                stroke="#6366f1"
                strokeWidth={0.75}
                strokeDasharray="4 3"
              />
            ))}
          </g>
        )}

        {/* Render each stage column */}
        {multiStageLayout.columns.map((col) => {
          const isCurrent = col.stageIndex === stepper?.activeStageIndex;
          const colCenterX = mx((col.minX + col.maxX) * 0.5);
          return (
            <g key={`stage-col-${col.stageIndex}`}>
              <text
                x={colCenterX}
                y={18}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={isCurrent ? '#4f46e5' : '#475569'}
              >
                {col.title}
              </text>

              {/* Vertical projectors within stage */}
              {drafting.showProjectors &&
                col.vertices.map((v, idx) => (
                  <line
                    key={`vp-${col.stageIndex}-${idx}`}
                    x1={mx(v.x)}
                    y1={mfy(v.yFront)}
                    x2={mx(v.x)}
                    y2={mty(v.yTop)}
                    stroke="#94a3b8"
                    strokeWidth={0.65}
                    strokeDasharray="2.5 2.5"
                    opacity={0.6}
                  />
                ))}

              {/* Front View segments & hatch */}
              {col.hlr.front.hatchSegments.map((h, idx) => (
                <line
                  key={`mfh-${col.stageIndex}-${idx}`}
                  x1={mx(h.x1 + col.offsetX)}
                  y1={mfy(h.y1)}
                  x2={mx(h.x2 + col.offsetX)}
                  y2={mfy(h.y2)}
                  stroke="#dc2626"
                  strokeWidth={0.85}
                />
              ))}
              {drafting.showHiddenEdges &&
                col.hlr.front.segments
                  .filter((s) => s.hidden)
                  .map((s, idx) => (
                    <line
                      key={`mfhs-${col.stageIndex}-${idx}`}
                      x1={mx(s.x1 + col.offsetX)}
                      y1={mfy(s.y1)}
                      x2={mx(s.x2 + col.offsetX)}
                      y2={mfy(s.y2)}
                      stroke="#475569"
                      strokeWidth={1.15}
                      strokeDasharray="4.5 3"
                    />
                  ))}
              {col.hlr.front.segments
                .filter((s) => !s.hidden)
                .map((s, idx) => (
                  <line
                    key={`mfvs-${col.stageIndex}-${idx}`}
                    x1={mx(s.x1 + col.offsetX)}
                    y1={mfy(s.y1)}
                    x2={mx(s.x2 + col.offsetX)}
                    y2={mfy(s.y2)}
                    stroke={isCurrent ? '#0f172a' : '#1e293b'}
                    strokeWidth={isCurrent ? 1.85 : 1.55}
                    strokeLinecap="round"
                  />
                ))}

              {/* Top View segments & hatch */}
              {col.hlr.top.hatchSegments.map((h, idx) => (
                <line
                  key={`mth-${col.stageIndex}-${idx}`}
                  x1={mx(h.x1 + col.offsetX)}
                  y1={mty(h.y1)}
                  x2={mx(h.x2 + col.offsetX)}
                  y2={mty(h.y2)}
                  stroke="#dc2626"
                  strokeWidth={0.85}
                />
              ))}
              {drafting.showHiddenEdges &&
                col.hlr.top.segments
                  .filter((s) => s.hidden)
                  .map((s, idx) => (
                    <line
                      key={`mths-${col.stageIndex}-${idx}`}
                      x1={mx(s.x1 + col.offsetX)}
                      y1={mty(s.y1)}
                      x2={mx(s.x2 + col.offsetX)}
                      y2={mty(s.y2)}
                      stroke="#475569"
                      strokeWidth={1.15}
                      strokeDasharray="4.5 3"
                    />
                  ))}
              {col.hlr.top.segments
                .filter((s) => !s.hidden)
                .map((s, idx) => (
                  <line
                    key={`mtvs-${col.stageIndex}-${idx}`}
                    x1={mx(s.x1 + col.offsetX)}
                    y1={mty(s.y1)}
                    x2={mx(s.x2 + col.offsetX)}
                    y2={mty(s.y2)}
                    stroke={isCurrent ? '#0f172a' : '#1e293b'}
                    strokeWidth={isCurrent ? 1.85 : 1.55}
                    strokeLinecap="round"
                  />
                ))}

              {/* Vertex Labels */}
              {drafting.showLabels &&
                col.vertices.map((v, idx) => {
                  const sub = col.stageIndex === 0 ? '' : `${col.stageIndex}`;
                  return (
                    <g key={`mvl-${col.stageIndex}-${idx}`}>
                      <text
                        x={mx(v.x) + 3.5}
                        y={mfy(v.yFront) - 3.5}
                        fontSize={9}
                        fontWeight={600}
                        fill="#0f172a"
                        stroke="#ffffff"
                        strokeWidth={2.5}
                        paintOrder="stroke"
                      >
                        {`${v.label}${sub}'`}
                      </text>
                      <text
                        x={mx(v.x) + 3.5}
                        y={mty(v.yTop) + 9}
                        fontSize={9}
                        fontWeight={600}
                        fill="#0f172a"
                        stroke="#ffffff"
                        strokeWidth={2.5}
                        paintOrder="stroke"
                      >
                        {`${v.label}${sub}`}
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })}
      </svg>
    );
  }

  if (!projectedData) return null;

  const {
    mapFrontX,
    mapFrontY,
    mapTopX,
    mapTopY,
    labelsFront,
    labelsTop,
    projectors,
    hpDatumY,
    vpDatumY,
  } = projectedData;

  return (
    <svg
      className="pointer-events-none absolute inset-0 w-full h-full z-20"
      width={metrics.sheetWidth}
      height={metrics.sheetHeight}
      viewBox={`0 0 ${metrics.sheetWidth} ${metrics.sheetHeight}`}
    >
      <defs>
        <clipPath id="clip-front-view">
          <rect
            x={metrics.frontRect.left}
            y={metrics.frontRect.top}
            width={metrics.frontRect.width}
            height={metrics.frontRect.height}
          />
        </clipPath>
        <clipPath id="clip-top-view">
          <rect
            x={metrics.topRect.left}
            y={metrics.topRect.top}
            width={metrics.topRect.width}
            height={metrics.topRect.height}
          />
        </clipPath>
      </defs>

      {/* Optional HP (Y=0) & VP (Z=0) thin datum markers inside each pane */}
      {hpDatumY >= metrics.frontRect.top + 8 &&
        hpDatumY <= metrics.frontRect.top + metrics.frontRect.height - 6 && (
          <g clipPath="url(#clip-front-view)">
            <line
              x1={0}
              y1={hpDatumY}
              x2={metrics.sheetWidth}
              y2={hpDatumY}
              stroke="#0284c7"
              strokeWidth={0.85}
              strokeDasharray="5 4"
              opacity={0.55}
            />
            <text
              x={metrics.sheetWidth - 8}
              y={hpDatumY - 4}
              textAnchor="end"
              className="fill-sky-700 font-mono-num"
              fontSize={9}
              fontWeight={600}
            >
              HP (Y=0)
            </text>
          </g>
        )}

      {vpDatumY >= metrics.topRect.top + 8 &&
        vpDatumY <= metrics.topRect.top + metrics.topRect.height - 6 && (
          <g clipPath="url(#clip-top-view)">
            <line
              x1={0}
              y1={vpDatumY}
              x2={metrics.sheetWidth}
              y2={vpDatumY}
              stroke="#0284c7"
              strokeWidth={0.85}
              strokeDasharray="5 4"
              opacity={0.55}
            />
            <text
              x={metrics.sheetWidth - 8}
              y={vpDatumY - 4}
              textAnchor="end"
              className="fill-sky-700 font-mono-num"
              fontSize={9}
              fontWeight={600}
            >
              VP (Z=0)
            </text>
          </g>
        )}

      {/* Synchronized vertical projector lines spanning Front View -> X-Y -> Top View */}
      {drafting.showProjectors && (
        <g opacity={0.62}>
          {projectors.map((p) => (
            <line
              key={p.key}
              x1={p.x}
              y1={p.y1}
              x2={p.x}
              y2={p.y2}
              stroke="#64748b"
              strokeWidth={0.8}
              strokeDasharray="3 3"
            />
          ))}
        </g>
      )}

      {/* Exact BVH Vector HLR overlay when enabled */}
      {drafting.useExactVectorHLR && hlrResult && (
        <>
          <g clipPath="url(#clip-front-view)">
            {hlrResult.front.hatchSegments.map((h, idx) => (
              <line
                key={`fh-${idx}`}
                x1={mapFrontX(h.x1)}
                y1={mapFrontY(h.y1)}
                x2={mapFrontX(h.x2)}
                y2={mapFrontY(h.y2)}
                stroke="#dc2626"
                strokeWidth={0.9}
              />
            ))}
            {drafting.showHiddenEdges &&
              hlrResult.front.segments
                .filter((s) => s.hidden)
                .map((s, idx) => (
                  <line
                    key={`fhs-${idx}`}
                    x1={mapFrontX(s.x1)}
                    y1={mapFrontY(s.y1)}
                    x2={mapFrontX(s.x2)}
                    y2={mapFrontY(s.y2)}
                    stroke="#475569"
                    strokeWidth={1.25}
                    strokeDasharray="5 3.5"
                    strokeLinecap="round"
                  />
                ))}
            {hlrResult.front.segments
              .filter((s) => !s.hidden)
              .map((s, idx) => (
                <line
                  key={`fvs-${idx}`}
                  x1={mapFrontX(s.x1)}
                  y1={mapFrontY(s.y1)}
                  x2={mapFrontX(s.x2)}
                  y2={mapFrontY(s.y2)}
                  stroke="#0f172a"
                  strokeWidth={1.85}
                  strokeLinecap="round"
                />
              ))}
          </g>
          <g clipPath="url(#clip-top-view)">
            {hlrResult.top.hatchSegments.map((h, idx) => (
              <line
                key={`th-${idx}`}
                x1={mapTopX(h.x1)}
                y1={mapTopY(h.y1)}
                x2={mapTopX(h.x2)}
                y2={mapTopY(h.y2)}
                stroke="#dc2626"
                strokeWidth={0.9}
              />
            ))}
            {drafting.showHiddenEdges &&
              hlrResult.top.segments
                .filter((s) => s.hidden)
                .map((s, idx) => (
                  <line
                    key={`ths-${idx}`}
                    x1={mapTopX(s.x1)}
                    y1={mapTopY(s.y1)}
                    x2={mapTopX(s.x2)}
                    y2={mapTopY(s.y2)}
                    stroke="#475569"
                    strokeWidth={1.25}
                    strokeDasharray="5 3.5"
                    strokeLinecap="round"
                  />
                ))}
            {hlrResult.top.segments
              .filter((s) => !s.hidden)
              .map((s, idx) => (
                <line
                  key={`tvs-${idx}`}
                  x1={mapTopX(s.x1)}
                  y1={mapTopY(s.y1)}
                  x2={mapTopX(s.x2)}
                  y2={mapTopY(s.y2)}
                  stroke="#0f172a"
                  strokeWidth={1.85}
                  strokeLinecap="round"
                />
              ))}
          </g>
        </>
      )}

      {/* Vertex Labels: a', b', c'... in Front View; a, b, c... in Top View */}
      {drafting.showLabels && (
        <>
          <g clipPath="url(#clip-front-view)">
            {labelsFront.map((l) => (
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
          <g clipPath="url(#clip-top-view)">
            {labelsTop.map((l) => (
              <g key={l.key}>
                <circle cx={l.x} cy={l.y} r={2} fill="#0284c7" />
                <text
                  x={l.x + 4.5}
                  y={l.y + 11.5}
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
        </>
      )}
    </svg>
  );
}
