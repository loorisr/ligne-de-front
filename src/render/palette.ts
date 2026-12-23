import { Color } from 'three';

/** Couleurs des camps, dans l'ordre proposé au menu. */
export const TEAM_COLORS = [
  { name: 'Bleu horizon', css: '#4f86c6' },
  { name: 'Garance', css: '#c2382f' },
  { name: 'Vert olive', css: '#5f9440' },
  { name: 'Ocre', css: '#d29a2e' },
];

const cache = new Map<string, Color>();

/** Couleur CSS convertie en linéaire, mise en cache. */
export function col(css: string): Color {
  let c = cache.get(css);
  if (!c) {
    c = new Color(css);
    cache.set(css, c);
  }
  return c;
}
