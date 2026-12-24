/** Mesure d'une liaison, à partir des allers-retours en millisecondes. */
export interface Delays {
  count: number;
  median: number;
  /** 95 allers-retours sur 100 sont plus courts. */
  high: number;
  worst: number;
  /** Allers-retours de plus d'une seconde : la partie s'arrêterait un instant. */
  stalls: number;
}

export const STALL = 1000;

export function measure(trips: number[]): Delays | null {
  if (trips.length === 0) return null;
  const list = [...trips].sort((a, b) => a - b);
  const at = (q: number): number => list[Math.min(list.length - 1, Math.floor(q * list.length))];
  return { count: list.length, median: at(0.5), high: at(0.95), worst: list[list.length - 1], stalls: list.filter((t) => t > STALL).length };
}

export type Grade = 'good' | 'fair' | 'bad';

/** Un ordre attend un aller simple avant de partir chez tous : le délai compte plus que le débit. */
export function grade(d: Delays): Grade {
  if (d.high > 700 || d.stalls > d.count * 0.03) return 'bad';
  return d.high > 300 || d.stalls > 0 ? 'fair' : 'good';
}
