import { useCallback, useEffect, useState, type RefObject } from 'react';

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void>;
}

export function useFullscreen(targetRef: RefObject<HTMLElement | null>) {
  const [isNativeFs, setIsNativeFs] = useState(false);
  const [isPseudoFs, setIsPseudoFs] = useState(false);

  const isFullscreen = isNativeFs || isPseudoFs;

  useEffect(() => {
    const onChange = () => {
      const doc = document as FullscreenDocument;
      const active = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement
      );
      setIsNativeFs(active);
      if (!active) setIsPseudoFs(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    const el = (targetRef.current ??
      document.documentElement) as FullscreenElement;

    if (isNativeFs) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        setIsNativeFs(false);
      }
      setIsPseudoFs(false);
      return;
    }

    if (isPseudoFs) {
      setIsPseudoFs(false);
      return;
    }

    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' });
        return;
      }
      if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        return;
      }
    } catch {
      // Fall through to iOS Safari / restricted iframe pseudo-fullscreen
    }
    setIsPseudoFs(true);
  }, [isNativeFs, isPseudoFs, targetRef]);

  return { isFullscreen, isPseudoFs, toggleFullscreen };
}
