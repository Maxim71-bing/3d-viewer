export type SolidKind =
  | 'cube'
  | 'prism'
  | 'pyramid'
  | 'pyramid_frustum'
  | 'cone'
  | 'cone_frustum'
  | 'cylinder'
  | 'sphere'
  | 'hemisphere';

export type PivotMode = 'base_center' | 'centroid' | 'base_edge' | 'base_corner';

export interface SolidParams {
  sides?: number;       // 3, 4 = square, 5 = pentagonal, 6 = hexagonal, 8 = octagonal
  baseEdge?: number;    // mm (polygonal solids)
  topEdge?: number;     // mm (pyramid frustums)
  baseRadius?: number;  // mm (cones / spheres / hemispheres)
  topRadius?: number;   // mm (cone frustums)
  height?: number;      // mm
  inverted?: boolean;   // For hemisphere: true = dome down / flat rim on top
}

export interface SolidTransform {
  position: [number, number, number];    // [x, heightAboveHP, distInFrontOfVP]
  rotationDeg: [number, number, number]; // [tiltX, rotY, tiltZ]
  pivotMode: PivotMode;
}

export interface SolidEntity {
  id: string;
  label: string;
  kind: SolidKind;
  params: SolidParams;
  transform: SolidTransform;
  visible: boolean;
}

export interface PseudoViewerState {
  position: [number, number, number]; // Station Point (SP / CP)
  target: [number, number, number];   // Aim point (for cone_fov mode)
  mode: 'omnidirectional' | 'cone_fov';
  fovDeg: number;                     // Used if cone_fov is enabled
  showSightRays: boolean;             // Draw visual rays to selected vertices
  highlightStyle: 'color_zones' | 'hatch_shadow';
}

export interface SectionPlaneState {
  enabled: boolean;
  axis: 'horizontal' | 'vertical_vp' | 'inclined' | 'inclined_vp';
  positionMm: number;  // Offset along active axis (or height above HP for inclined)
  tiltDeg: number;     // Inclination angle in degrees (for inclined mode)
  flip: boolean;       // Flip which half is kept
  originWorld?: [number, number, number];
}

export type PerspViewMode = 'shaded' | 'shaded_hidden' | 'drafting_2d';
export type IsometricDirection = 'NE' | 'NW' | 'SE' | 'SW';

export interface IsometricViewSettings {
  visible: boolean;
  viewMode: PerspViewMode;
  direction: IsometricDirection;
  showLabels: boolean;
  showHiddenEdges: boolean;
  showAxes: boolean;
  useExactVectorHLR: boolean;
}

export interface DraftingSettings {
  showLabels: boolean;
  showProjectors: boolean;
  showHiddenEdges: boolean;
  showShadingIn2D: boolean;
  useExactVectorHLR: boolean;
  showTrueViewerPiP: boolean;
  showHPPlane: boolean;
  showVPPlane: boolean;
  showGrid: boolean;
  perspViewMode: PerspViewMode;
}

export type TransformTarget = 'solid' | 'viewer' | 'none';
export type GizmoMode = 'translate' | 'rotate';

export interface ProjectionStage {
  id: string;
  index: number;
  title: string;
  caption: string;
  solidId: string;
  transform: SolidEntity['transform'];
  solidsSnapshot?: SolidEntity[];
  sectionPlane?: SectionPlaneState;
}

export interface StepperState {
  enabled: boolean;
  stages: ProjectionStage[];
  activeStageIndex: number;
  showAllStagesIn2D: boolean;
  animateTransition: boolean;
}

export interface SceneSnapshot {
  solids: SolidEntity[];
  viewer: PseudoViewerState;
  sectionPlane: SectionPlaneState;
  drafting: DraftingSettings;
  isometric?: IsometricViewSettings;
  stepper?: StepperState;
  perspectiveRig?: PerspectiveSheetRig;
}

export interface PresetTemplate {
  id: string;
  name: string;
  subtitle: string;
  scene: SceneSnapshot;
}

export type WorkspaceMode = '3d' | '2d';

export type Sheet3DKind =
  | 'live_3d'
  | 'ortho_section'
  | 'isometric_sheet'
  | 'perspective_sheet';

export type PerspectiveVisualRayMethod = 'top_front' | 'top_side';

export interface PerspectiveSheetRig {
  method: PerspectiveVisualRayMethod;
  objectBehindPPMm: number;
  spInFrontOfPPMm: number;
  spHeightAboveGLMm: number;
  spOffsetRightOfAxisMm: number;
  sideViewGapMm: number;
  showGroundPlaneLabels: boolean;
}

export interface Sheet3DSettings {
  activeSheet: Sheet3DKind;
  layoutMode: 'split_right' | 'full_sheet';
  isoUseScale: boolean;
  showDimensions: boolean;
  showStepBadges: boolean;
  showConstructionLines: boolean;
  perspectiveRig: PerspectiveSheetRig;
}

export interface StepsPanelState {
  isOpen: boolean;
  mode: 'docked_right' | 'floating';
  dockWidthPx: number;
  floatingPos: { x: number; y: number };
  floatingSize: { w: number; h: number };
  activeStepIndex: number;   // 1..steps.length (0 = show all / final)
  showAllSteps: boolean;
  isPlaying: boolean;
}

export interface AiSolveMeta {
  model?: string;
  archetype?: string;
  problemSummary?: string;
  steps?: Array<{ title: string; instruction: string }>;
}

