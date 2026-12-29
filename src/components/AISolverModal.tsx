import { useCallback, useState } from 'react';
import { ImagePlus, KeyRound, Loader2, Sparkles, X } from 'lucide-react';
import {
  clearSessionModel,
  getAIProviderMode,
  getSavedApiKeys,
  getSavedOrcaApiKeys,
  getSessionModel,
  setSessionModel,
} from '../ai/apiKeyStore';
import { compressQuestionImage } from '../ai/imageCompress';
import { QuestionSolutionSchema } from '../ai/questionSchema';
import { sanitizeSolution } from '../ai/sanitizeSolution';
import { useSceneStore } from '../store/useSceneStore';

export function AISolverModal({
  isOpen,
  onClose,
  onOpenKeys,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpenKeys?: () => void;
}) {
  const loadAISolution = useSceneStore((s) => s.loadAISolution);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [promptHint, setPromptHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFile = useCallback((file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    setSelectedFile(file);
    setErrorMsg(null);
    const url = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  }, []);

  const [sessionModel, setSessionModelState] = useState<string | null>(() =>
    getSessionModel()
  );

  if (!isOpen) return null;

  const savedGeminiKeys = getSavedApiKeys();
  const savedOrcaKeys = getSavedOrcaApiKeys();
  const totalSavedKeys = savedGeminiKeys.length + savedOrcaKeys.length;
  const providerMode = getAIProviderMode();
  const usesOrca = providerMode !== 'gemini_only';

  const submitSolve = async (maxDim: number, quality: number) => {
    const compressed = await compressQuestionImage(selectedFile!, maxDim, quality);
    const currentPreferred = getSessionModel();
    const res = await fetch('/api/solve-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: compressed.base64,
        mimeType: compressed.mimeType,
        promptHint: promptHint.trim(),
        providerMode,
        orcaKeys: savedOrcaKeys.length > 0 ? savedOrcaKeys : undefined,
        apiKeys: savedGeminiKeys.length > 0 ? savedGeminiKeys : undefined,
        preferredModel: currentPreferred ?? undefined,
      }),
    });
    const data = (await res.json()) as {
      solution?: unknown;
      modelId?: string;
      usedModel?: string;
      retryWithSmallerImage?: boolean;
      error?: string;
    };
    return { res, data };
  };

  const handleSolve = async () => {
    if (!selectedFile) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const initialMaxDim = usesOrca ? 1024 : 1536;
      const initialQuality = usesOrca ? 0.78 : 0.84;
      let { res, data } = await submitSolve(initialMaxDim, initialQuality);

      if ((!res.ok || !data.solution) && data.retryWithSmallerImage) {
        ({ res, data } = await submitSolve(768, 0.72));
      }

      if (!res.ok || !data.solution) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      if (data.modelId && data.modelId.startsWith('gemini-')) {
        setSessionModel(data.modelId);
        setSessionModelState(data.modelId);
      }
      const parsed = QuestionSolutionSchema.parse(data.solution);
      const hydrated = sanitizeSolution(
        parsed,
        data.usedModel ?? 'deepseek/deepseek-v4.1-flash-1214-free'
      );
      loadAISolution(hydrated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to solve question image.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={onClose}
      onPaste={(e) => {
        const item = Array.from(e.clipboardData.items).find((it) =>
          it.type.startsWith('image/')
        );
        if (item) {
          const f = item.getAsFile();
          if (f) handleFile(f);
        }
      }}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h2 className="text-[13px] font-bold text-slate-900">
              AI Question-to-3D Solver
            </h2>
            {sessionModel && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono-num text-[9.5px] font-semibold">
                {sessionModel}
                <button
                  type="button"
                  title="Reset session model to auto-select highest"
                  onClick={() => {
                    clearSessionModel();
                    setSessionModelState(null);
                  }}
                  className="hover:text-rose-600"
                >
                  ×
                </button>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className="flex flex-col items-center justify-center min-h-44 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 hover:bg-indigo-50/40 hover:border-indigo-300 transition-colors cursor-pointer p-4 text-center"
          >
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Question preview"
                className="max-h-48 rounded border border-slate-200 object-contain"
              />
            ) : (
              <>
                <ImagePlus className="w-7 h-7 text-slate-400 mb-2" />
                <div className="text-[12px] font-semibold text-slate-700">
                  Drop, paste (Ctrl+V), or click to upload question screenshot
                </div>
                <div className="text-[10.5px] text-slate-500 mt-1">
                  Auto-compressed to ≤{usesOrca ? '1024px' : '1536px'} WebP • Supports
                  all 6 EG curriculum archetypes
                </div>
              </>
            )}
          </label>

          <input
            type="text"
            value={promptHint}
            onChange={(e) => setPromptHint(e.target.value)}
            placeholder="Optional hint (e.g. 'First-angle projection, axis 45° to HP')"
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11.5px] text-slate-800 focus:outline-none focus:border-indigo-500"
          />

          {errorMsg && (
            <div className="rounded-md bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {onOpenKeys ? (
              <button
                type="button"
                onClick={onOpenKeys}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[11px] font-medium text-amber-900"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {totalSavedKeys > 0
                    ? `API Keys (${totalSavedKeys})`
                    : 'Add API Keys'}
                </span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700"
              >
                Cancel
              </button>
            <button
              type="button"
              disabled={!selectedFile || loading}
              onClick={handleSolve}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11.5px] font-semibold shadow-xs"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Solving...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Solve &amp; Hydrate Scene</span>
                </>
              )}
            </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
