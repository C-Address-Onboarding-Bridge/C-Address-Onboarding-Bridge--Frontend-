# Locale Detection

**Issue:** #1199  
**Status:** Implemented in `src/contexts/LocaleContext.tsx` and `src/lib/i18n.ts`.

---

## How it works

On first visit the `LocaleProvider` selects the active locale via the following priority chain:

1. **Explicit user choice** — if the user has previously selected a language, it is stored under the `ui:locale` key in `localStorage` and read back immediately. This always wins.
2. **Browser preference** — if no stored choice exists, `detectLocale()` (`src/lib/i18n.ts`) inspects `navigator.languages` (or `navigator.language` as a fallback) and returns the first entry whose two-letter language code matches a supported locale (`en`, `es`, `fr`, `pt`, `ar`).
3. **Default** — falls back to `en` if no match is found or if `navigator` is unavailable (SSR).

The choice is persisted to `localStorage` whenever the user changes language via the language switcher.

---

## Supported locales

| Code | Language       |
|------|---------------|
| `en` | English        |
| `es` | Spanish        |
| `fr` | French         |
| `pt` | Portuguese     |
| `ar` | Arabic (RTL)   |

---

## Tests

`src/__tests__/i18n-completeness.test.ts` asserts that all supported locales have a complete translation set.

To verify locale detection manually:

```bash
# Chrome DevTools — override browser language:
# Settings → Languages → add Spanish, move to top → reload
```

The language switcher should default to Spanish on first load, and the selection should survive a page refresh.
