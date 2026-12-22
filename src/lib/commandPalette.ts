/**
 * Global command palette — pure matching/filtering logic (#1179).
 *
 * #499 asked for shortcuts and a command palette and was closed without
 * anything landing in `src` — checked before writing this, nothing here
 * duplicates it. This module only holds the parts that are cleanly testable
 * without a DOM: the item registry shape, substring/fuzzy-ish matching that
 * ranks earlier and tighter matches higher, and the "should this keydown be
 * ignored" check (inputs, textareas, contentEditable, and anything already
 * carrying a modifier combo this app doesn't own). The palette UI component
 * (`src/components/CommandPalette.tsx`) wraps this logic in a dialog.
 */

export interface CommandItem {
  id: string;
  /** Primary label shown in the list and matched against. */
  label: string;
  /** Optional secondary text (route path, description) also matched against. */
  keywords?: string;
  /** Grouping shown as a section header, e.g. "Navigate" / "Actions". */
  group: string;
  /** Human-readable shortcut, e.g. "G then B", shown right-aligned. */
  shortcut?: string;
  /** Invoked when the item is chosen (Enter or click). */
  onSelect: () => void;
}

/**
 * Scores how well `query` matches `text`. Higher is better; -1 means no
 * match at all. Prefers: exact match > prefix match > substring match,
 * and within substring matches, an earlier index scores higher.
 */
function scoreMatch(text: string, query: string): number {
  if (!query) return 0;
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  if (haystack === needle) return 1000;
  if (haystack.startsWith(needle)) return 500;
  const index = haystack.indexOf(needle);
  if (index === -1) return -1;
  return 100 - index;
}

/**
 * Filters and ranks `items` against `query`. An empty query returns all
 * items in their original (registry) order — the palette's default view
 * before the user types anything.
 */
export function filterCommandItems(items: CommandItem[], query: string): CommandItem[] {
  const trimmed = query.trim();
  if (!trimmed) return items;

  const scored = items
    .map((item) => {
      const labelScore = scoreMatch(item.label, trimmed);
      const keywordScore = item.keywords ? scoreMatch(item.keywords, trimmed) : -1;
      const score = Math.max(labelScore, keywordScore);
      return { item, score };
    })
    .filter((entry) => entry.score >= 0);

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

/** Tag names the palette shortcut must never fire inside (typing context). */
const TEXT_INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * True when a keydown happened while the user is typing — editable input,
 * textarea, select, or any `contenteditable` element — so the global
 * Cmd/Ctrl+K (and other app shortcuts) must not fire and steal the
 * keystroke. Accepts a minimal duck-typed target so it's testable without a
 * real DOM `EventTarget`.
 */
export function isTypingTarget(target: {
  tagName?: string;
  isContentEditable?: boolean;
} | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  if (target.tagName && TEXT_INPUT_TAGS.has(target.tagName.toUpperCase())) return true;
  return false;
}

/**
 * True when the given keydown should open/toggle the command palette:
 * Cmd+K on macOS, Ctrl+K elsewhere, and never while the user is typing in a
 * field (so e.g. typing "k" in a search box, or Ctrl+K in a text field that
 * has its own binding for it, doesn't hijack the keystroke).
 */
export function isCommandPaletteShortcut(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
}): boolean {
  if (event.key.toLowerCase() !== "k") return false;
  if (event.altKey || event.shiftKey) return false;
  if (!event.metaKey && !event.ctrlKey) return false;
  if (isTypingTarget(event.target)) return false;
  return true;
}

/** True when Escape was pressed — closes the palette regardless of typing context. */
export function isCommandPaletteCloseKey(event: { key: string }): boolean {
  return event.key === "Escape";
}
