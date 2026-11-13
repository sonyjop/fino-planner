// Passphrase rules for set-up — architecture.md §10 ("Before any data leaves the device").
// The hint guides; only the minimum length is enforced.

export const MIN_PASSPHRASE_LENGTH = 12;

/** Characters as a person counts them: an emoji is one. */
export function passphraseLength(text: string): number {
  return [...text].length;
}

const CHARACTER_KINDS = [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{Ll}\p{Lu}\p{Nd}]/u];

/** The hint under the set-up field; `null` while nothing is typed. */
export function passphraseHint(text: string): string | null {
  const length = passphraseLength(text);
  if (length === 0) return null;
  if (length < MIN_PASSPHRASE_LENGTH) return `At least ${MIN_PASSPHRASE_LENGTH} characters (${length} so far)`;
  if (new Set(text).size < 5) return 'Weak — avoid repeated characters.';
  const kinds = CHARACTER_KINDS.filter((kind) => kind.test(text)).length;
  if (length >= 16 || kinds >= 3) return 'Strong';
  return 'Fair — a longer phrase is stronger.';
}
