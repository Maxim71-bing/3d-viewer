import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Box,
  ChevronDown,
  Compass,
  Download,
  Eye,
  FileCode2,
  FileText,
  Layers,
  ListChecks,
  Redo2,
  Sparkles,
  Tag,
  Undo2,
  UnfoldHorizontal,
  Upload,
} from 'lucide-react';
import { solveSheet3DDispatch } from '../geometry3dSheets/solveSheet3DDispatch';
import {
  download2DConstructionPDF,
  download2DConstructionSVG,
} from '../projection/export2DConstruction';
import { downloadDraftingPDF, downloadDraftingSVG } from '../projection/exportDrafting';
import { PRESET_TEMPLATES } from '../store/presets';
import { useSceneStore } from '../store/useSceneStore';
import { AISolverModal } from './AISolverModal';
import { DevelopmentModal } from './DevelopmentModal';

export function TopToolbar() {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const construction2D = useSceneStore((s) => s.construction2D);
  const stepsPanel = useSceneStore((s) => s.stepsPanel);
  const requested3DAction = useSceneStore((s) => s.requested3DAction);

  const solids = useSceneStore((s) => s.solids);
  const sectionPlane = useSceneStore((s) => s.sectionPlane);
  const drafting = useSceneStore((s) => s.drafting);
  const isometric = useSceneStore((s) => s.isometric);
  const stepper = useSceneStore((s) => s.stepper);
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const activePresetId = useSceneStore((s) => s.activePresetId);

  const setWorkspaceMode = useSceneStore((s) => s.setWorkspaceMode);
  const updateStepsPanel = useSceneStore((s) => s.updateStepsPanel);
  const updateDrafting = useSceneStore((s) => s.updateDrafting);
  const updateIsometric = useSceneStore((s) => s.updateIsometric);
  const loadPreset = useSceneStore((s) => s.loadPreset);
  const importSceneJSON = useSceneStore((s) => s.importSceneJSON);
  const exportSceneJSON = useSceneStore((s) => s.exportSceneJSON);

  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (requested3DAction?.action === 'open_development') {
      setDevModalOpen(true);
    }
  }, [requested3DAction]);

  // Track zundo temporal undo/redo state reactively
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  useEffect(() => {
    const syncHistory = () => {
      const t = useSceneStore.temporal.getState();
      setCanUndo(t.pastStates.length > 0);
      setCanRedo(t.futureStates.length > 0);
    };
    syncHistory();
    const unsub = useSceneStore.temporal.subscribe(syncHistory);
    return unsub;
  }, []);

  // Keyboard shortcuts: Ctrl+Z / Cmd+Z, Ctrl+Shift+Z / Cmd+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) {
          useSceneStore.temporal.getState().redo();
        } else {
          useSceneStore.temporal.getState().undo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close preset dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, []);

  const flashMsg = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleExportJSON = () => {
    const json = exportSceneJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orthosight-scene.json';
    a.click();
    URL.revokeObjectURL(url);
    flashMsg('Scene JSON exported');
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importSceneJSON(String(reader.result ?? ''));
      flashMsg(res.ok ? 'Scene JSON loaded' : `Import error: ${res.error}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activePreset = PRESET_TEMPLATES.find((p) => p.id === activePresetId);

  return (
    <header className="h-12 w-full bg-white border-b border-slate-200 px-2.5 flex items-center justify-between gap-2 shrink-0 z-40">
      {/* Brand + Preset Picker */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-md bg-slate-900 text-white flex items-center justify-center font-mono-num text-xs font-bold shadow-xs shrink-0">
            ∠1
          </div>
          <div className="leading-tight">
            <div className="text-[12.5px] font-bold tracking-tight text-slate-900 whitespace-nowrap">
              OrthoSight 3D
            </div>
            <div className="hidden 2xl:block text-[10px] text-slate-500 font-medium whitespace-nowrap">
              First-Angle Projection &amp; Sight Studio
            </div>
          </div>
        </div>

        <span className="h-5 w-px bg-slate-200" />

        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => useSceneStore.temporal.getState().undo()}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none text-slate-700 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => useSceneStore.temporal.getState().redo()}
            title="Redo (Ctrl+Shift+Z)"
            className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none text-slate-700 transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <span className="h-5 w-px bg-slate-200" />

        {/* Preset Problems Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setPresetMenuOpen((o) => !o)}
            className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-800 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="max-w-[130px] 2xl:max-w-[190px] truncate">
              {activePreset ? activePreset.name : 'Custom Scene / Presets'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {presetMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-80 rounded-lg bg-white border border-slate-200 shadow-xl py-1.5 z-50">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Engineering Drawing Presets
              </div>
              {PRESET_TEMPLATES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    loadPreset(preset.id);
                    setPresetMenuOpen(false);
                    flashMsg(`Loaded: ${preset.name}`);
                  }}
                  className={`w-full text-left px-3 py-2 hover:bg-slate-50 transition-colors border-l-2 ${
                    preset.id === activePresetId
                      ? 'border-sky-600 bg-sky-50/50'
                      : 'border-transparent'
                  }`}
                >
                  <div className="text-[12px] font-semibold text-slate-900">
                    {preset.name}
                  </div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                    {preset.subtitle}
                  </div>
                </button>
              ))}
              <div className="my-1 border-t border-slate-100" />
              <div className="px-2 py-1 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    handleExportJSON();
                    setPresetMenuOpen(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> Save JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setPresetMenuOpen(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  <Upload className="w-3.5 h-3.5" /> Load JSON
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJSON}
            className="hidden"
          />
        </div>
      </div>

      {/* Center: Mode Switcher + 3D Drafting Toggles */}
      <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
        <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
          <button
            type="button"
            onClick={() => setWorkspaceMode('3d')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
              workspaceMode === '3d'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-sky-600" />
            <span>3D Solids</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('2d')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
              workspaceMode === '2d'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-indigo-600" />
            <span>2D Constructions</span>
          </button>
        </div>

        {workspaceMode === '3d' && (
          <div className="flex items-center gap-1 ml-1">
            <TogglePill
              active={drafting.showLabels}
              onClick={() => updateDrafting({ showLabels: !drafting.showLabels })}
              icon={<Tag className="w-3.5 h-3.5" />}
              label="Labels"
            />
            <TogglePill
              active={drafting.showProjectors}
              onClick={() => updateDrafting({ showProjectors: !drafting.showProjectors })}
              icon={<Layers className="w-3.5 h-3.5" />}
              label="Projectors"
            />
            <TogglePill
              active={drafting.showHiddenEdges}
              onClick={() => updateDrafting({ showHiddenEdges: !drafting.showHiddenEdges })}
              label="Hidden"
            />
            <TogglePill
              active={drafting.showShadingIn2D}
              onClick={() => updateDrafting({ showShadingIn2D: !drafting.showShadingIn2D })}
              label="2D Shade"
            />
            <TogglePill
              active={drafting.useExactVectorHLR}
              onClick={() =>
                updateDrafting({ useExactVectorHLR: !drafting.useExactVectorHLR })
              }
              icon={<Sparkles className="w-3.5 h-3.5" />}
              label="BVH HLR"
              accent="emerald"
            />
            <TogglePill
              active={drafting.showTrueViewerPiP}
              onClick={() =>
                updateDrafting({ showTrueViewerPiP: !drafting.showTrueViewerPiP })
              }
              icon={<Eye className="w-3.5 h-3.5" />}
              label="Viewer PiP"
            />
            <TogglePill
              active={isometric.visible}
              onClick={() => updateIsometric({ visible: !isometric.visible })}
              label="Iso View"
              accent="emerald"
            />
          </div>
        )}
      </div>

      {/* Right: AI Solver, Develop, Vector Exports & Steps Drawer Toggle */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setAiModalOpen(true)}
          title="Solve Engineering Drawing Problem from Image or Text"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-violet-200 bg-violet-50 hover:bg-violet-100 text-[11px] font-semibold text-violet-800 shadow-2xs transition-colors whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-600" />
          <span>Solve AI</span>
        </button>

        {workspaceMode === '3d' && (
          <button
            type="button"
            onClick={() => setDevModalOpen(true)}
            title="Open 2D Surface Development (Unfolding)"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-800 shadow-2xs transition-colors whitespace-nowrap"
          >
            <UnfoldHorizontal className="w-3.5 h-3.5 text-indigo-600" />
            <span>Develop</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (workspaceMode === '2d') {
              if (construction2D) {
                download2DConstructionSVG(construction2D);
                flashMsg('Exported 2D Construction SVG');
              }
            } else if (sheet3D.activeSheet !== 'live_3d') {
              const solved = solveSheet3DDispatch({
                solids,
                sectionPlane,
                stepper,
                isometric,
                sheet3D,
              });
              if (solved) {
                download2DConstructionSVG(solved);
                flashMsg('Exported 3D Construction Sheet SVG');
              }
            } else {
              downloadDraftingSVG(solids, sectionPlane, drafting, stepper);
              flashMsg('Exported SVG');
            }
          }}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 shadow-2xs transition-colors whitespace-nowrap"
        >
          <FileCode2 className="w-3.5 h-3.5 text-slate-600" />
          <span>SVG</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (workspaceMode === '2d') {
              if (construction2D) {
                download2DConstructionPDF(construction2D);
                flashMsg('Exported 2D Construction A4 PDF');
              }
            } else if (sheet3D.activeSheet !== 'live_3d') {
              const solved = solveSheet3DDispatch({
                solids,
                sectionPlane,
                stepper,
                isometric,
                sheet3D,
              });
              if (solved) {
                download2DConstructionPDF(solved);
                flashMsg('Exported 3D Construction Sheet A4 PDF');
              }
            } else {
              downloadDraftingPDF(solids, sectionPlane, drafting, stepper);
              flashMsg(
                stepper.enabled && stepper.showAllStagesIn2D && stepper.stages.length > 0
                  ? 'Exported Multi-Stage A4 Landscape PDF'
                  : 'Exported A4 PDF'
              );
            }
          }}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-white shadow-xs transition-colors whitespace-nowrap"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>PDF</span>
        </button>

        <button
          type="button"
          onClick={() => updateStepsPanel({ isOpen: !stepsPanel.isOpen })}
          title="Toggle Steps Guide Drawer"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
            stepsPanel.isOpen
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" />
          <span>Steps</span>
        </button>

        <a
          href={`${import.meta.env.BASE_URL}guide/index.html`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open Beginner's Interactive Guide"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-[11px] font-semibold transition-colors whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Guide</span>
        </a>
      </div>

      {statusMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 text-[11.5px] font-medium text-sky-900 bg-white/95 backdrop-blur border border-sky-300 px-3 py-1 rounded-full shadow-md whitespace-nowrap pointer-events-none">
          {statusMsg}
        </div>
      )}

      <DevelopmentModal
        isOpen={devModalOpen}
        onClose={() => setDevModalOpen(false)}
      />
      <AISolverModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
      />
    </header>
  );
}

function TogglePill({
  active,
  onClick,
  icon,
  label,
  accent = 'sky',
}: {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  label: string;
  accent?: 'sky' | 'emerald';
}) {
  const activeStyle =
    accent === 'emerald'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
      : 'bg-sky-50 text-sky-800 border-sky-300';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors ${
        active
          ? activeStyle
          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
