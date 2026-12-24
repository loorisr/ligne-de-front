/** Sans I, L, O, 0 ni 1, faciles à confondre. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const freshCode = (): string => [...crypto.getRandomValues(new Uint8Array(6))].map((v) => LETTERS[v % LETTERS.length]).join('');

/** Code valable, ou null. */
export function cleanCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 6 && [...c].every((l) => LETTERS.includes(l)) ? c : null;
}
