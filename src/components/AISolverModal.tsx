import { useState } from 'react';
import { Sparkles, Upload, X, AlertCircle } from 'lucide-react';
import { sanitizeAndApplySolution } from '../ai/sanitizeSolution';

const MODEL_OPTIONS = [
  { value: '', label: 'Auto (Recommended)' },
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite' },
  { value: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super VL (Free)' },
  { value: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (Free)' },
];

const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function AISolverModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [promptText, setPromptText] = useState('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/png');
  const [preferredModel, setPreferredModel] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIMES.has(file.type)) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      if (res.length > 4_000_000) {
        setErrorMsg('Image exceeds 4 MB limit.');
        return;
      }
      setMimeType(file.type);
      setImageBase64(res);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSolve = async () => {
    if (!promptText.trim() && !imageBase64) {
      setErrorMsg('Provide a problem description or upload an image.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setDiagnostics([]);

    try {
      const body: Record<string, unknown> = {
        promptText: promptText.trim() || undefined,
        imageBase64: imageBase64 ?? undefined,
        mimeType: imageBase64 ? mimeType : undefined,
      };
      if (preferredModel) {
        body.preferredModel = preferredModel;
      }

      const res = await fetch('/api/solve-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = (await res.json()) as {
        error?: string;
        diagnostics?: string[];
      };

      if (!res.ok) {
        setErrorMsg(data.error ?? `Request failed (${res.status})`);
        setDiagnostics(data.diagnostics ?? []);
        return;
      }

      const applied = sanitizeAndApplySolution(data);
      if (!applied.ok) {
        setErrorMsg(applied.error ?? 'Failed to apply AI solution.');
        return;
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h2 className="text-[13px] font-bold text-slate-900">
              AI Textbook Problem Solver (2D &amp; 3D)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Problem Text (Text-only is supported)
            </label>
            <textarea
              rows={3}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder="e.g., A hexagonal pyramid of base 30 mm and axis 65 mm rests on a base edge on HP..."
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-[11.5px] text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Problem Image <span className="text-slate-400 font-normal">(Optional — PNG, JPEG, WebP &le; 4 MB)</span>
              </label>
              {imageBase64 && (
                <button
                  type="button"
                  onClick={() => setImageBase64(null)}
                  className="text-[10.5px] font-medium text-rose-600 hover:text-rose-700"
                >
                  Remove image
                </button>
              )}
            </div>
            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-indigo-50/40 cursor-pointer text-[11.5px] font-medium text-slate-700 transition-colors">
              <Upload className="w-4 h-4 text-indigo-600" />
              <span>{imageBase64 ? 'Image attached (click to replace)' : 'Attach textbook photo (optional)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Model Preference (Optional)
            </label>
            <select
              value={preferredModel}
              onChange={(e) => setPreferredModel(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11.5px] text-slate-800"
            >
              {MODEL_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {diagnostics.length > 0 && (
                <ul className="list-disc pl-5 text-[10px] text-rose-700 space-y-0.5 font-mono-num">
                  {diagnostics.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11.5px] font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleSolve}
            className="px-3.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-[11.5px] font-semibold text-white flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{loading ? 'Solving...' : 'Solve & Draw'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
