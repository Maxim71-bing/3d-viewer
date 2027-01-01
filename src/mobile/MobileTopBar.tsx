import { BookOpen, Maximize2, Minimize2, Upload } from 'lucide-react';
import { useSceneStore } from '../store/useSceneStore';

export function MobileTopBar({
  title,
  isLandscape,
  isFullscreen,
  onOpenJsonDrawer,
  onToggleFullscreen,
}: {
  title: string;
  isLandscape: boolean;
  isFullscreen: boolean;
  onOpenJsonDrawer: () => void;
  onToggleFullscreen: () => void;
}) {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const sheet3D = useSceneStore((s) => s.sheet3D);
  const updateSheet3D = useSceneStore((s) => s.updateSheet3D);

  return (
    <header
      className={`${
        isLandscape ? 'h-10' : 'h-11'
      } px-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-1.5 shrink-0 z-30`}
    >
      <button
        type="button"
        onClick={onOpenJsonDrawer}
        className="flex items-center gap-1 px-2 py-1.5 min-h-[32px] rounded-lg bg-slate-900 text-white text-[11px] font-semibold active:scale-95 transition-transform shrink-0"
      >
        <Upload className="w-3.5 h-3.5" />
        <span>{isLandscape ? 'Load' : 'Load JSON'}</span>
      </button>

      {workspaceMode === '3d' ? (
        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 overflow-x-auto no-scrollbar min-w-0">
          {(
            [
              ['live_3d', '3D'],
              ['ortho_section', 'Ortho'],
              ['isometric_sheet', 'Iso'],
              ['perspective_sheet', 'Persp'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => updateSheet3D({ activeSheet: id })}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                sheet3D.activeSheet === id
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <span className="text-[11.5px] font-bold text-slate-800 truncate px-1">
          {title}
        </span>
      )}

      <div className="flex items-center gap-1 shrink-0">
        <a
          href={`${import.meta.env.BASE_URL}guide/index.html`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open Beginner's Guide"
          title="Beginner's Guide"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white active:bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0"
        >
          <BookOpen className="w-4 h-4" />
        </a>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white active:bg-slate-100 flex items-center justify-center text-slate-700 shrink-0"
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
}
