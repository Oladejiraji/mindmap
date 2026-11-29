import { useCallback, useState } from "react";

/**
 * An element's height as it changes, for animating a box that wraps it.
 * Undefined until it's measured, and again once it unmounts.
 */
export function useElementHeight() {
  const [height, setHeight] = useState<number>();
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize[0].blockSize));
    observer.observe(element);
    return () => {
      observer.disconnect();
      setHeight(undefined);
    };
  }, []);
  return [ref, height] as const;
}
