import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { computeSectionSlice, resolveSectionPlane } from '../geometry/sectionSlicer';
import {
  buildSolidWorldMatrix,
  computeExactDualHLR,
  computeExactPerspectiveHLR,
  type DualHLRResult,
  type PerspectiveHLRResult,
} from '../projection/hlrProjection';
import {
  CUBE_DIRECTIONS,
  CUBE_UPS,
  createViewerDepthMaterial,
  VIEWER_MAX_DIST,
} from '../shaders/visibilityShader';
import { useSceneStore } from '../store/useSceneStore';
import type { PerspViewMode } from '../types/scene';
import {
  DraftingOverlay2D,
  ORTHO_BASE_HALF_HEIGHT,
  type SheetGeometryMetrics,
} from './DraftingOverlay2D';
import { PerspOverlay2D } from './PerspOverlay2D';
import { SolidSceneObject } from './SolidSceneObject';

interface ViewportRefs {
  perspRef: React.RefObject<HTMLDivElement | null>;
  frontRef: React.RefObject<HTMLDivElement | null>;
  topRef: React.RefObject<HTMLDivElement | null>;
  pipRef: React.RefObject<HTMLDivElement | null>;
  perspEl: HTMLDivElement | null;
  pip2DMode: boolean;
  onPerspCameraReady: (cam: THREE.PerspectiveCamera | THREE.OrthographicCamera) => void;
  onPerspSettle: () => void;
  registerPerspReset: (fn: () => void) => void;
  registerSnapIsometric: (fn: () => void) => void;
}

function SceneController({ refs }: { refs: ViewportRefs }) {
  const { gl, scene, camera, events, setEvents } = useThree();

  const solids = useSceneStore((s) => s.solids);
  const viewer = useSceneStore((s) => s.viewer);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);
  const transformTarget = useSceneStore((s) => s.transformTarget);
  const gizmoMode = useSceneStore((s) => s.gizmoMode);
  const perspProjection = useSceneStore((s) => s.perspProjection);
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
  const transformWrapperRef = useRef<THREE.Group>(null);
  const viewerGizmoRef = useRef<THREE.Group>(null);
  const sectionCapGroupRef = useRef<THREE.Group>(null);
  const isGizmoDraggingRef = useRef(false);

  const solidGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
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
  const isoBaseHalfHRef = useRef(82);
  const pendingTargetRef = useRef<THREE.Vector3 | null>(new THREE.Vector3(0, 26, 52));

  const active3DCam =
    perspProjection === 'isometric'
      ? isoCam
      : (camera as THREE.PerspectiveCamera);
  const activeCamRef = useRef<THREE.PerspectiveCamera | THREE.OrthographicCamera>(
    active3DCam
  );
  activeCamRef.current = active3DCam;

  useEffect(() => {
    refs.onPerspCameraReady(active3DCam);
  }, [active3DCam, refs]);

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
        state.raycaster.setFromCamera(state.pointer, activeCamRef.current);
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

  // Offscreen render targets & cameras for Pass 1 (Virtual Pseudo-Viewer)
  const pass1 = useMemo(() => {
    const cubeRT = new THREE.WebGLCubeRenderTarget(1024, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    const dirRT = new THREE.WebGLRenderTarget(2048, 2048, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    const cubeCam = new THREE.PerspectiveCamera(90, 1, 0.5, VIEWER_MAX_DIST);
    const dirCam = new THREE.PerspectiveCamera(55, 1, 1.0, VIEWER_MAX_DIST);
    const pipCam = new THREE.PerspectiveCamera(55, 1.33, 1.0, VIEWER_MAX_DIST);
    const frontCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 1000);
    const topCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 1000);
    const depthMat = createViewerDepthMaterial();

    return { cubeRT, dirRT, cubeCam, dirCam, pipCam, frontCam, topCam, depthMat };
  }, []);

  useEffect(() => {
    return () => {
      pass1.cubeRT.dispose();
      pass1.dirRT.dispose();
      pass1.depthMat.dispose();
    };
  }, [pass1]);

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

  // Helper vectors reused every frame
  const lookTargetTmp = useMemo(() => new THREE.Vector3(), []);
  const viewDirTmp = useMemo(() => new THREE.Vector3(), []);
  const liveViewerPosTmp = useMemo(() => new THREE.Vector3(), []);
  const liveViewerTargetTmp = useMemo(() => new THREE.Vector3(), []);
  const liveForwardTmp = useMemo(() => new THREE.Vector3(), []);

  // Main Two-Pass + Multi-Viewport Scissor Render Loop (priority 1 takes over rendering)
  useFrame(() => {
    const canvasRect = gl.domElement.getBoundingClientRect();
    const perspRect = refs.perspRef.current?.getBoundingClientRect();
    const frontRect = refs.frontRef.current?.getBoundingClientRect();
    const topRect = refs.topRef.current?.getBoundingClientRect();
    const pipRect = refs.pipRef.current?.getBoundingClientRect();

    if (!perspRect || canvasRect.width < 10 || canvasRect.height < 10) return;

    const sec = resolveSectionPlane(sectionPlane);

    // Resolve live viewer pose (uses live gizmo transform while dragging for 60fps updates!)
    const storedPos = new THREE.Vector3(...viewer.position);
    const storedTarget = new THREE.Vector3(...viewer.target);
    const aimDist = Math.max(20, storedPos.distanceTo(storedTarget));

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
        liveViewerTargetTmp.copy(storedTarget);
      }
    } else {
      liveViewerPosTmp.copy(storedPos);
      liveViewerTargetTmp.copy(storedTarget);
    }

    const vPos = liveViewerPosTmp;
    const vTarget = liveViewerTargetTmp;
    const vDir = vTarget.clone().sub(vPos);
    if (vDir.lengthSq() < 1e-6) vDir.set(0, -0.3, -1);
    vDir.normalize();

    // Sync world matrices before Pass 1
    scene.updateMatrixWorld();

    // =========================================================================
    // PASS 1: Virtual Pseudo-Viewer Offscreen Depth Pass
    // =========================================================================
    const prevHelpersVis = helpersGroupRef.current?.visible ?? true;
    const prevTransformVis = transformWrapperRef.current?.visible ?? true;
    if (helpersGroupRef.current) helpersGroupRef.current.visible = false;
    if (transformWrapperRef.current) transformWrapperRef.current.visible = false;
    for (const toggle of edgeTogglesRef.current.values()) {
      toggle(false, false, orthoZoom);
    }

    pass1.depthMat.uniforms.uViewerPos.value.copy(vPos);
    pass1.depthMat.uniforms.uSectionEnabled.value = sec.enabled ? 1.0 : 0.0;
    pass1.depthMat.uniforms.uSectionOrigin.value.copy(sec.origin);
    pass1.depthMat.uniforms.uSectionNormal.value.copy(sec.normal);

    scene.overrideMaterial = pass1.depthMat;
    gl.setScissorTest(false);
    gl.setClearColor('#ffffff', 1);

    if (viewer.mode === 'omnidirectional') {
      pass1.cubeCam.position.copy(vPos);
      for (let face = 0; face < 6; face++) {
        pass1.cubeCam.up.copy(CUBE_UPS[face]);
        lookTargetTmp.copy(vPos).add(CUBE_DIRECTIONS[face]);
        pass1.cubeCam.lookAt(lookTargetTmp);
        pass1.cubeCam.updateMatrixWorld();
        gl.setRenderTarget(pass1.cubeRT, face);
        gl.clear(true, true, true);
        gl.render(scene, pass1.cubeCam);
      }
    } else {
      pass1.dirCam.fov = viewer.fovDeg;
      pass1.dirCam.aspect = 1.0;
      pass1.dirCam.near = 1.0;
      pass1.dirCam.far = VIEWER_MAX_DIST;
      pass1.dirCam.position.copy(vPos);
      pass1.dirCam.up.set(0, 1, 0);
      pass1.dirCam.lookAt(vTarget);
      pass1.dirCam.updateProjectionMatrix();
      pass1.dirCam.updateMatrixWorld();
      pass1.dirCam.matrixWorldInverse.copy(pass1.dirCam.matrixWorld).invert();

      gl.setRenderTarget(pass1.dirRT);
      gl.clear(true, true, true);
      gl.render(scene, pass1.dirCam);
    }

    gl.setRenderTarget(null);
    scene.overrideMaterial = null;

    // Update shared Pass 2 uniforms on all solid materials
    const viewerViewProj = new THREE.Matrix4().multiplyMatrices(
      pass1.dirCam.projectionMatrix,
      pass1.dirCam.matrixWorldInverse
    );
    const cosHalfFov = Math.cos(THREE.MathUtils.degToRad(viewer.fovDeg * 0.5));

    for (const mat of solidMaterialsRef.current.values()) {
      mat.uniforms.uViewerPos.value.copy(vPos);
      mat.uniforms.uViewerDir.value.copy(vDir);
      mat.uniforms.uViewerMode.value = viewer.mode === 'omnidirectional' ? 0.0 : 1.0;
      mat.uniforms.uViewerCosHalfFov.value = cosHalfFov;
      (mat.uniforms.uViewerViewProj.value as THREE.Matrix4).copy(viewerViewProj);
      mat.uniforms.uCubeDepthMap.value = pass1.cubeRT.texture;
      mat.uniforms.uDirDepthMap.value = pass1.dirRT.texture;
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

  useEffect(() => {
    if (orbitRef.current && pendingTargetRef.current) {
      orbitRef.current.target.copy(pendingTargetRef.current);
      orbitRef.current.update();
      pendingTargetRef.current = null;
    }
  }, [refs.perspEl, perspProjection]);

  useEffect(() => {
    const applyIsoFrustum = (center: THREE.Vector3, radius: number) => {
      const rect = refs.perspRef.current?.getBoundingClientRect();
      const aspect =
        rect && rect.height > 0 ? rect.width / rect.height : 1.3;
      const isoHalfH = radius * 1.25;
      const isoHalfW = isoHalfH * aspect;
      isoBaseHalfHRef.current = isoHalfH;
      isoCam.left = -isoHalfW;
      isoCam.right = isoHalfW;
      isoCam.top = isoHalfH;
      isoCam.bottom = -isoHalfH;
      const isoDir = new THREE.Vector3(1, 1, 1).normalize();
      isoCam.position.copy(center).addScaledVector(isoDir, 450);
      isoCam.up.set(0, 1, 0);
      isoCam.zoom = 1;
      isoCam.lookAt(center);
      isoCam.updateMatrixWorld();
      isoCam.updateProjectionMatrix();
    };

    refs.registerSnapIsometric(() => {
      const { center, radius } = computeVisibleBounds();
      applyIsoFrustum(center, radius);

      pendingTargetRef.current = center.clone();
      if (orbitRef.current && activeCamRef.current === isoCam) {
        orbitRef.current.target.copy(center);
        orbitRef.current.update();
        pendingTargetRef.current = null;
      }
      refs.onPerspSettle();
    });

    refs.registerPerspReset(() => {
      const { center, radius } = computeVisibleBounds();
      if (perspProjection === 'isometric') {
        applyIsoFrustum(center, radius);
        if (orbitRef.current) {
          orbitRef.current.target.copy(center);
          orbitRef.current.update();
        }
      } else {
        const perspCam = camera as THREE.PerspectiveCamera;
        const dir = new THREE.Vector3(148, 96, 136).normalize();
        const dist =
          (radius / Math.tan(THREE.MathUtils.degToRad(perspCam.fov * 0.5))) * 1.35;
        perspCam.position.copy(center).addScaledVector(dir, dist);
        if (orbitRef.current) {
          orbitRef.current.target.copy(center);
          orbitRef.current.update();
        }
      }
      refs.onPerspSettle();
    });
  }, [camera, isoCam, perspProjection, refs, computeVisibleBounds]);

  return (
    <>
      {refs.perspEl && (
        <OrbitControls
          makeDefault
          ref={orbitRef}
          camera={active3DCam}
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
        {viewer.showSightRays && (
          <lineSegments geometry={sightRaysGeo}>
            <lineBasicMaterial color="#0ea5e9" transparent opacity={0.48} />
          </lineSegments>
        )}
      </group>

      {/* TransformControls Gizmo (Active in 3D Perspective Viewport for BOTH Solid & Viewer) */}
      <group ref={transformWrapperRef}>
        {gizmoObj && refs.perspEl && (
          <TransformControls
            object={gizmoObj}
            camera={active3DCam}
            domElement={refs.perspEl}
            mode={gizmoMode}
            space={transformTarget === 'viewer' && gizmoMode === 'rotate' ? 'local' : 'world'}
            size={0.95}
            onMouseDown={() => {
              isGizmoDraggingRef.current = true;
              if (orbitRef.current) orbitRef.current.enabled = false;
              useSceneStore.temporal.getState().pause();
            }}
            onMouseUp={() => {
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
  const frontRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const perspCameraRef = useRef<THREE.PerspectiveCamera | THREE.OrthographicCamera | null>(
    null
  );
  const perspResetRef = useRef<(() => void) | null>(null);
  const snapIsometricRef = useRef<(() => void) | null>(null);

  const handlePerspRef = useCallback((el: HTMLDivElement | null) => {
    perspRef.current = el;
    setPerspEl(el);
  }, []);

  const solids = useSceneStore((s) => s.solids);
  const viewer = useSceneStore((s) => s.viewer);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const transformTarget = useSceneStore((s) => s.transformTarget);
  const gizmoMode = useSceneStore((s) => s.gizmoMode);
  const perspProjection = useSceneStore((s) => s.perspProjection);
  const orthoZoom = useSceneStore((s) => s.orthoZoom);
  const orthoPanX = useSceneStore((s) => s.orthoPanX);
  const orthoPanYFront = useSceneStore((s) => s.orthoPanYFront);
  const orthoPanYTop = useSceneStore((s) => s.orthoPanYTop);

  const setTransformTarget = useSceneStore((s) => s.setTransformTarget);
  const setGizmoMode = useSceneStore((s) => s.setGizmoMode);
  const setPerspProjection = useSceneStore((s) => s.setPerspProjection);
  const updateDrafting = useSceneStore((s) => s.updateDrafting);
  const updateViewer = useSceneStore((s) => s.updateViewer);
  const setOrthoCameraView = useSceneStore((s) => s.setOrthoCameraView);
  const resetOrthoCameraView = useSceneStore((s) => s.resetOrthoCameraView);

  const [pip2DMode, setPip2DMode] = useState(false);
  const [sheetMetrics, setSheetMetrics] = useState<SheetGeometryMetrics | null>(null);
  const [perspSize, setPerspSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [perspCamTick, setPerspCamTick] = useState(0);

  const handlePerspCameraReady = useCallback(
    (cam: THREE.PerspectiveCamera | THREE.OrthographicCamera) => {
      perspCameraRef.current = cam;
      setPerspCamTick((t) => t + 1);
    },
    []
  );

  const handlePerspSettle = useCallback(() => {
    setPerspCamTick((t) => t + 1);
  }, []);

  const registerPerspReset = useCallback((fn: () => void) => {
    perspResetRef.current = fn;
  }, []);

  const registerSnapIsometric = useCallback((fn: () => void) => {
    snapIsometricRef.current = fn;
  }, []);

  const popToIsometric = useCallback(() => {
    setPerspProjection('isometric');
    snapIsometricRef.current?.();
  }, [setPerspProjection]);

  // Keyboard shortcuts: G = Move, R = Rotate, V = Toggle Solid/Viewer SP, I = Pop Isometric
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
        popToIsometric();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setGizmoMode, setTransformTarget, transformTarget, popToIsometric]);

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
    if (sheetRef.current) ro.observe(sheetRef.current);
    if (frontRef.current) ro.observe(frontRef.current);
    if (topRef.current) ro.observe(topRef.current);
    window.addEventListener('resize', measureLayout);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureLayout);
    };
  }, [measureLayout]);

  // Exact BVH HLR computation for Front & Top Views
  const hlrResult: DualHLRResult | null = useMemo(() => {
    if (!drafting.useExactVectorHLR) return null;
    return computeExactDualHLR(solids, sectionPlane);
  }, [drafting.useExactVectorHLR, solids, sectionPlane]);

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
    perspProjection,
    solids,
    sectionPlane,
    perspSize,
    perspCamTick,
  ]);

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
      frontRef,
      topRef,
      pipRef,
      perspEl,
      pip2DMode,
      onPerspCameraReady: handlePerspCameraReady,
      onPerspSettle: handlePerspSettle,
      registerPerspReset,
      registerSnapIsometric,
    }),
    [
      perspEl,
      pip2DMode,
      handlePerspCameraReady,
      handlePerspSettle,
      registerPerspReset,
      registerSnapIsometric,
    ]
  );

  const perspModeOptions: Array<{ mode: PerspViewMode; label: string }> = [
    { mode: 'shaded', label: '3D Shaded' },
    { mode: 'shaded_hidden', label: 'Shaded + Hidden' },
    { mode: 'drafting_2d', label: '2D View' },
  ];

  const headerTitle =
    perspProjection === 'isometric'
      ? drafting.perspViewMode === 'drafting_2d'
        ? 'Isometric (2D HLR)'
        : 'Isometric View'
      : drafting.perspViewMode === 'drafting_2d'
        ? 'Perspective (2D HLR)'
        : '3D Perspective';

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
        {/* LEFT (~58%): 3D Perspective / Isometric Viewport */}
        <div
          ref={handlePerspRef}
          className="relative w-[58%] h-full border-r border-slate-300/90 pointer-events-auto"
        >
          {/* SVG Overlay for Perspective / Isometric BVH HLR & 2D View Labels */}
          <PerspOverlay2D
            width={perspSize.width}
            height={perspSize.height}
            drafting={drafting}
            hlrResult={perspHlrResult}
          />

          {/* Top-Left 3D Header, Gizmo Controls, View Style & Isometric Switch */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute top-3 left-3 right-3 flex flex-wrap items-center gap-1.5 z-20"
          >
            <div className="flex items-center gap-2 rounded-md bg-white/92 backdrop-blur px-2.5 py-1 shadow-sm border border-slate-200/90">
              <span
                className={`h-2 w-2 rounded-full ${
                  perspProjection === 'isometric'
                    ? 'bg-emerald-600'
                    : drafting.perspViewMode === 'drafting_2d'
                      ? 'bg-slate-900'
                      : 'bg-sky-600'
                }`}
              />
              <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-800">
                {headerTitle}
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

            {/* Camera Projection: Persp | Isometric + Fit */}
            <div className="flex items-center rounded-md bg-white/92 backdrop-blur p-0.5 shadow-sm border border-slate-200/90 text-[11px]">
              <button
                type="button"
                onClick={() => setPerspProjection('perspective')}
                title="Switch to 3D Perspective camera"
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  perspProjection === 'perspective'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Persp
              </button>
              <button
                type="button"
                onClick={popToIsometric}
                title="Pop into true Isometric view (I)"
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  perspProjection === 'isometric'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Isometric
              </button>
              <span className="mx-1 h-3.5 w-px bg-slate-200" />
              <button
                type="button"
                onClick={() => perspResetRef.current?.()}
                title="Frame visible solids in view"
                className="px-2 py-1 rounded font-medium text-slate-700 hover:bg-slate-100 transition-colors"
              >
                Fit
              </button>
            </div>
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
              className="pointer-events-auto absolute bottom-3 left-3 w-56 h-40 rounded-lg overflow-hidden border border-slate-400/80 shadow-lg bg-transparent flex flex-col z-20 cursor-grab active:cursor-grabbing"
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

          {/* Bottom-Right: Real-Time Visibility Key Legend */}
          {drafting.perspViewMode !== 'drafting_2d' && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute bottom-3 right-3 rounded-md bg-white/92 backdrop-blur px-2.5 py-2 shadow-sm border border-slate-200/90 text-[10.5px] text-slate-700 space-y-1 z-20"
            >
              <div className="font-semibold text-[10px] uppercase tracking-wider text-slate-500 mb-1">
                Viewer Line-of-Sight Key
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-[#6bb5f5] border border-slate-400/60" />
                <span>Visible to Viewer</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-[#f09e3d] border border-slate-400/60" />
                <span>Self-Shadowed (Back Face)</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-sm border border-slate-400/60"
                  style={{
                    background:
                      viewer.highlightStyle === 'hatch_shadow'
                        ? 'repeating-linear-gradient(-45deg, #d63840, #d63840 2px, #731219 2px, #731219 4px)'
                        : '#d63840',
                  }}
                />
                <span>Cast-Occluded (Blocked)</span>
              </div>
              {viewer.mode === 'cone_fov' && (
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-sm bg-[#8fa1b8] border border-slate-400/60" />
                  <span>Outside Gaze Cone</span>
                </div>
              )}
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
