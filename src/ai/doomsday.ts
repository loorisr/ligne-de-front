import { ICBM_FLIGHT, sec, type BuildingKind } from '../sim/data';
import { power } from '../sim/diplomacy';
import { distToRect, type Building, type Unit } from '../sim/entities';
import { ICBM_RADIUS, victims, wayOut } from '../sim/icbm';
import type { Command, EntityId, PlayerId } from '../sim/types';
import type { World } from '../sim/world';

export interface Known {
  x: number;
  y: number;
  owner: PlayerId;
  kind: BuildingKind;
}

/** Intérêt d'un bâtiment sous un missile intercontinental. */
const VALUE: Partial<Record<BuildingKind, number>> = {
  hq: 10,
  barracks: 9,
  arsenal: 11,
  icbm: 16,
  powerplant: 8,
  airfield: 9,
  fob: 5,
  heliport: 8,
  dronepad: 8,
  datacenter: 10,
  refinery: 7,
  silo: 8,
  satellite: 6,
  derrick: 5,
  market: 4,
  jamtower: 4,
  abm: 6,
  sam: 4,
  radar: 3,
  hospital: 3,
  depot: 3,
  flaktower: 2,
  pillbox: 2,
};

/** Marge gardée autour de la zone, en cases. */
const MARGIN = 1.5;

/**
 * Le missile intercontinental vu par une IA : fuir les zones visées, riposter,
 * ne tirer la première que si personne ne peut lui répondre, ou si tout est perdu.
 */
export class Doomsday {
  /** Depuis quand notre missile est prêt, 0 sinon. */
  private armedAt = 0;

  constructor(
    private me: PlayerId,
    /** Tics d'hésitation avant une première frappe sans risque, null : jamais. */
    private patience: number | null,
    /** Quitte les zones visées avant l'impact, et pas seulement les retombées. */
    private alert: boolean,
  ) {}

  /** Une zone dangereuse, ou qui va l'être, couvre-t-elle ce point ? */
  hot(w: World, x: number, y: number): boolean {
    const r2 = (ICBM_RADIUS + MARGIN) ** 2;
    return w.strikes.some((s) => (s.x - x) ** 2 + (s.y - y) ** 2 < r2) || w.fallout.some((f) => (f.x - x) ** 2 + (f.y - y) ** 2 < r2);
  }

  /** Fait sortir ceux qui sont dans une zone dangereuse. Renvoie ceux qui ne doivent rien recevoir d'autre. */
  evacuate(w: World, mine: Unit[], out: Command[]): Set<EntityId> {
    const busy = new Set<EntityId>();
    if (w.strikes.length === 0 && w.fallout.length === 0) return busy;
    const reach = ICBM_RADIUS + MARGIN;
    for (const u of mine) {
      if (u.def.flight || u.inside || u.def.radio) continue;
      let zone: { x: number; y: number } | null = null;
      for (const f of w.fallout) if ((f.x - u.x) ** 2 + (f.y - u.y) ** 2 < reach * reach) zone = f;
      if (!zone && this.alert) {
        for (const s of w.strikes) {
          const d = Math.sqrt((s.x - u.x) ** 2 + (s.y - u.y) ** 2);
          // Travailler jusqu'au dernier moment raisonnable.
          if (d < reach && s.land - w.tick < ((reach - d) / u.def.speed) * 1.7 + sec(7)) zone = s;
        }
      }
      if (!zone) continue;
      busy.add(u.id);
      const o = u.orders[0];
      // Déjà en train d'en sortir.
      if (o?.k === 'move' && !this.hot(w, o.x, o.y)) continue;
      const spot = wayOut(w.map, zone, u.x, u.y, reach + 1.5, (x, y) => this.hot(w, x, y));
      if (spot) out.push({ t: 'move', units: [u.id], x: spot.x, y: spot.y });
    }
    return busy;
  }

  /** Silos des camps qui nous sont hostiles. */
  threats(w: World): Building[] {
    return w.solid.filter((b) => b.kind === 'icbm' && b.hp > 0 && w.isEnemy(this.me, b.owner));
  }

  /** Ce camp a-t-il tiré sur nous ou sur un allié plus souvent que nous sur lui ? */
  private owed(w: World, foe: PlayerId): boolean {
    const d = w.diplomacy;
    const taken = w.players.reduce((n, p) => n + (p.id !== foe && w.isAlly(this.me, p.id) ? d.strikes[foe][p.id] : 0), 0);
    return taken > d.strikes[this.me][foe];
  }

  fire(w: World, bases: Building[], known: Map<EntityId, Known>, attacked: boolean, loner: boolean, out: Command[]): void {
    const b = bases.find((x) => x.kind === 'icbm' && x.done);
    if (!b || b.charge > 0 || !b.powered || b.sabotage > 0) {
      this.armedAt = 0;
      return;
    }
    if (this.armedAt === 0) this.armedAt = w.tick;
    const foes = w.players.filter((p) => !p.defeated && w.isEnemy(this.me, p.id)).map((p) => p.id);
    const owed = foes.filter((f) => this.owed(w, f));
    let at: { x: number; y: number; score: number } | null = null;
    if (owed.length > 0) at = this.target(w, known, (o) => owed.includes(o), false);
    else if (this.patience !== null) {
      const pow = power(w);
      const strongest = foes.reduce((m, f) => Math.max(m, pow[f]), 0);
      const hq = bases.find((x) => x.kind === 'hq');
      const lost = attacked && pow[this.me] < strongest * 0.45 && (!hq || hq.hp < hq.def.hp * 0.6);
      // Un silo adverse bientôt prêt suffit à retenir le doigt : c'est la dissuasion.
      const held = this.threats(w).some((s) => s.done && s.charge < ICBM_FLIGHT);
      // Des accords à perdre, aussi.
      const bound = !loner && w.config.diplomacy === true && w.players.some((p) => p.id !== this.me && !p.defeated && !w.isEnemy(this.me, p.id));
      if (lost || (!held && !bound && w.tick - this.armedAt >= this.patience)) at = this.target(w, known, (o) => foes.includes(o), true);
      if (at && at.score < (lost ? 10 : 24)) at = null;
    }
    if (at) out.push({ t: 'power', building: b.id, x: at.x, y: at.y });
  }

  /** Zone la plus rentable parmi les bâtiments connus de ces camps. */
  private target(w: World, known: Map<EntityId, Known>, of: (o: PlayerId) => boolean, clean: boolean): { x: number; y: number; score: number } | null {
    const all = [...known.values()].filter((k) => of(k.owner));
    const shields = all.filter((k) => k.kind === 'abm');
    const vis = w.players[this.me].vis;
    const reach = ICBM_RADIUS * 0.9;
    let best: { x: number; y: number; score: number } | null = null;
    for (const c of all) {
      if (vis[w.map.idx(Math.floor(c.x), Math.floor(c.y))] === 0) continue;
      let s = 0;
      for (const k of all) {
        const d2 = (k.x - c.x) ** 2 + (k.y - c.y) ** 2;
        if (d2 < reach * reach) s += (VALUE[k.kind] ?? 0) * (1 - 0.5 * (d2 / (reach * reach)));
      }
      // Ne pas gâcher le missile sur une batterie antimissile, ni raser les siens.
      if (shields.some((k) => (k.x - c.x) ** 2 + (k.y - c.y) ** 2 < 13 * 13)) s *= 0.12;
      if (w.solid.some((b) => b.owner === this.me && distToRect(c.x, c.y, b.tx, b.ty, b.def.w, b.def.h) < ICBM_RADIUS + 1)) continue;
      if (clean && victims(w, this.me, c.x, c.y).some((v) => !w.isEnemy(this.me, v))) continue;
      if (!best || s > best.score) best = { x: c.x, y: c.y, score: s };
    }
    return best;
  }
}
