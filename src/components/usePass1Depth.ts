import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  CUBE_DIRECTIONS,
  CUBE_UPS,
  createViewerDepthMaterial,
  VIEWER_MAX_DIST,
} from '../shaders/visibilityShader';
import type { PseudoViewerState, SectionPlaneState, SolidEntity } from '../types/scene';

export function usePass1Depth(deps: {
  solids: SolidEntity[];
  viewer: PseudoViewerState;
  sectionPlane: SectionPlaneState;
}) {
  const depthDirtyRef = useRef(true);

  const pass1 = useMemo(() => {
    const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    const dirRT = new THREE.WebGLRenderTarget(512, 512, {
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
    depthDirtyRef.current = true;
  }, [deps.solids, deps.viewer, deps.sectionPlane]);

  useEffect(() => {
    return () => {
      pass1.cubeRT.dispose();
      pass1.dirRT.dispose();
      pass1.depthMat.dispose();
    };
  }, [pass1]);

  const runPass1Depth = (params: {
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    liveViewerPos: THREE.Vector3;
    liveViewerTarget: THREE.Vector3;
    viewerMode: 'omnidirectional' | 'cone_fov';
    fovDeg: number;
    secEnabled: boolean;
    secOrigin: THREE.Vector3;
    secNormal: THREE.Vector3;
    uMaxDist: number;
    viewerViewProj: THREE.Matrix4;
    helpersGroup: THREE.Group | null;
    forceDirty: boolean;
  }) => {
    const {
      gl,
      scene,
      liveViewerPos,
      liveViewerTarget,
      viewerMode,
      fovDeg,
      secEnabled,
      secOrigin,
      secNormal,
      uMaxDist,
      viewerViewProj,
      helpersGroup,
      forceDirty,
    } = params;

    pass1.depthMat.uniforms.uViewerPos.value.copy(liveViewerPos);
    pass1.depthMat.uniforms.uMaxDist.value = uMaxDist;
    pass1.depthMat.uniforms.uSectionEnabled.value = secEnabled ? 1.0 : 0.0;
    pass1.depthMat.uniforms.uSectionOrigin.value.copy(secOrigin);
    pass1.depthMat.uniforms.uSectionNormal.value.copy(secNormal);

    pass1.cubeCam.far = uMaxDist;
    pass1.dirCam.far = uMaxDist;
    pass1.pipCam.far = uMaxDist;

    if (!depthDirtyRef.current && !forceDirty) {
      if (viewerMode === 'cone_fov') {
        pass1.dirCam.position.copy(liveViewerPos);
        pass1.dirCam.fov = fovDeg;
        pass1.dirCam.aspect = 1.0;
        pass1.dirCam.updateProjectionMatrix();
        pass1.dirCam.lookAt(liveViewerTarget);
        pass1.dirCam.updateMatrixWorld();
        viewerViewProj.multiplyMatrices(
          pass1.dirCam.projectionMatrix,
          pass1.dirCam.matrixWorldInverse
        );
      }
      return;
    }

    depthDirtyRef.current = false;

    if (helpersGroup) helpersGroup.visible = false;
    const prevOverride = scene.overrideMaterial;
    const prevAutoClear = gl.autoClear;
    const prevClearColor = gl.getClearColor(new THREE.Color());
    const prevClearAlpha = gl.getClearAlpha();

    scene.overrideMaterial = pass1.depthMat;
    gl.setScissorTest(false);
    gl.setClearColor(0xffffff, 1.0);
    gl.autoClear = true;

    if (viewerMode === 'omnidirectional') {
      pass1.cubeCam.position.copy(liveViewerPos);
      pass1.cubeCam.updateProjectionMatrix();
      for (let face = 0; face < 6; face++) {
        pass1.cubeCam.up.copy(CUBE_UPS[face]);
        pass1.cubeCam.lookAt(
          liveViewerPos.x + CUBE_DIRECTIONS[face].x,
          liveViewerPos.y + CUBE_DIRECTIONS[face].y,
          liveViewerPos.z + CUBE_DIRECTIONS[face].z
        );
        pass1.cubeCam.updateMatrixWorld();
        gl.setRenderTarget(pass1.cubeRT, face);
        gl.clear(true, true, false);
        gl.render(scene, pass1.cubeCam);
      }
    } else {
      pass1.dirCam.position.copy(liveViewerPos);
      pass1.dirCam.fov = fovDeg;
      pass1.dirCam.aspect = 1.0;
      pass1.dirCam.updateProjectionMatrix();
      pass1.dirCam.lookAt(liveViewerTarget);
      pass1.dirCam.updateMatrixWorld();
      viewerViewProj.multiplyMatrices(
        pass1.dirCam.projectionMatrix,
        pass1.dirCam.matrixWorldInverse
      );

      gl.setRenderTarget(pass1.dirRT);
      gl.clear(true, true, false);
      gl.render(scene, pass1.dirCam);
    }

    scene.overrideMaterial = prevOverride;
    gl.setRenderTarget(null);
    gl.setClearColor(prevClearColor, prevClearAlpha);
    gl.autoClear = prevAutoClear;
  };

  return { pass1, depthDirtyRef, runPass1Depth };
}
