/**
 * Private, local-only notes per transaction (#1175).
 *
 * Notes never leave the device: they live only in `localStorage`, are
 * never sent in any network request, and are cleared by the existing
 * "clear local data" flow alongside everything else this app stores
 * client-side (see `PRIVACY_CATEGORIES` in other PRs this round touching
 * local-data clearing -- this module's key is meant to be added there).
 */
import { hasControlChars } from "./profile";

export const NOTE_MAX_LENGTH = 500;
const STORAGE_KEY = "wallet:transactionNotes";

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readAll(): Record<string, string> {
  const store = storage();
  if (!store) return {};
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Record<string, string> = {};
    for (const [id, note] of Object.entries(parsed)) {
      if (typeof note === "string" && note.length > 0 && note.length <= NOTE_MAX_LENGTH) out[id] = note;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(notes: Record<string, string>): void {
  storage()?.setItem(STORAGE_KEY, JSON.stringify(notes));
}

/** Reads the note for one transaction id, or null if there isn't one. */
export function getTransactionNote(transactionId: string): string | null {
  return readAll()[transactionId] ?? null;
}

export type SetNoteResult = { ok: true } | { ok: false; error: string };

/**
 * Saves (or clears, when `rawNote` is empty) the note for a transaction.
 * Control characters are rejected up front -- note content is later
 * rendered as plain text and written into CSV, so this is the single point
 * both paths rely on having already been sanitized.
 */
export function setTransactionNote(transactionId: string, rawNote: string): SetNoteResult {
  const note = rawNote.trim();
  const notes = readAll();

  if (!note) {
    delete notes[transactionId];
    writeAll(notes);
    return { ok: true };
  }
  if (note.length > NOTE_MAX_LENGTH) {
    return { ok: false, error: `Note must be ${NOTE_MAX_LENGTH} characters or fewer` };
  }
  if (hasControlChars(note)) {
    return { ok: false, error: "Note cannot contain line breaks or control characters" };
  }

  notes[transactionId] = note;
  writeAll(notes);
  return { ok: true };
}

/** Removes every stored note, used by the "clear local data" flow. */
export function clearTransactionNotes(): void {
  storage()?.removeItem(STORAGE_KEY);
}

/**
 * Escapes a note for safe interpolation into an HTML attribute/text node.
 * Separate from CSV escaping (`transactionExport.ts`'s `csvField`), which
 * has different special characters to worry about.
 */
export function escapeNoteForRender(note: string): string {
  return note
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
