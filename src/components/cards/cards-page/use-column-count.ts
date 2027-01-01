"use client";

import { useEffect, useState, type RefObject } from "react";

/** The same widths as `CARD_GRID_CLASS`. */
function columnsAt(width: number) {
  if (width >= 1200) return 5;
  if (width >= 1024) return 4;
  return width >= 640 ? 3 : 2;
}

/** How many cards the grid shows across, for what CSS can't decide itself. */
export function useColumnCount(pageRef: RefObject<HTMLElement | null>) {
  const [columns, setColumns] = useState(5);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const observer = new ResizeObserver(([entry]) => {
      setColumns(columnsAt(entry.contentRect.width));
    });
    observer.observe(page);
    return () => observer.disconnect();
  }, [pageRef]);

  return columns;
}
