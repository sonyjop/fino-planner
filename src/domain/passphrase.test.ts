import { describe, expect, it } from 'vitest';
import { MIN_PASSPHRASE_LENGTH, passphraseHint, passphraseLength } from './passphrase';

describe('passphrase hint', () => {
  it('says nothing before anything is typed', () => {
    expect(passphraseHint('')).toBeNull();
  });

  it('counts the characters until there are 12', () => {
    expect(MIN_PASSPHRASE_LENGTH).toBe(12);
    expect(passphraseHint('short')).toBe('At least 12 characters (5 so far)');
    expect(passphraseHint('short horse')).toBe('At least 12 characters (11 so far)');
  });

  it('counts an emoji as one character', () => {
    expect(passphraseLength('🙂🙂🙂')).toBe(3);
    expect(passphraseHint('🙂🙂🙂')).toBe('At least 12 characters (3 so far)');
  });

  it('calls a passphrase of fewer than 5 different characters weak, however long', () => {
    expect(passphraseHint('aaaaaaaaaaaaab')).toBe('Weak — avoid repeated characters.');
    expect(passphraseHint('12121212121212121212')).toBe('Weak — avoid repeated characters.');
  });

  it('calls 12 to 15 characters of one or two kinds fair', () => {
    expect(passphraseHint('correct horse')).toBe('Fair — a longer phrase is stronger.');
    expect(passphraseHint('abcdefghijkl')).toBe('Fair — a longer phrase is stronger.');
  });

  it('calls 16 characters or more strong', () => {
    expect(passphraseHint('correct horse battery')).toBe('Strong');
    expect(passphraseHint('abcdefghijklmnop')).toBe('Strong');
  });

  it('calls three kinds of character (lower, upper, digit, other) strong from 12', () => {
    expect(passphraseHint('Correct horse 1')).toBe('Strong');
    expect(passphraseHint('Abcdefghijk1')).toBe('Strong');
    expect(passphraseHint('abcdefghij 1')).toBe('Strong');
  });
});
