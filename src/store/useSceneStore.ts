import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  DraftingSettings,
  GizmoMode,
  IsometricViewSettings,
  PseudoViewerState,
  SceneSnapshot,
  SectionPlaneState,
  SolidEntity,
  SolidKind,
  SolidParams,
  SolidTransform,
  TransformTarget,
} from '../types/scene';
import { PRESET_TEMPLATES } from './presets';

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
            s.id === id ? { ...s, params: { ...s.params, ...patch } } : s
          ),
          activePresetId: null,
        })),

      updateSolidTransform: (id, patch) =>
        set((state) => ({
          solids: state.solids.map((s) =>
            s.id === id ? { ...s, transform: { ...s.transform, ...patch } } : s
          ),
          activePresetId: null,
        })),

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
      }),
    }
  )
);
