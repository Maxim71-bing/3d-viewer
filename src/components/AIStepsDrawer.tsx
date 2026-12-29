import { Sparkles, X } from 'lucide-react';
import { useSceneStore } from '../store/useSceneStore';

export function AIStepsDrawer() {
  const aiMeta = useSceneStore((s) => s.aiMeta);
  const stepper = useSceneStore((s) => s.stepper);
  const setActiveStageIndex = useSceneStore((s) => s.setActiveStageIndex);
  const clearAIMeta = useSceneStore((s) => s.clearAIMeta);

  if (!aiMeta) return null;

  return (
    <div className="pointer-events-auto fixed bottom-3 left-80 z-40 w-80 max-w-[90vw] rounded-xl bg-white/95 backdrop-blur border border-indigo-200 shadow-xl overflow-hidden text-[11px]">
      <div className="flex items-center justify-between px-3 py-2 bg-indigo-50/80 border-b border-indigo-100">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
          <span className="font-bold text-indigo-950 text-[11.5px]">
            AI Solution Steps
          </span>
          {aiMeta.usedModel && (
            <span className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-mono-num text-[9.5px] font-semibold">
              {aiMeta.usedModel}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={clearAIMeta}
          className="p-0.5 rounded text-slate-500 hover:text-slate-900"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-2.5 max-h-72 overflow-y-auto">
        {aiMeta.parsedQuestion && (
          <div className="text-slate-700 leading-relaxed">
            <span className="font-semibold text-slate-900">Problem: </span>
            {aiMeta.parsedQuestion}
          </div>
        )}

        {stepper.enabled && stepper.stages.length > 0 && (
          <div className="space-y-1">
            {stepper.stages.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveStageIndex(idx)}
                className={`w-full text-left rounded-md border px-2 py-1.5 transition-colors ${
                  idx === stepper.activeStageIndex
                    ? 'border-indigo-400 bg-indigo-50 text-indigo-950'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="font-semibold text-[11px]">{st.title}</div>
                <div className="text-[10px] text-slate-500">{st.caption}</div>
              </button>
            ))}
          </div>
        )}

        {aiMeta.finalAnswer && (
          <div className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-emerald-950">
            <span className="font-semibold">Result: </span>
            <span className="font-mono-num">{aiMeta.finalAnswer}</span>
          </div>
        )}
      </div>
    </div>
  );
}
