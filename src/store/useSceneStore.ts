import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  AiSolveMeta,
  DraftingSettings,
  GizmoMode,
  IsometricViewSettings,
  PerspectiveSheetRig,
  ProjectionStage,
  PseudoViewerState,
  SceneSnapshot,
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
  SolidKind,
  SolidParams,
  SolidTransform,
  StepperState,
  StepsPanelState,
  TransformTarget,
  WorkspaceMode,
} from '../types/scene';
import type { Construction2DSpec, SolvedConstruction2D } from '../types/construction2d';
import { clampSolidToFirstQuadrant } from '../geometry/quadrantClamp';
import { PRESET_TEMPLATES } from './presets';

const INITIAL_PRESET = PRESET_TEMPLATES[0];

const STEPS_LAYOUT_STORAGE_KEY = 'orthosight_steps_panel_layout_v1';

function loadSavedStepsLayout(): Partial<StepsPanelState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STEPS_LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StepsPanelState>;
    const out: Partial<StepsPanelState> = {};
    if (parsed.mode === 'docked_right' || parsed.mode === 'floating') {
      out.mode = parsed.mode;
    }
    if (typeof parsed.dockWidthPx === 'number' && Number.isFinite(parsed.dockWidthPx)) {
      out.dockWidthPx = Math.max(280, Math.min(440, parsed.dockWidthPx));
    }
    if (
      parsed.floatingPos &&
      typeof parsed.floatingPos.x === 'number' &&
      typeof parsed.floatingPos.y === 'number'
    ) {
      out.floatingPos = parsed.floatingPos;
    }
    if (
      parsed.floatingSize &&
      typeof parsed.floatingSize.w === 'number' &&
      typeof parsed.floatingSize.h === 'number'
    ) {
      out.floatingSize = {
        w: Math.max(280, Math.min(560, parsed.floatingSize.w)),
        h: Math.max(260, Math.min(900, parsed.floatingSize.h)),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function saveStepsLayout(panel: StepsPanelState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STEPS_LAYOUT_STORAGE_KEY,
      JSON.stringify({
        mode: panel.mode,
        dockWidthPx: panel.dockWidthPx,
        floatingPos: panel.floatingPos,
        floatingSize: panel.floatingSize,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_STEPS_PANEL_STATE: StepsPanelState = {
  isOpen: true,
  mode: 'docked_right',
  dockWidthPx: 336,
  floatingPos: { x: 860, y: 64 },
  floatingSize: { w: 340, h: 520 },
  activeStepIndex: 1,
  showAllSteps: true,
  isPlaying: false,
  ...loadSavedStepsLayout(),
};

export const DEFAULT_2D_SPEC: Construction2DSpec = {
  topic: 'conic_curve',
  kind: 'ellipse',
  focusToDirectrixMm: 50,
  eccentricityNum: 2,
  eccentricityDen: 3,
  tangentAtDistMm: 45,
};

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

export const DEFAULT_PERSPECTIVE_RIG: PerspectiveSheetRig = {
  method: 'top_front',
  objectBehindPPMm: 20,
  spInFrontOfPPMm: 55,
  spHeightAboveGLMm: 75,
  spOffsetRightOfAxisMm: 40,
  sideViewGapMm: 55,
  showGroundPlaneLabels: true,
};

export const DEFAULT_SHEET_3D_SETTINGS: Sheet3DSettings = {
  activeSheet: 'live_3d',
  layoutMode: 'split_right',
  isoUseScale: true,
  showDimensions: true,
  showStepBadges: true,
  showConstructionLines: true,
  perspectiveRig: { ...DEFAULT_PERSPECTIVE_RIG },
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
    case 'cylinder':
      base = {
        id,
        label: `Cylinder ${count}`,
        kind,
        params: { baseRadius: 24, height: 65 },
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
    case 'hemisphere':
      base = {
        id,
        label: `Hemisphere ${count}`,
        kind,
        params: { baseRadius: 30, inverted: true },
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
  workspaceMode: WorkspaceMode;
  construction2DSpec: Construction2DSpec;
  construction2D: SolvedConstruction2D | null;
  stepsPanel: StepsPanelState;
  aiMeta: AiSolveMeta | null;
  requested3DAction: {
    action: 'open_true_shape' | 'open_development' | 'open_isometric';
    nonce: number;
  } | null;

  selectedSolidId: string | null;
  transformTarget: TransformTarget;
  gizmoMode: GizmoMode;
  isometric: IsometricViewSettings;
  stepper: StepperState;
  sheet3D: Sheet3DSettings;
  activePresetId: string | null;
  orthoZoom: number;
  orthoPanX: number;
  orthoPanYFront: number;
  orthoPanYTop: number;

  // Actions
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setConstruction2DSpec: (spec: Construction2DSpec) => void;
  setSolvedConstruction2D: (solved: SolvedConstruction2D | null) => void;
  updateStepsPanel: (patch: Partial<StepsPanelState>) => void;
  setAiMeta: (meta: AiSolveMeta | null) => void;
  trigger3DAction: (
    action: 'open_true_shape' | 'open_development' | 'open_isometric'
  ) => void;

  selectSolid: (id: string | null) => void;
  setTransformTarget: (target: TransformTarget) => void;
  setGizmoMode: (mode: GizmoMode) => void;
  updateIsometric: (patch: Partial<IsometricViewSettings>) => void;
  updateSheet3D: (patch: Partial<Sheet3DSettings>) => void;
  updatePerspectiveRig: (patch: Partial<PerspectiveSheetRig>) => void;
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
      workspaceMode: '3d',
      construction2DSpec: DEFAULT_2D_SPEC,
      construction2D: null,
      stepsPanel: { ...DEFAULT_STEPS_PANEL_STATE },
      aiMeta: null,
      requested3DAction: null,

      isometric: { ...DEFAULT_ISOMETRIC_SETTINGS, ...(initialCopy.isometric ?? {}) },
      stepper: { ...DEFAULT_STEPPER_STATE, ...(initialCopy.stepper ?? {}) },
      sheet3D: {
        ...DEFAULT_SHEET_3D_SETTINGS,
        perspectiveRig: {
          ...DEFAULT_PERSPECTIVE_RIG,
          ...(initialCopy.perspectiveRig ?? {}),
        },
      },
      selectedSolidId: initialCopy.solids[0]?.id ?? null,
      transformTarget: 'solid',
      gizmoMode: 'translate',
      activePresetId: INITIAL_PRESET.id,
      orthoZoom: 1.0,
      orthoPanX: 0,
      orthoPanYFront: 42,
      orthoPanYTop: 55,

      updateSheet3D: (patch) =>
        set((state) => ({
          sheet3D: { ...state.sheet3D, ...patch },
          ...(patch.activeSheet !== undefined &&
          patch.activeSheet !== state.sheet3D.activeSheet
            ? {
                stepsPanel: {
                  ...state.stepsPanel,
                  activeStepIndex: 1,
                  isPlaying: false,
                },
              }
            : {}),
        })),

      updatePerspectiveRig: (patch) =>
        set((state) => {
          const nextRig: PerspectiveSheetRig = {
            ...state.sheet3D.perspectiveRig,
            ...patch,
          };
          const primary = state.solids.find((s) => s.visible) ?? state.solids[0];
          const solidX = primary?.transform.position[0] ?? 0;
          const solidZ = primary?.transform.position[2] ?? 55;
          const halfD =
            primary?.params.baseRadius ?? (primary?.params.baseEdge ?? 40) * 0.5;
          const ppZ = solidZ + halfD + nextRig.objectBehindPPMm;
          return {
            sheet3D: { ...state.sheet3D, perspectiveRig: nextRig },
            viewer: {
              ...state.viewer,
              position: [
                solidX + nextRig.spOffsetRightOfAxisMm,
                nextRig.spHeightAboveGLMm,
                ppZ + nextRig.spInFrontOfPPMm,
              ],
            },
          };
        }),

      setWorkspaceMode: (workspaceMode) =>
        set((state) => ({
          workspaceMode,
          stepsPanel: { ...state.stepsPanel, isPlaying: false },
        })),

      setConstruction2DSpec: (construction2DSpec) => set({ construction2DSpec }),

      setSolvedConstruction2D: (construction2D) => set({ construction2D }),

      updateStepsPanel: (patch) =>
        set((state) => {
          const next: StepsPanelState = { ...state.stepsPanel, ...patch };
          if (
            patch.mode !== undefined ||
            patch.dockWidthPx !== undefined ||
            patch.floatingPos !== undefined ||
            patch.floatingSize !== undefined
          ) {
            saveStepsLayout(next);
          }
          return { stepsPanel: next };
        }),

      setAiMeta: (aiMeta) => set({ aiMeta }),

      trigger3DAction: (action) =>
        set({
          requested3DAction: { action, nonce: Date.now() },
        }),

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
          return {
            stepper: { ...state.stepper, activeStageIndex: clamped },
            solids: state.solids.map((s) =>
              s.id === stage.solidId
                ? {
                    ...s,
                    transform: {
                      position: [...stage.transform.position],
                      rotationDeg: [...stage.transform.rotationDeg],
                      pivotMode: stage.transform.pivotMode,
                    },
                  }
                : s
            ),
            ...(stage.sectionPlane ? { sectionPlane: { ...stage.sectionPlane } } : {}),
            selectedSolidId: stage.solidId,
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
          solids: state.solids.map((s) =>
            s.id === id
              ? clampSolidToFirstQuadrant(
                  { ...s, params: { ...s.params, ...patch } },
                  { minHP: 0, minVP: 0.5 }
                )
              : s
          ),
          activePresetId: null,
        })),

      updateSolidTransform: (id, patch) =>
        set((state) => {
          const nextSolids = state.solids.map((s) =>
            s.id === id
              ? clampSolidToFirstQuadrant(
                  { ...s, transform: { ...s.transform, ...patch } },
                  { minHP: 0, minVP: 0.5 }
                )
              : s
          );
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
          const parsed = JSON.parse(json) as Partial<SceneSnapshot> & {
            workspaceMode?: WorkspaceMode;
            construction2D?: SolvedConstruction2D | null;
            construction2DSpec?: Construction2DSpec;
          };

          if (parsed.workspaceMode === '2d' && parsed.construction2D) {
            set((state) => ({
              workspaceMode: '2d',
              construction2D: parsed.construction2D ?? null,
              construction2DSpec: parsed.construction2DSpec ?? state.construction2DSpec,
              stepsPanel: {
                ...state.stepsPanel,
                isOpen: true,
                activeStepIndex: 1,
                showAllSteps: false,
                isPlaying: false,
              },
            }));
            return { ok: true };
          }

          if (!Array.isArray(parsed.solids) || !parsed.viewer) {
            return { ok: false, error: 'Invalid scene JSON: missing solids or viewer.' };
          }

          const VALID_KINDS = new Set<SolidKind>([
            'cube',
            'prism',
            'pyramid',
            'pyramid_frustum',
            'cone',
            'cone_frustum',
            'cylinder',
            'sphere',
            'hemisphere',
          ]);

          const safeSolids: SolidEntity[] = parsed.solids
            .filter((s): s is SolidEntity => Boolean(s && typeof s === 'object'))
            .map((s, idx) => ({
              id: typeof s.id === 'string' && s.id ? s.id : `imported-solid-${idx + 1}`,
              label: typeof s.label === 'string' && s.label ? s.label : `Solid ${idx + 1}`,
              kind: VALID_KINDS.has(s.kind) ? s.kind : 'prism',
              params: s.params && typeof s.params === 'object' ? s.params : {},
              transform: {
                position:
                  Array.isArray(s.transform?.position) && s.transform.position.length === 3
                    ? s.transform.position
                    : [0, 0, 55],
                rotationDeg:
                  Array.isArray(s.transform?.rotationDeg) && s.transform.rotationDeg.length === 3
                    ? s.transform.rotationDeg
                    : [0, 0, 0],
                pivotMode: s.transform?.pivotMode ?? 'base_center',
              },
              visible: s.visible ?? true,
            }));

          const current = get();
          const nextStepper = parsed.stepper
            ? { ...DEFAULT_STEPPER_STATE, ...parsed.stepper, activeStageIndex: 0 }
            : DEFAULT_STEPPER_STATE;

          const stage0 =
            nextStepper.enabled && nextStepper.stages.length > 0
              ? nextStepper.stages[0]
              : null;

          const syncedSolids = stage0
            ? safeSolids.map((s) =>
                s.id === stage0.solidId
                  ? {
                      ...s,
                      transform: {
                        position: [...stage0.transform.position] as [number, number, number],
                        rotationDeg: [...stage0.transform.rotationDeg] as [number, number, number],
                        pivotMode: stage0.transform.pivotMode,
                      },
                    }
                  : s
              )
            : safeSolids;

          const baseSectionPlane = parsed.sectionPlane
            ? { ...current.sectionPlane, ...parsed.sectionPlane }
            : current.sectionPlane;

          set({
            workspaceMode: parsed.workspaceMode ?? '3d',
            solids: syncedSolids,
            viewer: { ...current.viewer, ...parsed.viewer },
            sectionPlane: stage0?.sectionPlane
              ? { ...stage0.sectionPlane }
              : baseSectionPlane,
            drafting: parsed.drafting
              ? { ...current.drafting, ...parsed.drafting }
              : current.drafting,
            isometric: parsed.isometric
              ? { ...current.isometric, ...parsed.isometric }
              : current.isometric,
            stepper: nextStepper,
            sheet3D: parsed.perspectiveRig
              ? {
                  ...current.sheet3D,
                  perspectiveRig: {
                    ...current.sheet3D.perspectiveRig,
                    ...parsed.perspectiveRig,
                  },
                }
              : current.sheet3D,
            stepsPanel: {
              ...current.stepsPanel,
              isOpen: true,
              activeStepIndex: 1,
              showAllSteps: false,
              isPlaying: false,
            },
            selectedSolidId: syncedSolids[0]?.id ?? null,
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
        const snap =
          s.workspaceMode === '2d'
            ? {
                workspaceMode: s.workspaceMode,
                construction2DSpec: s.construction2DSpec,
                construction2D: s.construction2D,
              }
            : {
                workspaceMode: s.workspaceMode,
                solids: s.solids,
                viewer: s.viewer,
                sectionPlane: s.sectionPlane,
                drafting: s.drafting,
                isometric: s.isometric,
                stepper: s.stepper,
                perspectiveRig: s.sheet3D.perspectiveRig,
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
        perspectiveRig: state.sheet3D?.perspectiveRig,
      }),
    }
  )
);
