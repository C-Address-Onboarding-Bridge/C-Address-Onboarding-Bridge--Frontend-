# Translation Contribution Guide

Translations live in `src/lib/i18n.ts` as a single `translations` record keyed by locale code.

---

## File layout

```
src/lib/i18n.ts          — all translation strings + locale utilities
src/contexts/LocaleContext.tsx  — locale detection, persistence, RTL direction
src/__tests__/i18n-exports.test.ts  — completeness checks (see §CI check below)
```

Supported locales: `en`, `es`, `fr`, `pt`, `ar`.  
Default locale: `en`.

---

## Key naming

- Keys are **dot-path strings** matching the `TranslationSet` TypeScript interface: `common.connect_wallet`, `bridge.title`, `help.search_label`, etc.
- Use **snake_case** for new keys.
- Group keys under the nearest existing section (`common`, `bridge`, `landing`, `help`, `profile`, `cex`, …). Add a new top-level section only if the feature is clearly separate.
- Never add a key to one locale without adding it to all others in the same PR.

---

## Pluralization

There is no built-in plural helper yet. For count-dependent strings use a `_one` / `_other` suffix convention and pick the right key in the calling component:

```ts
// in i18n.ts
items_one: '1 item',
items_other: '{count} items',

// in a component
t(count === 1 ? 'section.items_one' : 'section.items_other', { count })
```

---

## Variable interpolation

Use `{variableName}` placeholders in translation strings. Pass values as a `vars` object to `t()`:

```ts
// in i18n.ts
minWithdrawal: 'Min: {amount}',

// in a component
t('cex.minWithdrawal', { amount: '10 XLM' })
```

---

## Adding or fixing a translation

1. Open `src/lib/i18n.ts`.
2. Find the locale block you want to edit (e.g. `es: { … }`).
3. Add or update the key **in every locale block** in the same commit.
4. Run the completeness check locally to confirm no locale is missing a key:

   ```bash
   npm run test -- --run src/__tests__/i18n-exports.test.ts
   ```

5. For new top-level sections also update the `TranslationSet` TypeScript interface at the top of the file so the compiler catches gaps.

---

## Worked example — adding `fr.common.retry`

```ts
// Before (missing from fr):
fr: {
  common: {
    connect_wallet: 'Connecter le portefeuille',
    // ... retry missing
  },
  ...
}

// After:
fr: {
  common: {
    connect_wallet: 'Connecter le portefeuille',
    retry: 'Réessayer',
  },
  ...
}
```

Add `retry` to **all** locale blocks in the same diff.

---

## RTL locales

Arabic (`ar`) uses right-to-left layout. The `LocaleContext` automatically sets `document.documentElement.dir` to `rtl` when the active locale is `ar`.

When writing CSS for new components:
- Use **logical properties** (`margin-inline-start` instead of `margin-left`) so layout mirrors correctly.
- Avoid hardcoded `left`/`right` in new code.

---

## Testing a locale

```bash
# Run all unit tests
npm run test

# Run only the completeness check
npm run test -- --run src/__tests__/i18n-exports.test.ts

# Switch the UI to a locale manually
# In the browser DevTools console:
localStorage.setItem('ui:locale', 'ar');
location.reload();
```

---

## Getting a native-speaker review

Tag your PR with the `translation` label and request a review from a native speaker.  
For Arabic, also verify that the RTL layout looks correct on a narrow viewport (375 px).

---

## CI check

A test in `src/__tests__/i18n-exports.test.ts` fails if any locale is missing a key that exists in `en`, or has a key that `en` does not. The test output lists every missing key so you can fix them before the PR merges.
