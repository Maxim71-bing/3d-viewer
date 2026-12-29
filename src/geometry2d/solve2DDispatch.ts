import type {
  Construction2DSpec,
  SolvedConstruction2D,
} from '../types/construction2d';
import { solveConic2D } from './conicsSolver';
import { solveInvolute2D } from './involutesSolver';
import { solveRollingCurve2D } from './rollingCurvesSolver';
import { solveStraightLine2D } from './straightLineSolver';

export function solve2DDispatch(
  spec: Construction2DSpec
): SolvedConstruction2D {
  switch (spec.topic) {
    case 'conic_curve':
      return solveConic2D(spec);
    case 'rolling_curve':
      return solveRollingCurve2D(spec);
    case 'involute':
      return solveInvolute2D(spec);
    case 'straight_line':
      return solveStraightLine2D(spec);
  }
}
