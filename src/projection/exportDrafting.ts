import { jsPDF } from 'jspdf';
import type {
  DraftingSettings,
  SectionPlaneState,
  SolidEntity,
  StepperState,
} from '../types/scene';
import { computeExactDualHLR, type WorldFeatureVertex } from './hlrProjection';
import { computeMultiStageLayout } from './multiStageLayout';
import type { SurfaceDevelopment2D } from '../geometry/surfaceDevelopment';

interface ProjectedLabel {
  text: string;
  x: number;
  y: number;
}

function labelsFromHLR(featureVertices: WorldFeatureVertex[]): {
  frontLabels: ProjectedLabel[];
  topLabels: ProjectedLabel[];
  projectors: Array<{ x: number; yFront: number; yTop: number }>;
} {
  const frontLabels: ProjectedLabel[] = [];
  const topLabels: ProjectedLabel[] = [];
  const projectors: Array<{ x: number; yFront: number; yTop: number }> = [];

  for (const fv of featureVertices) {
    const wp = fv.worldPos;
    frontLabels.push({ text: `${fv.baseLabel}'`, x: wp.x, y: wp.y });
    topLabels.push({ text: fv.baseLabel, x: wp.x, y: wp.z });
    projectors.push({ x: wp.x, yFront: wp.y, yTop: wp.z });
  }

  return { frontLabels, topLabels, projectors };
}

export function buildDraftingSVGString(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  drafting: DraftingSettings,
  stepper?: StepperState
): string {
  if (stepper?.enabled && stepper?.showAllStagesIn2D && stepper.stages.length > 0) {
    const layout = computeMultiStageLayout(solids, sectionPlane, stepper);
    const minX = layout.totalMinX - 20;
    const maxX = layout.totalMaxX + 20;
    const frontTopY = Math.max(layout.maxFrontY, 75) + 22;
    const topBottomZ = Math.max(layout.maxTopZ, 75) + 22;
    const padX = 18;
    const xyY = frontTopY + 14;
    const width = maxX - minX + padX * 2;
    const height = xyY + topBottomZ + 28;
    const toSvgX = (x: number) => x - minX + padX;
    const toFrontSvgY = (y: number) => xyY - y;
    const toTopSvgY = (z: number) => xyY + z;

    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const lines: string[] = [];
    lines.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" width="${(width * 3.78).toFixed(0)}" height="${(height * 3.78).toFixed(0)}">`
    );
    lines.push(`<rect x="0" y="0" width="${width.toFixed(2)}" height="${height.toFixed(2)}" fill="#ffffff" />`);
    lines.push(`<style>
      .vis { stroke: #111827; stroke-width: 0.65; stroke-linecap: round; fill: none; }
      .hid { stroke: #475569; stroke-width: 0.42; stroke-dasharray: 2.2 1.5; stroke-linecap: round; fill: none; }
      .hatch { stroke: #dc2626; stroke-width: 0.3; fill: none; }
      .proj { stroke: #94a3b8; stroke-width: 0.25; stroke-dasharray: 1.4 1.4; fill: none; }
      .locus { stroke: #6366f1; stroke-width: 0.25; stroke-dasharray: 1.8 1.4; fill: none; }
      .xy { stroke: #0f172a; stroke-width: 0.75; fill: none; }
      .lbl { font-family: 'IBM Plex Mono', monospace; font-size: 3.8px; fill: #0f172a; }
      .title { font-family: 'Inter', sans-serif; font-size: 4.2px; font-weight: 600; fill: #334155; }
    </style>`);

    lines.push(
      `<line class="xy" x1="${(padX * 0.5).toFixed(2)}" y1="${xyY.toFixed(2)}" x2="${(width - padX * 0.5).toFixed(2)}" y2="${xyY.toFixed(2)}" />`
    );
    lines.push(`<text class="title" x="${(padX * 0.5).toFixed(2)}" y="${(xyY - 2).toFixed(2)}">X</text>`);
    lines.push(`<text class="title" x="${(width - padX * 0.5 - 3).toFixed(2)}" y="${(xyY - 2).toFixed(2)}">Y</text>`);

    if (drafting.showProjectors) {
      for (const l of layout.locusLinesFront) {
        lines.push(
          `<line class="locus" x1="${toSvgX(l.x1).toFixed(2)}" y1="${toFrontSvgY(l.y1).toFixed(2)}" x2="${toSvgX(l.x2).toFixed(2)}" y2="${toFrontSvgY(l.y2).toFixed(2)}" />`
        );
      }
      for (const l of layout.locusLinesTop) {
        lines.push(
          `<line class="locus" x1="${toSvgX(l.x1).toFixed(2)}" y1="${toTopSvgY(l.y1).toFixed(2)}" x2="${toSvgX(l.x2).toFixed(2)}" y2="${toTopSvgY(l.y2).toFixed(2)}" />`
        );
      }
    }

    for (const col of layout.columns) {
      const colCenterX = toSvgX((col.minX + col.maxX) * 0.5);
      lines.push(
        `<text class="title" x="${colCenterX.toFixed(2)}" y="9" text-anchor="middle">${esc(col.title)}</text>`
      );

      if (drafting.showProjectors) {
        for (const v of col.vertices) {
          const sx = toSvgX(v.x).toFixed(2);
          lines.push(
            `<line class="proj" x1="${sx}" y1="${toFrontSvgY(v.yFront).toFixed(2)}" x2="${sx}" y2="${toTopSvgY(v.yTop).toFixed(2)}" />`
          );
        }
      }

      for (const h of col.hlr.front.hatchSegments) {
        lines.push(
          `<line class="hatch" x1="${toSvgX(h.x1 + col.offsetX).toFixed(2)}" y1="${toFrontSvgY(h.y1).toFixed(2)}" x2="${toSvgX(h.x2 + col.offsetX).toFixed(2)}" y2="${toFrontSvgY(h.y2).toFixed(2)}" />`
        );
      }
      for (const s of col.hlr.front.segments) {
        if (s.hidden && !drafting.showHiddenEdges) continue;
        lines.push(
          `<line class="${s.hidden ? 'hid' : 'vis'}" x1="${toSvgX(s.x1 + col.offsetX).toFixed(2)}" y1="${toFrontSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2 + col.offsetX).toFixed(2)}" y2="${toFrontSvgY(s.y2).toFixed(2)}" />`
        );
      }
      for (const h of col.hlr.top.hatchSegments) {
        lines.push(
          `<line class="hatch" x1="${toSvgX(h.x1 + col.offsetX).toFixed(2)}" y1="${toTopSvgY(h.y1).toFixed(2)}" x2="${toSvgX(h.x2 + col.offsetX).toFixed(2)}" y2="${toTopSvgY(h.y2).toFixed(2)}" />`
        );
      }
      for (const s of col.hlr.top.segments) {
        if (s.hidden && !drafting.showHiddenEdges) continue;
        lines.push(
          `<line class="${s.hidden ? 'hid' : 'vis'}" x1="${toSvgX(s.x1 + col.offsetX).toFixed(2)}" y1="${toTopSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2 + col.offsetX).toFixed(2)}" y2="${toTopSvgY(s.y2).toFixed(2)}" />`
        );
      }

      if (drafting.showLabels) {
        const sub = col.stageIndex === 0 ? '' : `${col.stageIndex}`;
        for (const v of col.vertices) {
          lines.push(
            `<text class="lbl" x="${(toSvgX(v.x) + 1.4).toFixed(2)}" y="${(toFrontSvgY(v.yFront) - 1.4).toFixed(2)}">${esc(`${v.label}${sub}'`)}</text>`
          );
          lines.push(
            `<text class="lbl" x="${(toSvgX(v.x) + 1.4).toFixed(2)}" y="${(toTopSvgY(v.yTop) + 3.6).toFixed(2)}">${esc(`${v.label}${sub}`)}</text>`
          );
        }
      }
    }

    lines.push('</svg>');
    return lines.join('\n');
  }

  const hlr = computeExactDualHLR(solids, sectionPlane);
  const { frontLabels, topLabels, projectors } = labelsFromHLR(hlr.featureVertices);

  const minX = Math.min(hlr.front.bounds.minX, hlr.top.bounds.minX, -70) - 25;
  const maxX = Math.max(hlr.front.bounds.maxX, hlr.top.bounds.maxX, 70) + 25;
  const frontTopY = Math.max(hlr.front.bounds.maxY, 75) + 20;
  const topBottomZ = Math.max(hlr.top.bounds.maxY, 75) + 20;

  // Layout in mm inside SVG:
  // XY line sits at svgY = frontTopY + 14
  // Front View Y maps to: svgY = xyY - worldY
  // Top View Z maps to:   svgY = xyY + worldZ
  const padX = 18;
  const xyY = frontTopY + 14;
  const width = maxX - minX + padX * 2;
  const height = xyY + topBottomZ + 28;
  const toSvgX = (x: number) => x - minX + padX;
  const toFrontSvgY = (y: number) => xyY - y;
  const toTopSvgY = (z: number) => xyY + z;

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" width="${(width * 3.78).toFixed(0)}" height="${(height * 3.78).toFixed(0)}">`
  );
  lines.push(`<rect x="0" y="0" width="${width.toFixed(2)}" height="${height.toFixed(2)}" fill="#ffffff" />`);
  lines.push(`<style>
    .vis { stroke: #111827; stroke-width: 0.65; stroke-linecap: round; fill: none; }
    .hid { stroke: #475569; stroke-width: 0.42; stroke-dasharray: 2.2 1.5; stroke-linecap: round; fill: none; }
    .hatch { stroke: #dc2626; stroke-width: 0.3; fill: none; }
    .proj { stroke: #94a3b8; stroke-width: 0.25; stroke-dasharray: 1.4 1.4; fill: none; }
    .xy { stroke: #0f172a; stroke-width: 0.75; fill: none; }
    .lbl { font-family: 'IBM Plex Mono', monospace; font-size: 4.2px; fill: #0f172a; }
    .title { font-family: 'Inter', sans-serif; font-size: 4.4px; font-weight: 600; fill: #334155; }
  </style>`);

  // Vertical Projectors
  if (drafting.showProjectors) {
    for (const p of projectors) {
      const sx = toSvgX(p.x).toFixed(2);
      lines.push(
        `<line class="proj" x1="${sx}" y1="${toFrontSvgY(p.yFront).toFixed(2)}" x2="${sx}" y2="${toTopSvgY(p.yTop).toFixed(2)}" />`
      );
    }
  }

  // XY Reference Line
  lines.push(
    `<line class="xy" x1="${(padX * 0.5).toFixed(2)}" y1="${xyY.toFixed(2)}" x2="${(width - padX * 0.5).toFixed(2)}" y2="${xyY.toFixed(2)}" />`
  );
  lines.push(`<text class="title" x="${(padX * 0.5).toFixed(2)}" y="${(xyY - 2).toFixed(2)}">X</text>`);
  lines.push(`<text class="title" x="${(width - padX * 0.5 - 3).toFixed(2)}" y="${(xyY - 2).toFixed(2)}">Y</text>`);
  lines.push(`<text class="title" x="${(padX * 0.6).toFixed(2)}" y="${(xyY - 6.5).toFixed(2)}">VP (Front View)</text>`);
  lines.push(`<text class="title" x="${(padX * 0.6).toFixed(2)}" y="${(xyY + 7.5).toFixed(2)}">HP (Top View)</text>`);

  // Front View Hatch + Hidden + Visible
  for (const h of hlr.front.hatchSegments) {
    lines.push(
      `<line class="hatch" x1="${toSvgX(h.x1).toFixed(2)}" y1="${toFrontSvgY(h.y1).toFixed(2)}" x2="${toSvgX(h.x2).toFixed(2)}" y2="${toFrontSvgY(h.y2).toFixed(2)}" />`
    );
  }
  if (drafting.showHiddenEdges) {
    for (const s of hlr.front.segments) {
      if (!s.hidden) continue;
      lines.push(
        `<line class="hid" x1="${toSvgX(s.x1).toFixed(2)}" y1="${toFrontSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2).toFixed(2)}" y2="${toFrontSvgY(s.y2).toFixed(2)}" />`
      );
    }
  }
  for (const s of hlr.front.segments) {
    if (s.hidden) continue;
    lines.push(
      `<line class="vis" x1="${toSvgX(s.x1).toFixed(2)}" y1="${toFrontSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2).toFixed(2)}" y2="${toFrontSvgY(s.y2).toFixed(2)}" />`
    );
  }

  // Top View Hatch + Hidden + Visible
  for (const h of hlr.top.hatchSegments) {
    lines.push(
      `<line class="hatch" x1="${toSvgX(h.x1).toFixed(2)}" y1="${toTopSvgY(h.y1).toFixed(2)}" x2="${toSvgX(h.x2).toFixed(2)}" y2="${toTopSvgY(h.y2).toFixed(2)}" />`
    );
  }
  if (drafting.showHiddenEdges) {
    for (const s of hlr.top.segments) {
      if (!s.hidden) continue;
      lines.push(
        `<line class="hid" x1="${toSvgX(s.x1).toFixed(2)}" y1="${toTopSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2).toFixed(2)}" y2="${toTopSvgY(s.y2).toFixed(2)}" />`
      );
    }
  }
  for (const s of hlr.top.segments) {
    if (s.hidden) continue;
    lines.push(
      `<line class="vis" x1="${toSvgX(s.x1).toFixed(2)}" y1="${toTopSvgY(s.y1).toFixed(2)}" x2="${toSvgX(s.x2).toFixed(2)}" y2="${toTopSvgY(s.y2).toFixed(2)}" />`
    );
  }

  // Vertex Labels
  if (drafting.showLabels) {
    for (const lbl of frontLabels) {
      lines.push(
        `<text class="lbl" x="${(toSvgX(lbl.x) + 1.5).toFixed(2)}" y="${(toFrontSvgY(lbl.y) - 1.5).toFixed(2)}">${esc(lbl.text)}</text>`
      );
    }
    for (const lbl of topLabels) {
      lines.push(
        `<text class="lbl" x="${(toSvgX(lbl.x) + 1.5).toFixed(2)}" y="${(toTopSvgY(lbl.y) + 4.0).toFixed(2)}">${esc(lbl.text)}</text>`
      );
    }
  }

  // Footer note
  lines.push(
    `<text class="title" x="${(padX * 0.5).toFixed(2)}" y="${(height - 6).toFixed(2)}">FIRST-ANGLE PROJECTION (UNITS: mm) — GENERATED BY ORTHOSIGHT 3D</text>`
  );
  lines.push('</svg>');

  return lines.join('\n');
}

export function downloadDraftingSVG(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  drafting: DraftingSettings,
  stepper?: StepperState
): void {
  const svg = buildDraftingSVGString(solids, sectionPlane, drafting, stepper);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'orthosight-first-angle-projection.svg';
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadDraftingPDF(
  solids: SolidEntity[],
  sectionPlane: SectionPlaneState,
  drafting: DraftingSettings,
  stepper?: StepperState
): void {
  if (stepper?.enabled && stepper?.showAllStagesIn2D && stepper.stages.length > 0) {
    const layout = computeMultiStageLayout(solids, sectionPlane, stepper);
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });
    const pageW = 297;
    const pageH = 210;
    const margin = 12;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);

    const centerX = pageW * 0.5;
    const xyY = 102;
    const spanX = Math.max(80, layout.totalMaxX - layout.totalMinX);
    const midX = (layout.totalMinX + layout.totalMaxX) * 0.5;
    const scale = Math.min(
      1.1,
      250 / Math.max(spanX, 1),
      72 / Math.max(layout.maxFrontY, 1),
      72 / Math.max(layout.maxTopZ, 1)
    );

    const px = (wx: number) => centerX + (wx - midX) * scale;
    const pfy = (wy: number) => xyY - wy * scale;
    const pty = (wz: number) => xyY + wz * scale;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.6);
    doc.line(margin + 6, xyY, pageW - margin - 6, xyY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('X', margin + 6, xyY - 2);
    doc.text('Y', pageW - margin - 9, xyY - 2);

    if (drafting.showProjectors) {
      doc.setDrawColor(99, 102, 241);
      doc.setLineWidth(0.18);
      doc.setLineDashPattern([1.5, 1.2], 0);
      for (const l of layout.locusLinesFront) {
        doc.line(px(l.x1), pfy(l.y1), px(l.x2), pfy(l.y2));
      }
      for (const l of layout.locusLinesTop) {
        doc.line(px(l.x1), pty(l.y1), px(l.x2), pty(l.y2));
      }
    }

    for (const col of layout.columns) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(col.title, px((col.minX + col.maxX) * 0.5), margin + 8, { align: 'center' });

      if (drafting.showProjectors) {
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.16);
        doc.setLineDashPattern([1.1, 1.1], 0);
        for (const v of col.vertices) {
          doc.line(px(v.x), pfy(v.yFront), px(v.x), pty(v.yTop));
        }
      }

      doc.setDrawColor(220, 38, 38);
      doc.setLineWidth(0.22);
      doc.setLineDashPattern([], 0);
      for (const h of col.hlr.front.hatchSegments) {
        doc.line(px(h.x1 + col.offsetX), pfy(h.y1), px(h.x2 + col.offsetX), pfy(h.y2));
      }
      for (const h of col.hlr.top.hatchSegments) {
        doc.line(px(h.x1 + col.offsetX), pty(h.y1), px(h.x2 + col.offsetX), pty(h.y2));
      }

      if (drafting.showHiddenEdges) {
        doc.setDrawColor(71, 85, 105);
        doc.setLineWidth(0.3);
        doc.setLineDashPattern([1.8, 1.2], 0);
        for (const s of col.hlr.front.segments) {
          if (s.hidden) doc.line(px(s.x1 + col.offsetX), pfy(s.y1), px(s.x2 + col.offsetX), pfy(s.y2));
        }
        for (const s of col.hlr.top.segments) {
          if (s.hidden) doc.line(px(s.x1 + col.offsetX), pty(s.y1), px(s.x2 + col.offsetX), pty(s.y2));
        }
      }

      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.5);
      doc.setLineDashPattern([], 0);
      for (const s of col.hlr.front.segments) {
        if (!s.hidden) doc.line(px(s.x1 + col.offsetX), pfy(s.y1), px(s.x2 + col.offsetX), pfy(s.y2));
      }
      for (const s of col.hlr.top.segments) {
        if (!s.hidden) doc.line(px(s.x1 + col.offsetX), pty(s.y1), px(s.x2 + col.offsetX), pty(s.y2));
      }

      if (drafting.showLabels) {
        const sub = col.stageIndex === 0 ? '' : `${col.stageIndex}`;
        doc.setFont('courier', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);
        for (const v of col.vertices) {
          doc.text(`${v.label}${sub}'`, px(v.x) + 1.1, pfy(v.yFront) - 1.1);
          doc.text(`${v.label}${sub}`, px(v.x) + 1.1, pty(v.yTop) + 2.8);
        }
      }
    }

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.rect(margin, pageH - margin - 16, pageW - margin * 2, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('ORTHOSIGHT 3D — MULTI-STAGE PROJECTION SHEET (A4 LANDSCAPE)', margin + 4, pageH - margin - 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `Stages: ${layout.columns.length}  |  Method: First-Angle Projection  |  Scale: ${scale.toFixed(2)}:1  |  Units: mm`,
      margin + 4,
      pageH - margin - 4
    );

    doc.save('orthosight-multi-stage-projection.pdf');
    return;
  }

  const hlr = computeExactDualHLR(solids, sectionPlane);
  const { frontLabels, topLabels, projectors } = labelsFromHLR(hlr.featureVertices);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // A4: 210 x 297 mm
  const pageW = 210;
  const pageH = 297;
  const margin = 12;

  // Drawing Sheet Border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);

  const centerX = pageW / 2;
  const spanX = Math.max(
    hlr.front.bounds.maxX - hlr.front.bounds.minX,
    hlr.top.bounds.maxX - hlr.top.bounds.minX,
    100
  );
  const midWorldX = (Math.min(hlr.front.bounds.minX, hlr.top.bounds.minX) +
    Math.max(hlr.front.bounds.maxX, hlr.top.bounds.maxX)) * 0.5;
  const maxY = Math.max(hlr.front.bounds.maxY, Math.abs(hlr.front.bounds.minY), 80);
  const maxZ = Math.max(hlr.top.bounds.maxY, Math.abs(hlr.top.bounds.minY), 80);
  const availH = pageH - margin * 2 - 42; // leave room for title block & margins
  const scale = Math.min(
    1,
    160 / Math.max(spanX, 1),
    availH / Math.max(maxY + maxZ, 1)
  );
  const xyY = Math.max(
    margin + 18 + maxY * scale,
    Math.min(pageH - margin - 26 - maxZ * scale, margin + 16 + (availH * maxY) / Math.max(maxY + maxZ, 1))
  );

  const toPdfX = (wx: number) => centerX + (wx - midWorldX) * scale;
  const toFrontPdfY = (wy: number) => xyY - wy * scale;
  const toTopPdfY = (wz: number) => xyY + wz * scale;

  // Projectors
  if (drafting.showProjectors) {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.18);
    doc.setLineDashPattern([1.2, 1.2], 0);
    for (const p of projectors) {
      const px = toPdfX(p.x);
      doc.line(px, toFrontPdfY(p.yFront), px, toTopPdfY(p.yTop));
    }
  }

  // XY Line
  doc.setLineDashPattern([], 0);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(margin + 6, xyY, pageW - margin - 6, xyY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('X', margin + 6, xyY - 2);
  doc.text('Y', pageW - margin - 9, xyY - 2);
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('VP — FRONT VIEW (ELEVATION)', margin + 12, xyY - 5);
  doc.text('HP — TOP VIEW (PLAN)', margin + 12, xyY + 6.5);

  const drawSegments = (
    segs: typeof hlr.front.segments,
    mapY: (v: number) => number
  ) => {
    if (drafting.showHiddenEdges) {
      doc.setDrawColor(71, 85, 105);
      doc.setLineWidth(0.32);
      doc.setLineDashPattern([2.0, 1.4], 0);
      for (const s of segs) {
        if (!s.hidden) continue;
        doc.line(toPdfX(s.x1), mapY(s.y1), toPdfX(s.x2), mapY(s.y2));
      }
    }
    doc.setDrawColor(17, 24, 39);
    doc.setLineWidth(0.55);
    doc.setLineDashPattern([], 0);
    for (const s of segs) {
      if (s.hidden) continue;
      doc.line(toPdfX(s.x1), mapY(s.y1), toPdfX(s.x2), mapY(s.y2));
    }
  };

  // Hatch lines
  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(0.22);
  doc.setLineDashPattern([], 0);
  for (const h of hlr.front.hatchSegments) {
    doc.line(toPdfX(h.x1), toFrontPdfY(h.y1), toPdfX(h.x2), toFrontPdfY(h.y2));
  }
  for (const h of hlr.top.hatchSegments) {
    doc.line(toPdfX(h.x1), toTopPdfY(h.y1), toPdfX(h.x2), toTopPdfY(h.y2));
  }

  drawSegments(hlr.front.segments, toFrontPdfY);
  drawSegments(hlr.top.segments, toTopPdfY);

  // Vertex Labels
  if (drafting.showLabels) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    for (const l of frontLabels) {
      doc.text(l.text, toPdfX(l.x) + 1.2, toFrontPdfY(l.y) - 1.2);
    }
    for (const l of topLabels) {
      doc.text(l.text, toPdfX(l.x) + 1.2, toTopPdfY(l.y) + 3.2);
    }
  }

  // Title Block
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(margin, pageH - margin - 18, pageW - margin * 2, 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('ORTHOSIGHT 3D — ENGINEERING PROJECTION SHEET', margin + 4, pageH - margin - 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Method: First-Angle Projection (HP/VP)  |  Scale: ${scale.toFixed(2)}:1  |  Units: mm`,
    margin + 4,
    pageH - margin - 5
  );

  doc.save('orthosight-first-angle-projection.pdf');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildDevelopmentSVGString(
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
        `<text x="${l.x.toFixed(2)}" y="${sy(l.y).toFixed(2)}" font-family="sans-serif" font-size="3.6" font-weight="600" fill="#0f172a" text-anchor="middle" dominant-baseline="middle">${escapeXml(l.text)}</text>`
    )
    .join('\n');

  const annEls = dev.annotations
    .map(
      (a) =>
        `<text x="${a.x.toFixed(2)}" y="${sy(a.y).toFixed(2)}" font-family="sans-serif" font-size="3.4" fill="#475569" text-anchor="middle">${escapeXml(a.text)}</text>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- ${escapeXml(dev.solidLabel)} -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm">
  <rect x="${minX.toFixed(2)}" y="${minY.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#ffffff" />
  ${foldEls}
  ${perimLines}
  ${cutEls}
  ${labelEls}
  ${annEls}
</svg>`;
}

export function downloadDevelopmentPDF(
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
