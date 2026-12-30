import { useMemo } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { solveSheet3DDispatch } from '../geometry3dSheets/solveSheet3DDispatch';
import { useSceneStore } from '../store/useSceneStore';
import { DraftingCanvas2D } from './DraftingCanvas2D';

export function Sheet3DTabBar() {
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const updateSheet3D = useSceneStore((s) => s.updateSheet3D);
  const updatePerspectiveRig = useSceneStore((s) => s.updatePerspectiveRig);

  const isPerspFV =
    sheet3D.activeSheet === 'perspective_sheet' &&
    sheet3D.perspectiveRig.method === 'top_front';
  const isPerspSV =
    sheet3D.activeSheet === 'perspective_sheet' &&
    sheet3D.perspectiveRig.method === 'top_side';

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] shrink-0">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => updateSheet3D({ activeSheet: 'live_3d' })}
          className={`px-2 py-1 rounded font-semibold transition-colors ${
            sheet3D.activeSheet === 'live_3d'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Live HLR
        </button>
        <button
          type="button"
          onClick={() => updateSheet3D({ activeSheet: 'ortho_section' })}
          className={`px-2 py-1 rounded font-semibold transition-colors ${
            sheet3D.activeSheet === 'ortho_section'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Ortho + Section
        </button>
        <button
          type="button"
          onClick={() => updateSheet3D({ activeSheet: 'isometric_sheet' })}
          className={`px-2 py-1 rounded font-semibold transition-colors ${
            sheet3D.activeSheet === 'isometric_sheet'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Isometric Sheet
        </button>
        <button
          type="button"
          onClick={() => {
            updatePerspectiveRig({ method: 'top_front' });
            updateSheet3D({ activeSheet: 'perspective_sheet' });
          }}
          className={`px-2 py-1 rounded font-semibold transition-colors ${
            isPerspFV
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Perspective (Top+FV)
        </button>
        <button
          type="button"
          onClick={() => {
            updatePerspectiveRig({ method: 'top_side' });
            updateSheet3D({ activeSheet: 'perspective_sheet' });
          }}
          className={`px-2 py-1 rounded font-semibold transition-colors ${
            isPerspSV
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Perspective (Top+SV)
        </button>
      </div>

      {sheet3D.activeSheet !== 'live_3d' && (
        <div className="flex flex-wrap items-center gap-1">
          {sheet3D.activeSheet === 'isometric_sheet' && (
            <button
              type="button"
              onClick={() => updateSheet3D({ isoUseScale: !sheet3D.isoUseScale })}
              className={`px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                sheet3D.isoUseScale
                  ? 'bg-sky-50 border-sky-300 text-sky-800'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
              title="Toggle Isometric Scale (×0.8165) vs 1:1 View"
            >
              {sheet3D.isoUseScale ? 'Iso Scale ×0.816' : '1:1 View'}
            </button>
          )}
          <button
            type="button"
            onClick={() => updateSheet3D({ showDimensions: !sheet3D.showDimensions })}
            className={`px-1.5 py-0.5 rounded border text-[10.5px] font-medium ${
              sheet3D.showDimensions
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            Dims
          </button>
          <button
            type="button"
            onClick={() => updateSheet3D({ showStepBadges: !sheet3D.showStepBadges })}
            className={`px-1.5 py-0.5 rounded border text-[10.5px] font-medium ${
              sheet3D.showStepBadges
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            Badges
          </button>
          <button
            type="button"
            onClick={() =>
              updateSheet3D({ showConstructionLines: !sheet3D.showConstructionLines })
            }
            className={`px-1.5 py-0.5 rounded border text-[10.5px] font-medium ${
              sheet3D.showConstructionLines
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            Rays
          </button>
          <button
            type="button"
            onClick={() =>
              updateSheet3D({
                layoutMode:
                  sheet3D.layoutMode === 'full_sheet' ? 'split_right' : 'full_sheet',
              })
            }
            title={
              sheet3D.layoutMode === 'full_sheet'
                ? 'Restore Split 3D + Sheet'
                : 'Expand Full Sheet'
            }
            className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium flex items-center gap-1"
          >
            {sheet3D.layoutMode === 'full_sheet' ? (
              <>
                <Minimize2 className="w-3 h-3" /> Split
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" /> Full
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export function Sheet3DViewport() {
  const solids = useSceneStore((s) => s.solids);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const stepper = useSceneStore((s) => s.stepper);
  const isometric = useSceneStore((s) => s.isometric);
  const sheet3D = useSceneStore((s) => s.sheet3D);

  const solvedSheet = useMemo(
    () =>
      solveSheet3DDispatch({
        solids,
        sectionPlane,
        stepper,
        isometric,
        sheet3D,
      }),
    [solids, sectionPlane, stepper, isometric, sheet3D]
  );

  if (!solvedSheet) return null;

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-white">
      <Sheet3DTabBar />
      <DraftingCanvas2D solvedOverride={solvedSheet} />
    </div>
  );
}
