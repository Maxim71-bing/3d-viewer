import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  GripVertical,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { generate3DSteps } from '../geometry/steps3DGenerator';
import { solveSheet3DDispatch } from '../geometry3dSheets/solveSheet3DDispatch';
import { useSceneStore } from '../store/useSceneStore';
import type { ConstructionStep, VerificationResult } from '../types/construction2d';

const TOOLBAR_H = 48;

function clampFloatingPos(
  x: number,
  y: number,
  w: number
): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(8, window.innerWidth - w - 8);
  const maxY = Math.max(TOOLBAR_H + 8, window.innerHeight - 48);
  return {
    x: Math.max(8, Math.min(maxX, x)),
    y: Math.max(TOOLBAR_H + 8, Math.min(maxY, y)),
  };
}

export function StepsGuidePanel() {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const construction2D = useSceneStore((s) => s.construction2D);
  const stepsPanel = useSceneStore((s) => s.stepsPanel);
  const aiMeta = useSceneStore((s) => s.aiMeta);

  const solids = useSceneStore((s) => s.solids);
  const stepper = useSceneStore((s) => s.stepper);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const viewer = useSceneStore((s) => s.viewer);
  const isometric = useSceneStore((s) => s.isometric);
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const selectedSolidId = useSceneStore((s) => s.selectedSolidId);

  const updateStepsPanel = useSceneStore((s) => s.updateStepsPanel);
  const setActiveStageIndex = useSceneStore((s) => s.setActiveStageIndex);
  const updateIsometric = useSceneStore((s) => s.updateIsometric);
  const trigger3DAction = useSceneStore((s) => s.trigger3DAction);

  const [resultsExpanded, setResultsExpanded] = useState(true);
  const [snapHighlight, setSnapHighlight] = useState(false);

  const stepRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const solvedSheet3D = useMemo(
    () =>
      workspaceMode === '3d' && sheet3D.activeSheet !== 'live_3d'
        ? solveSheet3DDispatch({
            solids,
            sectionPlane,
            stepper,
            isometric,
            sheet3D,
          })
        : null,
    [workspaceMode, solids, sectionPlane, stepper, isometric, sheet3D]
  );

  const solved3D = useMemo(
    () =>
      generate3DSteps({
        solids,
        stepper,
        sectionPlane,
        viewer,
        isometric,
        selectedSolidId,
        aiMeta,
      }),
    [solids, stepper, sectionPlane, viewer, isometric, selectedSolidId, aiMeta]
  );

  const activeData: {
    title: string;
    subtitle: string;
    steps: ConstructionStep[];
    results: VerificationResult[];
    warnings?: string[];
  } =
    workspaceMode === '2d' && construction2D
      ? {
          title: construction2D.title,
          subtitle: construction2D.subtitle,
          steps: construction2D.steps,
          results: construction2D.results,
          warnings: construction2D.warnings,
        }
      : solvedSheet3D
        ? {
            title: solvedSheet3D.title,
            subtitle: solvedSheet3D.subtitle,
            steps: solvedSheet3D.steps,
            results: solvedSheet3D.results,
            warnings: solvedSheet3D.warnings,
          }
        : solved3D;

  const totalSteps = activeData.steps.length;
  const clampedActiveStep =
    totalSteps === 0
      ? 0
      : Math.max(1, Math.min(totalSteps, stepsPanel.activeStepIndex || 1));

  // Auto-scroll active step card into view
  useEffect(() => {
    if (!stepsPanel.isOpen || stepsPanel.showAllSteps) return;
    const el = stepRefs.current.get(clampedActiveStep);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [clampedActiveStep, stepsPanel.isOpen, stepsPanel.showAllSteps]);

  // Clamp activeStepIndex to 1 if totalSteps shrinks below current activeStepIndex
  useEffect(() => {
    if (totalSteps > 0 && stepsPanel.activeStepIndex > totalSteps) {
      updateStepsPanel({ activeStepIndex: 1, isPlaying: false });
    }
  }, [totalSteps, stepsPanel.activeStepIndex, updateStepsPanel]);

  // Auto-play timer (1.5s / step)
  useEffect(() => {
    if (!stepsPanel.isPlaying || totalSteps === 0) return;
    const timer = window.setInterval(() => {
      const curr = useSceneStore.getState().stepsPanel;
      const cur = Math.min(totalSteps, curr.activeStepIndex);
      const nextIdx = cur + 1;
      if (nextIdx > totalSteps) {
        updateStepsPanel({ isPlaying: false });
      } else {
        updateStepsPanel({ activeStepIndex: nextIdx, showAllSteps: false });
        const stepObj = activeData.steps[nextIdx - 1];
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
    activeData.steps,
    workspaceMode,
    updateStepsPanel,
    setActiveStageIndex,
  ]);

  const handleSelectStep = useCallback(
    (stepNumber: number) => {
      const clamped = Math.max(1, Math.min(totalSteps, stepNumber));
      updateStepsPanel({
        activeStepIndex: clamped,
        showAllSteps: false,
        isPlaying: false,
      });
      const step = activeData.steps[clamped - 1];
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
      activeData.steps,
      workspaceMode,
      setActiveStageIndex,
      updateIsometric,
      trigger3DAction,
    ]
  );

  // Keyboard shortcuts: [ / ] or Alt+Left / Alt+Right
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (totalSteps === 0) return;

      const isPrev =
        e.key === '[' || (e.altKey && e.key === 'ArrowLeft');
      const isNext =
        e.key === ']' || (e.altKey && e.key === 'ArrowRight');

      if (!isPrev && !isNext) return;
      e.preventDefault();

      const nextIdx = isPrev
        ? Math.max(1, clampedActiveStep - 1)
        : Math.min(totalSteps, clampedActiveStep + 1);
      handleSelectStep(nextIdx);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalSteps, clampedActiveStep, handleSelectStep]);

  // Clamp floating window on resize
  useEffect(() => {
    if (stepsPanel.mode !== 'floating') return;
    const onResize = () => {
      const clamped = clampFloatingPos(
        stepsPanel.floatingPos.x,
        stepsPanel.floatingPos.y,
        stepsPanel.floatingSize.w
      );
      if (
        clamped.x !== stepsPanel.floatingPos.x ||
        clamped.y !== stepsPanel.floatingPos.y
      ) {
        updateStepsPanel({ floatingPos: clamped });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [
    stepsPanel.mode,
    stepsPanel.floatingPos.x,
    stepsPanel.floatingPos.y,
    stepsPanel.floatingSize.w,
    updateStepsPanel,
  ]);

  // Docked left-edge resize
  const handleDockResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = stepsPanel.dockWidthPx;

    const onMove = (ev: PointerEvent) => {
      const delta = startX - ev.clientX;
      const nextW = Math.max(280, Math.min(440, startWidth + delta));
      updateStepsPanel({ dockWidthPx: nextW });
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  // Header drag (either undocks from docked_right after 12px threshold, or moves floating window)
  const handleHeaderDragDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const wasDocked = stepsPanel.mode === 'docked_right';
    const rect = target.closest('[data-steps-drawer]')?.getBoundingClientRect();
    const initPos = wasDocked
      ? {
          x: rect ? rect.left : window.innerWidth - stepsPanel.floatingSize.w - 16,
          y: rect ? rect.top : TOOLBAR_H + 12,
        }
      : { ...stepsPanel.floatingPos };

    let undocked = !wasDocked;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!undocked && Math.hypot(dx, dy) < 12) return;

      if (!undocked) {
        undocked = true;
      }

      const rawX = initPos.x + dx;
      const rawY = initPos.y + dy;
      const w = stepsPanel.floatingSize.w;
      const clamped = clampFloatingPos(rawX, rawY, w);
      updateStepsPanel({ mode: 'floating', floatingPos: clamped });

      const nearRight =
        ev.clientX >= window.innerWidth - 28 ||
        rawX + w >= window.innerWidth - 28;
      setSnapHighlight(nearRight);
    };

    const onUp = (ev: PointerEvent) => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);

      if (undocked) {
        const rawX = initPos.x + (ev.clientX - startX);
        const w = stepsPanel.floatingSize.w;
        const nearRight =
          ev.clientX >= window.innerWidth - 28 ||
          rawX + w >= window.innerWidth - 28;
        if (nearRight) {
          updateStepsPanel({ mode: 'docked_right' });
        }
      }
      setSnapHighlight(false);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  // Bottom-right corner resize when floating
  const handleCornerResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = stepsPanel.floatingSize.w;
    const startH = stepsPanel.floatingSize.h;
    const maxH = Math.max(300, Math.floor(window.innerHeight * 0.8));

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.max(280, Math.min(560, startW + (ev.clientX - startX)));
      const nextH = Math.max(260, Math.min(maxH, startH + (ev.clientY - startY)));
      updateStepsPanel({ floatingSize: { w: nextW, h: nextH } });
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  // Collapsed slim 28px vertical rail (when docked or closed)
  if (!stepsPanel.isOpen) {
    return (
      <div
        className="w-7 shrink-0 h-full bg-white border-l border-slate-200 flex flex-col items-center py-3 cursor-pointer hover:bg-slate-50 transition-colors select-none z-30"
        onClick={() => updateStepsPanel({ isOpen: true })}
        title="Expand Steps Guide"
      >
        <ChevronLeft className="w-4 h-4 text-slate-500 mb-3" />
        <div
          className="text-[11px] font-semibold text-slate-700 tracking-wide whitespace-nowrap"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          Steps ({stepsPanel.showAllSteps ? totalSteps : clampedActiveStep}/{totalSteps})
        </div>
      </div>
    );
  }

  const drawerInner = (
    <div className="flex flex-col h-full w-full bg-white overflow-hidden">
      {/* Header */}
      <div
        onPointerDown={handleHeaderDragDown}
        className="px-3 py-2.5 border-b border-slate-200 bg-slate-50/90 flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <div className="flex items-start gap-1.5 min-w-0">
          <GripVertical className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-bold text-slate-900 truncate">
                {activeData.title}
              </span>
              {aiMeta?.model && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[9.5px] font-semibold text-indigo-700 shrink-0">
                  <Sparkles className="w-2.5 h-2.5" />
                  {aiMeta.model}
                </span>
              )}
            </div>
            <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
              {activeData.subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              updateStepsPanel({
                mode:
                  stepsPanel.mode === 'docked_right'
                    ? 'floating'
                    : 'docked_right',
              })
            }
            title={
              stepsPanel.mode === 'docked_right'
                ? 'Pop out floating window'
                : 'Dock to right edge'
            }
            className="p-1 rounded hover:bg-slate-200/70 text-slate-600 transition-colors"
          >
            {stepsPanel.mode === 'docked_right' ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => updateStepsPanel({ isOpen: false, isPlaying: false })}
            title="Collapse Steps Drawer"
            className="p-1 rounded hover:bg-slate-200/70 text-slate-600 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Playback Bar */}
      <div className="px-2.5 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={totalSteps === 0 || (!stepsPanel.showAllSteps && clampedActiveStep <= 1)}
            onClick={() => handleSelectStep(clampedActiveStep - 1)}
            title="Previous Step ([ or Alt+Left)"
            className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 text-slate-700"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={totalSteps === 0}
            onClick={() => {
              if (!stepsPanel.isPlaying) {
                const startStep =
                  stepsPanel.showAllSteps || clampedActiveStep >= totalSteps
                    ? 1
                    : clampedActiveStep;
                updateStepsPanel({
                  isPlaying: true,
                  showAllSteps: false,
                  activeStepIndex: startStep,
                });
              } else {
                updateStepsPanel({ isPlaying: false });
              }
            }}
            title={stepsPanel.isPlaying ? 'Pause' : 'Auto-Play Steps'}
            className={`px-2 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              stepsPanel.isPlaying
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
            }`}
          >
            {stepsPanel.isPlaying ? (
              <>
                <Pause className="w-3 h-3" /> Pause
              </>
            ) : (
              <>
                <Play className="w-3 h-3" /> Play
              </>
            )}
          </button>
          <button
            type="button"
            disabled={totalSteps === 0 || (!stepsPanel.showAllSteps && clampedActiveStep >= totalSteps)}
            onClick={() =>
              handleSelectStep(
                stepsPanel.showAllSteps ? 1 : clampedActiveStep + 1
              )
            }
            title="Next Step (] or Alt+Right)"
            className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 text-slate-700"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              updateStepsPanel({
                showAllSteps: !stepsPanel.showAllSteps,
                isPlaying: false,
              })
            }
            className={`px-2 py-1 rounded border text-[10.5px] font-semibold transition-colors ${
              stepsPanel.showAllSteps
                ? 'bg-sky-50 text-sky-800 border-sky-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {stepsPanel.showAllSteps ? 'Showing Final' : 'Show Final'}
          </button>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono-num text-[10.5px] font-semibold">
            {stepsPanel.showAllSteps ? 'All' : clampedActiveStep} / {totalSteps}
          </span>
        </div>
      </div>

      {/* Warnings Banner (if any) */}
      {activeData.warnings && activeData.warnings.length > 0 && (
        <div className="mx-2.5 mt-2 p-2 rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-[11px] flex items-start gap-1.5 shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {activeData.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}

      {/* Step Cards List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {activeData.steps.map((step) => {
          const isActive =
            !stepsPanel.showAllSteps && step.index === clampedActiveStep;
          const isPast =
            stepsPanel.showAllSteps || step.index < clampedActiveStep;

          return (
            <button
              key={step.id}
              ref={(el) => {
                if (el) stepRefs.current.set(step.index, el);
                else stepRefs.current.delete(step.index);
              }}
              type="button"
              onClick={() => handleSelectStep(step.index)}
              className={`w-full text-left rounded-lg border p-2.5 transition-all ${
                isActive
                  ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-400/50 shadow-xs'
                  : isPast
                    ? 'border-slate-200 bg-white hover:border-slate-300'
                    : 'border-slate-200/80 bg-slate-50/60 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-5 h-5 rounded-full text-[10.5px] font-bold font-mono-num flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : isPast
                          ? 'bg-slate-800 text-white'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {step.index}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9.5px] font-semibold uppercase tracking-wider">
                    {step.phase}
                  </span>
                </div>
                {step.linked3DStageIndex !== undefined && workspaceMode === '3d' && (
                  <span className="inline-flex items-center gap-0.5 text-[9.5px] font-medium text-sky-700">
                    <Layers className="w-3 h-3" /> Stage
                  </span>
                )}
              </div>

              <div className="text-[11.5px] font-semibold text-slate-900 leading-snug">
                {step.title}
              </div>
              <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                {step.instruction}
              </p>

              {step.formulaNote && (
                <div className="mt-1.5 px-2 py-1 rounded bg-slate-100/90 border border-slate-200/80 font-mono-num text-[10px] text-slate-700">
                  {step.formulaNote}
                </div>
              )}

              {step.compassHint && (workspaceMode === '2d' || solvedSheet3D !== null) && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-100/80 text-indigo-800 text-[10px] font-semibold font-mono-num">
                  <Compass className="w-3 h-3" />
                  <span>
                    Center: {step.compassHint.centerLabel} | R ={' '}
                    {step.compassHint.radiusMm.toFixed(1)} mm
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Pinned Footer: Final Results & Verification Checks */}
      {activeData.results.length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50/90 shrink-0">
          <button
            type="button"
            onClick={() => setResultsExpanded((v) => !v)}
            className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-slate-800 hover:bg-slate-100/80 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Final Results &amp; Checks ({activeData.results.length})
            </span>
            {resultsExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
            )}
          </button>
          {resultsExpanded && (
            <div className="px-3 pb-2.5 max-h-40 overflow-y-auto space-y-1">
              {activeData.results.map((res, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 text-[10.5px] py-0.5 border-b border-slate-200/60 last:border-0"
                >
                  <span className="text-slate-600 font-medium truncate">
                    {res.label}
                  </span>
                  <span className="flex items-center gap-1 font-mono-num font-semibold text-slate-900 shrink-0">
                    {res.passed && (
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    )}
                    {res.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (stepsPanel.mode === 'docked_right') {
    return (
      <aside
        data-steps-drawer
        style={{ width: stepsPanel.dockWidthPx }}
        className="shrink-0 h-full border-l border-slate-200 bg-white relative flex z-30"
      >
        {/* 4px left resize edge */}
        <div
          onPointerDown={handleDockResizeDown}
          title="Drag to resize Steps panel"
          className="w-1 h-full cursor-col-resize hover:bg-indigo-400/60 transition-colors shrink-0"
        />
        <div className="flex-1 min-w-0 h-full">{drawerInner}</div>
      </aside>
    );
  }

  // Floating draggable mode
  return (
    <>
      {snapHighlight && (
        <div
          className="fixed right-0 bottom-0 w-7 bg-indigo-500/25 border-l-2 border-indigo-500 pointer-events-none z-40 transition-opacity"
          style={{ top: TOOLBAR_H }}
        />
      )}
      <div
        data-steps-drawer
        style={{
          left: stepsPanel.floatingPos.x,
          top: stepsPanel.floatingPos.y,
          width: stepsPanel.floatingSize.w,
          height: stepsPanel.floatingSize.h,
        }}
        className="fixed z-50 rounded-xl border border-slate-300 shadow-2xl bg-white overflow-hidden flex flex-col"
      >
        {drawerInner}
        {/* Corner Resize Grip */}
        <div
          onPointerDown={handleCornerResizeDown}
          title="Resize Steps window"
          className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-400 hover:text-indigo-600"
        >
          <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 fill-current">
            <path d="M9 1v8H1L9 1z" opacity="0.45" />
          </svg>
        </div>
      </div>
    </>
  );
}
