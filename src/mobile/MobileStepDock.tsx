import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  List,
  Pause,
  Play,
  X,
} from 'lucide-react';
import { useSceneStore } from '../store/useSceneStore';
import type { ConstructionStep, VerificationResult } from '../types/construction2d';

export interface MobileStepData {
  title: string;
  subtitle: string;
  steps: ConstructionStep[];
  results: VerificationResult[];
  warnings?: string[];
}

export function MobileStepDock({
  data,
  isLandscape,
  heightPct,
  onChangeHeightPct,
  collapsed,
  onToggleCollapsed,
}: {
  data: MobileStepData;
  isLandscape: boolean;
  heightPct: number;
  onChangeHeightPct: (pct: number) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const stepsPanel = useSceneStore((s) => s.stepsPanel);
  const updateStepsPanel = useSceneStore((s) => s.updateStepsPanel);
  const setActiveStageIndex = useSceneStore((s) => s.setActiveStageIndex);
  const updateIsometric = useSceneStore((s) => s.updateIsometric);
  const trigger3DAction = useSceneStore((s) => s.trigger3DAction);

  const [drawerOpen, setDrawerOpen] = useState<'none' | 'steps' | 'results'>('none');

  const totalSteps = data.steps.length;
  const clampedActiveStep =
    totalSteps === 0
      ? 0
      : Math.max(1, Math.min(totalSteps, stepsPanel.activeStepIndex || 1));
  const activeStep =
    totalSteps > 0 ? data.steps[clampedActiveStep - 1] : undefined;

  const handleSelectStep = useCallback(
    (stepNumber: number) => {
      if (totalSteps === 0) return;
      const clamped = Math.max(1, Math.min(totalSteps, stepNumber));
      updateStepsPanel({
        activeStepIndex: clamped,
        showAllSteps: false,
        isPlaying: false,
      });
      const step = data.steps[clamped - 1];
      if (workspaceMode === '3d' && step) {
        if (step.linked3DStageIndex !== undefined) {
          setActiveStageIndex(step.linked3DStageIndex);
        }
        if (step.linked3DAction && step.linked3DAction !== 'none') {
          if (step.linked3DAction === 'open_isometric') {
            updateIsometric({ visible: true });
          } else {
            trigger3DAction(step.linked3DAction);
          }
        }
      }
    },
    [
      totalSteps,
      updateStepsPanel,
      data.steps,
      workspaceMode,
      setActiveStageIndex,
      updateIsometric,
      trigger3DAction,
    ]
  );

  // Auto-play timer (1.5s / step)
  useEffect(() => {
    if (!stepsPanel.isPlaying || totalSteps === 0) return;
    const timer = window.setInterval(() => {
      const curr = useSceneStore.getState().stepsPanel;
      const cur = Math.min(totalSteps, curr.activeStepIndex || 1);
      const nextIdx = cur + 1;
      if (nextIdx > totalSteps) {
        updateStepsPanel({ isPlaying: false });
      } else {
        updateStepsPanel({ activeStepIndex: nextIdx, showAllSteps: false });
        const stepObj = data.steps[nextIdx - 1];
        if (
          workspaceMode === '3d' &&
          stepObj?.linked3DStageIndex !== undefined
        ) {
          setActiveStageIndex(stepObj.linked3DStageIndex);
        }
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [
    stepsPanel.isPlaying,
    totalSteps,
    data.steps,
    workspaceMode,
    updateStepsPanel,
    setActiveStageIndex,
  ]);

  // Portrait resize handle drag
  const resizeDragRef = useRef<{
    active: boolean;
    startY: number;
    startPct: number;
  }>({ active: false, startY: 0, startPct: heightPct });

  const handleResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeDragRef.current = {
      active: true,
      startY: e.clientY,
      startPct: heightPct,
    };
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeDragRef.current.active) return;
    const vh = Math.max(300, window.innerHeight);
    const deltaPct = ((resizeDragRef.current.startY - e.clientY) / vh) * 100;
    const next = Math.max(26, Math.min(60, resizeDragRef.current.startPct + deltaPct));
    onChangeHeightPct(next);
  };

  const handleResizeUp = () => {
    if (!resizeDragRef.current.active) return;
    resizeDragRef.current.active = false;
    // Snap cleanly to 32% / 42% / 58%
    const snaps = [32, 42, 58];
    const nearest = snaps.reduce((best, s) =>
      Math.abs(s - heightPct) < Math.abs(best - heightPct) ? s : best
    );
    onChangeHeightPct(nearest);
  };

  // Horizontal swipe gesture on step card
  const swipeRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
  }>({ active: false, startX: 0, startY: 0 });

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeRef.current = { active: true, startX: e.clientX, startY: e.clientY };
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeRef.current.active) return;
    swipeRef.current.active = false;
    const dx = e.clientX - swipeRef.current.startX;
    const dy = e.clientY - swipeRef.current.startY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && clampedActiveStep < totalSteps) {
        handleSelectStep(clampedActiveStep + 1);
      } else if (dx > 0 && clampedActiveStep > 1) {
        handleSelectStep(clampedActiveStep - 1);
      }
    }
  };

  const togglePlay = () => {
    if (totalSteps === 0) return;
    if (!stepsPanel.isPlaying) {
      const start =
        stepsPanel.showAllSteps || clampedActiveStep >= totalSteps
          ? 1
          : clampedActiveStep;
      updateStepsPanel({
        isPlaying: true,
        showAllSteps: false,
        activeStepIndex: start,
      });
    } else {
      updateStepsPanel({ isPlaying: false });
    }
  };

  const containerClass = isLandscape
    ? collapsed
      ? 'w-11 shrink-0 h-full bg-white border-l border-slate-200 flex flex-col items-center justify-center'
      : 'w-[38%] min-w-[250px] max-w-[360px] shrink-0 h-full bg-white border-l border-slate-200 flex flex-col relative'
    : 'w-full shrink-0 bg-white border-t border-slate-200 flex flex-col relative';

  if (isLandscape && collapsed) {
    return (
      <aside className={containerClass}>
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Show Steps"
          className="h-full w-full flex flex-col items-center justify-center gap-2 text-indigo-700 active:bg-slate-100"
        >
          <ChevronLeft className="w-4 h-4" />
          <span
            className="text-[11px] font-bold tracking-wider uppercase"
            style={{ writingMode: 'vertical-rl' }}
          >
            Steps ({clampedActiveStep}/{totalSteps})
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      className={containerClass}
      style={!isLandscape && !collapsed ? { height: `${heightPct}%` } : undefined}
    >
      {/* Portrait Draggable Splitter */}
      {!isLandscape && !collapsed && (
        <div
          onPointerDown={handleResizeDown}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeUp}
          onPointerCancel={handleResizeUp}
          style={{ touchAction: 'none' }}
          className="h-5 w-full flex items-center justify-center cursor-ns-resize bg-slate-50 border-b border-slate-200 shrink-0"
        >
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>
      )}

      {/* Active Step Card (Hidden when collapsed to 52px thumb bar) */}
      {!collapsed && (
        <div
          onPointerDown={handleCardPointerDown}
          onPointerUp={handleCardPointerUp}
          className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2"
        >
          {data.warnings && data.warnings.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 flex items-start gap-1.5 text-[11px] text-amber-800">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
              <span>{data.warnings[0]}</span>
            </div>
          )}

          {activeStep ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10.5px] font-bold font-mono-num text-indigo-700 shrink-0">
                    Step {clampedActiveStep} of {totalSteps}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9.5px] font-bold uppercase tracking-wider truncate">
                    {activeStep.phase}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {data.results.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDrawerOpen((d) => (d === 'results' ? 'none' : 'results'))
                      }
                      className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold"
                    >
                      Results ▾
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onToggleCollapsed}
                    title="Minimize Steps"
                    className="p-1 rounded text-slate-400 active:bg-slate-100"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-[13px] font-bold text-slate-900 leading-snug">
                {activeStep.title}
              </div>

              <p className="text-[12px] text-slate-600 leading-relaxed">
                {activeStep.instruction}
              </p>

              {(activeStep.formulaNote || activeStep.compassHint) && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {activeStep.formulaNote && (
                    <div className="px-2 py-1 rounded-md bg-slate-100 border border-slate-200 font-mono-num text-[10.5px] text-slate-700">
                      {activeStep.formulaNote}
                    </div>
                  )}
                  {activeStep.compassHint && (
                    <div className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10.5px] font-semibold font-mono-num">
                      <Compass className="w-3 h-3" />
                      <span>
                        {activeStep.compassHint.centerLabel} | R ={' '}
                        {activeStep.compassHint.radiusMm.toFixed(1)} mm
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="text-[12px] text-slate-500 py-4 text-center">
              Load a JSON problem or select a preset to begin.
            </div>
          )}
        </div>
      )}

      {/* 52px Thumb Navigation Bar */}
      <div className="h-[52px] px-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          disabled={totalSteps === 0 || (!stepsPanel.showAllSteps && clampedActiveStep <= 1)}
          onClick={() => handleSelectStep(clampedActiveStep - 1)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white active:bg-slate-100 disabled:opacity-35 text-[12px] font-bold text-slate-800 flex items-center gap-1 shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              title="Expand Steps"
              className="h-8 w-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-indigo-700"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setDrawerOpen((d) => (d === 'steps' ? 'none' : 'steps'))
            }
            className="h-8 px-2.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold font-mono-num flex items-center gap-1"
          >
            <List className="w-3 h-3" />
            <span>
              {totalSteps > 0 ? `${clampedActiveStep} / ${totalSteps}` : '0 / 0'}
            </span>
          </button>
          <button
            type="button"
            disabled={totalSteps === 0}
            onClick={togglePlay}
            aria-label={stepsPanel.isPlaying ? 'Pause' : 'Play'}
            className="h-8 w-8 rounded-lg bg-indigo-600 active:bg-indigo-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
          >
            {stepsPanel.isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <button
          type="button"
          disabled={totalSteps === 0 || (!stepsPanel.showAllSteps && clampedActiveStep >= totalSteps)}
          onClick={() => handleSelectStep(clampedActiveStep + 1)}
          className="h-9 px-3 rounded-lg bg-slate-900 active:bg-slate-800 disabled:opacity-35 text-[12px] font-bold text-white flex items-center gap-1 shrink-0"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Overlay Sheet: All Steps List or Results */}
      {drawerOpen !== 'none' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-end justify-center"
          onClick={() => setDrawerOpen('none')}
        >
          <div
            className="w-full max-w-lg bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 max-h-[75dvh] flex flex-col overflow-hidden"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen('steps')}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-bold ${
                    drawerOpen === 'steps'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  All Steps ({totalSteps})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen('results')}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-bold ${
                    drawerOpen === 'results'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Results ({data.results.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen('none')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 overflow-y-auto space-y-1.5">
              {drawerOpen === 'steps' ? (
                data.steps.map((st) => {
                  const active =
                    !stepsPanel.showAllSteps && st.index === clampedActiveStep;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        handleSelectStep(st.index);
                        setDrawerOpen('none');
                      }}
                      className={`w-full text-left p-2.5 rounded-lg border flex items-start gap-2.5 ${
                        active
                          ? 'border-indigo-500 bg-indigo-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[10.5px] font-bold font-mono-num flex items-center justify-center shrink-0 mt-0.5 ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {st.index}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-bold text-slate-900">
                          {st.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500 line-clamp-2">
                          {st.instruction}
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                data.results.map((r, i) => (
                  <div
                    key={`${r.label}-${i}`}
                    className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          r.passed === false
                            ? 'text-amber-500'
                            : 'text-emerald-600'
                        }`}
                      />
                      <span className="text-[11.5px] font-semibold text-slate-700">
                        {r.label}
                      </span>
                    </div>
                    <span className="font-mono-num text-[11.5px] font-bold text-slate-900 shrink-0">
                      {r.value}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
