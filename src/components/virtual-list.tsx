"use client";

import React, { useCallback, useState } from "react";
import { computeWindow } from "@/lib/virtualWindow";

/** Lists at or below this size render fully (no windowing). */
export const VIRTUALIZE_THRESHOLD = 100;

interface VirtualListProps {
  items: React.ReactNode[];
  rowHeight?: number;
  height?: number;
  label: string;
  className?: string;
}

/**
 * Windowed list (#1161). Short lists render in full. Long lists mount only the
 * visible rows plus overscan; each row keeps aria-posinset/aria-setsize so
 * screen readers announce the true position in the full list. The scroll
 * container is focusable so arrow/PageUp/PageDown scroll natively.
 */
export default function VirtualList({
  items,
  rowHeight = 88,
  height = 640,
  label,
  className,
}: VirtualListProps) {
  const [scrollTop, setScrollTop] = useState(0);
  const onScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop),
    []
  );

  if (items.length <= VIRTUALIZE_THRESHOLD) {
    return <div className={className}>{items}</div>;
  }

  const { start, end, padTop, padBottom } = computeWindow({
    count: items.length,
    rowHeight,
    scrollTop,
    viewportHeight: height,
  });

  return (
    <div
      role="list"
      aria-label={label}
      tabIndex={0}
      onScroll={onScroll}
      className={className}
      style={{ maxHeight: height, overflowY: "auto" }}
      data-testid="virtual-list"
    >
      <div style={{ paddingTop: padTop, paddingBottom: padBottom }}>
        {items.slice(start, end).map((item, i) => (
          <div
            key={start + i}
            role="listitem"
            aria-posinset={start + i + 1}
            aria-setsize={items.length}
            style={{ minHeight: rowHeight }}
          >
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}
