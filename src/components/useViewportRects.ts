import { useCallback, useEffect, useRef } from 'react';

export interface CachedViewportRects {
  canvas: DOMRect | null;
  persp: DOMRect | null;
  iso: DOMRect | null;
  front: DOMRect | null;
  top: DOMRect | null;
  pip: DOMRect | null;
}

export function useViewportRects(
  refs: {
    canvasElRef: React.RefObject<HTMLCanvasElement | null>;
    perspRef: React.RefObject<HTMLDivElement | null>;
    isoRef: React.RefObject<HTMLDivElement | null>;
    frontRef: React.RefObject<HTMLDivElement | null>;
    topRef: React.RefObject<HTMLDivElement | null>;
    pipRef: React.RefObject<HTMLDivElement | null>;
  },
  layoutDeps: unknown[] = []
) {
  const rectsRef = useRef<CachedViewportRects>({
    canvas: null,
    persp: null,
    iso: null,
    front: null,
    top: null,
    pip: null,
  });

  const measureRects = useCallback(() => {
    rectsRef.current = {
      canvas: refs.canvasElRef.current?.getBoundingClientRect() ?? null,
      persp: refs.perspRef.current?.getBoundingClientRect() ?? null,
      iso: refs.isoRef.current?.getBoundingClientRect() ?? null,
      front: refs.frontRef.current?.getBoundingClientRect() ?? null,
      top: refs.topRef.current?.getBoundingClientRect() ?? null,
      pip: refs.pipRef.current?.getBoundingClientRect() ?? null,
    };
  }, [refs]);

  useEffect(() => {
    measureRects();
    const rafId = requestAnimationFrame(measureRects);
    const ro = new ResizeObserver(() => measureRects());
    const els = [
      refs.canvasElRef.current,
      refs.perspRef.current,
      refs.isoRef.current,
      refs.frontRef.current,
      refs.topRef.current,
      refs.pipRef.current,
    ];
    for (const el of els) {
      if (el) ro.observe(el);
    }
    window.addEventListener('resize', measureRects);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', measureRects);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureRects, refs, ...layoutDeps]);

  return { rectsRef, measureRects };
}
