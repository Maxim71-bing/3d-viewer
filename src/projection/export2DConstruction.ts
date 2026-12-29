import { jsPDF } from 'jspdf';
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
  true_length: { stroke: '#0284c7', width: 0.5 },
  locus: { stroke: '#6366f1', width: 0.3, dasharray: '4 1.5 1 1.5' },
  projector: { stroke: '#94a3b8', width: 0.25, dasharray: '1.6 1.6' },
  compass_arc: { stroke: '#0ea5e9', width: 0.3, dasharray: '2.4 1.6' },
  construction: { stroke: '#94a3b8', width: 0.25 },
  tangent_normal: { stroke: '#dc2626', width: 0.55 },
  dimension: { stroke: '#475569', width: 0.25 },
};

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildArcPathSvg(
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
    const xm = cx + r * Math.cos(startRad + Math.PI);
    const ym = -(cy + r * Math.sin(startRad + Math.PI));
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 ${ccw ? 0 : 1} ${xm.toFixed(2)} ${ym.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 ${ccw ? 0 : 1} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  const largeArc = absSweep > Math.PI ? 1 : 0;
  const svgSweep = ccw ? 0 : 1;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${svgSweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function primitiveToSvg(prim: DraftingPrimitive2D): string {
  if (prim.kind === 'line') {
    const st = LAYER_STYLES[prim.layer];
    const da = st.dasharray ? ` stroke-dasharray="${st.dasharray}"` : '';
    return `<line x1="${prim.x1.toFixed(2)}" y1="${(-prim.y1).toFixed(2)}" x2="${prim.x2.toFixed(2)}" y2="${(-prim.y2).toFixed(2)}" stroke="${st.stroke}" stroke-width="${st.width}"${da} stroke-linecap="round" />`;
  }
  if (prim.kind === 'arc') {
    const st = LAYER_STYLES[prim.layer];
    const da = st.dasharray ? ` stroke-dasharray="${st.dasharray}"` : '';
    const d = buildArcPathSvg(
      prim.cx,
      prim.cy,
      prim.r,
      prim.startRad,
      prim.endRad,
      prim.ccw ?? true
    );
    return `<path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}"${da} stroke-linecap="round" />`;
  }
  if (prim.kind === 'circle') {
    const st = LAYER_STYLES[prim.layer];
    const da = st.dasharray ? ` stroke-dasharray="${st.dasharray}"` : '';
    return `<circle cx="${prim.cx.toFixed(2)}" cy="${(-prim.cy).toFixed(2)}" r="${prim.r.toFixed(2)}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}"${da} />`;
  }
  if (prim.kind === 'polyline') {
    const st = LAYER_STYLES[prim.layer];
    const da = st.dasharray ? ` stroke-dasharray="${st.dasharray}"` : '';
    const d =
      prim.points
        .map(
          ([x, y], i) =>
            `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${(-y).toFixed(2)}`
        )
        .join(' ') + (prim.closed ? ' Z' : '');
    return `<path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}"${da} stroke-linecap="round" stroke-linejoin="round" />`;
  }
  if (prim.kind === 'point') {
    const dx = prim.dx ?? 2.2;
    const dy = prim.dy ?? 2.2;
    return `<circle cx="${prim.x.toFixed(2)}" cy="${(-prim.y).toFixed(2)}" r="0.85" fill="#0f172a" />` +
      (prim.label
        ? `<text x="${(prim.x + dx).toFixed(2)}" y="${(-prim.y - dy).toFixed(2)}" font-family="monospace" font-size="3.6" font-weight="600" fill="#0f172a">${esc(prim.label)}</text>`
        : '');
  }
  if (prim.kind === 'angle_arc') {
    const st = LAYER_STYLES[prim.layer];
    const d = buildArcPathSvg(prim.cx, prim.cy, prim.r, prim.startRad, prim.endRad, true);
    const mid = (prim.startRad + prim.endRad) / 2;
    const tx = prim.cx + (prim.r + 3.5) * Math.cos(mid);
    const ty = -(prim.cy + (prim.r + 3.5) * Math.sin(mid));
    return `<path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="0.35" /><text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-family="monospace" font-size="3.3" fill="${st.stroke}" text-anchor="middle">${esc(prim.label)}</text>`;
  }
  if (prim.kind === 'dimension') {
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
    return `<line x1="${prim.x1.toFixed(2)}" y1="${(-prim.y1).toFixed(2)}" x2="${ox1.toFixed(2)}" y2="${(-oy1).toFixed(2)}" stroke="#475569" stroke-width="0.22" />` +
      `<line x1="${prim.x2.toFixed(2)}" y1="${(-prim.y2).toFixed(2)}" x2="${ox2.toFixed(2)}" y2="${(-oy2).toFixed(2)}" stroke="#475569" stroke-width="0.22" />` +
      `<line x1="${ox1.toFixed(2)}" y1="${(-oy1).toFixed(2)}" x2="${ox2.toFixed(2)}" y2="${(-oy2).toFixed(2)}" stroke="#475569" stroke-width="0.3" />` +
      `<text x="${mx.toFixed(2)}" y="${(-my).toFixed(2)}" font-family="monospace" font-size="3.3" font-weight="600" fill="#475569" text-anchor="middle">${esc(prim.text)}</text>`;
  }
  return '';
}

export function build2DConstructionSVG(solved: SolvedConstruction2D): string {
  const margin = 24;
  const { minX, maxX, minY, maxY } = solved.bounds;
  const vx = minX - margin;
  const vy = -maxY - margin;
  const vw = Math.max(60, maxX - minX + margin * 2);
  const vh = Math.max(60, maxY - minY + margin * 2);

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}" width="${(vw * 3.78).toFixed(0)}" height="${(vh * 3.78).toFixed(0)}">`
  );
  lines.push(`<rect x="${vx.toFixed(2)}" y="${vy.toFixed(2)}" width="${vw.toFixed(2)}" height="${vh.toFixed(2)}" fill="#ffffff" />`);
  for (const prim of solved.primitives) {
    lines.push(primitiveToSvg(prim));
  }
  lines.push('</svg>');
  return lines.join('\n');
}

export function download2DConstructionSVG(solved: SolvedConstruction2D) {
  const svg = build2DConstructionSVG(solved);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${solved.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

export function download2DConstructionPDF(solved: SolvedConstruction2D) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const border = 10;

  // Sheet border & Title Block
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(border, border, pageW - border * 2, pageH - border * 2);

  // Title Block bottom-right
  const tbW = 110;
  const tbH = 22;
  const tbX = pageW - border - tbW;
  const tbY = pageH - border - tbH;
  doc.setLineWidth(0.35);
  doc.rect(tbX, tbY, tbW, tbH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(solved.title, tbX + 3, tbY + 6, { maxWidth: tbW - 6 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(solved.subtitle, tbX + 3, tbY + 12, { maxWidth: tbW - 6 });
  doc.text('OrthoSight Studio • First-Angle / ISO 128 • Units: mm', tbX + 3, tbY + 18);

  // Fit drawing into drawable area
  const drawW = pageW - border * 2 - 12;
  const drawH = pageH - border * 2 - tbH - 12;
  const { minX, maxX, minY, maxY } = solved.bounds;
  const contentW = Math.max(10, maxX - minX);
  const contentH = Math.max(10, maxY - minY);
  const scale = Math.min(drawW / contentW, drawH / contentH, 1.5);

  const offsetX = border + 6 + (drawW - contentW * scale) / 2 - minX * scale;
  const offsetY = border + 6 + (drawH - contentH * scale) / 2 + maxY * scale;

  const tx = (x: number) => offsetX + x * scale;
  const ty = (y: number) => offsetY - y * scale;

  for (const prim of solved.primitives) {
    if (prim.kind === 'line') {
      const st = LAYER_STYLES[prim.layer];
      doc.setDrawColor(st.stroke);
      doc.setLineWidth(st.width * 0.5);
      doc.line(tx(prim.x1), ty(prim.y1), tx(prim.x2), ty(prim.y2));
    } else if (prim.kind === 'circle') {
      const st = LAYER_STYLES[prim.layer];
      doc.setDrawColor(st.stroke);
      doc.setLineWidth(st.width * 0.5);
      doc.circle(tx(prim.cx), ty(prim.cy), prim.r * scale, 'S');
    } else if (prim.kind === 'arc') {
      const st = LAYER_STYLES[prim.layer];
      doc.setDrawColor(st.stroke);
      doc.setLineWidth(st.width * 0.5);
      const steps = 24;
      const ccw = prim.ccw ?? true;
      let sweep = prim.endRad - prim.startRad;
      if (ccw && sweep < 0) sweep += Math.PI * 2;
      if (!ccw && sweep > 0) sweep -= Math.PI * 2;
      for (let i = 0; i < steps; i++) {
        const a1 = prim.startRad + (sweep * i) / steps;
        const a2 = prim.startRad + (sweep * (i + 1)) / steps;
        doc.line(
          tx(prim.cx + prim.r * Math.cos(a1)),
          ty(prim.cy + prim.r * Math.sin(a1)),
          tx(prim.cx + prim.r * Math.cos(a2)),
          ty(prim.cy + prim.r * Math.sin(a2))
        );
      }
    } else if (prim.kind === 'polyline' && prim.points.length >= 2) {
      const st = LAYER_STYLES[prim.layer];
      doc.setDrawColor(st.stroke);
      doc.setLineWidth(st.width * 0.55);
      for (let i = 0; i < prim.points.length - 1; i++) {
        doc.line(
          tx(prim.points[i][0]),
          ty(prim.points[i][1]),
          tx(prim.points[i + 1][0]),
          ty(prim.points[i + 1][1])
        );
      }
      if (prim.closed && prim.points.length > 2) {
        const last = prim.points[prim.points.length - 1];
        const first = prim.points[0];
        doc.line(tx(last[0]), ty(last[1]), tx(first[0]), ty(first[1]));
      }
    } else if (prim.kind === 'point') {
      doc.setFillColor(15, 23, 42);
      doc.circle(tx(prim.x), ty(prim.y), 0.5, 'F');
      if (prim.label) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.5);
        doc.text(prim.label, tx(prim.x + (prim.dx ?? 2)), ty(prim.y + (prim.dy ?? 2)));
      }
    }
  }

  // Page 2: Steps & Verification Results Summary
  doc.addPage('a4', 'landscape');
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(border, border, pageW - border * 2, pageH - border * 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`${solved.title} — Construction Steps & Verification`, border + 6, border + 10);

  let curY = border + 18;
  doc.setFontSize(8.5);
  for (const step of solved.steps) {
    if (curY > pageH - border - 30) break;
    doc.setFont('helvetica', 'bold');
    doc.text(`${step.index}. [${step.phase}] ${step.title}`, border + 6, curY);
    curY += 4.5;
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(step.instruction, pageW - border * 2 - 16);
    doc.text(wrapped, border + 10, curY);
    curY += wrapped.length * 4 + 2.5;
  }

  if (solved.results.length > 0 && curY < pageH - border - 16) {
    curY += 3;
    doc.setFont('helvetica', 'bold');
    doc.text('Final Results & Geometric Checks:', border + 6, curY);
    curY += 5;
    doc.setFont('courier', 'normal');
    for (const r of solved.results) {
      if (curY > pageH - border - 6) break;
      doc.text(`• ${r.label}: ${r.value}`, border + 10, curY);
      curY += 4.5;
    }
  }

  doc.save(`${solved.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}
