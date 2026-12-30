import { DraftingCanvas2D } from '../components/DraftingCanvas2D';
import { useSceneStore } from '../store/useSceneStore';
import type { SolvedConstruction2D } from '../types/construction2d';
import { MobileWebGLCanvas } from './MobileWebGLCanvas';

export function MobileVisualStage({
  solvedSheet3D,
}: {
  solvedSheet3D: SolvedConstruction2D | null;
}) {
  const workspaceMode = useSceneStore((s) => s.workspaceMode);
  const sheet3D = useSceneStore((s) => s.sheet3D);

  if (workspaceMode === '2d') {
    return <DraftingCanvas2D compactHud />;
  }

  if (sheet3D.activeSheet !== 'live_3d' && solvedSheet3D) {
    return <DraftingCanvas2D solvedOverride={solvedSheet3D} compactHud />;
  }

  return <MobileWebGLCanvas paused={false} />;
}
