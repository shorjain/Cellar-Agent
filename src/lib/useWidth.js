import { useEffect, useRef, useState } from "react";

/** Track an element's width so SVG charts draw at real pixel size (no stretched text). */
export function useWidth(initial = 360) {
  const ref = useRef(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
