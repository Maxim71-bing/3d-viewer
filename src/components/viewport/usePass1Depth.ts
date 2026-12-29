import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  CUBE_DIRECTIONS,
  CUBE_UPS,
  createViewerDepthMaterial,
  VIEWER_MAX_DIST,
} from '../../shaders/visibilityShader';
import type { PseudoViewerState, SectionPlaneState, SolidEntity } from '../../types/scene';

const LOOK_TARGET_TMP = new THREE.Vector3();

export interface Pass1Targets {
  cubeRT: THREE.WebGLCubeRenderTarget;
  dirRT: THREE.WebGLRenderTarget;
  cubeCam: THREE.PerspectiveCamera;
  dirCam: THREE.PerspectiveCamera;
  pipCam: THREE.PerspectiveCamera;
  frontCam: THREE.OrthographicCamera;
  topCam: THREE.OrthographicCamera;
  sideCam: THREE.OrthographicCamera;
  depthMat: THREE.ShaderMaterial;
}

export function usePass1Depth(
  solids: SolidEntity[],
  viewer: PseudoViewerState,
  sectionPlane: SectionPlaneState
) {
  const depthDirtyRef = useRef(true);

  const pass1 = useMemo<Pass1Targets>(() => {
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
    const frontCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 2000);
    const topCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 2000);
    const sideCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 2000);
    const depthMat = createViewerDepthMaterial();

    return {
      cubeRT,
      dirRT,
      cubeCam,
      dirCam,
      pipCam,
      frontCam,
      topCam,
      sideCam,
      depthMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      pass1.cubeRT.dispose();
      pass1.dirRT.dispose();
      pass1.depthMat.dispose();
    };
  }, [pass1]);

  // Mark Pass 1 depth map dirty whenever scene geometry, viewer, or section changes
  useEffect(() => {
    depthDirtyRef.current = true;
  }, [solids, viewer, sectionPlane]);

  const renderPass1IfDirty = (
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    vPos: THREE.Vector3,
    vTarget: THREE.Vector3,
    sec: { enabled: boolean; origin: THREE.Vector3; normal: THREE.Vector3 },
    maxDist: number,
    forceDirty: boolean
  ) => {
    if (!forceDirty && !depthDirtyRef.current) return;
    depthDirtyRef.current = false;

    pass1.depthMat.uniforms.uViewerPos.value.copy(vPos);
    pass1.depthMat.uniforms.uMaxDist.value = maxDist;
    pass1.depthMat.uniforms.uSectionEnabled.value = sec.enabled ? 1.0 : 0.0;
    pass1.depthMat.uniforms.uSectionOrigin.value.copy(sec.origin);
    pass1.depthMat.uniforms.uSectionNormal.value.copy(sec.normal);

    scene.overrideMaterial = pass1.depthMat;
    gl.setScissorTest(false);
    gl.setClearColor('#ffffff', 1);

    if (viewer.mode === 'omnidirectional') {
      pass1.cubeCam.far = maxDist;
      pass1.cubeCam.updateProjectionMatrix();
      pass1.cubeCam.position.copy(vPos);
      for (let face = 0; face < 6; face++) {
        pass1.cubeCam.up.copy(CUBE_UPS[face]);
        LOOK_TARGET_TMP.copy(vPos).add(CUBE_DIRECTIONS[face]);
        pass1.cubeCam.lookAt(LOOK_TARGET_TMP);
        pass1.cubeCam.updateMatrixWorld();
        gl.setRenderTarget(pass1.cubeRT, face);
        gl.clear(true, true, true);
        gl.render(scene, pass1.cubeCam);
      }
    } else {
      pass1.dirCam.fov = viewer.fovDeg;
      pass1.dirCam.aspect = 1.0;
      pass1.dirCam.near = 1.0;
      pass1.dirCam.far = maxDist;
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
  };

  return { pass1, depthDirtyRef, renderPass1IfDirty };
}
