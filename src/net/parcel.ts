import type { LinkData } from './link';

/** Envoi d'un gros paquet en morceaux, pour ne pas retarder les ordres qui passent par la même liaison. */

interface Piece {
  t: 'load';
  /** Destinataire. Les autres n'en font rien. */
  to: string;
  id: string;
  i: number;
  of: number;
  d: string;
}

const SIZE = 12_000;
/** Bien plus que la plus grosse partie. */
const MAX_PIECES = 400;

export class Parcels {
  private queue: Piece[] = [];
  private coming = new Map<string, string[]>();
  private count = 0;

  constructor(private post: (d: LinkData) => void) {}

  send(to: string, data: unknown): void {
    const text = JSON.stringify(data);
    const of = Math.ceil(text.length / SIZE);
    const id = String(++this.count);
    for (let i = 0; i < of; i++) this.queue.push({ t: 'load', to, id, i, of, d: text.slice(i * SIZE, (i + 1) * SIZE) });
  }

  /** À appeler dix fois par seconde. */
  update(): void {
    for (const p of this.queue.splice(0, 2)) this.post(p as unknown as LinkData);
  }

  /** Paquet entier une fois le dernier morceau arrivé, sinon null. Les morceaux arrivent dans l'ordre. */
  receive(from: string, data: LinkData): unknown {
    const p = data as unknown as Piece;
    if (typeof p.d !== 'string' || !(p.of <= MAX_PIECES)) return null;
    const key = `${from}/${p.to}/${p.id}`;
    const list = p.i === 0 ? [] : this.coming.get(key);
    if (!list || list.length !== p.i) return null;
    list.push(p.d);
    if (list.length < p.of) {
      this.coming.set(key, list);
      return null;
    }
    this.coming.delete(key);
    try {
      return JSON.parse(list.join('')) as unknown;
    } catch {
      return null;
    }
  }
}
