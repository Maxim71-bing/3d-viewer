import { Component, type ErrorInfo, type ReactNode } from 'react';
import { DraftingCanvas2D } from './components/DraftingCanvas2D';
import { Inspector2DSidebar } from './components/Inspector2DSidebar';
import { InspectorSidebar } from './components/InspectorSidebar';
import { StepsGuidePanel } from './components/StepsGuidePanel';
import { TopToolbar } from './components/TopToolbar';
import { ViewportWorkspace } from './components/ViewportWorkspace';
import { useIsMobile } from './hooks/useIsMobile';
import { MobileStudioShell } from './mobile/MobileStudioShell';
import { useSceneStore } from './store/useSceneStore';

interface ErrorBoundaryState {
  error: Error | null;
}

class WorkspaceErrorBoundary extends Component<
  { label: string; children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${this.props.label} render error:`, error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex-1 flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-md rounded-lg bg-white border border-rose-200 p-4 shadow-sm">
            <div className="text-sm font-semibold text-rose-700">
              {this.props.label} Error
            </div>
            <p className="text-xs text-slate-600 mt-1 font-mono-num">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-3 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white transition-colors"
            >
              Reset View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const { isMobile, isLandscape } = useIsMobile();

  if (isMobile) {
    return (
      <WorkspaceErrorBoundary label="Mobile Studio">
        <MobileStudioShell isLandscape={isLandscape} />
      </WorkspaceErrorBoundary>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900">
      <TopToolbar />
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {workspaceMode === '2d' ? <Inspector2DSidebar /> : <InspectorSidebar />}

        {workspaceMode === '2d' && (
          <WorkspaceErrorBoundary label="2D Drafting Canvas">
            <DraftingCanvas2D />
          </WorkspaceErrorBoundary>
        )}

        <div
          className={
            workspaceMode === '3d' ? 'flex flex-1 min-w-0 h-full' : 'hidden'
          }
        >
          <WorkspaceErrorBoundary label="3D WebGL Viewport">
            <ViewportWorkspace />
          </WorkspaceErrorBoundary>
        </div>

        <StepsGuidePanel />
      </main>
    </div>
  );
}

export default App;
