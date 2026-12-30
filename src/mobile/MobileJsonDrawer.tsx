import { useRef, useState } from 'react';
import { ClipboardPaste, FileJson, Sparkles, Upload, X } from 'lucide-react';
import { solve2DDispatch } from '../geometry2d/solve2DDispatch';
import { PRESET_TEMPLATES } from '../store/presets';
import { useSceneStore } from '../store/useSceneStore';
import type { Construction2DSpec } from '../types/construction2d';

type DrawerTab = 'file' | 'paste' | 'examples';

const EXAMPLES_2D: Array<{ id: string; name: string; subtitle: string; spec: Construction2DSpec }> = [
  {
    id: 'ellipse-general',
    name: 'Ellipse (Focus–Directrix)',
    subtitle: 'D = 50 mm, e = 2/3 + Tangent & Normal',
    spec: {
      topic: 'conic_curve',
      kind: 'ellipse',
      focusToDirectrixMm: 50,
      eccentricityNum: 2,
      eccentricityDen: 3,
      tangentAtDistMm: 45,
    },
  },
  {
    id: 'epicycloid',
    name: 'Epicycloid (Rolling Circle)',
    subtitle: 'd = 40 mm rolling on D = 120 mm',
    spec: {
      topic: 'rolling_curve',
      kind: 'epicycloid',
      rollingDiameterMm: 40,
      directingDiameterMm: 120,
      revolutions: 1,
      startPointPosition: 'bottom',
      tangentAtAngleDeg: 135,
    },
  },
  {
    id: 'hex-involute',
    name: 'Hexagon Involute',
    subtitle: 'Side a = 20 mm, full perimeter unwind',
    spec: {
      topic: 'involute',
      baseKind: 'polygon',
      sides: 6,
      diameterOrSideMm: 20,
      unwindAngleDeg: 360,
    },
  },
  {
    id: 'line-prob-18',
    name: 'Straight Line (TL = 75, θ = 30°, φ = 45°)',
    subtitle: 'Forward rotating-line + HT/VT traces',
    spec: {
      topic: 'straight_line',
      endLabels: ['A', 'B'],
      aAboveHP: 15,
      aInFrontVP: 20,
      trueLength: 75,
      thetaHP: 30,
      phiVP: 45,
      showTraces: true,
    },
  },
];

export function MobileJsonDrawer({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>('file');
  const [pasteText, setPasteText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const importSceneJSON = useSceneStore((s) => s.importSceneJSON);
  const loadPreset = useSceneStore((s) => s.loadPreset);
  const setConstruction2DSpec = useSceneStore((s) => s.setConstruction2DSpec);
  const setSolvedConstruction2D = useSceneStore((s) => s.setSolvedConstruction2D);
  const setWorkspaceMode = useSceneStore((s) => s.setWorkspaceMode);
  const updateStepsPanel = useSceneStore((s) => s.updateStepsPanel);
  const updateSheet3D = useSceneStore((s) => s.updateSheet3D);

  if (!isOpen) return null;

  const handleApplyJson = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setErrorMsg('Please provide valid JSON content.');
      return;
    }
    const res = importSceneJSON(trimmed);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to parse JSON.');
      return;
    }
    setErrorMsg(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleApplyJson(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClipboardPaste = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      setPasteText(txt);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Clipboard access blocked. Paste directly into the box below.');
    }
  };

  const handleLoad2DExample = (spec: Construction2DSpec) => {
    const solved = solve2DDispatch(spec);
    setConstruction2DSpec(spec);
    setSolvedConstruction2D(solved);
    setWorkspaceMode('2d');
    updateStepsPanel({
      isOpen: true,
      activeStepIndex: 1,
      showAllSteps: false,
      isPlaying: false,
    });
    setErrorMsg(null);
    onClose();
  };

  const handleLoad3DPreset = (presetId: string) => {
    loadPreset(presetId);
    setWorkspaceMode('3d');
    updateSheet3D({ activeSheet: 'live_3d' });
    updateStepsPanel({
      isOpen: true,
      activeStepIndex: 1,
      showAllSteps: false,
      isPlaying: false,
    });
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 max-h-[82dvh] flex flex-col overflow-hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 text-indigo-600" />
            <h2 className="text-[13.5px] font-bold text-slate-900">
              Load Problem JSON
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 active:bg-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-100 border-b border-slate-200">
          {(
            [
              ['file', 'Open File'],
              ['paste', 'Paste JSON'],
              ['examples', 'Examples'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg text-[12px] font-semibold transition-colors ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 overflow-y-auto space-y-3">
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11.5px] text-rose-700">
              {errorMsg}
            </div>
          )}

          {tab === 'file' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-8 px-4 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 active:bg-indigo-100/60 flex flex-col items-center justify-center gap-2 text-indigo-800"
              >
                <Upload className="w-7 h-7 text-indigo-600" />
                <span className="text-[13px] font-bold">
                  Tap to Choose .json File
                </span>
                <span className="text-[11px] text-slate-500">
                  Supports both 2D Constructions &amp; 3D Solids JSONs
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json,text/plain"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          )}

          {tab === 'paste' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-slate-700">
                  Paste OrthoSight JSON
                </span>
                <button
                  type="button"
                  onClick={handleClipboardPaste}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 active:bg-slate-200 text-[11px] font-semibold text-slate-700"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste Clipboard
                </button>
              </div>
              <textarea
                rows={6}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder='{"workspaceMode": "2d", ...}'
                className="w-full p-2.5 rounded-lg border border-slate-300 font-mono-num text-[11px] text-slate-900 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => handleApplyJson(pasteText)}
                className="w-full py-2.5 rounded-xl bg-indigo-600 active:bg-indigo-700 text-white text-[12.5px] font-bold"
              >
                Load JSON into Reader
              </button>
            </div>
          )}

          {tab === 'examples' && (
            <div className="space-y-3">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-600" />
                  2D Constructions
                </div>
                <div className="space-y-1.5">
                  {EXAMPLES_2D.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleLoad2DExample(ex.spec)}
                      className="w-full text-left p-2.5 rounded-lg border border-slate-200 bg-white active:bg-indigo-50"
                    >
                      <div className="text-[12px] font-bold text-slate-900">
                        {ex.name}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {ex.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  3D Solids &amp; Projections
                </div>
                <div className="space-y-1.5">
                  {PRESET_TEMPLATES.slice(0, 5).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleLoad3DPreset(p.id)}
                      className="w-full text-left p-2.5 rounded-lg border border-slate-200 bg-white active:bg-slate-50"
                    >
                      <div className="text-[12px] font-bold text-slate-900">
                        {p.name}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {p.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
