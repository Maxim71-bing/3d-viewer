import { useEffect, useState } from 'react';
import { KeyRound, Plus, Trash2, X } from 'lucide-react';
import {
  type AIProviderMode,
  getAIProviderMode,
  getSavedApiKeys,
  getSavedOrcaApiKeys,
  maskApiKey,
  parseApiKeysInput,
  saveAIProviderMode,
  saveApiKeys,
  saveOrcaApiKeys,
} from '../ai/apiKeyStore';

type KeyTab = 'orcarouter' | 'gemini';

export function ApiKeysModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<KeyTab>('orcarouter');
  const [orcaKeys, setOrcaKeys] = useState<string[]>([]);
  const [geminiKeys, setGeminiKeys] = useState<string[]>([]);
  const [providerMode, setProviderMode] = useState<AIProviderMode>('orcarouter_first');
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    if (isOpen) {
      setOrcaKeys(getSavedOrcaApiKeys());
      setGeminiKeys(getSavedApiKeys());
      setProviderMode(getAIProviderMode());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeKeys = activeTab === 'orcarouter' ? orcaKeys : geminiKeys;

  const handleAdd = () => {
    const parsed = parseApiKeysInput(inputValue);
    if (parsed.length === 0) return;
    if (activeTab === 'orcarouter') {
      setOrcaKeys(saveOrcaApiKeys([...orcaKeys, ...parsed]));
    } else {
      setGeminiKeys(saveApiKeys([...geminiKeys, ...parsed]));
    }
    setInputValue('');
  };

  const handleRemove = (idx: number) => {
    if (activeTab === 'orcarouter') {
      setOrcaKeys(saveOrcaApiKeys(orcaKeys.filter((_, i) => i !== idx)));
    } else {
      setGeminiKeys(saveApiKeys(geminiKeys.filter((_, i) => i !== idx)));
    }
  };

  const handleClearAll = () => {
    if (activeTab === 'orcarouter') {
      setOrcaKeys(saveOrcaApiKeys([]));
    } else {
      setGeminiKeys(saveApiKeys([]));
    }
  };

  const handleModeChange = (mode: AIProviderMode) => {
    setProviderMode(saveAIProviderMode(mode));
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
              AI Provider Keys (Round-Robin)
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
          {/* Provider Priority Selector */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
            <span className="text-[11px] font-semibold text-slate-700">
              Routing Priority
            </span>
            <select
              value={providerMode}
              onChange={(e) => handleModeChange(e.target.value as AIProviderMode)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 focus:outline-none focus:border-amber-500"
            >
              <option value="orcarouter_first">OrcaRouter First → Gemini Fallback</option>
              <option value="orcarouter_only">OrcaRouter Only (Free DeepSeek)</option>
              <option value="gemini_only">Gemini Only</option>
            </select>
          </div>

          {/* 2-Tab Toggle */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('orcarouter');
                setInputValue('');
              }}
              className={`rounded-md py-1.5 px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'orcarouter'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              OrcaRouter (Free DeepSeek) ({orcaKeys.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('gemini');
                setInputValue('');
              }}
              className={`rounded-md py-1.5 px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'gemini'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gemini ({geminiKeys.length})
            </button>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {activeTab === 'orcarouter' ? (
              <>
                Add OrcaRouter API keys for{' '}
                <code className="font-mono-num text-[10.5px] bg-slate-100 px-1 rounded">
                  deepseek/deepseek-v4.1-flash-1214-free
                </code>
                . Saved locally in your browser with automatic 429 cooldown rotation
                and Gemini fallback.
              </>
            ) : (
              <>
                Add one or more Gemini API keys (comma, space, or newline separated).
                Keys are saved locally in your browser and rotated automatically with
                429/503 failover.
              </>
            )}
          </p>

          <div className="space-y-1.5">
            <textarea
              rows={3}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                activeTab === 'orcarouter'
                  ? 'Paste one or more OrcaRouter API keys (comma or newline separated)...'
                  : 'Paste one or more Gemini API keys (comma or newline separated)...'
              }
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono-num text-[11px] text-slate-800 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={parseApiKeysInput(inputValue).length === 0}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-[11.5px] font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                Add {activeTab === 'orcarouter' ? 'OrcaRouter' : 'Gemini'} Key(s)
              </span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Saved {activeTab === 'orcarouter' ? 'OrcaRouter' : 'Gemini'} Keys (
                {activeKeys.length})
              </span>
              {activeKeys.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[10.5px] font-medium text-rose-600 hover:text-rose-800"
                >
                  Clear All
                </button>
              )}
            </div>

            {activeKeys.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-300 p-3 text-center text-[11px] text-slate-500">
                {activeTab === 'orcarouter'
                  ? 'No OrcaRouter keys saved. Server ORCAROUTER_API_KEY env var will be used if configured.'
                  : 'No Gemini keys saved. Server GEMINI_API_KEY env var will be used if configured.'}
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {activeKeys.map((k, idx) => (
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
