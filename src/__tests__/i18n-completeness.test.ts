/**
 * Missing-translation check across locales (issue #1196).
 *
 * Fails if any locale is missing a key that exists in `en`, or has a key that
 * `en` does not. Lists every missing/extra key so contributors can fix them.
 *
 * Run individually:
 *   npm run test -- --run src/__tests__/i18n-completeness.test.ts
 */
import { describe, it, expect } from 'vitest';
import { SUPPORTED_LOCALES } from '../lib/i18n';

// Pull the raw translations object directly so we can walk its keys.
// We import the internal `translations` via a dynamic require of the
// compiled module; since Vitest runs ESM we re-export it from i18n.ts.
// If your build does not export `translations`, expose it as
// `export { translations }` in src/lib/i18n.ts.
import { translations } from '../lib/i18n';

/** Flatten a nested object into dot-path keys. */
function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    return v !== null && typeof v === 'object' && !Array.isArray(v)
      ? flatKeys(v as Record<string, unknown>, path)
      : [path];
  });
}

describe('i18n completeness', () => {
  const enKeys = new Set(flatKeys(translations.en as unknown as Record<string, unknown>));

  for (const locale of SUPPORTED_LOCALES) {
    if (locale === 'en') continue;

    it(`${locale}: has all keys present in en`, () => {
      const localeKeys = new Set(
        flatKeys(translations[locale] as unknown as Record<string, unknown>),
      );
      const missing = [...enKeys].filter((k) => !localeKeys.has(k));
      expect(missing, `Missing keys in ${locale}:\n${missing.join('\n')}`).toHaveLength(0);
    });

    it(`${locale}: has no keys absent from en`, () => {
      const localeKeys = new Set(
        flatKeys(translations[locale] as unknown as Record<string, unknown>),
      );
      const extra = [...localeKeys].filter((k) => !enKeys.has(k));
      expect(extra, `Extra keys in ${locale} not in en:\n${extra.join('\n')}`).toHaveLength(0);
    });
  }
});
