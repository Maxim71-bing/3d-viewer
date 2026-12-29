import { useEffect, useState } from 'react';
import { KeyRound, Plus, Trash2, X } from 'lucide-react';
import {
  getSavedApiKeys,
  maskApiKey,
  parseApiKeysInput,
  saveApiKeys,
} from '../ai/apiKeyStore';

export function ApiKeysModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [keys, setKeys] = useState<string[]>([]);
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    if (isOpen) {
      setKeys(getSavedApiKeys());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAdd = () => {
    const parsed = parseApiKeysInput(inputValue);
    if (parsed.length === 0) return;
    const next = saveApiKeys([...keys, ...parsed]);
    setKeys(next);
    setInputValue('');
  };

  const handleRemove = (idx: number) => {
    const next = saveApiKeys(keys.filter((_, i) => i !== idx));
    setKeys(next);
  };

  const handleClearAll = () => {
    setKeys(saveApiKeys([]));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-600" />
            <h2 className="text-[13px] font-bold text-slate-900">
              Gemini API Keys (Round-Robin)
            </h2>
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
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Add one or more Gemini API keys (comma, space, or newline separated).
            Keys are saved locally in your browser and rotated automatically with
            429/503 failover when solving questions.
          </p>

          <div className="space-y-1.5">
            <textarea
              rows={3}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Paste one or more Gemini API keys (comma or newline separated)..."
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono-num text-[11px] text-slate-800 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={parseApiKeysInput(inputValue).length === 0}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-[11.5px] font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Key(s)</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Saved Keys ({keys.length})
              </span>
              {keys.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[10.5px] font-medium text-rose-600 hover:text-rose-800"
                >
                  Clear All
                </button>
              )}
            </div>

            {keys.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-300 p-3 text-center text-[11px] text-slate-500">
                No custom keys saved. Server environment keys will be used if configured.
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {keys.map((k, idx) => (
                  <div
                    key={`${k}-${idx}`}
                    className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-slate-400">
                        #{idx + 1}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-800">
                        {maskApiKey(k)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      title="Remove key"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
