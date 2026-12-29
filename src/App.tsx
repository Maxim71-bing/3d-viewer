import { InspectorSidebar } from './components/InspectorSidebar';
import { TopToolbar } from './components/TopToolbar';
import { ViewportWorkspace } from './components/ViewportWorkspace';

export function App() {
  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900">
      <TopToolbar />
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <InspectorSidebar />
        <ViewportWorkspace />
      </main>
    </div>
  );
}

export default App;
