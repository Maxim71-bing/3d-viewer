import type { SolvedConstruction2D } from '../types/construction2d';
import type {
  IsometricViewSettings,
  SectionPlaneState,
  Sheet3DSettings,
  SolidEntity,
  StepperState,
} from '../types/scene';
import { solveIsometricSheet2D } from './isometricSheetSolver';
import { solveOrthoSectionSheet2D } from './orthoSectionSheetSolver';
import { solvePerspectiveSheet2D } from './perspectiveSheetSolver';

export interface SolveSheet3DParams {
  solids: SolidEntity[];
  sectionPlane: SectionPlaneState;
  stepper: StepperState;
  isometric: IsometricViewSettings;
  sheet3D: Sheet3DSettings;
}

export function solveSheet3DDispatch(
  params: SolveSheet3DParams
): SolvedConstruction2D | null {
  switch (params.sheet3D.activeSheet) {
    case 'ortho_section':
      return solveOrthoSectionSheet2D(
        params.solids,
        params.sectionPlane,
        params.stepper,
        params.sheet3D
      );
    case 'isometric_sheet':
      return solveIsometricSheet2D(
        params.solids,
        params.sectionPlane,
        params.isometric,
        params.sheet3D
      );
    case 'perspective_sheet':
      return solvePerspectiveSheet2D(
        params.solids,
        params.sectionPlane,
        params.sheet3D
      );
    default:
      return null;
  }
}
