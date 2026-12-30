import { useCallback, useEffect, useState } from 'react';

export function useIsMobile(breakpointPx = 768): {
  isMobile: boolean;
  isLandscape: boolean;
} {
  const getState = useCallback(() => {
    if (typeof window === 'undefined') {
      return { isMobile: false, isLandscape: false };
    }
    const params = new URLSearchParams(window.location.search);
    const forced = params.get('view');
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isTouchPhone = w < breakpointPx || (h < 500 && w < 960);
    return {
      isMobile:
        forced === 'mobile' ? true : forced === 'desktop' ? false : isTouchPhone,
      isLandscape: w > h,
    };
  }, [breakpointPx]);

  const [state, setState] = useState(getState);

  useEffect(() => {
    const onResize = () => setState(getState());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [getState]);

  return state;
}
