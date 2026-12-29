import { Component, type ErrorInfo, type ReactNode } from 'react';
import { InspectorSidebar } from './components/InspectorSidebar';
import { TopToolbar } from './components/TopToolbar';
import { ViewportWorkspace } from './components/ViewportWorkspace';

interface ErrorBoundaryState {
  error: Error | null;
}

class ViewportErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Viewport render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex-1 flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-md rounded-lg bg-white border border-rose-200 p-4 shadow-sm">
            <div className="text-sm font-semibold text-rose-700">
              WebGL Viewport Error
            </div>
            <p className="text-xs text-slate-600 mt-1 font-mono-num">
              {this.state.error.message}
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900">
      <TopToolbar />
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <InspectorSidebar />
        <ViewportErrorBoundary>
          <ViewportWorkspace />
        </ViewportErrorBoundary>
      </main>
    </div>
  );
}

export default App;
