import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import { Settings2, X } from 'lucide-react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { computeSectionSlice, resolveSectionPlane } from '../geometry/sectionSlicer';
import {
  buildSolidWorldMatrix,
  computeExactDualHLR,
  computeExactPerspectiveHLR,
  computeExactSideViewHLR,
  type DualHLRResult,
  type PerspectiveHLRResult,
} from '../projection/hlrProjection';
import { VIEWER_MAX_DIST } from '../shaders/visibilityShader';
import { useSceneStore } from '../store/useSceneStore';
import type { IsometricDirection, PerspViewMode } from '../types/scene';
import {
  DraftingOverlay2D,
  ORTHO_BASE_HALF_HEIGHT,
  type SheetGeometryMetrics,
} from './DraftingOverlay2D';
import { PerspOverlay2D } from './PerspOverlay2D';
import { SolidSceneObject } from './SolidSceneObject';
import { TrueShapePanel } from './TrueShapePanel';
import { usePass1Depth } from './viewport/usePass1Depth';

const ISO_DIR_VECTORS: Record<IsometricDirection, [number, number, number]> = {
  NE: [1, 1, 1],
  NW: [-1, 1, 1],
  SE: [1, 1, -1],
  SW: [-1, 1, -1],
};

interface ViewportRefs {
  perspRef: React.RefObject<HTMLDivElement | null>;
  isoRef: React.RefObject<HTMLDivElement | null>;
  frontRef: React.RefObject<HTMLDivElement | null>;
  topRef: React.RefObject<HTMLDivElement | null>;
  pipRef: React.RefObject<HTMLDivElement | null>;
  perspEl: HTMLDivElement | null;
  pip2DMode: boolean;
  skipIsoRender: boolean;
  isoZoom: number;
  isoPanX: number;
  isoPanY: number;
  onPerspCameraReady: (cam: THREE.PerspectiveCamera) => void;
  onIsoCameraReady: (cam: THREE.OrthographicCamera) => void;
  onPerspSettle: () => void;
  onIsoSettle: () => void;
  registerPerspReset: (fn: () => void) => void;
}

function SceneController({ refs }: { refs: ViewportRefs }) {
  const { gl, scene, camera, events, setEvents } = useThree();

  const solids = useSceneStore((s) => s.solids);
  const viewer = useSceneStore((s) => s.viewer);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const isometric = useSceneStore((s) => s.isometric);
  const stepper = useSceneStore((s) => s.stepper);
  const perspectiveRig = useSceneStore((s) => s.perspectiveRig);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);
  const transformTarget = useSceneStore((s) => s.transformTarget);
  const gizmoMode = useSceneStore((s) => s.gizmoMode);
  const orthoZoom = useSceneStore((s) => s.orthoZoom);
  const orthoPanX = useSceneStore((s) => s.orthoPanX);
  const orthoPanYFront = useSceneStore((s) => s.orthoPanYFront);
  const orthoPanYTop = useSceneStore((s) => s.orthoPanYTop);
  const selectSolid = useSceneStore((s) => s.selectSolid);
  const setTransformTarget = useSceneStore((s) => s.setTransformTarget);
  const updateSolidTransform = useSceneStore((s) => s.updateSolidTransform);
  const updateViewer = useSceneStore((s) => s.updateViewer);

  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const helpersGroupRef = useRef<THREE.Group>(null);
  const perspGridPlanesRef = useRef<THREE.Group>(null);
  const isoAxesGroupRef = useRef<THREE.Group>(null);
  const transformWrapperRef = useRef<THREE.Group>(null);
  const viewerGizmoRef = useRef<THREE.Group>(null);
  const sectionCapGroupRef = useRef<THREE.Group>(null);
  const isGizmoDraggingRef = useRef(false);

  const solidGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const lastSolidPoseRef = useRef<
    Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>
  >(new Map());
  const stageAnimRef = useRef<{
    solidId: string;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromQuat: THREE.Quaternion;
    toQuat: THREE.Quaternion;
    startSec: number;
    durationSec: number;
  } | null>(null);
  const solidMaterialsRef = useRef<Map<string, THREE.ShaderMaterial>>(new Map());
  const silhouetteUpdatersRef = useRef<
    Map<string, (viewDir: THREE.Vector3, camPos?: THREE.Vector3) => void>
  >(new Map());
  const edgeTogglesRef = useRef<
    Map<string, (show2DEdges: boolean, showHidden: boolean, zoom: number) => void>
  >(new Map());

  const [gizmoObj, setGizmoObj] = useState<THREE.Object3D | null>(null);

  const isoCam = useMemo(
    () => new THREE.OrthographicCamera(-100, 100, 100, -100, 0.5, 2000),
    []
  );

  useEffect(() => {
    refs.onPerspCameraReady(camera as THREE.PerspectiveCamera);
    refs.onIsoCameraReady(isoCam);
  }, [camera, isoCam, refs]);

  const eventsRef = useRef(events);
  eventsRef.current = events;

  // Connect R3F pointer events & raycasting directly to the 3D perspective pane element
  useEffect(() => {
    const el = refs.perspEl;
    if (!el) return;
    eventsRef.current.disconnect?.();
    eventsRef.current.connect?.(el);
    setEvents({
      compute: (event, state) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        state.pointer.set(x, y);
        state.raycaster.setFromCamera(state.pointer, state.camera);
      },
    });
  }, [setEvents, refs.perspEl]);

  const registerGroupRef = useCallback((id: string, group: THREE.Group | null) => {
    if (group) solidGroupsRef.current.set(id, group);
    else solidGroupsRef.current.delete(id);
  }, []);

  const registerMaterial = useCallback((id: string, mat: THREE.ShaderMaterial | null) => {
    if (mat) solidMaterialsRef.current.set(id, mat);
    else solidMaterialsRef.current.delete(id);
  }, []);

  const registerSilhouetteUpdater = useCallback(
    (id: string, fn: ((viewDir: THREE.Vector3, camPos?: THREE.Vector3) => void) | null) => {
      if (fn) silhouetteUpdatersRef.current.set(id, fn);
      else silhouetteUpdatersRef.current.delete(id);
    },
    []
  );

  const registerEdgeToggle = useCallback(
    (
      id: string,
      fn: ((show2DEdges: boolean, showHidden: boolean, zoom: number) => void) | null
    ) => {
      if (fn) edgeTogglesRef.current.set(id, fn);
      else edgeTogglesRef.current.delete(id);
    },
    []
  );

  // Keep viewerGizmoRef position & orientation synced with store when not actively dragging it
  useEffect(() => {
    const g = viewerGizmoRef.current;
    if (!g || isGizmoDraggingRef.current) return;
    const vPos = new THREE.Vector3(...viewer.position);
    const vTarget = new THREE.Vector3(...viewer.target);
    g.position.copy(vPos);
    if (vPos.distanceToSquared(vTarget) > 1e-4) {
      const m = new THREE.Matrix4().lookAt(vPos, vTarget, new THREE.Vector3(0, 1, 0));
      g.quaternion.setFromRotationMatrix(m);
    }
  }, [viewer.position, viewer.target]);

  // Sync TransformControls target object whenever selection or transformTarget changes
  useEffect(() => {
    if (transformTarget === 'viewer') {
      setGizmoObj(viewerGizmoRef.current);
    } else if (transformTarget === 'solid' && selectedSolidId) {
      setGizmoObj(solidGroupsRef.current.get(selectedSolidId) ?? null);
    } else {
      setGizmoObj(null);
    }
  }, [transformTarget, selectedSolidId, solids]);

  // Trigger smooth 0.45s 3D interpolation when switching projection stages
  useEffect(() => {
    if (!stepper.enabled || !stepper.animateTransition || stepper.stages.length === 0) {
      stageAnimRef.current = null;
      return;
    }
    const stage = stepper.stages[stepper.activeStageIndex];
    if (!stage) return;
    const prevPose = lastSolidPoseRef.current.get(stage.solidId);
    if (!prevPose) return;

    const toPos = new THREE.Vector3(...stage.transform.position);
    const toEuler = new THREE.Euler(
      THREE.MathUtils.degToRad(stage.transform.rotationDeg[0]),
      THREE.MathUtils.degToRad(stage.transform.rotationDeg[1]),
      THREE.MathUtils.degToRad(stage.transform.rotationDeg[2]),
      'YXZ'
    );
    const toQuat = new THREE.Quaternion().setFromEuler(toEuler);

    if (
      prevPose.pos.distanceToSquared(toPos) < 1e-4 &&
      prevPose.quat.angleTo(toQuat) < 1e-3
    ) {
      return;
    }

    stageAnimRef.current = {
      solidId: stage.solidId,
      fromPos: prevPose.pos.clone(),
      toPos,
      fromQuat: prevPose.quat.clone(),
      toQuat,
      startSec: performance.now() * 0.001,
      durationSec: 0.45,
    };
  }, [stepper.enabled, stepper.animateTransition, stepper.activeStageIndex, stepper.stages]);

  // Dirty-flagged Pass 1 depth targets & renderer
  const { pass1, depthDirtyRef, renderPass1IfDirty } = usePass1Depth(
    solids,
    viewer,
    sectionPlane
  );

  // Cached DOMRects updated via ResizeObserver (avoids per-frame layout thrashing)
  const cachedRectsRef = useRef<{
    canvas: DOMRect | null;
    persp: DOMRect | null;
    iso: DOMRect | null;
    front: DOMRect | null;
    top: DOMRect | null;
    pip: DOMRect | null;
  }>({
    canvas: null,
    persp: null,
    iso: null,
    front: null,
    top: null,
    pip: null,
  });

  useEffect(() => {
    const updateRects = () => {
      cachedRectsRef.current = {
        canvas: gl.domElement.getBoundingClientRect(),
        persp: refs.perspRef.current?.getBoundingClientRect() ?? null,
        iso: refs.isoRef.current?.getBoundingClientRect() ?? null,
        front: refs.frontRef.current?.getBoundingClientRect() ?? null,
        top: refs.topRef.current?.getBoundingClientRect() ?? null,
        pip: refs.pipRef.current?.getBoundingClientRect() ?? null,
      };
    };
    updateRects();
    const ro = new ResizeObserver(updateRects);
    ro.observe(gl.domElement);
    if (refs.perspRef.current) ro.observe(refs.perspRef.current);
    if (refs.isoRef.current) ro.observe(refs.isoRef.current);
    if (refs.frontRef.current) ro.observe(refs.frontRef.current);
    if (refs.topRef.current) ro.observe(refs.topRef.current);
    if (refs.pipRef.current) ro.observe(refs.pipRef.current);
    window.addEventListener('resize', updateRects);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateRects);
    };
  }, [gl.domElement, refs, isometric.visible, drafting.showTrueViewerPiP]);

  // Build world-space section slice cap & 45-deg hatch lines
  const sectionSlice = useMemo(() => {
    const sec = resolveSectionPlane(sectionPlane);
    if (!sec.enabled) return null;

    const worldGeoms: THREE.BufferGeometry[] = [];
    for (const solid of solids) {
      if (!solid.visible) continue;
      const asset = buildSolidAsset(solid);
      const wg = asset.geometry.clone();
      wg.applyMatrix4(buildSolidWorldMatrix(solid));
      worldGeoms.push(wg);
      disposeSolidAsset(asset);
    }

    const result = computeSectionSlice(worldGeoms, sec.origin, sec.normal);
    for (const g of worldGeoms) g.dispose();
    return result;
  }, [solids, sectionPlane]);

  useEffect(() => {
    return () => {
      if (sectionSlice) {
        sectionSlice.boundaryLinesGeometry.dispose();
        sectionSlice.hatchLinesGeometry.dispose();
        sectionSlice.capMeshGeometry.dispose();
      }
    };
  }, [sectionSlice]);

  // Sight rays geometry from pseudo-viewer to selected solid vertices
  const sightRaysGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    if (!viewer.showSightRays) {
      g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
      return g;
    }
    const targetSolid =
      solids.find((s) => s.id === selectedSolidId && s.visible) ??
      solids.find((s) => s.visible);
    if (!targetSolid) {
      g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
      return g;
    }
    const asset = buildSolidAsset(targetSolid);
    const mat = buildSolidWorldMatrix(targetSolid);
    const pts: number[] = [];
    const vp = new THREE.Vector3(...viewer.position);
    for (const fv of asset.featureVertices) {
      const wp = fv.localPos.clone().applyMatrix4(mat);
      pts.push(vp.x, vp.y, vp.z, wp.x, wp.y, wp.z);
    }
    disposeSolidAsset(asset);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [viewer.showSightRays, viewer.position, solids, selectedSolidId]);

  useEffect(() => {
    return () => {
      sightRaysGeo.dispose();
    };
  }, [sightRaysGeo]);

  // Local gaze cone wireframe attached inside viewerGizmoRef (pointing along local -Z)
  const localGazeConeGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    if (viewer.mode !== 'cone_fov') {
      g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
      return g;
    }
    const vp = new THREE.Vector3(...viewer.position);
    const vt = new THREE.Vector3(...viewer.target);
    const dist = Math.max(30, Math.min(180, vp.distanceTo(vt)));
    const radius = dist * Math.tan(THREE.MathUtils.degToRad(viewer.fovDeg * 0.5));

    const pts: number[] = [];
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const a0 = (i * 2 * Math.PI) / segs;
      const a1 = ((i + 1) * 2 * Math.PI) / segs;
      const x0 = radius * Math.cos(a0);
      const y0 = radius * Math.sin(a0);
      const x1 = radius * Math.cos(a1);
      const y1 = radius * Math.sin(a1);
      pts.push(x0, y0, -dist, x1, y1, -dist);
      if (i % 6 === 0) {
        pts.push(0, 0, 0, x0, y0, -dist);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [viewer.mode, viewer.position, viewer.target, viewer.fovDeg]);

  useEffect(() => {
    return () => {
      localGazeConeGeo.dispose();
    };
  }, [localGazeConeGeo]);

  // Helper vectors & matrices reused every frame (zero per-frame allocations)
  const viewDirTmp = useMemo(() => new THREE.Vector3(), []);
  const liveViewerPosTmp = useMemo(() => new THREE.Vector3(), []);
  const liveViewerTargetTmp = useMemo(() => new THREE.Vector3(), []);
  const liveForwardTmp = useMemo(() => new THREE.Vector3(), []);
  const storedPosTmp = useMemo(() => new THREE.Vector3(), []);
  const storedTargetTmp = useMemo(() => new THREE.Vector3(), []);
  const vDirTmp = useMemo(() => new THREE.Vector3(), []);
  const viewerViewProjTmp = useMemo(() => new THREE.Matrix4(), []);
  const clampBoxTmp = useMemo(() => new THREE.Box3(), []);

  const clampGizmoToFirstQuadrant = useCallback(() => {
    if (!gizmoObj || transformTarget !== 'solid') return;
    gizmoObj.updateMatrixWorld(true);
    clampBoxTmp.makeEmpty();
    clampBoxTmp.expandByObject(gizmoObj, true);
    if (clampBoxTmp.isEmpty()) return;

    let moved = false;
    if (clampBoxTmp.min.y < 0) {
      gizmoObj.position.y += -clampBoxTmp.min.y;
      moved = true;
    }
    if (clampBoxTmp.min.z < 0.5) {
      gizmoObj.position.z += 0.5 - clampBoxTmp.min.z;
      moved = true;
    }
    if (moved) {
      gizmoObj.updateMatrixWorld(true);
    }
  }, [gizmoObj, transformTarget, clampBoxTmp]);

  // Main Two-Pass + Multi-Viewport Scissor Render Loop (priority 1 takes over rendering)
  useFrame(() => {
    // Smooth 0.45s stage transition interpolation
    const anim = stageAnimRef.current;
    if (anim) {
      const grp = solidGroupsRef.current.get(anim.solidId);
      if (grp) {
        const rawT = Math.min(
          1,
          Math.max(0, (performance.now() * 0.001 - anim.startSec) / anim.durationSec)
        );
        const t = rawT * rawT * (3 - 2 * rawT); // smoothstep
        grp.position.lerpVectors(anim.fromPos, anim.toPos, t);
        grp.quaternion.slerpQuaternions(anim.fromQuat, anim.toQuat, t);
        grp.updateMatrixWorld(true);
        if (rawT >= 1) {
          stageAnimRef.current = null;
          depthDirtyRef.current = true;
        }
      } else {
        stageAnimRef.current = null;
      }
    }
    for (const [sid, grp] of solidGroupsRef.current.entries()) {
      const existing = lastSolidPoseRef.current.get(sid);
      if (existing) {
        existing.pos.copy(grp.position);
        existing.quat.copy(grp.quaternion);
      } else {
        lastSolidPoseRef.current.set(sid, {
          pos: grp.position.clone(),
          quat: grp.quaternion.clone(),
        });
      }
    }

    const rects = cachedRectsRef.current;
    const canvasRect = rects.canvas ?? gl.domElement.getBoundingClientRect();
    const perspRect = rects.persp ?? refs.perspRef.current?.getBoundingClientRect();
    const isoRect = rects.iso ?? refs.isoRef.current?.getBoundingClientRect();
    const frontRect = rects.front ?? refs.frontRef.current?.getBoundingClientRect();
    const topRect = rects.top ?? refs.topRef.current?.getBoundingClientRect();
    const pipRect = rects.pip ?? refs.pipRef.current?.getBoundingClientRect();

    if (!perspRect || canvasRect.width < 10 || canvasRect.height < 10) return;

    const sec = resolveSectionPlane(sectionPlane);

    // Resolve live viewer pose (uses live gizmo transform while dragging for 60fps updates!)
    storedPosTmp.set(viewer.position[0], viewer.position[1], viewer.position[2]);
    storedTargetTmp.set(viewer.target[0], viewer.target[1], viewer.target[2]);
    const aimDist = Math.max(20, storedPosTmp.distanceTo(storedTargetTmp));

    if (
      isGizmoDraggingRef.current &&
      transformTarget === 'viewer' &&
      viewerGizmoRef.current
    ) {
      liveViewerPosTmp.copy(viewerGizmoRef.current.position);
      if (gizmoMode === 'rotate') {
        liveForwardTmp
          .set(0, 0, -1)
          .applyQuaternion(viewerGizmoRef.current.quaternion)
          .normalize();
        liveViewerTargetTmp
          .copy(liveViewerPosTmp)
          .addScaledVector(liveForwardTmp, aimDist);
      } else {
        liveViewerTargetTmp.copy(storedTargetTmp);
      }
    } else {
      liveViewerPosTmp.copy(storedPosTmp);
      liveViewerTargetTmp.copy(storedTargetTmp);
    }

    const vPos = liveViewerPosTmp;
    const vTarget = liveViewerTargetTmp;
    vDirTmp.copy(vTarget).sub(vPos);
    if (vDirTmp.lengthSq() < 1e-6) vDirTmp.set(0, -0.3, -1);
    vDirTmp.normalize();

    // Sync world matrices before Pass 1
    scene.updateMatrixWorld();

    // =========================================================================
    // PASS 1: Dirty-Flagged Virtual Pseudo-Viewer Offscreen Depth Pass
    // =========================================================================
    const prevHelpersVis = helpersGroupRef.current?.visible ?? true;
    const prevTransformVis = transformWrapperRef.current?.visible ?? true;
    const forcePass1 = isGizmoDraggingRef.current || Boolean(stageAnimRef.current);
    const dynamicMaxDist = Math.max(VIEWER_MAX_DIST, vPos.length() * 2 + 300);

    if (forcePass1 || depthDirtyRef.current) {
      if (helpersGroupRef.current) helpersGroupRef.current.visible = false;
      if (isoAxesGroupRef.current) isoAxesGroupRef.current.visible = false;
      if (transformWrapperRef.current) transformWrapperRef.current.visible = false;
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(false, false, orthoZoom);
      }
      renderPass1IfDirty(gl, scene, vPos, vTarget, sec, dynamicMaxDist, forcePass1);
    }

    // Update shared Pass 2 uniforms on all solid materials
    viewerViewProjTmp.multiplyMatrices(
      pass1.dirCam.projectionMatrix,
      pass1.dirCam.matrixWorldInverse
    );
    const cosHalfFov = Math.cos(THREE.MathUtils.degToRad(viewer.fovDeg * 0.5));

    for (const mat of solidMaterialsRef.current.values()) {
      mat.uniforms.uViewerPos.value.copy(vPos);
      mat.uniforms.uViewerDir.value.copy(vDirTmp);
      mat.uniforms.uViewerMode.value = viewer.mode === 'omnidirectional' ? 0.0 : 1.0;
      mat.uniforms.uViewerCosHalfFov.value = cosHalfFov;
      (mat.uniforms.uViewerViewProj.value as THREE.Matrix4).copy(viewerViewProjTmp);
      mat.uniforms.uCubeDepthMap.value = pass1.cubeRT.texture;
      mat.uniforms.uDirDepthMap.value = pass1.dirRT.texture;
      mat.uniforms.uMaxDist.value = dynamicMaxDist;
      mat.uniforms.uHighlightStyle.value =
        viewer.highlightStyle === 'hatch_shadow' ? 1.0 : 0.0;
      mat.uniforms.uSectionEnabled.value = sec.enabled ? 1.0 : 0.0;
      mat.uniforms.uSectionOrigin.value.copy(sec.origin);
      mat.uniforms.uSectionNormal.value.copy(sec.normal);
    }

    // Helper to configure scissor & viewport in CSS pixels relative to canvas
    const setScissorRect = (rect: DOMRect) => {
      const x = rect.left - canvasRect.left;
      const y = canvasRect.bottom - rect.bottom;
      gl.setViewport(x, y, rect.width, rect.height);
      gl.setScissor(x, y, rect.width, rect.height);
      gl.setScissorTest(true);
    };

    // =========================================================================
    // VIEWPORT 1: Primary 3D Perspective Workspace
    // =========================================================================
    if (perspRect.width > 4 && perspRect.height > 4) {
      const perspCam = camera as THREE.PerspectiveCamera;
      const nextAspect = perspRect.width / perspRect.height;
      if (Math.abs(perspCam.aspect - nextAspect) > 1e-4) {
        perspCam.aspect = nextAspect;
        perspCam.updateProjectionMatrix();
      }
      const is2DMode = drafting.perspViewMode === 'drafting_2d';
      const showHiddenInPersp =
        drafting.showHiddenEdges &&
        (drafting.perspViewMode === 'shaded_hidden' || is2DMode);
      const drawPerspWebGLEdges = !drafting.useExactVectorHLR;

      if (helpersGroupRef.current) helpersGroupRef.current.visible = prevHelpersVis;
      if (perspGridPlanesRef.current) perspGridPlanesRef.current.visible = !is2DMode;
      if (transformWrapperRef.current) transformWrapperRef.current.visible = prevTransformVis;

      for (const mat of solidMaterialsRef.current.values()) {
        mat.uniforms.uIsDraftingFlat.value = is2DMode ? 1.0 : 0.0;
      }

      const camDistScale =
        220 /
        Math.max(
          45,
          perspCam.position.distanceTo(orbitRef.current?.target ?? new THREE.Vector3(0, 26, 52))
        );
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(drawPerspWebGLEdges, showHiddenInPersp, camDistScale);
      }

      perspCam.getWorldDirection(viewDirTmp);
      for (const updater of silhouetteUpdatersRef.current.values()) {
        updater(viewDirTmp, perspCam.position);
      }

      setScissorRect(perspRect);
      gl.setClearColor(is2DMode ? '#fafbfd' : '#e7edf4', 1);
      gl.clear(true, true, true);
      gl.render(scene, perspCam);
    }

    // Hide 3D-only helpers & TransformControls for orthographic & PiP viewports
    if (helpersGroupRef.current) helpersGroupRef.current.visible = false;
    if (transformWrapperRef.current) transformWrapperRef.current.visible = false;

    const halfH = ORTHO_BASE_HALF_HEIGHT / Math.max(0.2, orthoZoom);
    const drawEdgesIn2D = !drafting.useExactVectorHLR;

    // =========================================================================
    // VIEWPORT 2: Front View (Elevation — VP)
    // =========================================================================
    if (frontRect && frontRect.width > 4 && frontRect.height > 4) {
      const aspect = frontRect.width / frontRect.height;
      const halfW = halfH * aspect;
      pass1.frontCam.left = -halfW;
      pass1.frontCam.right = halfW;
      pass1.frontCam.top = halfH;
      pass1.frontCam.bottom = -halfH;
      pass1.frontCam.position.set(orthoPanX, orthoPanYFront, 400);
      pass1.frontCam.up.set(0, 1, 0);
      pass1.frontCam.lookAt(orthoPanX, orthoPanYFront, 0);
      pass1.frontCam.updateProjectionMatrix();
      pass1.frontCam.updateMatrixWorld();

      for (const mat of solidMaterialsRef.current.values()) {
        mat.uniforms.uIsDraftingFlat.value = drafting.showShadingIn2D ? 0.0 : 1.0;
      }
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(drawEdgesIn2D, drafting.showHiddenEdges, orthoZoom);
      }
      viewDirTmp.set(0, 0, -1);
      for (const updater of silhouetteUpdatersRef.current.values()) {
        updater(viewDirTmp);
      }

      setScissorRect(frontRect);
      gl.setClearColor('#fafbfd', 1);
      gl.clear(true, true, true);
      gl.render(scene, pass1.frontCam);
    }

    // =========================================================================
    // VIEWPORT 3: Top View (Plan — HP)
    // =========================================================================
    if (topRect && topRect.width > 4 && topRect.height > 4) {
      const aspect = topRect.width / topRect.height;
      const halfW = halfH * aspect;
      pass1.topCam.left = -halfW;
      pass1.topCam.right = halfW;
      pass1.topCam.top = halfH;
      pass1.topCam.bottom = -halfH;
      pass1.topCam.position.set(orthoPanX, 400, orthoPanYTop);
      pass1.topCam.up.set(0, 0, -1);
      pass1.topCam.lookAt(orthoPanX, 0, orthoPanYTop);
      pass1.topCam.updateProjectionMatrix();
      pass1.topCam.updateMatrixWorld();

      for (const mat of solidMaterialsRef.current.values()) {
        mat.uniforms.uIsDraftingFlat.value = drafting.showShadingIn2D ? 0.0 : 1.0;
      }
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(drawEdgesIn2D, drafting.showHiddenEdges, orthoZoom);
      }
      viewDirTmp.set(0, -1, 0);
      for (const updater of silhouetteUpdatersRef.current.values()) {
        updater(viewDirTmp);
      }

      setScissorRect(topRect);
      gl.setClearColor('#fafbfd', 1);
      gl.clear(true, true, true);
      gl.render(scene, pass1.topCam);
    }

    // =========================================================================
    // VIEWPORT 4: Optional True Pseudo-Viewer Picture-in-Picture (with Hidden Lines)
    // =========================================================================
    if (drafting.showTrueViewerPiP && pipRect && pipRect.width > 4 && pipRect.height > 4) {
      pass1.pipCam.fov = viewer.mode === 'cone_fov' ? viewer.fovDeg : 60;
      pass1.pipCam.aspect = pipRect.width / pipRect.height;
      pass1.pipCam.near = 1.0;
      pass1.pipCam.far = VIEWER_MAX_DIST;
      pass1.pipCam.position.copy(vPos);
      pass1.pipCam.up.set(0, 1, 0);
      pass1.pipCam.lookAt(vTarget);
      pass1.pipCam.updateProjectionMatrix();
      pass1.pipCam.updateMatrixWorld();

      for (const mat of solidMaterialsRef.current.values()) {
        mat.uniforms.uIsDraftingFlat.value = refs.pip2DMode ? 1.0 : 0.0;
      }
      const pipDistScale = 140 / Math.max(45, vPos.distanceTo(vTarget));
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(true, drafting.showHiddenEdges, pipDistScale);
      }
      pass1.pipCam.getWorldDirection(viewDirTmp);
      for (const updater of silhouetteUpdatersRef.current.values()) {
        updater(viewDirTmp, pass1.pipCam.position);
      }

      setScissorRect(pipRect);
      gl.setClearColor(refs.pip2DMode ? '#fafbfd' : '#dce4ef', 1);
      gl.clear(true, true, true);
      gl.render(scene, pass1.pipCam);
    }

    // =========================================================================
    // VIEWPORT 5: Dedicated Hideable Isometric View (Orthographic)
    // =========================================================================
    if (
      isometric.visible &&
      !refs.skipIsoRender &&
      isoRect &&
      isoRect.width > 4 &&
      isoRect.height > 4
    ) {
      const { center, radius } = computeVisibleBounds();
      const isoAspect = isoRect.width / isoRect.height;
      const isoHalfH = (radius * 1.25) / Math.max(0.25, refs.isoZoom);
      const isoHalfW = isoHalfH * isoAspect;
      isoCam.left = -isoHalfW;
      isoCam.right = isoHalfW;
      isoCam.top = isoHalfH;
      isoCam.bottom = -isoHalfH;
      isoCam.zoom = 1;

      const rawDir = ISO_DIR_VECTORS[isometric.direction];
      const dirVec = new THREE.Vector3(rawDir[0], rawDir[1], rawDir[2]).normalize();
      // Build screen-space right & up basis for isometric panning
      const isoRight = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), dirVec)
        .normalize();
      const isoUp = new THREE.Vector3().crossVectors(dirVec, isoRight).normalize();
      const pannedTarget = center
        .clone()
        .addScaledVector(isoRight, refs.isoPanX)
        .addScaledVector(isoUp, refs.isoPanY);

      isoCam.position.copy(pannedTarget).addScaledVector(dirVec, 450);
      isoCam.up.set(0, 1, 0);
      isoCam.lookAt(pannedTarget);
      isoCam.updateProjectionMatrix();
      isoCam.updateMatrixWorld();

      const isoIs2D = isometric.viewMode === 'drafting_2d';
      const isoShowHidden =
        isometric.showHiddenEdges &&
        (isometric.viewMode === 'shaded_hidden' || isoIs2D);
      const drawIsoWebGLEdges = !isometric.useExactVectorHLR;

      if (isoAxesGroupRef.current) {
        isoAxesGroupRef.current.visible = isometric.showAxes;
      }

      for (const mat of solidMaterialsRef.current.values()) {
        mat.uniforms.uIsDraftingFlat.value = isoIs2D ? 1.0 : 0.0;
      }
      for (const toggle of edgeTogglesRef.current.values()) {
        toggle(drawIsoWebGLEdges, isoShowHidden, refs.isoZoom);
      }
      isoCam.getWorldDirection(viewDirTmp);
      for (const updater of silhouetteUpdatersRef.current.values()) {
        updater(viewDirTmp);
      }

      setScissorRect(isoRect);
      gl.setClearColor(isoIs2D ? '#fafbfd' : '#eef3f8', 1);
      gl.clear(true, true, true);
      gl.render(scene, isoCam);

      if (isoAxesGroupRef.current) isoAxesGroupRef.current.visible = false;
    }

    // Restore visibility for pointer raycasting between frames
    if (helpersGroupRef.current) helpersGroupRef.current.visible = prevHelpersVis;
    if (perspGridPlanesRef.current) perspGridPlanesRef.current.visible = true;
    if (transformWrapperRef.current) transformWrapperRef.current.visible = prevTransformVis;
    gl.setScissorTest(false);
  }, 1);

  const secInfo = resolveSectionPlane(sectionPlane);

  const commitTransform = () => {
    if (!gizmoObj) return;
    if (transformTarget === 'viewer') {
      const p = gizmoObj.position;
      const nextPos: [number, number, number] = [
        Math.round(p.x * 10) / 10,
        Math.round(p.y * 10) / 10,
        Math.round(p.z * 10) / 10,
      ];
      if (gizmoMode === 'rotate') {
        const storedPos = new THREE.Vector3(...viewer.position);
        const storedTarget = new THREE.Vector3(...viewer.target);
        const dist = Math.max(20, storedPos.distanceTo(storedTarget));
        const forward = new THREE.Vector3(0, 0, -1)
          .applyQuaternion(gizmoObj.quaternion)
          .normalize();
        const nextTargetVec = p.clone().addScaledVector(forward, dist);
        updateViewer({
          position: nextPos,
          target: [
            Math.round(nextTargetVec.x * 10) / 10,
            Math.round(nextTargetVec.y * 10) / 10,
            Math.round(nextTargetVec.z * 10) / 10,
          ],
        });
      } else {
        updateViewer({ position: nextPos });
      }
    } else if (transformTarget === 'solid' && selectedSolidId) {
      const p = gizmoObj.position;
      const e = new THREE.Euler().setFromQuaternion(gizmoObj.quaternion, 'YXZ');
      updateSolidTransform(selectedSolidId, {
        position: [
          Math.round(p.x * 10) / 10,
          Math.round(p.y * 10) / 10,
          Math.round(p.z * 10) / 10,
        ],
        rotationDeg: [
          Math.round(THREE.MathUtils.radToDeg(e.x) * 10) / 10,
          Math.round(THREE.MathUtils.radToDeg(e.y) * 10) / 10,
          Math.round(THREE.MathUtils.radToDeg(e.z) * 10) / 10,
        ],
      });
    }
    refs.onPerspSettle();
  };

  const computeVisibleBounds = useCallback(() => {
    const box = new THREE.Box3();
    for (const grp of solidGroupsRef.current.values()) {
      if (grp.visible) {
        grp.updateMatrixWorld(true);
        box.expandByObject(grp);
      }
    }
    if (box.isEmpty()) {
      return {
        center: new THREE.Vector3(0, 26, 52),
        radius: 62,
      };
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    return {
      center,
      radius: Math.max(45, size.length() * 0.55),
    };
  }, []);

  const orbitInitializedRef = useRef(false);
  useEffect(() => {
    if (orbitRef.current && !orbitInitializedRef.current) {
      orbitRef.current.target.set(0, 26, 52);
      orbitRef.current.update();
      orbitInitializedRef.current = true;
    }
  }, [refs.perspEl]);

  useEffect(() => {
    refs.registerPerspReset(() => {
      const { center, radius } = computeVisibleBounds();
      const perspCam = camera as THREE.PerspectiveCamera;
      const dir = new THREE.Vector3(148, 96, 136).normalize();
      const dist =
        (radius / Math.tan(THREE.MathUtils.degToRad(perspCam.fov * 0.5))) * 1.35;
      perspCam.position.copy(center).addScaledVector(dir, dist);
      if (orbitRef.current) {
        orbitRef.current.target.copy(center);
        orbitRef.current.update();
      }
      refs.onPerspSettle();
    });
  }, [camera, refs, computeVisibleBounds]);

  return (
    <>
      {refs.perspEl && (
        <OrbitControls
          makeDefault
          ref={orbitRef}
          domElement={refs.perspEl}
          enableDamping
          dampingFactor={0.08}
          onEnd={() => refs.onPerspSettle()}
        />
      )}

      {/* All Parametric Solids */}
      {solids.map((solid) => (
        <SolidSceneObject
          key={solid.id}
          solid={solid}
          isSelected={solid.id === selectedSolidId}
          onSelect={selectSolid}
          registerGroupRef={registerGroupRef}
          registerMaterial={registerMaterial}
          registerSilhouetteUpdater={registerSilhouetteUpdater}
          registerEdgeToggle={registerEdgeToggle}
        />
      ))}

      {/* Section Cut Cap + 45-degree Engineering Hatch (Visible in ALL Viewports) */}
      {secInfo.enabled && sectionSlice && (
        <group ref={sectionCapGroupRef}>
          <mesh geometry={sectionSlice.capMeshGeometry}>
            <meshBasicMaterial
              color="#fef2f2"
              side={THREE.DoubleSide}
              transparent
              opacity={0.82}
            />
          </mesh>
          <lineSegments geometry={sectionSlice.boundaryLinesGeometry} renderOrder={4}>
            <lineBasicMaterial color="#991b1b" />
          </lineSegments>
          <lineSegments geometry={sectionSlice.hatchLinesGeometry} renderOrder={4}>
            <lineBasicMaterial color="#dc2626" />
          </lineSegments>
        </group>
      )}

      {/* 3D-Only Helpers: Reference Planes (HP/VP), mm Grid, XY Axis, Viewer Gizmo, Sight Rays */}
      <group ref={helpersGroupRef}>
        <group ref={perspGridPlanesRef}>
          {drafting.showGrid && (
            <gridHelper args={[320, 32, '#94a3b8', '#cbd5e1']} position={[0, 0.02, 80]} />
          )}

          {/* Horizontal Plane (HP: Y = 0, Z >= 0) */}
          {drafting.showHPPlane && (
            <mesh position={[0, 0, 80]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[320, 160]} />
              <meshBasicMaterial
                color="#0284c7"
                transparent
                opacity={0.08}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}

          {/* Vertical Plane (VP: Z = 0, Y >= 0) */}
          {drafting.showVPPlane && (
            <mesh position={[0, 75, 0]}>
              <planeGeometry args={[320, 150]} />
              <meshBasicMaterial
                color="#0f766e"
                transparent
                opacity={0.08}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>

        {/* 3D Reference Line X-Y along +X axis (Y = 0, Z = 0) */}
        <lineSegments>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              args={[new Float32Array([-160, 0.1, 0.1, 160, 0.1, 0.1]), 3]}
            />
          </bufferGeometry>
          <lineBasicMaterial color="#0f172a" />
        </lineSegments>

        {/* Cutting Plane Translucent Guide in 3D */}
        {secInfo.enabled && (
          <group
            position={secInfo.origin}
            quaternion={new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 0, 1),
              secInfo.normal
            )}
          >
            <mesh>
              <planeGeometry args={[180, 180]} />
              <meshBasicMaterial
                color="#ef4444"
                transparent
                opacity={0.09}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        )}

        {/* Draggable & Rotatable Virtual Pseudo-Viewer ("Eye / Station Point") Gizmo */}
        <group
          ref={viewerGizmoRef}
          position={viewer.position}
          onClick={(e) => {
            e.stopPropagation();
            setTransformTarget('viewer');
          }}
        >
          <mesh>
            <sphereGeometry args={[5.2, 24, 16]} />
            <meshBasicMaterial
              color={transformTarget === 'viewer' ? '#0284c7' : '#0f172a'}
            />
          </mesh>
          <mesh>
            <sphereGeometry args={[8.5, 20, 14]} />
            <meshBasicMaterial
              color="#0ea5e9"
              wireframe
              transparent
              opacity={0.45}
            />
          </mesh>
          {/* Directional Eye/Camera Sight Pyramid pointing toward local -Z */}
          <mesh position={[0, 0, -10]} rotation={[Math.PI / 2, Math.PI / 4, 0]}>
            <coneGeometry args={[5.5, 11, 4]} />
            <meshBasicMaterial
              color={transformTarget === 'viewer' ? '#0284c7' : '#334155'}
              wireframe
            />
          </mesh>
          {/* Gaze Cone Wireframe (cone_fov mode) */}
          {viewer.mode === 'cone_fov' && (
            <lineSegments geometry={localGazeConeGeo}>
              <lineBasicMaterial color="#0284c7" transparent opacity={0.55} />
            </lineSegments>
          )}
        </group>

        {/* Sight Rays to Selected Solid Vertices */}
        {(viewer.showSightRays || (perspectiveRig.enabled && perspectiveRig.showVisualRays)) && (
          <lineSegments geometry={sightRaysGeo}>
            <lineBasicMaterial color="#0ea5e9" transparent opacity={0.48} />
          </lineSegments>
        )}

        {/* Perspective Visual-Ray Rig: Picture Plane (PP), Ground Line (GL), Horizon Line (HL) */}
        {perspectiveRig.enabled && (
          <group position={[0, 0, perspectiveRig.ppOffsetZ]}>
            <mesh position={[0, 50, 0]}>
              <planeGeometry args={[220, 120]} />
              <meshBasicMaterial
                color="#818cf8"
                transparent
                opacity={0.14}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            {/* Ground Line (GL) */}
            <mesh position={[0, perspectiveRig.groundY, 0.2]}>
              <boxGeometry args={[220, 0.8, 0.4]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            {/* Horizon Line (HL) */}
            <mesh position={[0, perspectiveRig.horizonY, 0.2]}>
              <boxGeometry args={[220, 0.8, 0.4]} />
              <meshBasicMaterial color="#4f46e5" />
            </mesh>
          </group>
        )}
      </group>

      {/* Isometric-only Reference Axis Triad */}
      <group ref={isoAxesGroupRef} visible={false}>
        <axesHelper args={[55]} position={[0, 0.2, 0]} />
      </group>

      {/* TransformControls Gizmo (Active in 3D Perspective Viewport for BOTH Solid & Viewer) */}
      <group ref={transformWrapperRef}>
        {gizmoObj && refs.perspEl && (
          <TransformControls
            object={gizmoObj}
            domElement={refs.perspEl}
            mode={gizmoMode}
            space={transformTarget === 'viewer' && gizmoMode === 'rotate' ? 'local' : 'world'}
            size={0.95}
            onChange={clampGizmoToFirstQuadrant}
            onMouseDown={() => {
              isGizmoDraggingRef.current = true;
              if (orbitRef.current) orbitRef.current.enabled = false;
              useSceneStore.temporal.getState().pause();
            }}
            onMouseUp={() => {
              clampGizmoToFirstQuadrant();
              isGizmoDraggingRef.current = false;
              if (orbitRef.current) orbitRef.current.enabled = true;
              useSceneStore.temporal.getState().resume();
              commitTransform();
            }}
          />
        )}
      </group>
    </>
  );
}

export function ViewportWorkspace() {
  const perspRef = useRef<HTMLDivElement | null>(null);
  const [perspEl, setPerspEl] = useState<HTMLDivElement | null>(null);
  const isoRef = useRef<HTMLDivElement | null>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const perspCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const isoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const perspResetRef = useRef<(() => void) | null>(null);

  const handlePerspRef = useCallback((el: HTMLDivElement | null) => {
    perspRef.current = el;
    setPerspEl(el);
  }, []);

  const solids = useSceneStore((s) => s.solids);
  const viewer = useSceneStore((s) => s.viewer);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const isometric = useSceneStore((s) => s.isometric);
  const stepper = useSceneStore((s) => s.stepper);
  const transformTarget = useSceneStore((s) => s.transformTarget);
  const gizmoMode = useSceneStore((s) => s.gizmoMode);
  const orthoZoom = useSceneStore((s) => s.orthoZoom);
  const orthoPanX = useSceneStore((s) => s.orthoPanX);
  const orthoPanYFront = useSceneStore((s) => s.orthoPanYFront);
  const orthoPanYTop = useSceneStore((s) => s.orthoPanYTop);

  const setTransformTarget = useSceneStore((s) => s.setTransformTarget);
  const setGizmoMode = useSceneStore((s) => s.setGizmoMode);
  const updateDrafting = useSceneStore((s) => s.updateDrafting);
  const updateIsometric = useSceneStore((s) => s.updateIsometric);
  const updateViewer = useSceneStore((s) => s.updateViewer);
  const setActiveStageIndex = useSceneStore((s) => s.setActiveStageIndex);
  const setOrthoCameraView = useSceneStore((s) => s.setOrthoCameraView);
  const resetOrthoCameraView = useSceneStore((s) => s.resetOrthoCameraView);

  const [pip2DMode, setPip2DMode] = useState(false);
  const bottomLeftTab = useSceneStore((s) => s.bottomLeftTab);
  const setBottomLeftTab = useSceneStore((s) => s.setBottomLeftTab);
  const [isoSettingsOpen, setIsoSettingsOpen] = useState(false);
  const [isoZoom, setIsoZoom] = useState(1.0);
  const [isoPanX, setIsoPanX] = useState(0);
  const [isoPanY, setIsoPanY] = useState(0);
  const [sheetMetrics, setSheetMetrics] = useState<SheetGeometryMetrics | null>(null);
  const [perspSize, setPerspSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [isoSize, setIsoSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [perspCamTick, setPerspCamTick] = useState(0);
  const [isoCamTick, setIsoCamTick] = useState(0);

  const handlePerspCameraReady = useCallback((cam: THREE.PerspectiveCamera) => {
    perspCameraRef.current = cam;
    setPerspCamTick((t) => t + 1);
  }, []);

  const handleIsoCameraReady = useCallback((cam: THREE.OrthographicCamera) => {
    isoCameraRef.current = cam;
    setIsoCamTick((t) => t + 1);
  }, []);

  const handlePerspSettle = useCallback(() => {
    setPerspCamTick((t) => t + 1);
  }, []);

  const handleIsoSettle = useCallback(() => {
    setIsoCamTick((t) => t + 1);
  }, []);

  const registerPerspReset = useCallback((fn: () => void) => {
    perspResetRef.current = fn;
  }, []);

  const resetIsoView = useCallback(() => {
    setIsoZoom(1.0);
    setIsoPanX(0);
    setIsoPanY(0);
    setIsoCamTick((t) => t + 1);
  }, []);

  // Keyboard shortcuts: G = Move, R = Rotate, V = Toggle Solid/Viewer SP, I = Toggle Isometric Viewport
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'g') {
        setGizmoMode('translate');
      } else if (k === 'r') {
        setGizmoMode('rotate');
      } else if (k === 'v') {
        setTransformTarget(transformTarget === 'viewer' ? 'solid' : 'viewer');
      } else if (k === 'i') {
        updateIsometric({ visible: !isometric.visible });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setGizmoMode, setTransformTarget, transformTarget, updateIsometric, isometric.visible]);

  const measureLayout = useCallback(() => {
    const pEl = perspRef.current;
    if (pEl) {
      const pR = pEl.getBoundingClientRect();
      if (pR.width > 10 && pR.height > 10) {
        setPerspSize((prev) =>
          Math.abs(prev.width - pR.width) < 1 && Math.abs(prev.height - pR.height) < 1
            ? prev
            : { width: pR.width, height: pR.height }
        );
      }
    }

    const iEl = isoRef.current;
    if (iEl) {
      const iR = iEl.getBoundingClientRect();
      if (iR.width > 10 && iR.height > 10) {
        setIsoSize((prev) =>
          Math.abs(prev.width - iR.width) < 1 && Math.abs(prev.height - iR.height) < 1
            ? prev
            : { width: iR.width, height: iR.height }
        );
      }
    }

    const sEl = sheetRef.current;
    const fEl = frontRef.current;
    const tEl = topRef.current;
    if (!sEl || !fEl || !tEl) return;
    const sR = sEl.getBoundingClientRect();
    const fR = fEl.getBoundingClientRect();
    const tR = tEl.getBoundingClientRect();
    if (sR.width < 10 || sR.height < 10) return;

    const frontRect = {
      left: fR.left - sR.left,
      top: fR.top - sR.top,
      width: fR.width,
      height: fR.height,
    };
    const topRect = {
      left: tR.left - sR.left,
      top: tR.top - sR.top,
      width: tR.width,
      height: tR.height,
    };
    setSheetMetrics({
      sheetWidth: sR.width,
      sheetHeight: sR.height,
      frontRect,
      topRect,
      xyLineY: (frontRect.top + frontRect.height + topRect.top) * 0.5,
    });
  }, []);

  useEffect(() => {
    measureLayout();
    const ro = new ResizeObserver(measureLayout);
    if (perspRef.current) ro.observe(perspRef.current);
    if (isoRef.current) ro.observe(isoRef.current);
    if (sheetRef.current) ro.observe(sheetRef.current);
    if (frontRef.current) ro.observe(frontRef.current);
    if (topRef.current) ro.observe(topRef.current);
    window.addEventListener('resize', measureLayout);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureLayout);
    };
  }, [measureLayout, isometric.visible]);

  // Exact BVH HLR computation for Front & Top Views
  const hlrResult: DualHLRResult | null = useMemo(() => {
    if (!drafting.useExactVectorHLR) return null;
    return computeExactDualHLR(solids, sectionPlane);
  }, [drafting.useExactVectorHLR, solids, sectionPlane]);

  // Exact BVH HLR computation for Profile Side View (when toggled)
  const sideHlrResult = useMemo(() => {
    if (!drafting.showSideView) return null;
    return computeExactSideViewHLR(solids, sectionPlane);
  }, [drafting.showSideView, solids, sectionPlane]);

  // Exact BVH HLR & vertex labels for Perspective View when in 2D View or BVH HLR mode
  const perspHlrResult: PerspectiveHLRResult | null = useMemo(() => {
    const cam = perspCameraRef.current;
    const needsOverlay =
      drafting.useExactVectorHLR || drafting.perspViewMode === 'drafting_2d';
    if (!needsOverlay || !cam || perspSize.width < 10 || perspSize.height < 10) {
      return null;
    }
    return computeExactPerspectiveHLR(
      solids,
      sectionPlane,
      cam,
      perspSize.width,
      perspSize.height
    );
  }, [
    drafting.useExactVectorHLR,
    drafting.perspViewMode,
    solids,
    sectionPlane,
    perspSize,
    perspCamTick,
  ]);

  // Exact BVH HLR & vertex labels for Dedicated Isometric Viewport
  const isoHlrResult: PerspectiveHLRResult | null = useMemo(() => {
    const cam = isoCameraRef.current;
    const needsOverlay =
      isometric.visible && (isometric.useExactVectorHLR || isometric.showLabels);
    if (!needsOverlay || !cam || isoSize.width < 10 || isoSize.height < 10) {
      return null;
    }
    // Ensure isoCam matrix & projection match latest direction/zoom/pan before BVH raycast
    const box = new THREE.Box3();
    for (const solid of solids) {
      if (!solid.visible) continue;
      const asset = buildSolidAsset(solid);
      const mat = buildSolidWorldMatrix(solid);
      const g = asset.geometry.clone();
      g.applyMatrix4(mat);
      g.computeBoundingBox();
      if (g.boundingBox) box.union(g.boundingBox);
      g.dispose();
      disposeSolidAsset(asset);
    }
    const center = box.isEmpty()
      ? new THREE.Vector3(0, 26, 52)
      : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty()
      ? new THREE.Vector3(60, 60, 60)
      : box.getSize(new THREE.Vector3());
    const radius = Math.max(45, size.length() * 0.55);
    const isoAspect = isoSize.width / isoSize.height;
    const isoHalfH = (radius * 1.25) / Math.max(0.25, isoZoom);
    const isoHalfW = isoHalfH * isoAspect;
    cam.left = -isoHalfW;
    cam.right = isoHalfW;
    cam.top = isoHalfH;
    cam.bottom = -isoHalfH;
    cam.zoom = 1;
    const rawDir = ISO_DIR_VECTORS[isometric.direction];
    const dirVec = new THREE.Vector3(rawDir[0], rawDir[1], rawDir[2]).normalize();
    const isoRight = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 1, 0), dirVec)
      .normalize();
    const isoUp = new THREE.Vector3().crossVectors(dirVec, isoRight).normalize();
    const pannedTarget = center
      .clone()
      .addScaledVector(isoRight, isoPanX)
      .addScaledVector(isoUp, isoPanY);
    cam.position.copy(pannedTarget).addScaledVector(dirVec, 450);
    cam.up.set(0, 1, 0);
    cam.lookAt(pannedTarget);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    return computeExactPerspectiveHLR(
      solids,
      sectionPlane,
      cam,
      isoSize.width,
      isoSize.height
    );
  }, [
    isometric.visible,
    isometric.useExactVectorHLR,
    isometric.showLabels,
    isometric.direction,
    solids,
    sectionPlane,
    isoSize,
    isoZoom,
    isoPanX,
    isoPanY,
    isoCamTick,
  ]);

  // Isometric pan/zoom mouse handlers
  const isoDragRef = useRef<{ lastX: number; lastY: number } | null>(null);

  const handleIsoWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    setIsoZoom((z) => THREE.MathUtils.clamp(z * factor, 0.35, 4.0));
  }, []);

  const handleIsoPointerDown = useCallback((e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    isoDragRef.current = { lastX: e.clientX, lastY: e.clientY };
  }, []);

  const handleIsoPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isoDragRef.current || isoSize.height < 10) return;
      const dx = e.clientX - isoDragRef.current.lastX;
      const dy = e.clientY - isoDragRef.current.lastY;
      isoDragRef.current.lastX = e.clientX;
      isoDragRef.current.lastY = e.clientY;
      const mmPerPx = (160 / Math.max(0.25, isoZoom)) / isoSize.height;
      setIsoPanX((x) => x + dx * mmPerPx);
      setIsoPanY((y) => y + dy * mmPerPx);
    },
    [isoZoom, isoSize.height]
  );

  const handleIsoPointerUp = useCallback(() => {
    isoDragRef.current = null;
  }, []);

  // Synchronized 2D pan/zoom handlers for Front View & Top View
  const dragRef = useRef<{
    view: 'front' | 'top';
    lastX: number;
    lastY: number;
  } | null>(null);

  const handle2DWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      const nextZoom = THREE.MathUtils.clamp(orthoZoom * factor, 0.35, 4.0);
      setOrthoCameraView({ orthoZoom: nextZoom });
    },
    [orthoZoom, setOrthoCameraView]
  );

  const handle2DPointerDown = useCallback(
    (view: 'front' | 'top', e: React.PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = { view, lastX: e.clientX, lastY: e.clientY };
    },
    []
  );

  const handle2DPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragRef.current || !sheetMetrics) return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;

      const halfH = ORTHO_BASE_HALF_HEIGHT / Math.max(0.2, orthoZoom);
      const paneH = Math.max(1, sheetMetrics.frontRect.height);
      const mmPerPx = (2 * halfH) / paneH;

      const nextPanX = orthoPanX - dx * mmPerPx;
      if (dragRef.current.view === 'front') {
        setOrthoCameraView({
          orthoPanX: nextPanX,
          orthoPanYFront: orthoPanYFront + dy * mmPerPx,
        });
      } else {
        setOrthoCameraView({
          orthoPanX: nextPanX,
          orthoPanYTop: orthoPanYTop - dy * mmPerPx,
        });
      }
    },
    [sheetMetrics, orthoZoom, orthoPanX, orthoPanYFront, orthoPanYTop, setOrthoCameraView]
  );

  const handle2DPointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  // Direct Mouse Aim / Orbit inside Pseudo-Viewer POV PiP
  const pipDragRef = useRef<{
    mode: 'aim' | 'orbit';
    lastX: number;
    lastY: number;
  } | null>(null);

  const handlePipPointerDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const mode = e.shiftKey || e.button === 2 ? 'orbit' : 'aim';
    pipDragRef.current = { mode, lastX: e.clientX, lastY: e.clientY };
    useSceneStore.temporal.getState().pause();
  }, []);

  const handlePipPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!pipDragRef.current) return;
      e.stopPropagation();
      const dx = e.clientX - pipDragRef.current.lastX;
      const dy = e.clientY - pipDragRef.current.lastY;
      pipDragRef.current.lastX = e.clientX;
      pipDragRef.current.lastY = e.clientY;

      const vPos = new THREE.Vector3(...viewer.position);
      const vTarget = new THREE.Vector3(...viewer.target);

      if (pipDragRef.current.mode === 'aim') {
        const offset = vTarget.clone().sub(vPos);
        if (offset.lengthSq() < 1e-4) offset.set(0, -10, -40);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx * 0.008;
        sph.phi = THREE.MathUtils.clamp(sph.phi - dy * 0.008, 0.08, Math.PI - 0.08);
        offset.setFromSpherical(sph);
        const nextTarget = vPos.clone().add(offset);
        updateViewer({
          target: [
            Math.round(nextTarget.x * 10) / 10,
            Math.round(nextTarget.y * 10) / 10,
            Math.round(nextTarget.z * 10) / 10,
          ],
        });
      } else {
        const offset = vPos.clone().sub(vTarget);
        if (offset.lengthSq() < 1e-4) offset.set(40, 40, 40);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx * 0.008;
        sph.phi = THREE.MathUtils.clamp(sph.phi - dy * 0.008, 0.08, Math.PI - 0.08);
        offset.setFromSpherical(sph);
        const nextPos = vTarget.clone().add(offset);
        updateViewer({
          position: [
            Math.round(nextPos.x * 10) / 10,
            Math.round(nextPos.y * 10) / 10,
            Math.round(nextPos.z * 10) / 10,
          ],
        });
      }
    },
    [viewer.position, viewer.target, updateViewer]
  );

  const handlePipPointerUp = useCallback((e: React.PointerEvent) => {
    if (!pipDragRef.current) return;
    e.stopPropagation();
    pipDragRef.current = null;
    useSceneStore.temporal.getState().resume();
  }, []);

  const handlePipWheel = useCallback(
    (e: React.WheelEvent) => {
      e.stopPropagation();
      if (viewer.mode === 'cone_fov') {
        const nextFov = THREE.MathUtils.clamp(
          viewer.fovDeg + (e.deltaY > 0 ? 3 : -3),
          20,
          110
        );
        updateViewer({ fovDeg: nextFov });
      } else {
        const vPos = new THREE.Vector3(...viewer.position);
        const vTarget = new THREE.Vector3(...viewer.target);
        const dir = vPos.clone().sub(vTarget);
        const dist = dir.length();
        if (dist > 1e-3) {
          const nextDist = THREE.MathUtils.clamp(dist + (e.deltaY > 0 ? 8 : -8), 25, 340);
          dir.normalize().multiplyScalar(nextDist);
          const nextPos = vTarget.add(dir);
          updateViewer({
            position: [
              Math.round(nextPos.x * 10) / 10,
              Math.round(nextPos.y * 10) / 10,
              Math.round(nextPos.z * 10) / 10,
            ],
          });
        }
      }
    },
    [viewer.mode, viewer.fovDeg, viewer.position, viewer.target, updateViewer]
  );

  const sceneControllerRefs = useMemo<ViewportRefs>(
    () => ({
      perspRef,
      isoRef,
      frontRef,
      topRef,
      pipRef,
      perspEl,
      pip2DMode,
      skipIsoRender: bottomLeftTab === 'true_shape',
      isoZoom,
      isoPanX,
      isoPanY,
      onPerspCameraReady: handlePerspCameraReady,
      onIsoCameraReady: handleIsoCameraReady,
      onPerspSettle: handlePerspSettle,
      onIsoSettle: handleIsoSettle,
      registerPerspReset,
    }),
    [
      perspEl,
      pip2DMode,
      bottomLeftTab,
      isoZoom,
      isoPanX,
      isoPanY,
      handlePerspCameraReady,
      handleIsoCameraReady,
      handlePerspSettle,
      handleIsoSettle,
      registerPerspReset,
    ]
  );

  const perspModeOptions: Array<{ mode: PerspViewMode; label: string }> = [
    { mode: 'shaded', label: '3D Shaded' },
    { mode: 'shaded_hidden', label: 'Shaded + Hidden' },
    { mode: 'drafting_2d', label: '2D View' },
  ];

  const isoModeOptions: Array<{ mode: PerspViewMode; label: string }> = [
    { mode: 'shaded', label: 'Shaded' },
    { mode: 'shaded_hidden', label: 'Hidden' },
    { mode: 'drafting_2d', label: '2D' },
  ];

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-slate-200">
      {/* Shared Single WebGL Context */}
      <div className="absolute inset-0">
        <Canvas
          dpr={[1, 2]}
          camera={{ fov: 42, near: 0.5, far: 2000, position: [148, 122, 188] }}
          gl={{ antialias: true, stencil: true, powerPreference: 'high-performance' }}
        >
          <SceneController refs={sceneControllerRefs} />
        </Canvas>
      </div>

      {/* Multi-Viewport Layout Overlay */}
      <div className="relative z-10 flex w-full h-full pointer-events-none">
        {/* LEFT (~58%): Stacked 3D Perspective + Hideable Isometric View */}
        <div className="w-[58%] h-full flex flex-col border-r border-slate-300/90 pointer-events-none">
          {/* TOP-LEFT: 3D Perspective Workspace */}
          <div
            ref={handlePerspRef}
            className={`relative w-full pointer-events-auto ${
              isometric.visible ? 'h-[58%] border-b border-slate-300/90' : 'h-full'
            }`}
          >
            {/* SVG Overlay for Perspective BVH HLR & 2D View Labels */}
            <PerspOverlay2D
              width={perspSize.width}
              height={perspSize.height}
              drafting={drafting}
              hlrResult={perspHlrResult}
            />

            {/* Top-Left 3D Header, Gizmo Controls & View Style Switcher */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-center gap-1.5 z-20"
            >
              <div className="flex items-center gap-2 rounded-md bg-white/92 backdrop-blur px-2.5 py-1 shadow-sm border border-slate-200/90">
                <span
                  className={`h-2 w-2 rounded-full ${
                    drafting.perspViewMode === 'drafting_2d' ? 'bg-slate-900' : 'bg-sky-600'
                  }`}
                />
                <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-800">
                  {drafting.perspViewMode === 'drafting_2d'
                    ? 'Perspective (2D HLR)'
                    : '3D Perspective'}
                </span>
                {perspHlrResult && drafting.useExactVectorHLR && (
                  <span className="font-mono-num text-[9.5px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded">
                    BVH {perspHlrResult.computeMs}ms
                  </span>
                )}
              </div>

              {/* Gizmo Target & Move/Rotate Controls (Both Solid & Viewer SP!) */}
              <div className="flex items-center rounded-md bg-white/92 backdrop-blur p-0.5 shadow-sm border border-slate-200/90 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTransformTarget('solid')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    transformTarget === 'solid'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Solid
                </button>
                <button
                  type="button"
                  onClick={() => setTransformTarget('viewer')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    transformTarget === 'viewer'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Viewer SP
                </button>
                <span className="mx-1 h-3.5 w-px bg-slate-200" />
                <button
                  type="button"
                  title="Move with mouse gizmo (G)"
                  onClick={() => setGizmoMode('translate')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    gizmoMode === 'translate'
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Move
                </button>
                <button
                  type="button"
                  title="Rotate with mouse gizmo (R)"
                  onClick={() => setGizmoMode('rotate')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    gizmoMode === 'rotate'
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Rotate
                </button>
              </div>

              {/* Perspective Style: 3D Shaded | Shaded + Hidden | 2D View */}
              <div className="flex items-center rounded-md bg-white/92 backdrop-blur p-0.5 shadow-sm border border-slate-200/90 text-[11px]">
                {perspModeOptions.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => updateDrafting({ perspViewMode: opt.mode })}
                    className={`px-2 py-1 rounded font-medium transition-colors ${
                      drafting.perspViewMode === opt.mode
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => perspResetRef.current?.()}
                title="Frame visible solids in 3D perspective"
                className="rounded-md bg-white/92 hover:bg-white border border-slate-200/90 px-2 py-1 text-[11px] font-medium text-slate-700 shadow-sm transition-colors"
              >
                Fit 3D
              </button>
            </div>

            {/* Bottom-Left: Interactive True Pseudo-Viewer Picture-in-Picture (with Hidden Lines) */}
            {drafting.showTrueViewerPiP && (
              <div
                onPointerDown={handlePipPointerDown}
                onPointerMove={handlePipPointerMove}
                onPointerUp={handlePipPointerUp}
                onPointerCancel={handlePipPointerUp}
                onWheel={handlePipWheel}
                onContextMenu={(e) => e.preventDefault()}
                title="Drag to rotate viewer aim • Shift+Drag to orbit Station Point • Scroll to zoom/FOV"
                className="pointer-events-auto absolute bottom-2.5 left-2.5 w-52 h-36 rounded-lg overflow-hidden border border-slate-400/80 shadow-lg bg-transparent flex flex-col z-20 cursor-grab active:cursor-grabbing"
              >
                <div className="h-5 px-2 bg-slate-900/90 text-white flex items-center justify-between text-[10px] font-medium tracking-wide uppercase">
                  <span>Pseudo-Viewer POV</span>
                  <div
                    className="flex items-center gap-1.5"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setPip2DMode((v) => !v)}
                      title="Toggle flat 2D hidden-line style in Pseudo-Viewer POV"
                      className={`px-1.5 py-0.2 rounded text-[9px] font-semibold transition-colors ${
                        pip2DMode
                          ? 'bg-sky-500 text-white'
                          : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                      }`}
                    >
                      2D
                    </button>
                    <span className="font-mono-num text-sky-300">
                      {viewer.mode === 'omnidirectional' ? '360° SP' : `${viewer.fovDeg}° FOV`}
                    </span>
                  </div>
                </div>
                <div ref={pipRef} className="flex-1 w-full" />
              </div>
            )}

            {/* Floating Multi-Stage Projection Stepper Bar */}
            {stepper.enabled && stepper.stages.length > 0 && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-lg bg-white/95 backdrop-blur px-2 py-1 shadow-md border border-indigo-200 z-25"
              >
                <button
                  type="button"
                  disabled={stepper.activeStageIndex <= 0}
                  onClick={() => setActiveStageIndex(stepper.activeStageIndex - 1)}
                  className="px-1.5 py-0.5 rounded text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  ‹ Prev
                </button>
                {stepper.stages.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setActiveStageIndex(idx)}
                    title={st.title}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-semibold transition-colors ${
                      idx === stepper.activeStageIndex
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Stage {idx + 1}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={stepper.activeStageIndex >= stepper.stages.length - 1}
                  onClick={() => setActiveStageIndex(stepper.activeStageIndex + 1)}
                  className="px-1.5 py-0.5 rounded text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  Next ›
                </button>
              </div>
            )}

            {/* Bottom-Right: Real-Time Visibility Key Legend */}
            {drafting.perspViewMode !== 'drafting_2d' && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute bottom-2.5 right-2.5 rounded-md bg-white/92 backdrop-blur px-2.5 py-1.5 shadow-sm border border-slate-200/90 text-[10px] text-slate-700 space-y-0.5 z-20"
              >
                <div className="font-semibold text-[9.5px] uppercase tracking-wider text-slate-500 mb-0.5">
                  Viewer Line-of-Sight Key
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#6bb5f5] border border-slate-400/60" />
                  <span>Visible to Viewer</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#f09e3d] border border-slate-400/60" />
                  <span>Self-Shadowed (Back)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-xs border border-slate-400/60"
                    style={{
                      background:
                        viewer.highlightStyle === 'hatch_shadow'
                          ? 'repeating-linear-gradient(-45deg, #d63840, #d63840 2px, #731219 2px, #731219 4px)'
                          : '#d63840',
                    }}
                  />
                  <span>Cast-Occluded</span>
                </div>
                {viewer.mode === 'cone_fov' && (
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#8fa1b8] border border-slate-400/60" />
                    <span>Outside Gaze Cone</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* BOTTOM-LEFT: Dedicated Hideable Isometric Viewport & True Shape Tab */}
          {isometric.visible && (
            <div
              ref={isoRef}
              onWheel={bottomLeftTab === 'isometric' ? handleIsoWheel : undefined}
              onPointerDown={bottomLeftTab === 'isometric' ? handleIsoPointerDown : undefined}
              onPointerMove={bottomLeftTab === 'isometric' ? handleIsoPointerMove : undefined}
              onPointerUp={bottomLeftTab === 'isometric' ? handleIsoPointerUp : undefined}
              onPointerCancel={bottomLeftTab === 'isometric' ? handleIsoPointerUp : undefined}
              onDoubleClick={bottomLeftTab === 'isometric' ? resetIsoView : undefined}
              title={
                bottomLeftTab === 'isometric'
                  ? 'Drag to pan Isometric view • Scroll to zoom • Double-click to Fit'
                  : undefined
              }
              className={`relative w-full h-[42%] pointer-events-auto ${
                bottomLeftTab === 'isometric' ? 'cursor-grab active:cursor-grabbing' : 'bg-white'
              }`}
            >
              {/* True Shape / Auxiliary View Tab */}
              {bottomLeftTab === 'true_shape' && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className="absolute inset-0 z-30 pt-9 bg-white"
                >
                  <TrueShapePanel />
                </div>
              )}

              {/* SVG Overlay for Isometric BVH HLR & Labels */}
              {bottomLeftTab === 'isometric' && (
                <PerspOverlay2D
                  width={isoSize.width}
                  height={isoSize.height}
                  drafting={drafting}
                  hlrResult={isoHlrResult}
                  showVectorsOverride={isometric.useExactVectorHLR}
                  showLabelsOverride={isometric.showLabels}
                  showHiddenOverride={
                    isometric.showHiddenEdges &&
                    (isometric.viewMode === 'shaded_hidden' ||
                      isometric.viewMode === 'drafting_2d')
                  }
                />
              )}

              {/* Bottom-Left Header & Independent Settings Controls */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute top-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5 z-40"
              >
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center rounded-md bg-white/95 backdrop-blur p-0.5 shadow-sm border border-slate-200/90 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setBottomLeftTab('isometric')}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded font-semibold uppercase tracking-wider transition-colors ${
                        bottomLeftTab === 'isometric'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Isometric
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsoSettingsOpen(false);
                        setBottomLeftTab('true_shape');
                      }}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded font-semibold uppercase tracking-wider transition-colors ${
                        bottomLeftTab === 'true_shape'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      True Shape
                      {sectionPlane.enabled && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                      )}
                    </button>
                  </div>

                  {bottomLeftTab === 'isometric' && (
                    <>
                      <div className="flex items-center gap-1.5 rounded-md bg-white/92 backdrop-blur px-2 py-1 shadow-sm border border-slate-200/90">
                        <span className="font-mono-num text-[9.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 rounded">
                          {isometric.direction}
                        </span>
                        <span className="font-mono-num text-[9.5px] text-slate-500">
                          {(isoZoom * 100).toFixed(0)}%
                        </span>
                        {isoHlrResult && isometric.useExactVectorHLR && (
                          <span className="font-mono-num text-[9.5px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 rounded">
                            BVH {isoHlrResult.computeMs}ms
                          </span>
                        )}
                      </div>

                      {/* Isometric Quick View Style */}
                      <div className="flex items-center rounded-md bg-white/92 backdrop-blur p-0.5 shadow-sm border border-slate-200/90 text-[10.5px]">
                        {isoModeOptions.map((opt) => (
                          <button
                            key={opt.mode}
                            type="button"
                            onClick={() => updateIsometric({ viewMode: opt.mode })}
                            className={`px-1.5 py-0.5 rounded font-medium transition-colors ${
                              isometric.viewMode === opt.mode
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Right Controls: Fit, Settings Popover, Hide */}
                <div className="relative flex items-center gap-1">
                  {bottomLeftTab === 'isometric' && (
                    <>
                      <button
                        type="button"
                        onClick={resetIsoView}
                        title="Reset isometric zoom & pan"
                        className="rounded-md bg-white/92 hover:bg-white border border-slate-200/90 px-2 py-1 text-[10.5px] font-medium text-slate-700 shadow-sm transition-colors"
                      >
                        Fit Iso
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsoSettingsOpen((v) => !v)}
                        title="Isometric Viewport Settings"
                        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium shadow-sm transition-colors ${
                          isoSettingsOpen
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white/92 hover:bg-white text-slate-700 border-slate-200/90'
                        }`}
                      >
                        <Settings2 className="w-3 h-3" />
                        <span>Settings</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsoSettingsOpen(false);
                      updateIsometric({ visible: false });
                    }}
                    title="Hide Isometric Viewport (toggle back with Iso View or I)"
                    className="rounded-md bg-white/92 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200/90 p-1 text-slate-500 shadow-sm transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>

                  {/* Isometric Viewport Own Settings Popover */}
                  {isoSettingsOpen && (
                    <div className="absolute right-0 top-8 w-56 rounded-lg bg-white border border-slate-200 shadow-xl p-2.5 space-y-2.5 z-40 text-[11px]">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <span className="font-semibold text-slate-800 text-[11px]">
                          Isometric Settings
                        </span>
                        <span className="text-[9.5px] text-slate-400 font-mono-num">
                          Ortho (±1,1,±1)
                        </span>
                      </div>

                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Viewing Corner
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {(['NE', 'NW', 'SE', 'SW'] as IsometricDirection[]).map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() => updateIsometric({ direction: dir })}
                              className={`py-1 rounded border text-[10.5px] font-mono-num font-semibold transition-colors ${
                                isometric.direction === dir
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {dir}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
                        <label className="flex items-center justify-between cursor-pointer text-slate-700">
                          <span>Hidden Edges</span>
                          <input
                            type="checkbox"
                            checked={isometric.showHiddenEdges}
                            onChange={(e) =>
                              updateIsometric({ showHiddenEdges: e.target.checked })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer text-slate-700">
                          <span>Vertex Labels</span>
                          <input
                            type="checkbox"
                            checked={isometric.showLabels}
                            onChange={(e) =>
                              updateIsometric({ showLabels: e.target.checked })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer text-slate-700">
                          <span>Exact BVH HLR</span>
                          <input
                            type="checkbox"
                            checked={isometric.useExactVectorHLR}
                            onChange={(e) =>
                              updateIsometric({ useExactVectorHLR: e.target.checked })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer text-slate-700">
                          <span>Axis Triad (X/Y/Z)</span>
                          <input
                            type="checkbox"
                            checked={isometric.showAxes}
                            onChange={(e) =>
                              updateIsometric({ showAxes: e.target.checked })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT (~42%): First-Angle Orthographic Projection Sheet */}
        <div
          ref={sheetRef}
          className="relative w-[42%] h-full flex flex-col pointer-events-auto"
        >
          {/* Front View (Elevation — VP) */}
          <div
            ref={frontRef}
            onWheel={handle2DWheel}
            onPointerDown={(e) => handle2DPointerDown('front', e)}
            onPointerMove={handle2DPointerMove}
            onPointerUp={handle2DPointerUp}
            onPointerCancel={handle2DPointerUp}
            onDoubleClick={resetOrthoCameraView}
            title="Drag to pan (X locked to Top View) • Scroll to zoom • Double-click to reset"
            className="relative flex-1 w-full cursor-grab active:cursor-grabbing"
          >
            <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2 z-30">
              <span className="rounded bg-white/90 border border-slate-200 px-2 py-0.5 text-[10.5px] font-semibold tracking-wider uppercase text-slate-800 shadow-xs">
                Front View (VP)
              </span>
              <span className="font-mono-num text-[10px] text-slate-500 bg-white/80 px-1.5 py-0.5 rounded border border-slate-200/70">
                {(orthoZoom * 100).toFixed(0)}%
              </span>
              {hlrResult && (
                <span className="font-mono-num text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  BVH HLR {hlrResult.computeMs}ms
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                resetOrthoCameraView();
              }}
              className="absolute top-2.5 right-3 z-30 rounded bg-white/90 hover:bg-white border border-slate-200 px-2 py-0.5 text-[10.5px] font-medium text-slate-700 shadow-xs transition-colors"
            >
              Fit 2D
            </button>

            {/* Toggleable Profile Side View (PP) */}
            {drafting.showSideView && sideHlrResult && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="absolute top-10 right-2 bottom-2 w-[42%] z-25 rounded-lg bg-[#fafbfd]/95 backdrop-blur border border-slate-300 shadow-md flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between px-2 py-1 border-b border-slate-200 bg-white/90">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-700">
                    Side View (PP)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateDrafting({ showSideView: false })}
                    className="text-slate-400 hover:text-slate-800"
                    title="Hide Side View"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <svg
                  className="flex-1 w-full h-full"
                  viewBox={`${sideHlrResult.bounds.minX - 14} ${-(sideHlrResult.bounds.maxY + 14)} ${Math.max(40, sideHlrResult.bounds.maxX - sideHlrResult.bounds.minX + 28)} ${Math.max(40, sideHlrResult.bounds.maxY - sideHlrResult.bounds.minY + 28)}`}
                  preserveAspectRatio="xMidYMid meet"
                >
                  {sideHlrResult.hatchSegments.map((h, idx) => (
                    <line
                      key={`sh-${idx}`}
                      x1={h.x1}
                      y1={-h.y1}
                      x2={h.x2}
                      y2={-h.y2}
                      stroke="#dc2626"
                      strokeWidth={0.7}
                    />
                  ))}
                  {drafting.showHiddenEdges &&
                    sideHlrResult.segments
                      .filter((s) => s.hidden)
                      .map((s, idx) => (
                        <line
                          key={`shs-${idx}`}
                          x1={s.x1}
                          y1={-s.y1}
                          x2={s.x2}
                          y2={-s.y2}
                          stroke="#475569"
                          strokeWidth={0.95}
                          strokeDasharray="3.5 2.5"
                        />
                      ))}
                  {sideHlrResult.segments
                    .filter((s) => !s.hidden)
                    .map((s, idx) => (
                      <line
                        key={`svs-${idx}`}
                        x1={s.x1}
                        y1={-s.y1}
                        x2={s.x2}
                        y2={-s.y2}
                        stroke="#0f172a"
                        strokeWidth={1.35}
                        strokeLinecap="round"
                      />
                    ))}
                </svg>
              </div>
            )}
          </div>

          {/* Central Bold X — Y Reference Line Divider */}
          <div className="relative h-7 w-full bg-[#fafbfd] flex items-center px-3 z-30 border-y border-slate-200/60 select-none">
            <span className="font-mono-num text-[11px] font-bold text-slate-900 mr-2">X</span>
            <div className="relative flex-1 h-[2px] bg-slate-900">
              <span className="absolute -top-4 left-2 text-[9.5px] font-semibold tracking-wider uppercase text-slate-500">
                VP
              </span>
              <span className="absolute top-1.5 left-2 text-[9.5px] font-semibold tracking-wider uppercase text-slate-500">
                HP
              </span>
            </div>
            <span className="font-mono-num text-[11px] font-bold text-slate-900 ml-2">Y</span>
          </div>

          {/* Top View (Plan — HP) */}
          <div
            ref={topRef}
            onWheel={handle2DWheel}
            onPointerDown={(e) => handle2DPointerDown('top', e)}
            onPointerMove={handle2DPointerMove}
            onPointerUp={handle2DPointerUp}
            onPointerCancel={handle2DPointerUp}
            onDoubleClick={resetOrthoCameraView}
            title="Drag to pan (X locked to Front View) • Scroll to zoom • Double-click to reset"
            className="relative flex-1 w-full cursor-grab active:cursor-grabbing"
          >
            <div className="pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-2 z-30">
              <span className="rounded bg-white/90 border border-slate-200 px-2 py-0.5 text-[10.5px] font-semibold tracking-wider uppercase text-slate-800 shadow-xs">
                Top View (HP)
              </span>
              <span className="text-[10px] text-slate-500 bg-white/80 px-1.5 py-0.5 rounded border border-slate-200/70">
                First-Angle Projection
              </span>
            </div>
          </div>

          {/* Synchronized SVG Overlay: Projectors, Labels & Exact BVH Vector HLR */}
          <DraftingOverlay2D
            solids={solids}
            sectionPlane={sectionPlane}
            stepper={stepper}
            drafting={drafting}
            orthoZoom={orthoZoom}
            orthoPanX={orthoPanX}
            orthoPanYFront={orthoPanYFront}
            orthoPanYTop={orthoPanYTop}
            metrics={sheetMetrics}
            hlrResult={hlrResult}
          />
        </div>
      </div>
    </div>
  );
}
