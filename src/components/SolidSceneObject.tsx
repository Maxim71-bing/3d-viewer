import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  buildSolidAsset,
  disposeSolidAsset,
  type BuiltSolidAsset,
} from '../geometry/parametricSolids';
import { computeCurvedSilhouetteSegments } from '../geometry/silhouetteGenerator';
import { createVisibilityMaterial } from '../shaders/visibilityShader';
import type { SolidEntity } from '../types/scene';

interface SolidSceneObjectProps {
  solid: SolidEntity;
  isSelected: boolean;
  onSelect: (id: string) => void;
  registerGroupRef: (id: string, group: THREE.Group | null) => void;
  registerMaterial: (id: string, mat: THREE.ShaderMaterial | null) => void;
  registerSilhouetteUpdater: (
    id: string,
    fn: ((viewDir: THREE.Vector3, camPos?: THREE.Vector3) => void) | null
  ) => void;
  registerEdgeToggle: (
    id: string,
    fn: ((show2DEdges: boolean, showHidden: boolean, zoom: number) => void) | null
  ) => void;
}

export function SolidSceneObject({
  solid,
  isSelected,
  onSelect,
  registerGroupRef,
  registerMaterial,
  registerSilhouetteUpdater,
  registerEdgeToggle,
}: SolidSceneObjectProps) {
  const groupRef = useRef<THREE.Group>(null);
  const visEdgeRef = useRef<THREE.LineSegments>(null);
  const hidEdgeRef = useRef<THREE.LineSegments>(null);
  const silVisRef = useRef<THREE.LineSegments>(null);
  const silHidRef = useRef<THREE.LineSegments>(null);
  const wireRef = useRef<THREE.LineSegments>(null);

  const asset: BuiltSolidAsset = useMemo(() => {
    return buildSolidAsset(solid);
    // Rebuild only when shape params or pivotMode change (transform position/rotation uses group transform)
  }, [
    solid.kind,
    solid.params.sides,
    solid.params.baseEdge,
    solid.params.topEdge,
    solid.params.baseRadius,
    solid.params.topRadius,
    solid.params.height,
    solid.params.inverted,
    solid.transform.pivotMode,
    solid.id,
  ]);

  useEffect(() => {
    return () => {
      disposeSolidAsset(asset);
    };
  }, [asset]);

  const visMaterial = useMemo(() => createVisibilityMaterial(), []);
  useEffect(() => {
    return () => {
      visMaterial.dispose();
    };
  }, [visMaterial]);

  const edgeVisibleMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#0f172a',
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
        transparent: true,
        opacity: 0.92,
      }),
    []
  );

  const edgeHiddenMat = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: '#475569',
        dashSize: 3.5,
        gapSize: 2.2,
        depthTest: true,
        depthFunc: THREE.GreaterDepth,
        depthWrite: false,
        transparent: true,
        opacity: 0.78,
      }),
    []
  );

  const wireMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#1e293b',
        transparent: true,
        opacity: 0.32,
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
      }),
    []
  );

  const silGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      edgeVisibleMat.dispose();
      edgeHiddenMat.dispose();
      wireMat.dispose();
      silGeometry.dispose();
    };
  }, [edgeVisibleMat, edgeHiddenMat, wireMat, silGeometry]);

  useEffect(() => {
    visMaterial.uniforms.uIsSelected.value = isSelected ? 1.0 : 0.0;
  }, [isSelected, visMaterial]);

  useEffect(() => {
    hidEdgeRef.current?.computeLineDistances();
  }, [asset]);

  useEffect(() => {
    registerGroupRef(solid.id, groupRef.current);
    registerMaterial(solid.id, visMaterial);

    registerSilhouetteUpdater(solid.id, (viewDir: THREE.Vector3, camPos?: THREE.Vector3) => {
      if (!groupRef.current) return;
      if (!asset.meta.isConeLike && !asset.meta.isSphere) {
        if (silVisRef.current) silVisRef.current.visible = false;
        if (silHidRef.current) silHidRef.current.visible = false;
        return;
      }
      groupRef.current.updateMatrixWorld();
      let resolvedDir = viewDir;
      if (camPos) {
        const solidCenter = asset.meta.baseCenterLocal
          .clone()
          .lerp(asset.meta.topCenterLocal, 0.5)
          .applyMatrix4(groupRef.current.matrixWorld);
        resolvedDir = solidCenter.sub(camPos).normalize();
      }
      const worldPts = computeCurvedSilhouetteSegments(
        asset.meta,
        groupRef.current.matrixWorld,
        resolvedDir,
        camPos
      );
      // Transform worldPts back into local group space so children of groupRef align cleanly
      const inv = groupRef.current.matrixWorld.clone().invert();
      const localPts = new Float32Array(worldPts.length);
      const tmp = new THREE.Vector3();
      for (let i = 0; i + 2 < worldPts.length; i += 3) {
        tmp.set(worldPts[i], worldPts[i + 1], worldPts[i + 2]).applyMatrix4(inv);
        localPts[i] = tmp.x;
        localPts[i + 1] = tmp.y;
        localPts[i + 2] = tmp.z;
      }
      silGeometry.setAttribute('position', new THREE.Float32BufferAttribute(localPts, 3));
      silGeometry.computeBoundingSphere();
      silHidRef.current?.computeLineDistances();
    });

    registerEdgeToggle(solid.id, (show2DEdges: boolean, showHidden: boolean, zoom: number) => {
      const safeZoom = Math.max(0.25, zoom);
      edgeHiddenMat.dashSize = 3.5 / safeZoom;
      edgeHiddenMat.gapSize = 2.2 / safeZoom;
      edgeHiddenMat.needsUpdate = true;

      if (visEdgeRef.current) visEdgeRef.current.visible = show2DEdges;
      if (hidEdgeRef.current) hidEdgeRef.current.visible = show2DEdges && showHidden;
      const hasCurvedSil = asset.meta.isConeLike || asset.meta.isSphere;
      if (silVisRef.current) silVisRef.current.visible = show2DEdges && hasCurvedSil;
      if (silHidRef.current)
        silHidRef.current.visible = show2DEdges && showHidden && hasCurvedSil;
      if (wireRef.current) wireRef.current.visible = !show2DEdges;
    });

    return () => {
      registerGroupRef(solid.id, null);
      registerMaterial(solid.id, null);
      registerSilhouetteUpdater(solid.id, null);
      registerEdgeToggle(solid.id, null);
    };
  }, [
    solid.id,
    asset,
    visMaterial,
    silGeometry,
    edgeHiddenMat,
    registerGroupRef,
    registerMaterial,
    registerSilhouetteUpdater,
    registerEdgeToggle,
  ]);

  const rotationEuler = useMemo(
    () =>
      new THREE.Euler(
        THREE.MathUtils.degToRad(solid.transform.rotationDeg[0]),
        THREE.MathUtils.degToRad(solid.transform.rotationDeg[1]),
        THREE.MathUtils.degToRad(solid.transform.rotationDeg[2]),
        'YXZ'
      ),
    [
      solid.transform.rotationDeg[0],
      solid.transform.rotationDeg[1],
      solid.transform.rotationDeg[2],
    ]
  );

  return (
    <group
      ref={groupRef}
      name={`solid-group-${solid.id}`}
      visible={solid.visible}
      position={solid.transform.position}
      rotation={rotationEuler}
      userData={{ solidId: solid.id }}
    >
      <mesh
        name={`solid-mesh-${solid.id}`}
        geometry={asset.geometry}
        material={visMaterial}
        userData={{ isSolidMesh: true, solidId: solid.id }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(solid.id);
        }}
      />

      {/* Sharp polygonal / rim edges: Pass B (Visible) & Pass A (Hidden Dashed) */}
      <lineSegments
        ref={visEdgeRef}
        geometry={asset.edgesGeometry}
        material={edgeVisibleMat}
        renderOrder={2}
      />
      <lineSegments
        ref={hidEdgeRef}
        geometry={asset.edgesGeometry}
        material={edgeHiddenMat}
        renderOrder={3}
      />

      {/* Analytical curved silhouettes for cones, frustums, and spheres */}
      <lineSegments
        ref={silVisRef}
        geometry={silGeometry}
        material={edgeVisibleMat}
        renderOrder={2}
      />
      <lineSegments
        ref={silHidRef}
        geometry={silGeometry}
        material={edgeHiddenMat}
        renderOrder={3}
      />

      {/* Sphere meridian/equator rotation guide */}
      {asset.wireOverlayGeometry && (
        <lineSegments
          ref={wireRef}
          geometry={asset.wireOverlayGeometry}
          material={wireMat}
          renderOrder={2}
        />
      )}
    </group>
  );
}
