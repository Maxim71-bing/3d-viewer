export type SolidKind =
  | 'cube'
  | 'prism'
  | 'pyramid'
  | 'pyramid_frustum'
  | 'cone'
  | 'cone_frustum'
  | 'cylinder'
  | 'rectangular_prism'
  | 'rectangular_pyramid'
  | 'csg_block'
  | 'sphere';

export type PivotMode = 'base_center' | 'centroid' | 'base_edge' | 'base_corner';

export interface CsgOp {
  op: 'base' | 'union' | 'subtract';
  shape: 'box' | 'cylinder' | 'wedge' | 'slot';
  dims: [number, number, number];
  position: [number, number, number];
  rotationDeg: [number, number, number];
}

export interface GeodesicPathSpec {
  enabled: boolean;
  startAngleDeg: number;
  startHeightFrac: number;
  endAngleDeg: number;
  endHeightFrac: number;
}

export interface SolidParams {
  sides?: number;       // 3, 4 = square, 5 = pentagonal, 6 = hexagonal, 8 = octagonal
  baseEdge?: number;    // mm (polygonal solids / width for rectangular)
  baseDepth?: number;   // mm (depth for rectangular prism/pyramid)
  topEdge?: number;     // mm (pyramid frustums)
  baseRadius?: number;  // mm (cones / cylinders / spheres)
  topRadius?: number;   // mm (cone frustums)
  height?: number;      // mm
  csgOps?: CsgOp[];     // Ordered boolean CSG steps (for csg_block or drilled holes)
  geodesicPath?: GeodesicPathSpec; // Optional shortest path on cone surface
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
  tiltDeg: number;     // Inclination angle in degrees (for inclined / inclined_vp mode)
  flip: boolean;       // Flip which half is kept
  originWorld?: [number, number, number]; // Optional exact world-space anchor on solid axis
}

export interface PerspectiveRigState {
  enabled: boolean;
  ppOffsetZ: number;
  groundY: number;
  horizonY: number;
  showVisualRays: boolean;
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
  showSideView?: boolean;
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
  perspectiveRig?: PerspectiveRigState;
}

export interface PresetTemplate {
  id: string;
  name: string;
  subtitle: string;
  scene: SceneSnapshot;
}
