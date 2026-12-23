import { describe, expect, it } from 'vitest';
import { matchesSearch } from './transactionSearch';

describe('matchesSearch', () => {
  const text = 'house rent monthly housing house rent hdfc';
  it('keeps everything for an empty search', () => {
    expect(matchesSearch(text, '')).toBe(true);
    expect(matchesSearch(text, '   ')).toBe(true);
  });
  it('ignores case and matches part of a word', () => {
    expect(matchesSearch(text, 'RENT')).toBe(true);
    expect(matchesSearch(text, 'hous')).toBe(true);
  });
  it('needs every word', () => {
    expect(matchesSearch(text, 'rent hdfc')).toBe(true);
    expect(matchesSearch(text, 'rent icici')).toBe(false);
  });
});
