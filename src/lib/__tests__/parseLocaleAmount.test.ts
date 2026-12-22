import { describe, it, expect } from 'vitest';
import { parseLocaleAmount } from '../i18n';
import { toStroops } from '../stroops';

describe('parseLocaleAmount (#1194)', () => {
  it.each(['es', 'fr', 'pt'] as const)('accepts a comma decimal in %s-style input', (locale) => {
    expect(parseLocaleAmount('12,5')).toBe('12.5');
    expect(locale).toBeTruthy();
  });

  it('accepts a dot decimal unchanged', () => {
    expect(parseLocaleAmount('12.5')).toBe('12.5');
  });

  it('both forms produce the same stroop amount', () => {
    expect(toStroops(parseLocaleAmount('12,5')!)).toBe(toStroops(parseLocaleAmount('12.5')!));
  });

  it('passes an empty string through', () => {
    expect(parseLocaleAmount('')).toBe('');
  });

  it('trims surrounding whitespace', () => {
    expect(parseLocaleAmount('  12,5  ')).toBe('12.5');
  });

  it('rejects an amount with both separators (ambiguous thousands + decimal)', () => {
    expect(parseLocaleAmount('1,234.56')).toBeNull();
    expect(parseLocaleAmount('1.234,56')).toBeNull();
  });

  it('rejects repeated comma separators (ambiguous thousands grouping)', () => {
    expect(parseLocaleAmount('1,234,567')).toBeNull();
  });

  it('rejects repeated dot separators', () => {
    expect(parseLocaleAmount('1.234.567')).toBeNull();
  });

  it('leaves a plain integer unchanged', () => {
    expect(parseLocaleAmount('42')).toBe('42');
  });
});
