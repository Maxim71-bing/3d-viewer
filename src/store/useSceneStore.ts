import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  DraftingSettings,
  GizmoMode,
  IsometricViewSettings,
  PerspectiveRigState,
  ProjectionStage,
  PseudoViewerState,
  SceneSnapshot,
  SectionPlaneState,
  SolidEntity,
  SolidKind,
  SolidParams,
  SolidTransform,
  StepperState,
  TransformTarget,
} from '../types/scene';
import { PRESET_TEMPLATES } from './presets';
import { clampSolidToFirstQuadrant } from '../geometry/quadrantClamp';

const INITIAL_PRESET = PRESET_TEMPLATES[0];

export const DEFAULT_ISOMETRIC_SETTINGS: IsometricViewSettings = {
  visible: true,
  viewMode: 'shaded_hidden',
  direction: 'NE',
  showLabels: true,
  showHiddenEdges: true,
  showAxes: true,
  useExactVectorHLR: false,
};

export const DEFAULT_STEPPER_STATE: StepperState = {
  enabled: false,
  stages: [],
  activeStageIndex: 0,
  showAllStagesIn2D: false,
  animateTransition: true,
};

export const DEFAULT_PERSPECTIVE_RIG: PerspectiveRigState = {
  enabled: false,
  ppOffsetZ: 0,
  groundY: 0,
  horizonY: 55,
  showVisualRays: true,
};

function cloneSnapshot(snap: SceneSnapshot): SceneSnapshot {
  return JSON.parse(JSON.stringify(snap)) as SceneSnapshot;
}

function defaultSolidForKind(
  kind: SolidKind,
  count: number,
  overrideParams?: Partial<SolidParams>,
  overrideLabel?: string
): SolidEntity {
  const id = `solid-${kind}-${Date.now().toString(36)}-${count}`;
  const xOffset = (count % 3) * 24 - 24;
  let base: SolidEntity;
  switch (kind) {
    case 'cube':
      base = {
        id,
        label: `Cube ${count}`,
        kind,
        params: { sides: 4, baseEdge: 40, topEdge: 40, height: 40 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'prism':
      base = {
        id,
        label: `Prism ${count}`,
        kind,
        params: { sides: 6, baseEdge: 28, topEdge: 28, height: 65 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'pyramid':
      base = {
        id,
        label: `Pyramid ${count}`,
        kind,
        params: { sides: 5, baseEdge: 32, height: 70 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'pyramid_frustum':
      base = {
        id,
        label: `Pyramid Frustum ${count}`,
        kind,
        params: { sides: 4, baseEdge: 38, topEdge: 20, height: 55 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'cone':
      base = {
        id,
        label: `Cone ${count}`,
        kind,
        params: { baseRadius: 28, height: 72 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'cone_frustum':
      base = {
        id,
        label: `Cone Frustum ${count}`,
        kind,
        params: { baseRadius: 32, topRadius: 15, height: 56 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'sphere':
      base = {
        id,
        label: `Sphere ${count}`,
        kind,
        params: { baseRadius: 24 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'cylinder':
      base = {
        id,
        label: `Cylinder ${count}`,
        kind,
        params: { baseRadius: 22, height: 65 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'rectangular_prism':
      base = {
        id,
        label: `Rect. Prism ${count}`,
        kind,
        params: { baseEdge: 44, baseDepth: 26, height: 62 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'rectangular_pyramid':
      base = {
        id,
        label: `Rect. Pyramid ${count}`,
        kind,
        params: { baseEdge: 44, baseDepth: 28, height: 68 },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
    case 'csg_block':
      base = {
        id,
        label: `CSG Block ${count}`,
        kind,
        params: {
          csgOps: [
            { op: 'base', shape: 'box', dims: [60, 40, 40], position: [0, 20, 0], rotationDeg: [0, 0, 0] },
            { op: 'subtract', shape: 'cylinder', dims: [12, 46, 0], position: [0, 20, 0], rotationDeg: [0, 0, 0] },
          ],
        },
        transform: { position: [xOffset, 0, 55], rotationDeg: [0, 0, 0], pivotMode: 'base_center' },
        visible: true,
      };
      break;
  }
  if (overrideParams) {
    base.params = { ...base.params, ...overrideParams };
  }
  if (overrideLabel) {
    base.label = `${overrideLabel} ${count}`;
  }
  return base;
}

export interface SceneStoreState extends SceneSnapshot {
  // Transient UI & viewport state (excluded from Undo/Redo)
  selectedSolidId: string | null;
  transformTarget: TransformTarget;
  gizmoMode: GizmoMode;
  isometric: IsometricViewSettings;
  stepper: StepperState;
  perspectiveRig: PerspectiveRigState;
  bottomLeftTab: 'isometric' | 'true_shape';
  developmentModalOpen: boolean;
  aiMeta: {
    parsedQuestion?: string;
    finalAnswer?: string;
    usedModel?: string;
    archetype?: string;
  } | null;
  activePresetId: string | null;
  orthoZoom: number;
  orthoPanX: number;
  orthoPanYFront: number;
  orthoPanYTop: number;

  // Actions
  selectSolid: (id: string | null) => void;
  setTransformTarget: (target: TransformTarget) => void;
  setGizmoMode: (mode: GizmoMode) => void;
  updateIsometric: (patch: Partial<IsometricViewSettings>) => void;
  setBottomLeftTab: (tab: 'isometric' | 'true_shape') => void;
  setDevelopmentModalOpen: (open: boolean) => void;
  updatePerspectiveRig: (patch: Partial<PerspectiveRigState>) => void;
  clearAIMeta: () => void;
  loadAISolution: (payload: {
    solids: SolidEntity[];
    stages?: ProjectionStage[];
    sectionPlane?: SectionPlaneState;
    viewer?: Partial<PseudoViewerState>;
    perspectiveRig?: PerspectiveRigState;
    showSideView?: boolean;
    openTrueShape?: boolean;
    openDevelopment?: boolean;
    openIsometric?: boolean;
    aiMeta?: {
      parsedQuestion?: string;
      finalAnswer?: string;
      usedModel?: string;
      archetype?: string;
    };
  }) => void;
  setStepperEnabled: (enabled: boolean) => void;
  setActiveStageIndex: (index: number) => void;
  addProjectionStage: (title?: string, caption?: string) => void;
  updateProjectionStage: (id: string, patch: Partial<ProjectionStage>) => void;
  removeProjectionStage: (id: string) => void;
  toggleShowAllStagesIn2D: () => void;
  toggleAnimateTransition: () => void;
  buildDefault3StageForSelected: () => void;
  addSolid: (
    kind: SolidKind,
    overrideParams?: Partial<SolidParams>,
    overrideLabel?: string
  ) => void;
  duplicateSolid: (id: string) => void;
  removeSolid: (id: string) => void;
  updateSolidLabel: (id: string, label: string) => void;
  toggleSolidVisible: (id: string) => void;
  updateSolidParams: (id: string, patch: Partial<SolidParams>) => void;
  updateSolidTransform: (id: string, patch: Partial<SolidTransform>) => void;
  updateViewer: (patch: Partial<PseudoViewerState>) => void;
  updateSectionPlane: (patch: Partial<SectionPlaneState>) => void;
  updateDrafting: (patch: Partial<DraftingSettings>) => void;
  setOrthoCameraView: (patch: {
    orthoZoom?: number;
    orthoPanX?: number;
    orthoPanYFront?: number;
    orthoPanYTop?: number;
  }) => void;
  resetOrthoCameraView: () => void;
  loadPreset: (presetId: string) => void;
  importSceneJSON: (json: string) => { ok: boolean; error?: string };
  exportSceneJSON: () => string;
}

const initialCopy = cloneSnapshot(INITIAL_PRESET.scene);

export const useSceneStore = create<SceneStoreState>()(
  temporal(
    (set, get) => ({
      ...initialCopy,
      isometric: { ...DEFAULT_ISOMETRIC_SETTINGS, ...(initialCopy.isometric ?? {}) },
      stepper: { ...DEFAULT_STEPPER_STATE, ...(initialCopy.stepper ?? {}) },
      perspectiveRig: { ...DEFAULT_PERSPECTIVE_RIG, ...(initialCopy.perspectiveRig ?? {}) },
      bottomLeftTab: 'isometric',
      developmentModalOpen: false,
      aiMeta: null,
      selectedSolidId: initialCopy.solids[0]?.id ?? null,
      transformTarget: 'solid',
      gizmoMode: 'translate',
      activePresetId: INITIAL_PRESET.id,
      orthoZoom: 1.0,
      orthoPanX: 0,
      orthoPanYFront: 42,
      orthoPanYTop: 55,

      selectSolid: (id) =>
        set({
          selectedSolidId: id,
          transformTarget: id ? 'solid' : get().transformTarget,
        }),

      setTransformTarget: (transformTarget) => set({ transformTarget }),
      setGizmoMode: (gizmoMode) => set({ gizmoMode }),
      updateIsometric: (patch) =>
        set((state) => ({
          isometric: { ...state.isometric, ...patch },
        })),

      setBottomLeftTab: (bottomLeftTab) => set({ bottomLeftTab }),
      setDevelopmentModalOpen: (developmentModalOpen) => set({ developmentModalOpen }),

      updatePerspectiveRig: (patch) =>
        set((state) => ({
          perspectiveRig: { ...state.perspectiveRig, ...patch },
        })),

      clearAIMeta: () => set({ aiMeta: null }),

      loadAISolution: (payload) =>
        set((state) => {
          const stages = payload.stages ?? [];
          const hasStages = stages.length > 0;
          const initialSolids =
            hasStages && stages[0].solidsSnapshot?.length
              ? stages[0].solidsSnapshot
              : payload.solids;
          const shouldOpenTrueShape = Boolean(payload.openTrueShape);
          const shouldShowIsoPane = Boolean(payload.openIsometric || shouldOpenTrueShape);
          return {
            solids: initialSolids,
            selectedSolidId: initialSolids[0]?.id ?? null,
            sectionPlane:
              hasStages && stages[0].sectionPlane
                ? stages[0].sectionPlane
                : (payload.sectionPlane ?? state.sectionPlane),
            viewer: payload.viewer ? { ...state.viewer, ...payload.viewer } : state.viewer,
            perspectiveRig: payload.perspectiveRig ?? DEFAULT_PERSPECTIVE_RIG,
            drafting:
              payload.showSideView !== undefined
                ? { ...state.drafting, showSideView: payload.showSideView }
                : state.drafting,
            isometric: shouldShowIsoPane
              ? { ...state.isometric, visible: true }
              : state.isometric,
            bottomLeftTab: shouldOpenTrueShape ? 'true_shape' : state.bottomLeftTab,
            developmentModalOpen: Boolean(payload.openDevelopment),
            stepper: {
              ...DEFAULT_STEPPER_STATE,
              enabled: hasStages,
              stages,
              activeStageIndex: 0,
              showAllStagesIn2D: hasStages && stages.length > 1,
            },
            aiMeta: payload.aiMeta ?? null,
            activePresetId: null,
          };
        }),

      setStepperEnabled: (enabled) =>
        set((state) => ({
          stepper: { ...state.stepper, enabled },
        })),

      setActiveStageIndex: (index) =>
        set((state) => {
          const stages = state.stepper.stages;
          if (stages.length === 0) return state;
          const clamped = Math.max(0, Math.min(stages.length - 1, index));
          const stage = stages[clamped];
          const nextSolids = stage.solidsSnapshot?.length
            ? stage.solidsSnapshot.map((s) => ({
                ...s,
                transform: {
                  position: [...s.transform.position] as [number, number, number],
                  rotationDeg: [...s.transform.rotationDeg] as [number, number, number],
                  pivotMode: s.transform.pivotMode,
                },
              }))
            : state.solids.map((s) =>
                s.id === stage.solidId
                  ? {
                      ...s,
                      transform: {
                        position: [...stage.transform.position] as [number, number, number],
                        rotationDeg: [...stage.transform.rotationDeg] as [number, number, number],
                        pivotMode: stage.transform.pivotMode,
                      },
                    }
                  : s
              );
          return {
            stepper: { ...state.stepper, activeStageIndex: clamped },
            solids: nextSolids,
            selectedSolidId: stage.solidId || nextSolids[0]?.id || null,
            ...(stage.sectionPlane ? { sectionPlane: stage.sectionPlane } : {}),
          };
        }),

      addProjectionStage: (title, caption) =>
        set((state) => {
          const target =
            state.solids.find((s) => s.id === state.selectedSolidId) ??
            state.solids.find((s) => s.visible) ??
            state.solids[0];
          if (!target) return state;
          const nextIdx = state.stepper.stages.length + 1;
          const stage: ProjectionStage = {
            id: `stage-${Date.now().toString(36)}-${nextIdx}`,
            index: nextIdx,
            title: title ?? `Stage ${nextIdx}`,
            caption: caption ?? `${target.label} position snapshot`,
            solidId: target.id,
            transform: {
              position: [...target.transform.position],
              rotationDeg: [...target.transform.rotationDeg],
              pivotMode: target.transform.pivotMode,
            },
          };
          const stages = [...state.stepper.stages, stage];
          return {
            stepper: {
              ...state.stepper,
              enabled: true,
              stages,
              activeStageIndex: stages.length - 1,
            },
          };
        }),

      updateProjectionStage: (id, patch) =>
        set((state) => ({
          stepper: {
            ...state.stepper,
            stages: state.stepper.stages.map((st) =>
              st.id === id ? { ...st, ...patch } : st
            ),
          },
        })),

      removeProjectionStage: (id) =>
        set((state) => {
          const filtered = state.stepper.stages
            .filter((st) => st.id !== id)
            .map((st, idx) => ({ ...st, index: idx + 1 }));
          const activeStageIndex = Math.max(
            0,
            Math.min(filtered.length - 1, state.stepper.activeStageIndex)
          );
          return {
            stepper: {
              ...state.stepper,
              stages: filtered,
              activeStageIndex,
            },
          };
        }),

      toggleShowAllStagesIn2D: () =>
        set((state) => ({
          stepper: {
            ...state.stepper,
            showAllStagesIn2D: !state.stepper.showAllStagesIn2D,
          },
        })),

      toggleAnimateTransition: () =>
        set((state) => ({
          stepper: {
            ...state.stepper,
            animateTransition: !state.stepper.animateTransition,
          },
        })),

      buildDefault3StageForSelected: () =>
        set((state) => {
          const target =
            state.solids.find((s) => s.id === state.selectedSolidId) ??
            state.solids.find((s) => s.visible) ??
            state.solids[0];
          if (!target) return state;
          const basePos: [number, number, number] = [
            target.transform.position[0],
            0,
            target.transform.position[2],
          ];
          const stages: ProjectionStage[] = [
            {
              id: `stage-1-${Date.now().toString(36)}`,
              index: 1,
              title: 'Stage 1: Simple Position',
              caption: 'Base resting on HP, axis ⊥ HP',
              solidId: target.id,
              transform: {
                position: [...basePos],
                rotationDeg: [0, 0, 0],
                pivotMode: 'base_center',
              },
            },
            {
              id: `stage-2-${Date.now().toString(36)}`,
              index: 2,
              title: 'Stage 2: Inclined to HP',
              caption: 'Axis tilted 45° to HP on base edge',
              solidId: target.id,
              transform: {
                position: [...basePos],
                rotationDeg: [0, 0, 45],
                pivotMode: 'base_edge',
              },
            },
            {
              id: `stage-3-${Date.now().toString(36)}`,
              index: 3,
              title: 'Stage 3: Inclined to VP',
              caption: 'Top view of axis rotated 30° to VP',
              solidId: target.id,
              transform: {
                position: [...basePos],
                rotationDeg: [0, 30, 45],
                pivotMode: 'base_edge',
              },
            },
          ];
          return {
            stepper: {
              ...state.stepper,
              enabled: true,
              stages,
              activeStageIndex: 0,
            },
            solids: state.solids.map((s) =>
              s.id === target.id
                ? {
                    ...s,
                    transform: {
                      position: [...stages[0].transform.position],
                      rotationDeg: [...stages[0].transform.rotationDeg],
                      pivotMode: stages[0].transform.pivotMode,
                    },
                  }
                : s
            ),
            selectedSolidId: target.id,
          };
        }),

      addSolid: (kind, overrideParams, overrideLabel) =>
        set((state) => {
          const next = defaultSolidForKind(
            kind,
            state.solids.length + 1,
            overrideParams,
            overrideLabel
          );
          return {
            solids: [...state.solids, next],
            selectedSolidId: next.id,
            transformTarget: 'solid',
            activePresetId: null,
          };
        }),

      duplicateSolid: (id) =>
        set((state) => {
          const src = state.solids.find((s) => s.id === id);
          if (!src) return state;
          const copy: SolidEntity = {
            ...JSON.parse(JSON.stringify(src)),
            id: `solid-${src.kind}-${Date.now().toString(36)}`,
            label: `${src.label} Copy`,
            transform: {
              ...src.transform,
              position: [
                src.transform.position[0] + 24,
                src.transform.position[1],
                src.transform.position[2],
              ],
            },
          };
          return {
            solids: [...state.solids, copy],
            selectedSolidId: copy.id,
            transformTarget: 'solid',
            activePresetId: null,
          };
        }),

      removeSolid: (id) =>
        set((state) => {
          const filtered = state.solids.filter((s) => s.id !== id);
          const nextSelected =
            state.selectedSolidId === id ? (filtered[0]?.id ?? null) : state.selectedSolidId;
          return {
            solids: filtered,
            selectedSolidId: nextSelected,
            activePresetId: null,
          };
        }),

      updateSolidLabel: (id, label) =>
        set((state) => ({
          solids: state.solids.map((s) => (s.id === id ? { ...s, label } : s)),
        })),

      toggleSolidVisible: (id) =>
        set((state) => ({
          solids: state.solids.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
        })),

      updateSolidParams: (id, patch) =>
        set((state) => ({
          solids: state.solids.map((s) => {
            if (s.id !== id) return s;
            const updated: SolidEntity = {
              ...s,
              params: { ...s.params, ...patch },
            };
            return clampSolidToFirstQuadrant(updated, { minHP: 0, minVP: 0.5 });
          }),
          activePresetId: null,
        })),

      updateSolidTransform: (id, patch) =>
        set((state) => {
          const nextSolids = state.solids.map((s) => {
            if (s.id !== id) return s;
            const updated: SolidEntity = {
              ...s,
              transform: { ...s.transform, ...patch },
            };
            return clampSolidToFirstQuadrant(updated, { minHP: 0, minVP: 0.5 });
          });
          const updatedSolid = nextSolids.find((s) => s.id === id);
          let nextStepper = state.stepper;
          if (state.stepper.enabled && updatedSolid) {
            const activeStage = state.stepper.stages[state.stepper.activeStageIndex];
            if (activeStage && activeStage.solidId === id) {
              nextStepper = {
                ...state.stepper,
                stages: state.stepper.stages.map((st, idx) =>
                  idx === state.stepper.activeStageIndex
                    ? {
                        ...st,
                        transform: {
                          position: [...updatedSolid.transform.position],
                          rotationDeg: [...updatedSolid.transform.rotationDeg],
                          pivotMode: updatedSolid.transform.pivotMode,
                        },
                      }
                    : st
                ),
              };
            }
          }
          return {
            solids: nextSolids,
            stepper: nextStepper,
            activePresetId: null,
          };
        }),

      updateViewer: (patch) =>
        set((state) => ({
          viewer: { ...state.viewer, ...patch },
        })),

      updateSectionPlane: (patch) =>
        set((state) => ({
          sectionPlane: { ...state.sectionPlane, ...patch },
        })),

      updateDrafting: (patch) =>
        set((state) => ({
          drafting: { ...state.drafting, ...patch },
        })),

      setOrthoCameraView: (patch) => set((state) => ({ ...state, ...patch })),

      resetOrthoCameraView: () =>
        set({
          orthoZoom: 1.0,
          orthoPanX: 0,
          orthoPanYFront: 42,
          orthoPanYTop: 55,
        }),

      loadPreset: (presetId) => {
        const preset = PRESET_TEMPLATES.find((p) => p.id === presetId);
        if (!preset) return;
        const copy = cloneSnapshot(preset.scene);
        set({
          ...copy,
          stepper: { ...DEFAULT_STEPPER_STATE, ...(copy.stepper ?? {}) },
          selectedSolidId: copy.solids[0]?.id ?? null,
          transformTarget: 'solid',
          activePresetId: preset.id,
          orthoZoom: 1.0,
          orthoPanX: 0,
          orthoPanYFront: 42,
          orthoPanYTop: 55,
        });
      },

      importSceneJSON: (json) => {
        try {
          const parsed = JSON.parse(json) as Partial<SceneSnapshot>;
          if (!Array.isArray(parsed.solids) || !parsed.viewer) {
            return { ok: false, error: 'Invalid scene JSON: missing solids or viewer.' };
          }
          const current = get();
          set({
            solids: parsed.solids,
            viewer: { ...current.viewer, ...parsed.viewer },
            sectionPlane: parsed.sectionPlane
              ? { ...current.sectionPlane, ...parsed.sectionPlane }
              : current.sectionPlane,
            drafting: parsed.drafting
              ? { ...current.drafting, ...parsed.drafting }
              : current.drafting,
            isometric: parsed.isometric
              ? { ...current.isometric, ...parsed.isometric }
              : current.isometric,
            stepper: parsed.stepper
              ? { ...DEFAULT_STEPPER_STATE, ...parsed.stepper }
              : DEFAULT_STEPPER_STATE,
            selectedSolidId: parsed.solids[0]?.id ?? null,
            activePresetId: null,
          });
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to parse JSON',
          };
        }
      },

      exportSceneJSON: () => {
        const s = get();
        const snap: SceneSnapshot = {
          solids: s.solids,
          viewer: s.viewer,
          sectionPlane: s.sectionPlane,
          drafting: s.drafting,
          isometric: s.isometric,
          stepper: s.stepper,
        };
        return JSON.stringify(snap, null, 2);
      },
    }),
    {
      limit: 60,
      partialize: (state): SceneSnapshot => ({
        solids: state.solids,
        viewer: state.viewer,
        sectionPlane: state.sectionPlane,
        drafting: state.drafting,
        isometric: state.isometric,
        stepper: state.stepper,
      }),
    }
  )
);
