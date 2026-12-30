import { useState } from 'react';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Scissors,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useSceneStore } from '../store/useSceneStore';
import type { PivotMode, SolidKind, SolidParams } from '../types/scene';

type InspectorTab = 'solids' | 'viewer' | 'section' | 'stages';

const SOLID_LIBRARY: Array<{
  id: string;
  kind: SolidKind;
  label: string;
  short: string;
  overrideParams?: Partial<SolidParams>;
  overrideLabel?: string;
}> = [
  { id: 'cube', kind: 'cube', label: 'Cube (Equal Edges)', short: 'Cube' },
  {
    id: 'tri_prism',
    kind: 'prism',
    label: 'Triangular Prism',
    short: 'Tri. Prism',
    overrideParams: { sides: 3, baseEdge: 34, topEdge: 34, height: 65 },
    overrideLabel: 'Tri. Prism',
  },
  {
    id: 'tri_pyramid',
    kind: 'pyramid',
    label: 'Triangular Pyramid',
    short: 'Tri. Pyramid',
    overrideParams: { sides: 3, baseEdge: 36, height: 68 },
    overrideLabel: 'Tri. Pyramid',
  },
  { id: 'prism', kind: 'prism', label: 'Polygonal Prism', short: 'Prism' },
  { id: 'pyramid', kind: 'pyramid', label: 'Polygonal Pyramid', short: 'Pyramid' },
  { id: 'pyramid_frustum', kind: 'pyramid_frustum', label: 'Pyramid Frustum', short: 'Pyr. Frustum' },
  { id: 'cone', kind: 'cone', label: 'Right Cone', short: 'Cone' },
  { id: 'cone_frustum', kind: 'cone_frustum', label: 'Cone Frustum', short: 'Cone Frust.' },
  { id: 'cylinder', kind: 'cylinder', label: 'Right Cylinder', short: 'Cylinder' },
  { id: 'sphere', kind: 'sphere', label: 'Sphere', short: 'Sphere' },
  { id: 'hemisphere', kind: 'hemisphere', label: 'Hemisphere', short: 'Hemisphere' },
];

export function InspectorSidebar() {
  const [tab, setTab] = useState<InspectorTab>('solids');

  return (
    <aside className="w-[312px] shrink-0 h-full bg-white border-r border-slate-200 flex flex-col z-30">
      {/* Inspector Tab Switcher */}
      <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/70 p-1 gap-1">
        <TabButton
          active={tab === 'solids'}
          onClick={() => setTab('solids')}
          icon={<Box className="w-3.5 h-3.5" />}
          label="Solids"
        />
        <TabButton
          active={tab === 'viewer'}
          onClick={() => setTab('viewer')}
          icon={<Eye className="w-3.5 h-3.5" />}
          label="Viewer"
        />
        <TabButton
          active={tab === 'section'}
          onClick={() => setTab('section')}
          icon={<Scissors className="w-3.5 h-3.5" />}
          label="Section"
        />
        <TabButton
          active={tab === 'stages'}
          onClick={() => setTab('stages')}
          icon={<Layers className="w-3.5 h-3.5" />}
          label="Stages"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {tab === 'solids' && <SolidsTab />}
        {tab === 'viewer' && <ViewerTab />}
        {tab === 'section' && <SectionTab />}
        {tab === 'stages' && <StagesTab />}
      </div>
    </aside>
  );
}

function SolidsTab() {
  const solids = useSceneStore((s) => s.solids);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);
  const addSolid = useSceneStore((s) => s.addSolid);
  const duplicateSolid = useSceneStore((s) => s.duplicateSolid);
  const removeSolid = useSceneStore((s) => s.removeSolid);
  const selectSolid = useSceneStore((s) => s.selectSolid);
  const toggleSolidVisible = useSceneStore((s) => s.toggleSolidVisible);
  const updateSolidLabel = useSceneStore((s) => s.updateSolidLabel);
  const updateSolidParams = useSceneStore((s) => s.updateSolidParams);
  const updateSolidTransform = useSceneStore((s) => s.updateSolidTransform);

  const selectedSolid = solids.find((s) => s.id === selectedSolidId) ?? null;

  return (
    <>
            {/* Add Solid Library */}
            <section>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Add Parametric Solid
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SOLID_LIBRARY.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      addSolid(item.kind, item.overrideParams, item.overrideLabel)
                    }
                    title={item.label}
                    className="flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 hover:text-sky-800 text-[11px] font-medium text-slate-700 transition-colors"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.short}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Scene Hierarchy List */}
            <section>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Scene Solids ({solids.length})
                </span>
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                {solids.length === 0 && (
                  <div className="text-[11px] text-slate-400 italic py-2 text-center border border-dashed border-slate-200 rounded-md">
                    No solids in scene. Add one above.
                  </div>
                )}
                {solids.map((s) => {
                  const selected = s.id === selectedSolidId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => selectSolid(s.id)}
                      className={`flex items-center justify-between px-2 py-1.5 rounded-md border cursor-pointer text-[11.5px] transition-colors ${
                        selected
                          ? 'bg-sky-50/80 border-sky-300 text-slate-900 font-medium'
                          : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate flex-1 pr-2">{s.label}</span>
                      <div
                        className="flex items-center gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSolidVisible(s.id)}
                          title={s.visible ? 'Hide solid' : 'Show solid'}
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
                        >
                          {s.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateSolid(s.id)}
                          title="Duplicate solid"
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSolid(s.id)}
                          title="Delete solid"
                          className="p-1 rounded hover:bg-rose-100 text-slate-500 hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Selected Solid Inspector */}
            {selectedSolid && (
              <>
                <div className="border-t border-slate-200 pt-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Dimensions (mm)</span>
                    </div>
                    <input
                      type="text"
                      value={selectedSolid.label}
                      onChange={(e) =>
                        updateSolidLabel(selectedSolid.id, e.target.value)
                      }
                      className="w-36 px-2 py-0.5 text-[11.5px] font-medium text-slate-800 border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  {/* Cube parameter (equal side lengths) */}
                  {selectedSolid.kind === 'cube' && (
                    <div className="space-y-2.5">
                      <ParamSlider
                        label="Edge Length (a)"
                        value={selectedSolid.params.baseEdge ?? 40}
                        min={6}
                        max={90}
                        step={1}
                        unit="mm"
                        onChange={(v) =>
                          updateSolidParams(selectedSolid.id, {
                            sides: 4,
                            baseEdge: v,
                            topEdge: v,
                            height: v,
                          })
                        }
                      />
                    </div>
                  )}

                  {/* Polygonal parameters */}
                  {(selectedSolid.kind === 'prism' ||
                    selectedSolid.kind === 'pyramid' ||
                    selectedSolid.kind === 'pyramid_frustum') && (
                    <div className="space-y-2.5">
                      <ParamSlider
                        label="Sides (N)"
                        value={selectedSolid.params.sides ?? 6}
                        min={3}
                        max={12}
                        step={1}
                        unit=""
                        onChange={(v) =>
                          updateSolidParams(selectedSolid.id, { sides: v })
                        }
                      />
                      <ParamSlider
                        label="Base Edge (a)"
                        value={selectedSolid.params.baseEdge ?? 30}
                        min={6}
                        max={80}
                        step={1}
                        unit="mm"
                        onChange={(v) =>
                          updateSolidParams(selectedSolid.id, {
                            baseEdge: v,
                            ...(selectedSolid.kind === 'prism' ? { topEdge: v } : {}),
                          })
                        }
                      />
                      {selectedSolid.kind === 'pyramid_frustum' && (
                        <ParamSlider
                          label="Top Edge (a₂)"
                          value={selectedSolid.params.topEdge ?? 16}
                          min={4}
                          max={70}
                          step={1}
                          unit="mm"
                          onChange={(v) =>
                            updateSolidParams(selectedSolid.id, { topEdge: v })
                          }
                        />
                      )}
                      <ParamSlider
                        label="Axis Height (h)"
                        value={selectedSolid.params.height ?? 65}
                        min={10}
                        max={130}
                        step={1}
                        unit="mm"
                        onChange={(v) =>
                          updateSolidParams(selectedSolid.id, { height: v })
                        }
                      />
                    </div>
                  )}

                  {/* Cone / Cone Frustum / Cylinder / Sphere / Hemisphere parameters */}
                  {(selectedSolid.kind === 'cone' ||
                    selectedSolid.kind === 'cone_frustum' ||
                    selectedSolid.kind === 'cylinder' ||
                    selectedSolid.kind === 'sphere' ||
                    selectedSolid.kind === 'hemisphere') && (
                    <div className="space-y-2.5">
                      <ParamSlider
                        label={
                          selectedSolid.kind === 'sphere' || selectedSolid.kind === 'hemisphere'
                            ? 'Radius (R)'
                            : 'Base Radius (R₁)'
                        }
                        value={selectedSolid.params.baseRadius ?? 28}
                        min={6}
                        max={70}
                        step={1}
                        unit="mm"
                        onChange={(v) =>
                          updateSolidParams(selectedSolid.id, { baseRadius: v })
                        }
                      />
                      {selectedSolid.kind === 'cone_frustum' && (
                        <ParamSlider
                          label="Top Radius (R₂)"
                          value={selectedSolid.params.topRadius ?? 14}
                          min={2}
                          max={60}
                          step={1}
                          unit="mm"
                          onChange={(v) =>
                            updateSolidParams(selectedSolid.id, { topRadius: v })
                          }
                        />
                      )}
                      {selectedSolid.kind !== 'sphere' && selectedSolid.kind !== 'hemisphere' && (
                        <ParamSlider
                          label="Axis Height (h)"
                          value={selectedSolid.params.height ?? 70}
                          min={10}
                          max={130}
                          step={1}
                          unit="mm"
                          onChange={(v) =>
                            updateSolidParams(selectedSolid.id, { height: v })
                          }
                        />
                      )}
                      {selectedSolid.kind === 'hemisphere' && (
                        <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                          <span>Inverted Bowl (Flat Rim Top)</span>
                          <input
                            type="checkbox"
                            checked={selectedSolid.params.inverted ?? false}
                            onChange={(e) =>
                              updateSolidParams(selectedSolid.id, { inverted: e.target.checked })
                            }
                            className="rounded border-slate-300 text-sky-600"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Pivot Mode & Transform */}
                <div className="border-t border-slate-200 pt-3 space-y-3">
                  <div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Pivot Mode
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['base_center', 'Base Ctr'],
                          ['base_edge', 'Base Edge'],
                          ['centroid', 'Centroid'],
                        ] as Array<[PivotMode, string]>
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            updateSolidTransform(selectedSolid.id, {
                              pivotMode: mode,
                            })
                          }
                          className={`py-1 px-1.5 rounded border text-[10.5px] font-medium transition-colors ${
                            selectedSolid.transform.pivotMode === mode
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                      Position (HP / VP Coordinates)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <CompactNumInput
                        label="X (mm)"
                        value={selectedSolid.transform.position[0]}
                        onChange={(x) => {
                          const [, y, z] = selectedSolid.transform.position;
                          updateSolidTransform(selectedSolid.id, {
                            position: [x, y, z],
                          });
                        }}
                      />
                      <CompactNumInput
                        label="Abv HP (Y)"
                        value={selectedSolid.transform.position[1]}
                        onChange={(y) => {
                          const [x, , z] = selectedSolid.transform.position;
                          updateSolidTransform(selectedSolid.id, {
                            position: [x, y, z],
                          });
                        }}
                      />
                      <CompactNumInput
                        label="Frnt VP (Z)"
                        value={selectedSolid.transform.position[2]}
                        onChange={(z) => {
                          const [x, y] = selectedSolid.transform.position;
                          updateSolidTransform(selectedSolid.id, {
                            position: [x, y, z],
                          });
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                        Rotation (Degrees)
                      </span>
                      <div className="flex items-center gap-1">
                        {[0, 30, 45, 60].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => {
                              const [rx, ry] = selectedSolid.transform.rotationDeg;
                              updateSolidTransform(selectedSolid.id, {
                                rotationDeg: [rx, ry, deg],
                              });
                            }}
                            title={`Set Tilt Z = ${deg}°`}
                            className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-sky-100 text-[10px] font-mono-num text-slate-700"
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <CompactNumInput
                        label="Tilt X°"
                        value={selectedSolid.transform.rotationDeg[0]}
                        onChange={(rx) => {
                          const [, ry, rz] = selectedSolid.transform.rotationDeg;
                          updateSolidTransform(selectedSolid.id, {
                            rotationDeg: [rx, ry, rz],
                          });
                        }}
                      />
                      <CompactNumInput
                        label="Spin Y°"
                        value={selectedSolid.transform.rotationDeg[1]}
                        onChange={(ry) => {
                          const [rx, , rz] = selectedSolid.transform.rotationDeg;
                          updateSolidTransform(selectedSolid.id, {
                            rotationDeg: [rx, ry, rz],
                          });
                        }}
                      />
                      <CompactNumInput
                        label="Tilt Z°"
                        value={selectedSolid.transform.rotationDeg[2]}
                        onChange={(rz) => {
                          const [rx, ry] = selectedSolid.transform.rotationDeg;
                          updateSolidTransform(selectedSolid.id, {
                            rotationDeg: [rx, ry, rz],
                          });
                        }}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
  );
}

function ViewerTab() {
  const viewer = useSceneStore((s) => s.viewer);
  const drafting = useSceneStore((s) => s.drafting);
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const transformTarget = useSceneStore((s) => s.transformTarget);
  const gizmoMode = useSceneStore((s) => s.gizmoMode);
  const updateViewer = useSceneStore((s) => s.updateViewer);
  const updateDrafting = useSceneStore((s) => s.updateDrafting);
  const updateSheet3D = useSceneStore((s) => s.updateSheet3D);
  const updatePerspectiveRig = useSceneStore((s) => s.updatePerspectiveRig);
  const setTransformTarget = useSceneStore((s) => s.setTransformTarget);
  const setGizmoMode = useSceneStore((s) => s.setGizmoMode);
  const [rigOpen, setRigOpen] = useState(true);

  const rig = sheet3D.perspectiveRig;

  return (
          <div className="space-y-4">
            <div className="rounded-lg bg-sky-50/70 border border-sky-200 p-2.5 text-[11px] text-sky-900 leading-relaxed">
              Move or rotate the Station Point (SP) with the 3D mouse gizmo (G / R),
              drag inside the Pseudo-Viewer POV window to aim, or enter exact coordinates below.
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() =>
                  setTransformTarget(
                    transformTarget === 'viewer' ? 'solid' : 'viewer'
                  )
                }
                className={`w-full py-1.5 px-3 rounded-md text-[11.5px] font-semibold border transition-colors ${
                  transformTarget === 'viewer'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {transformTarget === 'viewer'
                  ? 'Active: Controlling Viewer SP in 3D'
                  : 'Attach 3D Mouse Gizmo to Viewer SP'}
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTransformTarget('viewer');
                    setGizmoMode('translate');
                  }}
                  className={`py-1 px-2 rounded-md border text-[11px] font-medium ${
                    transformTarget === 'viewer' && gizmoMode === 'translate'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Move Viewer (G)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransformTarget('viewer');
                    setGizmoMode('rotate');
                  }}
                  className={`py-1 px-2 rounded-md border text-[11px] font-medium ${
                    transformTarget === 'viewer' && gizmoMode === 'rotate'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Rotate Aim (R)
                </button>
              </div>
            </div>

            {/* Viewer Mode */}
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Sight Mode
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateViewer({ mode: 'omnidirectional' })}
                  className={`py-1.5 px-2 rounded-md border text-[11px] font-medium ${
                    viewer.mode === 'omnidirectional'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  360° Omnidirectional
                </button>
                <button
                  type="button"
                  onClick={() => updateViewer({ mode: 'cone_fov' })}
                  className={`py-1.5 px-2 rounded-md border text-[11px] font-medium ${
                    viewer.mode === 'cone_fov'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Gaze Cone (FOV)
                </button>
              </div>
            </div>

            {/* Viewer Position */}
            <div className="space-y-2.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Station Point (SP) Position
              </div>
              <ParamSlider
                label="SP X"
                value={viewer.position[0]}
                min={-180}
                max={180}
                step={1}
                unit="mm"
                onChange={(x) =>
                  updateViewer({
                    position: [x, viewer.position[1], viewer.position[2]],
                  })
                }
              />
              <ParamSlider
                label="SP Height (Y)"
                value={viewer.position[1]}
                min={-40}
                max={180}
                step={1}
                unit="mm"
                onChange={(y) =>
                  updateViewer({
                    position: [viewer.position[0], y, viewer.position[2]],
                  })
                }
              />
              <ParamSlider
                label="SP Dist VP (Z)"
                value={viewer.position[2]}
                min={-120}
                max={220}
                step={1}
                unit="mm"
                onChange={(z) =>
                  updateViewer({
                    position: [viewer.position[0], viewer.position[1], z],
                  })
                }
              />
            </div>

            {/* Aim Target & Gaze Cone parameters */}
            <div className="space-y-2.5 border-t border-slate-200 pt-3">
              {viewer.mode === 'cone_fov' && (
                <ParamSlider
                  label="Cone FOV"
                  value={viewer.fovDeg}
                  min={20}
                  max={110}
                  step={1}
                  unit="°"
                  onChange={(fovDeg) => updateViewer({ fovDeg })}
                />
              )}
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Viewer Aim Target
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <CompactNumInput
                  label="Aim X"
                  value={viewer.target[0]}
                  onChange={(x) =>
                    updateViewer({
                      target: [x, viewer.target[1], viewer.target[2]],
                    })
                  }
                />
                <CompactNumInput
                  label="Aim Y"
                  value={viewer.target[1]}
                  onChange={(y) =>
                    updateViewer({
                      target: [viewer.target[0], y, viewer.target[2]],
                    })
                  }
                />
                <CompactNumInput
                  label="Aim Z"
                  value={viewer.target[2]}
                  onChange={(z) =>
                    updateViewer({
                      target: [viewer.target[0], viewer.target[1], z],
                    })
                  }
                />
              </div>
            </div>

            {/* Highlight Style & Sight Rays */}
            <div className="space-y-2.5 border-t border-slate-200 pt-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Occluded Region Style
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateViewer({ highlightStyle: 'hatch_shadow' })}
                  className={`py-1.5 px-2 rounded-md border text-[11px] font-medium ${
                    viewer.highlightStyle === 'hatch_shadow'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Diagonal Hatch
                </button>
                <button
                  type="button"
                  onClick={() => updateViewer({ highlightStyle: 'color_zones' })}
                  className={`py-1.5 px-2 rounded-md border text-[11px] font-medium ${
                    viewer.highlightStyle === 'color_zones'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Solid Color Zones
                </button>
              </div>

              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Show Sight Rays to Solid</span>
                <input
                  type="checkbox"
                  checked={viewer.showSightRays}
                  onChange={(e) =>
                    updateViewer({ showSightRays: e.target.checked })
                  }
                  className="rounded border-slate-300 text-sky-600"
                />
              </label>

              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Show True Viewer PiP</span>
                <input
                  type="checkbox"
                  checked={drafting.showTrueViewerPiP}
                  onChange={(e) =>
                    updateDrafting({ showTrueViewerPiP: e.target.checked })
                  }
                  className="rounded border-slate-300 text-sky-600"
                />
              </label>
            </div>

            {/* Visual-Ray Perspective Rig (PP / HL / GL) */}
            <div className="space-y-2.5 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setRigOpen((v) => !v)}
                className="w-full flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-slate-600 hover:text-slate-900"
              >
                <span>Perspective Rig (PP / HL / GL)</span>
                <span className="text-slate-400">{rigOpen ? '▾' : '▸'}</span>
              </button>

              {rigOpen && (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        updatePerspectiveRig({ method: 'top_front' });
                        updateSheet3D({ activeSheet: 'perspective_sheet' });
                      }}
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium ${
                        rig.method === 'top_front'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Top + Front (18.31)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updatePerspectiveRig({ method: 'top_side' });
                        updateSheet3D({ activeSheet: 'perspective_sheet' });
                      }}
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium ${
                        rig.method === 'top_side'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Top + Side (18.32)
                    </button>
                  </div>

                  <ParamSlider
                    label="Object Behind PP"
                    value={rig.objectBehindPPMm}
                    min={-20}
                    max={80}
                    step={1}
                    unit="mm"
                    onChange={(v) => updatePerspectiveRig({ objectBehindPPMm: v })}
                  />
                  <ParamSlider
                    label="SP in Front of PP"
                    value={rig.spInFrontOfPPMm}
                    min={15}
                    max={150}
                    step={1}
                    unit="mm"
                    onChange={(v) => updatePerspectiveRig({ spInFrontOfPPMm: v })}
                  />
                  <ParamSlider
                    label="HL Above GL (SP Y)"
                    value={rig.spHeightAboveGLMm}
                    min={10}
                    max={160}
                    step={1}
                    unit="mm"
                    onChange={(v) => updatePerspectiveRig({ spHeightAboveGLMm: v })}
                  />
                  <ParamSlider
                    label="SP Offset (R+/L-)"
                    value={rig.spOffsetRightOfAxisMm}
                    min={-120}
                    max={120}
                    step={1}
                    unit="mm"
                    onChange={(v) => updatePerspectiveRig({ spOffsetRightOfAxisMm: v })}
                  />
                  {rig.method === 'top_side' && (
                    <ParamSlider
                      label="Side View Gap (x₁-y₁)"
                      value={rig.sideViewGapMm}
                      min={25}
                      max={120}
                      step={1}
                      unit="mm"
                      onChange={(v) => updatePerspectiveRig({ sideViewGapMm: v })}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
  );
}

function SectionTab() {
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const updateSectionPlane = useSceneStore((s) => s.updateSectionPlane);
  const updateDrafting = useSceneStore((s) => s.updateDrafting);

  return (
          <div className="space-y-4">
            <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <div>
                <div className="text-[12px] font-semibold text-slate-900">
                  Cutting / Section Plane
                </div>
                <div className="text-[10.5px] text-slate-500">
                  Slice solids with 45° hatched true section cap
                </div>
              </div>
              <input
                type="checkbox"
                checked={sectionPlane.enabled}
                onChange={(e) =>
                  updateSectionPlane({ enabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-rose-600"
              />
            </label>

            {sectionPlane.enabled && (
              <div className="space-y-3">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Plane Orientation
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['horizontal', '∥ HP'],
                        ['vertical_vp', '∥ VP'],
                        ['inclined', '∠ HP'],
                        ['inclined_vp', '∠ VP'],
                      ] as const
                    ).map(([ax, lbl]) => (
                      <button
                        key={ax}
                        type="button"
                        onClick={() => updateSectionPlane({ axis: ax })}
                        className={`py-1.5 px-1.5 rounded-md border text-[11px] font-medium ${
                          sectionPlane.axis === ax
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <ParamSlider
                  label={
                    sectionPlane.axis === 'vertical_vp' ||
                    sectionPlane.axis === 'inclined_vp'
                      ? 'Dist from VP (Z)'
                      : 'Cut Height (Y)'
                  }
                  value={sectionPlane.positionMm}
                  min={-20}
                  max={120}
                  step={1}
                  unit="mm"
                  onChange={(positionMm) => updateSectionPlane({ positionMm })}
                />

                {(sectionPlane.axis === 'inclined' ||
                  sectionPlane.axis === 'inclined_vp') && (
                  <ParamSlider
                    label="Plane Tilt Angle"
                    value={sectionPlane.tiltDeg}
                    min={-75}
                    max={75}
                    step={1}
                    unit="°"
                    onChange={(tiltDeg) => updateSectionPlane({ tiltDeg })}
                  />
                )}

                <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                  <span>Flip Kept Half</span>
                  <input
                    type="checkbox"
                    checked={sectionPlane.flip}
                    onChange={(e) =>
                      updateSectionPlane({ flip: e.target.checked })
                    }
                    className="rounded border-slate-300 text-rose-600"
                  />
                </label>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                3D Reference Planes
              </div>
              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Show Horizontal Plane (HP)</span>
                <input
                  type="checkbox"
                  checked={drafting.showHPPlane}
                  onChange={(e) =>
                    updateDrafting({ showHPPlane: e.target.checked })
                  }
                />
              </label>
              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Show Vertical Plane (VP)</span>
                <input
                  type="checkbox"
                  checked={drafting.showVPPlane}
                  onChange={(e) =>
                    updateDrafting({ showVPPlane: e.target.checked })
                  }
                />
              </label>
              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Show 10 mm HP Grid</span>
                <input
                  type="checkbox"
                  checked={drafting.showGrid}
                  onChange={(e) =>
                    updateDrafting({ showGrid: e.target.checked })
                  }
                />
              </label>
            </div>
          </div>
  );
}

function StagesTab() {
  const stepper = useSceneStore((s) => s.stepper);
  const setStepperEnabled = useSceneStore((s) => s.setStepperEnabled);
  const setActiveStageIndex = useSceneStore((s) => s.setActiveStageIndex);
  const addProjectionStage = useSceneStore((s) => s.addProjectionStage);
  const removeProjectionStage = useSceneStore((s) => s.removeProjectionStage);
  const toggleShowAllStagesIn2D = useSceneStore((s) => s.toggleShowAllStagesIn2D);
  const toggleAnimateTransition = useSceneStore((s) => s.toggleAnimateTransition);
  const buildDefault3StageForSelected = useSceneStore(
    (s) => s.buildDefault3StageForSelected
  );

  return (
          <div className="space-y-4">
            <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <div>
                <div className="text-[12px] font-semibold text-slate-800">
                  Enable Multi-Stage Stepper
                </div>
                <div className="text-[10.5px] text-slate-500">
                  Step through 3-stage inclination problems
                </div>
              </div>
              <input
                type="checkbox"
                checked={stepper.enabled}
                onChange={(e) => setStepperEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
            </label>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={buildDefault3StageForSelected}
                className="w-full py-2 px-3 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11.5px] font-semibold shadow-xs transition-colors"
              >
                Auto-Build 3-Stage Problem (Selected Solid)
              </button>
              <button
                type="button"
                onClick={() => addProjectionStage()}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11.5px] font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Capture Current Pose as Stage
              </button>
            </div>

            <div className="space-y-1.5 border-t border-slate-200 pt-3">
              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Side-by-Side 2D Sheet (All Stages)</span>
                <input
                  type="checkbox"
                  checked={stepper.showAllStagesIn2D}
                  onChange={toggleShowAllStagesIn2D}
                  className="rounded border-slate-300 text-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between py-1 cursor-pointer text-[12px] text-slate-700">
                <span>Animate 3D Stage Transitions</span>
                <input
                  type="checkbox"
                  checked={stepper.animateTransition}
                  onChange={toggleAnimateTransition}
                  className="rounded border-slate-300 text-indigo-600"
                />
              </label>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Projection Stages ({stepper.stages.length})
              </div>
              {stepper.stages.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 p-3 text-[11px] text-slate-500 text-center">
                  No stages yet. Click &ldquo;Auto-Build 3-Stage Problem&rdquo; or capture poses manually.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {stepper.stages.map((st, idx) => {
                    const isActive = idx === stepper.activeStageIndex;
                    return (
                      <div
                        key={st.id}
                        className={`flex items-start justify-between gap-2 rounded-lg border p-2 transition-colors ${
                          isActive
                            ? 'border-indigo-400 bg-indigo-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!stepper.enabled) setStepperEnabled(true);
                            setActiveStageIndex(idx);
                          }}
                          className="flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center justify-center h-4 w-4 rounded-full text-[10px] font-bold ${
                                isActive
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="text-[11.5px] font-semibold text-slate-900 truncate">
                              {st.title}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 pl-5.5">
                            {st.caption}
                          </div>
                          <div className="font-mono-num text-[9.5px] text-slate-400 mt-0.5 pl-5.5">
                            Rot: [{st.transform.rotationDeg.join('°, ')}°] • {st.transform.pivotMode}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeProjectionStage(st.id)}
                          title="Remove stage"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-[11.5px] font-semibold transition-colors ${
        active
          ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
          : 'text-slate-500 hover:text-slate-800'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function ParamSlider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commitDraft = (raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      const clamped = Math.min(max, Math.max(min, n));
      onChange(clamped);
    }
    setDraft(null);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-slate-600 font-medium">{label}</span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={draft ?? value}
            min={min}
            max={max}
            step={step}
            onFocus={() => setDraft(String(value))}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commitDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft((e.target as HTMLInputElement).value);
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="w-14 text-right font-mono-num text-[11px] font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:outline-none focus:border-sky-500"
          />
          {unit && <span className="text-[10px] text-slate-400 w-5">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={() => useSceneStore.temporal.getState().pause()}
        onPointerUp={() => useSceneStore.temporal.getState().resume()}
        onPointerCancel={() => useSceneStore.temporal.getState().resume()}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cad-slider w-full"
      />
    </div>
  );
}

function CompactNumInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block">
      <span className="block text-[10px] text-slate-500 mb-0.5 truncate">
        {label}
      </span>
      <input
        type="number"
        step={1}
        value={Math.round(value * 10) / 10}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        className="w-full font-mono-num text-[11px] font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-sky-500"
      />
    </label>
  );
}
