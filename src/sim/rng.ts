/**
 * Générateur pseudo-aléatoire entier (mulberry32).
 * Le moteur n'utilise jamais Math.random : deux machines avec la même graine
 * doivent produire exactement la même partie.
 */
export class Rng {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Entier non signé sur 32 bits. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Réel dans [0, 1[. */
  float(): number {
    return this.next() / 4294967296;
  }

  /** Entier dans [0, n[. */
  int(n: number): number {
    return Math.floor(this.float() * n);
  }

  /** Réel dans [min, max[. */
  range(min: number, max: number): number {
    return min + this.float() * (max - min);
  }
}
