/**
 * Pure windowing math for long lists (#1161). Fixed row height, no deps.
 */
export interface WindowRange {
  start: number;
  end: number; // exclusive
  padTop: number;
  padBottom: number;
}

export function computeWindow(opts: {
  count: number;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}): WindowRange {
  const { count, rowHeight, scrollTop, viewportHeight } = opts;
  const overscan = opts.overscan ?? 6;
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0, padTop: 0, padBottom: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visible = Math.ceil(Math.max(0, viewportHeight) / rowHeight);
  const start = Math.max(0, Math.min(count - 1, first) - overscan);
  const end = Math.min(count, first + visible + overscan);
  return {
    start,
    end,
    padTop: start * rowHeight,
    padBottom: (count - end) * rowHeight,
  };
}
