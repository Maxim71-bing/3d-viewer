import { useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { generate3DSteps } from '../geometry/steps3DGenerator';
import { solveSheet3DDispatch } from '../geometry3dSheets/solveSheet3DDispatch';
import { useFullscreen } from '../hooks/useFullscreen';
import { useSceneStore } from '../store/useSceneStore';
import { MobileJsonDrawer } from './MobileJsonDrawer';
import { MobileStepDock } from './MobileStepDock';
import { MobileTopBar } from './MobileTopBar';
import { MobileVisualStage } from './MobileVisualStage';

export function MobileStudioShell({ isLandscape }: { isLandscape: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, isPseudoFs, toggleFullscreen } = useFullscreen(rootRef);

  const [jsonDrawerOpen, setJsonDrawerOpen] = useState(false);
  const [dockHeightPct, setDockHeightPct] = useState(42);
  const [stepsCollapsed, setStepsCollapsed] = useState(false);

  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const construction2D = useSceneStore((s) => s.construction2D);
  const solids = useSceneStore((s) => s.solids);
  const stepper = useSceneStore((s) => s.stepper);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const viewer = useSceneStore((s) => s.viewer);
  const isometric = useSceneStore((s) => s.isometric);
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);
  const aiMeta = useSceneStore((s) => s.aiMeta);

  const solvedSheet3D = useMemo(
    () =>
      workspaceMode === '3d' && sheet3D.activeSheet !== 'live_3d'
        ? solveSheet3DDispatch({ solids, sectionPlane, stepper, isometric, sheet3D })
        : null,
    [workspaceMode, solids, sectionPlane, stepper, isometric, sheet3D]
  );

  const activeData = useMemo(() => {
    if (workspaceMode === '2d' && construction2D) return construction2D;
    if (solvedSheet3D) return solvedSheet3D;
    return generate3DSteps({
      solids,
      stepper,
      sectionPlane,
      viewer,
      isometric,
      selectedSolidId,
      aiMeta,
    });
  }, [
    workspaceMode,
    construction2D,
    solvedSheet3D,
    solids,
    stepper,
    sectionPlane,
    viewer,
    isometric,
    selectedSolidId,
    aiMeta,
  ]);

  return (
    <div
      ref={rootRef}
      className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900 select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {!isPseudoFs && (
        <MobileTopBar
          title={activeData.title}
          isLandscape={isLandscape}
          isFullscreen={isFullscreen}
          onOpenJsonDrawer={() => setJsonDrawerOpen(true)}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      <main
        className={`flex-1 min-h-0 flex relative overflow-hidden ${
          isLandscape ? 'flex-row' : 'flex-col'
        }`}
      >
        <section className="relative flex-1 min-h-0 min-w-0 bg-white">
          <MobileVisualStage solvedSheet3D={solvedSheet3D} />

          {isPseudoFs && (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Exit Fullscreen"
              className="absolute top-2.5 right-2.5 z-30 w-8 h-8 rounded-lg bg-white/90 backdrop-blur border border-slate-200 shadow-sm flex items-center justify-center text-slate-800"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          )}
        </section>

        <MobileStepDock
          data={activeData}
          isLandscape={isLandscape}
          heightPct={dockHeightPct}
          onChangeHeightPct={setDockHeightPct}
          collapsed={stepsCollapsed}
          onToggleCollapsed={() => setStepsCollapsed((v) => !v)}
        />
      </main>

      <MobileJsonDrawer
        isOpen={jsonDrawerOpen}
        onClose={() => setJsonDrawerOpen(false)}
      />
    </div>
  );
}
