import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { buildSolidAsset, disposeSolidAsset } from '../geometry/parametricSolids';
import { computeSectionSlice, resolveSectionPlane } from '../geometry/sectionSlicer';
import { buildSolidWorldMatrix } from '../projection/hlrProjection';
import { useSceneStore } from '../store/useSceneStore';
import type { SolidEntity } from '../types/scene';

function MobileSolidMesh({
  solid,
  registerGroup,
}: {
  solid: SolidEntity;
  registerGroup: (id: string, grp: THREE.Group | null) => void;
}) {
  const asset = useMemo(
    () => buildSolidAsset(solid),
    [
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
    ]
  );

  useEffect(() => {
    return () => disposeSolidAsset(asset);
  }, [asset]);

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
      ref={(el) => registerGroup(solid.id, el)}
      position={solid.transform.position}
      rotation={rotationEuler}
      visible={solid.visible}
    >
      <mesh geometry={asset.geometry}>
        <meshStandardMaterial
          color="#e2e8f0"
          roughness={0.55}
          metalness={0.05}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      <lineSegments geometry={asset.edgesGeometry}>
        <lineBasicMaterial color="#0f172a" />
      </lineSegments>
      {asset.wireOverlayGeometry && (
        <lineSegments geometry={asset.wireOverlayGeometry}>
          <lineBasicMaterial color="#334155" transparent opacity={0.65} />
        </lineSegments>
      )}
    </group>
  );
}

function MobileSceneContent({
  onContextLost,
  registerFit,
}: {
  onContextLost: () => void;
  registerFit: (fn: () => void) => void;
}) {
  const { gl, camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const groupMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const stageAnimRef = useRef<{
    solidId: string;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromQuat: THREE.Quaternion;
    toQuat: THREE.Quaternion;
    startSec: number;
    durationSec: number;
  } | null>(null);
  const lastPoseRef = useRef<
    Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>
  >(new Map());

  const solids = useSceneStore((s) => s.solids);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const stepper = useSceneStore((s) => s.stepper);

  const registerGroup = useCallback((id: string, grp: THREE.Group | null) => {
    if (grp) groupMapRef.current.set(id, grp);
    else groupMapRef.current.delete(id);
  }, []);

  useEffect(() => {
    const el = gl.domElement;
    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLost();
    };
    el.addEventListener('webglcontextlost', handleLost);
    return () => el.removeEventListener('webglcontextlost', handleLost);
  }, [gl, onContextLost]);

  useEffect(() => {
    registerFit(() => {
      camera.position.set(135, 110, 175);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 32, 55);
        controlsRef.current.update();
      }
    });
  }, [camera, registerFit]);

  // Stage slerp animation trigger
  useEffect(() => {
    if (!stepper.enabled || !stepper.animateTransition) return;
    const stage = stepper.stages[stepper.activeStageIndex];
    if (!stage) return;
    const prev = lastPoseRef.current.get(stage.solidId);
    if (!prev) return;

    const toPos = new THREE.Vector3(...stage.transform.position);
    const toQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(stage.transform.rotationDeg[0]),
        THREE.MathUtils.degToRad(stage.transform.rotationDeg[1]),
        THREE.MathUtils.degToRad(stage.transform.rotationDeg[2]),
        'YXZ'
      )
    );
    if (prev.pos.distanceToSquared(toPos) < 1e-4 && prev.quat.angleTo(toQuat) < 1e-3) {
      return;
    }
    stageAnimRef.current = {
      solidId: stage.solidId,
      fromPos: prev.pos.clone(),
      toPos,
      fromQuat: prev.quat.clone(),
      toQuat,
      startSec: performance.now() * 0.001,
      durationSec: 0.45,
    };
  }, [stepper.enabled, stepper.animateTransition, stepper.activeStageIndex, stepper.stages]);

  useFrame(() => {
    const anim = stageAnimRef.current;
    if (anim) {
      const grp = groupMapRef.current.get(anim.solidId);
      if (grp) {
        const elapsed = performance.now() * 0.001 - anim.startSec;
        const t = Math.min(1, Math.max(0, elapsed / anim.durationSec));
        const ease = 1 - Math.pow(1 - t, 3);
        grp.position.lerpVectors(anim.fromPos, anim.toPos, ease);
        grp.quaternion.slerpQuaternions(anim.fromQuat, anim.toQuat, ease);
        if (t >= 1) stageAnimRef.current = null;
      } else {
        stageAnimRef.current = null;
      }
    }

    for (const [id, grp] of groupMapRef.current.entries()) {
      let entry = lastPoseRef.current.get(id);
      if (!entry) {
        entry = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
        lastPoseRef.current.set(id, entry);
      }
      entry.pos.copy(grp.position);
      entry.quat.copy(grp.quaternion);
    }
  });

  const sectionSlice = useMemo(() => {
    const sec = resolveSectionPlane(sectionPlane);
    if (!sec.enabled) return null;
    const worldGeos: THREE.BufferGeometry[] = [];
    for (const solid of solids) {
      if (!solid.visible) continue;
      const asset = buildSolidAsset(solid);
      const wg = asset.geometry.clone();
      wg.applyMatrix4(buildSolidWorldMatrix(solid));
      worldGeos.push(wg);
      disposeSolidAsset(asset);
    }
    const res = computeSectionSlice(worldGeos, sec.origin, sec.normal);
    for (const g of worldGeos) g.dispose();
    return res;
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

  return (
    <>
      <color attach="background" args={['#f8fafc']} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[120, 180, 140]} intensity={0.9} />
      <directionalLight position={[-100, 60, -80]} intensity={0.35} />

      <OrbitControls
        ref={controlsRef}
        target={[0, 32, 55]}
        enableDamping
        dampingFactor={0.08}
        touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      />

      {solids.map((s) => (
        <MobileSolidMesh key={s.id} solid={s} registerGroup={registerGroup} />
      ))}

      {sectionSlice && (
        <group>
          <mesh geometry={sectionSlice.capMeshGeometry}>
            <meshBasicMaterial
              color="#f43f5e"
              transparent
              opacity={0.22}
              side={THREE.DoubleSide}
            />
          </mesh>
          <lineSegments geometry={sectionSlice.boundaryLinesGeometry}>
            <lineBasicMaterial color="#e11d48" />
          </lineSegments>
          <lineSegments geometry={sectionSlice.hatchLinesGeometry}>
            <lineBasicMaterial color="#dc2626" />
          </lineSegments>
        </group>
      )}

      {drafting.showGrid && (
        <gridHelper args={[240, 24, '#cbd5e1', '#e2e8f0']} position={[0, 0.05, 80]} />
      )}
      {drafting.showHPPlane && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 80]}>
          <planeGeometry args={[240, 180]} />
          <meshBasicMaterial
            color="#e0f2fe"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
      {drafting.showVPPlane && (
        <mesh position={[0, 80, 0]}>
          <planeGeometry args={[240, 160]} />
          <meshBasicMaterial
            color="#f1f5f9"
            transparent
            opacity={0.45}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

export function MobileWebGLCanvas({ paused }: { paused: boolean }) {
  const [contextLost, setContextLost] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const fitRef = useRef<(() => void) | null>(null);

  const registerFit = useCallback((fn: () => void) => {
    fitRef.current = fn;
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 p-4 text-center gap-2">
        <div className="text-[13px] font-bold text-slate-800">
          3D WebGL Context Paused
        </div>
        <p className="text-[11.5px] text-slate-500">
          The mobile browser reclaimed GPU memory. Tap below to restore the 3D view.
        </p>
        <button
          type="button"
          onClick={() => {
            setContextLost(false);
            setReloadKey((k) => k + 1);
          }}
          className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-[12px] font-bold"
        >
          Reload 3D View
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <Canvas
        key={reloadKey}
        frameloop={paused ? 'never' : 'always'}
        dpr={[1, 1.5]}
        camera={{ fov: 44, near: 0.5, far: 2000, position: [135, 110, 175] }}
        gl={{ antialias: true, powerPreference: 'default' }}
        style={{ touchAction: 'none' }}
      >
        <MobileSceneContent
          onContextLost={() => setContextLost(true)}
          registerFit={registerFit}
        />
      </Canvas>

      <button
        type="button"
        onClick={() => fitRef.current?.()}
        className="absolute bottom-2.5 right-2.5 z-20 px-2.5 py-1.5 rounded-lg bg-white/92 backdrop-blur border border-slate-200 shadow-sm text-[11px] font-semibold text-slate-700 active:scale-95"
      >
        Fit 3D
      </button>
    </div>
  );
}
