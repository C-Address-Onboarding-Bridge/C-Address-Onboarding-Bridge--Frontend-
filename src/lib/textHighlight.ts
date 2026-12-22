/**
 * Pure text-highlighting for search matches (#1180's "highlights matches"
 * acceptance criterion). Splits `text` into segments around every
 * case-insensitive occurrence of `query`, so the caller can render matched
 * segments distinctly (e.g. `<mark>`) without any DOM/React dependency here.
 */

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

/**
 * Splits `text` into alternating matched/unmatched segments for `query`.
 * An empty or whitespace-only query yields a single unmatched segment
 * (nothing to highlight). Matching is case-insensitive; returned segment
 * text preserves the original casing.
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const trimmed = query.trim();
  if (!trimmed || !text) return [{ text, matched: false }];

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const segments: HighlightSegment[] = [];

  let cursor = 0;
  let index = lowerText.indexOf(lowerQuery, cursor);
  if (index === -1) return [{ text, matched: false }];

  while (index !== -1) {
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), matched: false });
    }
    segments.push({ text: text.slice(index, index + trimmed.length), matched: true });
    cursor = index + trimmed.length;
    index = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matched: false });
  }

  return segments;
}
