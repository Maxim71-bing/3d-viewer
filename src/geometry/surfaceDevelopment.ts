import * as THREE from 'three';
import { buildSolidAsset, disposeSolidAsset } from './parametricSolids';
import { resolveSectionPlane } from './sectionSlicer';
import { buildSolidWorldMatrix, clipSegmentByPlane } from '../projection/hlrProjection';
import type { SectionPlaneState, SolidEntity } from '../types/scene';

export interface DevSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DevLabel {
  text: string;
  x: number;
  y: number;
}

export interface SurfaceDevelopment2D {
  method: 'parallel_line' | 'radial_line' | 'approximate_gores';
  solidLabel: string;
  outerPerimeter: DevSegment[];
  foldLines: DevSegment[];
  cutCurve: DevSegment[];
  labels: DevLabel[];
  annotations: DevLabel[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  isApproximate: boolean;
}

function updateBounds(
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  x: number,
  y: number
) {
  if (x < bounds.minX) bounds.minX = x;
  if (x > bounds.maxX) bounds.maxX = x;
  if (y < bounds.minY) bounds.minY = y;
  if (y > bounds.maxY) bounds.maxY = y;
}

function pushSeg(
  arr: DevSegment[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  if (Math.hypot(x2 - x1, y2 - y1) < 1e-4) return;
  arr.push({ x1, y1, x2, y2 });
  updateBounds(bounds, x1, y1);
  updateBounds(bounds, x2, y2);
}

function computeClipFraction(
  pBotLocal: THREE.Vector3,
  pTopLocal: THREE.Vector3,
  worldMat: THREE.Matrix4,
  secOrigin: THREE.Vector3,
  secNormal: THREE.Vector3,
  secEnabled: boolean
): [number, number] | null {
  if (!secEnabled) return [0, 1];
  const aW = pBotLocal.clone().applyMatrix4(worldMat);
  const bW = pTopLocal.clone().applyMatrix4(worldMat);
  const clipped = clipSegmentByPlane(aW, bW, secOrigin, secNormal);
  if (!clipped) return null;

  const fullVec = bW.clone().sub(aW);
  const lenSq = fullVec.lengthSq();
  if (lenSq < 1e-8) return [0, 1];

  const t0 = THREE.MathUtils.clamp(
    clipped[0].clone().sub(aW).dot(fullVec) / lenSq,
    0,
    1
  );
  const t1 = THREE.MathUtils.clamp(
    clipped[1].clone().sub(aW).dot(fullVec) / lenSq,
    0,
    1
  );
  return t0 <= t1 ? [t0, t1] : [t1, t0];
}

export function computeSurfaceDevelopment(
  solid: SolidEntity,
  sectionPlane: SectionPlaneState,
  options: { includeCaps: boolean }
): SurfaceDevelopment2D {
  const asset = buildSolidAsset(solid);
  const worldMat = buildSolidWorldMatrix(solid);
  const sec = resolveSectionPlane(sectionPlane);

  const outerPerimeter: DevSegment[] = [];
  const foldLines: DevSegment[] = [];
  const cutCurve: DevSegment[] = [];
  const labels: DevLabel[] = [];
  const annotations: DevLabel[] = [];
  const bounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };

  try {
    // =========================================================================
    // 1. PARALLEL-LINE METHOD (Cube, Prism, Rectangular Prism, Cylinder)
    // =========================================================================
    if (solid.kind === 'cylinder') {
      const rBot = Math.max(2, asset.meta.baseRadius);
      const h = Math.max(2, asset.meta.baseCenterLocal.distanceTo(asset.meta.topCenterLocal));
      const totalW = 2 * Math.PI * rBot;
      const M = 64;

      let prevX = 0;
      let prevLowY = 0;
      let prevHighY = h;
      let hasPrev = false;

      for (let k = 0; k <= M; k++) {
        const ang = (k / M) * Math.PI * 2;
        const pBot = asset.meta.baseCenterLocal
          .clone()
          .add(new THREE.Vector3(Math.cos(ang) * rBot, 0, Math.sin(ang) * rBot));
        const pTop = asset.meta.topCenterLocal
          .clone()
          .add(new THREE.Vector3(Math.cos(ang) * rBot, 0, Math.sin(ang) * rBot));
        const x = (k / M) * totalW;
        const kept = computeClipFraction(pBot, pTop, worldMat, sec.origin, sec.normal, sec.enabled);

        if (kept) {
          const lowY = kept[0] * h;
          const highY = kept[1] * h;
          if (hasPrev) {
            if (sec.enabled && (prevLowY > 1e-3 || lowY > 1e-3)) {
              pushSeg(cutCurve, bounds, prevX, prevLowY, x, lowY);
            } else {
              pushSeg(outerPerimeter, bounds, prevX, prevLowY, x, lowY);
            }
            if (sec.enabled && (prevHighY < h - 1e-3 || highY < h - 1e-3)) {
              pushSeg(cutCurve, bounds, prevX, prevHighY, x, highY);
            } else {
              pushSeg(outerPerimeter, bounds, prevX, prevHighY, x, highY);
            }
          }
          if (k === 0 || k === M) {
            pushSeg(outerPerimeter, bounds, x, lowY, x, highY);
          } else if (k % 16 === 0) {
            pushSeg(foldLines, bounds, x, lowY, x, highY);
          }
          prevX = x;
          prevLowY = lowY;
          prevHighY = highY;
          hasPrev = true;
        } else {
          hasPrev = false;
        }
      }

      if (options.includeCaps) {
        const SEG = 48;
        const cx = totalW * 0.5;
        const cy = -rBot;
        for (let i = 0; i < SEG; i++) {
          const a1 = (i / SEG) * Math.PI * 2;
          const a2 = ((i + 1) / SEG) * Math.PI * 2;
          pushSeg(
            outerPerimeter,
            bounds,
            cx + Math.cos(a1) * rBot,
            cy + Math.sin(a1) * rBot,
            cx + Math.cos(a2) * rBot,
            cy + Math.sin(a2) * rBot
          );
        }
      }

      annotations.push({
        text: `Parallel-Line Cylinder Development • Stretch-Out = ${totalW.toFixed(1)} mm (π × ${(rBot * 2).toFixed(1)} mm)`,
        x: totalW * 0.5,
        y: bounds.minY - 10,
      });

      return {
        method: 'parallel_line',
        solidLabel: solid.label,
        outerPerimeter,
        foldLines,
        cutCurve,
        labels,
        annotations,
        bounds,
        isApproximate: false,
      };
    }

    if (
      solid.kind === 'cube' ||
      solid.kind === 'prism' ||
      solid.kind === 'rectangular_prism'
    ) {
      const baseVerts = asset.featureVertices.filter((v) => !v.isTop);
      const topVerts = asset.featureVertices.filter((v) => v.isTop);
      const N = baseVerts.length;

      if (N >= 3 && topVerts.length === N) {
        const panelWidths: number[] = [];
        const panelCumX: number[] = [0];
        let totalW = 0;
        for (let i = 0; i < N; i++) {
          const w = baseVerts[i].localPos.distanceTo(baseVerts[(i + 1) % N].localPos);
          panelWidths.push(w);
          totalW += w;
          panelCumX.push(totalW);
        }
        const sideLen = panelWidths[0];
        const height = baseVerts[0].localPos.distanceTo(topVerts[0].localPos);
        const SUB = 12;

        let prevX = 0;
        let prevLowY = 0;
        let prevHighY = height;
        let hasPrev = false;

        for (let k = 0; k <= N * SUB; k++) {
          const panel = Math.min(N - 1, Math.floor(k / SUB));
          const frac = k === N * SUB ? 1 : (k % SUB) / SUB;
          const idx0 = panel % N;
          const idx1 = (panel + 1) % N;

          const pBot = new THREE.Vector3().lerpVectors(
            baseVerts[idx0].localPos,
            baseVerts[idx1].localPos,
            frac
          );
          const pTop = new THREE.Vector3().lerpVectors(
            topVerts[idx0].localPos,
            topVerts[idx1].localPos,
            frac
          );

          const x = panelCumX[panel] + frac * panelWidths[panel];
          const kept = computeClipFraction(
            pBot,
            pTop,
            worldMat,
            sec.origin,
            sec.normal,
            sec.enabled
          );

          if (kept) {
            const lowY = kept[0] * height;
            const highY = kept[1] * height;

            if (hasPrev) {
              // Bottom edge
              if (sec.enabled && (prevLowY > 1e-3 || lowY > 1e-3)) {
                pushSeg(cutCurve, bounds, prevX, prevLowY, x, lowY);
              } else {
                pushSeg(outerPerimeter, bounds, prevX, prevLowY, x, lowY);
              }
              // Top / Cut edge
              if (sec.enabled && (prevHighY < height - 1e-3 || highY < height - 1e-3)) {
                pushSeg(cutCurve, bounds, prevX, prevHighY, x, highY);
              } else {
                pushSeg(outerPerimeter, bounds, prevX, prevHighY, x, highY);
              }
            }

            if (k === 0 || k === N * SUB) {
              pushSeg(outerPerimeter, bounds, x, lowY, x, highY);
            } else if (k % SUB === 0) {
              pushSeg(foldLines, bounds, x, lowY, x, highY);
            }

            prevX = x;
            prevLowY = lowY;
            prevHighY = highY;
            hasPrev = true;
          } else {
            hasPrev = false;
          }
        }

        // Vertex labels along stretch-out
        for (let k = 0; k <= N; k++) {
          const v = baseVerts[k % N];
          const lbl = v.baseLabel.toUpperCase();
          const x = k * sideLen;
          labels.push({ text: lbl, x, y: -5 });
          labels.push({ text: `${lbl}'`, x, y: height + 5 });
          updateBounds(bounds, x, -7);
          updateBounds(bounds, x, height + 7);
        }

        // Optional Base & Top polygon caps attached to panel 0
        if (options.includeCaps) {
          const rCirc = sideLen / (2 * Math.sin(Math.PI / N));
          const apothem = rCirc * Math.cos(Math.PI / N);
          const cx = sideLen * 0.5;
          const cyBot = -apothem;
          const startAng = -Math.PI / 2 - Math.PI / N;

          const botPts: Array<[number, number]> = [];
          for (let i = 0; i < N; i++) {
            const ang = startAng + (i * 2 * Math.PI) / N;
            botPts.push([cx + rCirc * Math.cos(ang), cyBot - rCirc * Math.sin(ang)]);
          }
          for (let i = 0; i < N; i++) {
            const p1 = botPts[i];
            const p2 = botPts[(i + 1) % N];
            pushSeg(outerPerimeter, bounds, p1[0], p1[1], p2[0], p2[1]);
          }

          if (!sec.enabled) {
            const cyTop = height + apothem;
            const topPts: Array<[number, number]> = [];
            for (let i = 0; i < N; i++) {
              const ang = startAng + (i * 2 * Math.PI) / N;
              topPts.push([cx + rCirc * Math.cos(ang), cyTop + rCirc * Math.sin(ang)]);
            }
            for (let i = 0; i < N; i++) {
              const p1 = topPts[i];
              const p2 = topPts[(i + 1) % N];
              pushSeg(outerPerimeter, bounds, p1[0], p1[1], p2[0], p2[1]);
            }
          }
        }

        annotations.push({
          text: `Parallel-Line Development • Stretch-Out = ${totalW.toFixed(1)} mm (${N} × ${sideLen.toFixed(1)} mm)`,
          x: totalW * 0.5,
          y: bounds.minY - 10,
        });
      }

      return {
        method: 'parallel_line',
        solidLabel: solid.label,
        outerPerimeter,
        foldLines,
        cutCurve,
        labels,
        annotations,
        bounds,
        isApproximate: false,
      };
    }

    // =========================================================================
    // 2. RADIAL-LINE METHOD (Pyramids, Pyramid Frustums, Cones, Cone Frustums)
    // =========================================================================
    if (
      solid.kind === 'pyramid' ||
      solid.kind === 'pyramid_frustum' ||
      solid.kind === 'rectangular_pyramid' ||
      solid.kind === 'cone' ||
      solid.kind === 'cone_frustum'
    ) {
      const isConeLike = solid.kind === 'cone' || solid.kind === 'cone_frustum';
      const isFrustum =
        solid.kind === 'pyramid_frustum' || solid.kind === 'cone_frustum';

      if (isConeLike) {
        const rBot = Math.max(2, asset.meta.baseRadius);
        const rTop = isFrustum ? Math.max(0.5, asset.meta.topRadius) : 0;
        const h = Math.max(2, asset.meta.baseCenterLocal.distanceTo(asset.meta.topCenterLocal));
        const hFull = rBot > rTop + 1e-4 ? (h * rBot) / (rBot - rTop) : h * 50;
        const L = Math.hypot(rBot, hFull);
        const LTop = rTop > 1e-4 ? L * (rTop / rBot) : 0;
        const theta = Math.min(2 * Math.PI, (2 * Math.PI * rBot) / L);

        const M = 72;
        const apex2D = { x: 0, y: L };
        updateBounds(bounds, 0, L);

        let prevNear: [number, number] | null = null;
        let prevFar: [number, number] | null = null;

        for (let k = 0; k <= M; k++) {
          const ang3D = (k / M) * Math.PI * 2;
          const phi = (k / M) * theta - theta * 0.5;

          const pBotLocal = asset.meta.baseCenterLocal
            .clone()
            .add(new THREE.Vector3(Math.cos(ang3D) * rBot, 0, Math.sin(ang3D) * rBot));
          const pTopLocal = asset.meta.topCenterLocal
            .clone()
            .add(new THREE.Vector3(Math.cos(ang3D) * rTop, 0, Math.sin(ang3D) * rTop));

          const kept = computeClipFraction(
            pBotLocal,
            pTopLocal,
            worldMat,
            sec.origin,
            sec.normal,
            sec.enabled
          );

          if (kept) {
            // kept[0] is near base (d = L), kept[1] is near top (d = LTop)
            const dFar = THREE.MathUtils.lerp(L, LTop, kept[0]);
            const dNear = THREE.MathUtils.lerp(L, LTop, kept[1]);

            const ptFar: [number, number] = [
              apex2D.x + dFar * Math.sin(phi),
              apex2D.y - dFar * Math.cos(phi),
            ];
            const ptNear: [number, number] = [
              apex2D.x + dNear * Math.sin(phi),
              apex2D.y - dNear * Math.cos(phi),
            ];

            if (prevFar && prevNear) {
              if (sec.enabled && kept[0] > 1e-3) {
                pushSeg(cutCurve, bounds, prevFar[0], prevFar[1], ptFar[0], ptFar[1]);
              } else {
                pushSeg(outerPerimeter, bounds, prevFar[0], prevFar[1], ptFar[0], ptFar[1]);
              }

              if (sec.enabled && kept[1] < 1 - 1e-3) {
                pushSeg(cutCurve, bounds, prevNear[0], prevNear[1], ptNear[0], ptNear[1]);
              } else if (isFrustum) {
                pushSeg(outerPerimeter, bounds, prevNear[0], prevNear[1], ptNear[0], ptNear[1]);
              }
            }

            if (k === 0 || k === M) {
              pushSeg(outerPerimeter, bounds, ptNear[0], ptNear[1], ptFar[0], ptFar[1]);
            } else if (k % 12 === 0) {
              pushSeg(foldLines, bounds, ptNear[0], ptNear[1], ptFar[0], ptFar[1]);
            }

            prevFar = ptFar;
            prevNear = ptNear;
          } else {
            prevFar = null;
            prevNear = null;
          }
        }

        // Geodesic Shortest Path (Insect-on-Cone) straight chord in unfolded sector
        if (solid.kind === 'cone' && solid.params.geodesicPath?.enabled) {
          const gp = solid.params.geodesicPath;
          const d1 = L * (1 - THREE.MathUtils.clamp(gp.startHeightFrac, 0, 1));
          const d2 = L * (1 - THREE.MathUtils.clamp(gp.endHeightFrac, 0, 1));
          const phi1 = ((gp.startAngleDeg % 360) / 360) * theta - theta * 0.5;
          const phi2 = ((gp.endAngleDeg % 360) / 360) * theta - theta * 0.5;
          const x1 = apex2D.x + d1 * Math.sin(phi1);
          const y1 = apex2D.y - d1 * Math.cos(phi1);
          const x2 = apex2D.x + d2 * Math.sin(phi2);
          const y2 = apex2D.y - d2 * Math.cos(phi2);
          pushSeg(cutCurve, bounds, x1, y1, x2, y2);
          labels.push({ text: 'P₁', x: x1, y: y1 - 4 });
          labels.push({ text: 'P₂', x: x2, y: y2 - 4 });
          const pathLen = Math.hypot(x2 - x1, y2 - y1);
          annotations.push({
            text: `Shortest Geodesic Path = ${pathLen.toFixed(1)} mm`,
            x: 0,
            y: bounds.minY - 16,
          });
        }

        if (options.includeCaps) {
          const SEG = 48;
          const cy = -rBot;
          for (let i = 0; i < SEG; i++) {
            const a1 = (i / SEG) * Math.PI * 2;
            const a2 = ((i + 1) / SEG) * Math.PI * 2;
            pushSeg(
              outerPerimeter,
              bounds,
              Math.cos(a1) * rBot,
              cy + Math.sin(a1) * rBot,
              Math.cos(a2) * rBot,
              cy + Math.sin(a2) * rBot
            );
          }
        }

        labels.push({ text: 'O', x: apex2D.x, y: apex2D.y + 6 });
        annotations.push({
          text: `Radial-Line Development • θ = ${((theta * 180) / Math.PI).toFixed(1)}° • L = ${L.toFixed(1)} mm`,
          x: 0,
          y: bounds.minY - 10,
        });
      } else {
        // Pyramid / Pyramid Frustum
        const baseVerts = asset.featureVertices.filter((v) => !v.isTop);
        const topVerts = asset.featureVertices.filter((v) => v.isTop);
        const N = baseVerts.length;

        if (N >= 3) {
          const baseCenter = new THREE.Vector3();
          for (const v of baseVerts) baseCenter.add(v.localPos);
          baseCenter.divideScalar(N);

          const topCenter = new THREE.Vector3();
          for (const v of topVerts) topCenter.add(v.localPos);
          topCenter.divideScalar(Math.max(1, topVerts.length));

          const rBot = baseCenter.distanceTo(baseVerts[0].localPos);
          const rTop = isFrustum && topVerts.length === N
            ? topCenter.distanceTo(topVerts[0].localPos)
            : 0;
          const h = Math.max(2, baseCenter.distanceTo(topCenter));
          const hFull = rBot > rTop + 1e-4 ? (h * rBot) / (rBot - rTop) : h * 50;
          const L = Math.hypot(rBot, hFull);
          const LTop = rTop > 1e-4 ? L * (rTop / rBot) : 0;

          const sideLen = baseVerts[0].localPos.distanceTo(baseVerts[1].localPos);
          const dPhi = 2 * Math.asin(Math.min(1, sideLen / (2 * L)));
          const theta = N * dPhi;
          const apex2D = { x: 0, y: L };
          updateBounds(bounds, 0, L);

          let prevNear: [number, number] | null = null;
          let prevFar: [number, number] | null = null;

          for (let k = 0; k <= N; k++) {
            const idx = k % N;
            const phi = k * dPhi - theta * 0.5;
            const pBotLocal = baseVerts[idx].localPos;
            const pTopLocal =
              isFrustum && topVerts.length === N
                ? topVerts[idx].localPos
                : topVerts[0].localPos;

            const kept = computeClipFraction(
              pBotLocal,
              pTopLocal,
              worldMat,
              sec.origin,
              sec.normal,
              sec.enabled
            );

            if (kept) {
              const dFar = THREE.MathUtils.lerp(L, LTop, kept[0]);
              const dNear = THREE.MathUtils.lerp(L, LTop, kept[1]);

              const ptFar: [number, number] = [
                apex2D.x + dFar * Math.sin(phi),
                apex2D.y - dFar * Math.cos(phi),
              ];
              const ptNear: [number, number] = [
                apex2D.x + dNear * Math.sin(phi),
                apex2D.y - dNear * Math.cos(phi),
              ];

              if (prevFar && prevNear) {
                if (sec.enabled && kept[0] > 1e-3) {
                  pushSeg(cutCurve, bounds, prevFar[0], prevFar[1], ptFar[0], ptFar[1]);
                } else {
                  pushSeg(outerPerimeter, bounds, prevFar[0], prevFar[1], ptFar[0], ptFar[1]);
                }

                if (sec.enabled && kept[1] < 1 - 1e-3) {
                  pushSeg(cutCurve, bounds, prevNear[0], prevNear[1], ptNear[0], ptNear[1]);
                } else if (isFrustum) {
                  pushSeg(outerPerimeter, bounds, prevNear[0], prevNear[1], ptNear[0], ptNear[1]);
                }
              }

              if (k === 0 || k === N) {
                pushSeg(outerPerimeter, bounds, ptNear[0], ptNear[1], ptFar[0], ptFar[1]);
              } else {
                pushSeg(foldLines, bounds, ptNear[0], ptNear[1], ptFar[0], ptFar[1]);
              }

              labels.push({
                text: baseVerts[idx].baseLabel.toUpperCase(),
                x: ptFar[0] + Math.sin(phi) * 5,
                y: ptFar[1] - Math.cos(phi) * 5,
              });

              prevFar = ptFar;
              prevNear = ptNear;
            } else {
              prevFar = null;
              prevNear = null;
            }
          }

          if (options.includeCaps) {
            const apothem = rBot * Math.cos(Math.PI / N);
            const cyBot = -apothem;
            const startAng = -Math.PI / 2 - Math.PI / N;
            const pts: Array<[number, number]> = [];
            for (let i = 0; i < N; i++) {
              const ang = startAng + (i * 2 * Math.PI) / N;
              pts.push([rBot * Math.cos(ang), cyBot - rBot * Math.sin(ang)]);
            }
            for (let i = 0; i < N; i++) {
              const p1 = pts[i];
              const p2 = pts[(i + 1) % N];
              pushSeg(outerPerimeter, bounds, p1[0], p1[1], p2[0], p2[1]);
            }
          }

          labels.push({ text: 'O', x: apex2D.x, y: apex2D.y + 6 });
          annotations.push({
            text: `Radial-Line Development • θ = ${((theta * 180) / Math.PI).toFixed(1)}° • True Slant L = ${L.toFixed(1)} mm`,
            x: 0,
            y: bounds.minY - 10,
          });
        }
      }

      return {
        method: 'radial_line',
        solidLabel: solid.label,
        outerPerimeter,
        foldLines,
        cutCurve,
        labels,
        annotations,
        bounds,
        isApproximate: false,
      };
    }

    // =========================================================================
    // 3. APPROXIMATE GORE (LUNE) METHOD (Sphere — Non-Developable)
    // =========================================================================
    const R = Math.max(5, solid.params.baseRadius ?? 25);
    const G = 12;
    const goreW = (2 * Math.PI * R) / G;
    const STEPS = 24;

    for (let g = 0; g < G; g++) {
      const cx = (g + 0.5) * goreW;
      let prevL: [number, number] | null = null;
      let prevR: [number, number] | null = null;

      for (let s = 0; s <= STEPS; s++) {
        const lat = -Math.PI * 0.5 + (s / STEPS) * Math.PI;
        const y = (lat + Math.PI * 0.5) * R;
        const hw = 0.5 * goreW * Math.cos(lat);
        const ptL: [number, number] = [cx - hw, y];
        const ptR: [number, number] = [cx + hw, y];
        if (prevL && prevR) {
          pushSeg(outerPerimeter, bounds, prevL[0], prevL[1], ptL[0], ptL[1]);
          pushSeg(outerPerimeter, bounds, prevR[0], prevR[1], ptR[0], ptR[1]);
        }
        prevL = ptL;
        prevR = ptR;
      }

      // Equator & center fold lines
      pushSeg(
        foldLines,
        bounds,
        cx - goreW * 0.5,
        (Math.PI * 0.5) * R,
        cx + goreW * 0.5,
        (Math.PI * 0.5) * R
      );
      pushSeg(foldLines, bounds, cx, 0, cx, Math.PI * R);
    }

    annotations.push({
      text: `Approximate Development (12 Gores — Non-Developable Sphere, R = ${R} mm)`,
      x: G * goreW * 0.5,
      y: bounds.minY - 10,
    });

    return {
      method: 'approximate_gores',
      solidLabel: solid.label,
      outerPerimeter,
      foldLines,
      cutCurve,
      labels,
      annotations,
      bounds,
      isApproximate: true,
    };
  } finally {
    disposeSolidAsset(asset);
  }
}
