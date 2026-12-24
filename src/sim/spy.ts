import { SABOTAGE_HURT, SABOTAGE_TICKS, SPY_COVER, SPY_PREP, TECH_IDS, TECHS, THEFT_MAX, THEFT_SHARE, sec } from './data';
import { approachRect } from './combat';
import { exposed } from './decoy';
import { distToRect, type Building, type Unit } from './entities';
import { resetPath } from './movement';
import { nextOrder } from './orders';
import { grant, levelOf } from './tech';
import type { Loot, MissionAct, PlayerId } from './types';
import type { World } from './world';

/**
 * Espions. Dehors, personne ne les voit sans s'approcher (voir visibility.ts).
 * Dans un bâtiment, ils sont hors d'atteinte et montrent ce qui s'y prépare ;
 * agir les met à découvert.
 */

/** Un espion peut-il entrer ici ? */
export function canInfiltrate(w: World, player: PlayerId, b: Building | null): b is Building {
  return b !== null && b.hp > 0 && b.done && !b.def.passable && b.owner !== player && !w.players[b.owner].defeated && !exposed(player, b);
}

export function doInfiltrate(w: World, u: Unit, id: number): void {
  const b = w.getBuilding(id);
  if (!canInfiltrate(w, u.owner, b)) {
    nextOrder(w, u);
    return;
  }
  if (distToRect(u.x, u.y, b.tx, b.ty, b.def.w, b.def.h) > 0.7) {
    approachRect(w, u, b.tx, b.ty, b.def.w, b.def.h);
    if (u.unreachable || u.stuck >= 8) nextOrder(w, u);
    return;
  }
  if (u.hasWp) resetPath(u);
  // Encore à découvert : personne ne lui ouvrirait la porte.
  if (u.cover > 0) return;
  u.inside = b.id;
  u.prep = w.players[u.owner].free ? 1 : SPY_PREP;
  nextOrder(w, u);
}

/** Espion à l'intérieur. Vrai tant qu'il y reste. */
export function updateInside(w: World, u: Unit): boolean {
  const b = w.getBuilding(u.inside);
  if (!b || b.hp <= 0) {
    // Le bâtiment tombe : il en sort à la vue de tous.
    leave(u);
    u.cover = sec(6);
    return false;
  }
  if (u.orders.length > 0) {
    leave(u);
    return false;
  }
  if (u.prep > 0 && --u.prep === 0) w.notice(u.owner, 'spyReady', b.cx, b.cy, b.kind);
  return true;
}

function leave(u: Unit): void {
  u.inside = 0;
  u.prep = 0;
  u.guardX = u.x;
  u.guardY = u.y;
}

/** Ce qu'un vol rapporterait maintenant à ce joueur dans ce bâtiment. Null s'il n'y a rien à prendre. */
export function lootOf(w: World, player: PlayerId, b: Building): Loot | null {
  const me = w.players[player];
  const them = w.players[b.owner];
  let tech: Loot['tech'] = null;
  let best = 0;
  for (const t of TECH_IDS) {
    // Un datacenter garde une copie de toutes les études.
    if (TECHS[t].at !== b.kind && b.kind !== 'datacenter') continue;
    const lead = levelOf(them, t) - levelOf(me, t);
    if (lead > best) {
      best = lead;
      tech = t;
    }
  }
  if (tech) return { steel: 0, oil: 0, tech };
  const share = (stock: number, max: number): number => Math.min(max, Math.floor(stock * THEFT_SHARE));
  const steel = b.kind === 'hq' || b.kind === 'depot' ? share(them.steel, THEFT_MAX.steel) : 0;
  const oil = b.kind === 'hq' || b.kind === 'refinery' || b.kind === 'derrick' ? share(them.oil, THEFT_MAX.oil) : 0;
  return steel + oil > 0 ? { steel, oil, tech: null } : null;
}

export function mission(w: World, u: Unit, act: MissionAct): void {
  const b = w.getBuilding(u.inside);
  if (!u.inside || !b || b.hp <= 0) return;
  if (act === 'leave') return leave(u);
  if (u.prep > 0) return w.notice(u.owner, 'notReady');
  // Agir contre un partenaire rompt l'accord. Dans une partie sans négociation, c'est interdit.
  if (!w.isEnemy(u.owner, b.owner) && !w.config.diplomacy) return w.notice(u.owner, 'accord');
  const loot = act === 'steal' ? lootOf(w, u.owner, b) : null;
  if (act === 'steal' && !loot) return;
  if (loot) rob(w, u.owner, b.owner, loot);
  else {
    b.sabotage = SABOTAGE_TICKS;
    const hurt = b.def.hp * SABOTAGE_HURT;
    b.hp = Math.max(1, b.hp - hurt);
    w.players[b.owner].hurt[u.owner] += hurt;
    w.emit({ t: 'boom', x: b.cx, y: b.cy, r: 1.2, heavy: true });
  }
  w.emit({ t: 'spy', act, by: u.owner, to: b.owner, kind: b.kind, x: b.cx, y: b.cy, loot: loot ?? { steel: 0, oil: 0, tech: null } });
  w.diplomacy.exec(u.owner, { t: 'diplo', to: b.owner, act: 'war' });
  leave(u);
  u.cover = SPY_COVER;
}

function rob(w: World, by: PlayerId, from: PlayerId, loot: Loot): void {
  const me = w.players[by];
  const them = w.players[from];
  if (loot.tech) {
    // Plus besoin de l'étudier : ce qui était payé est rendu.
    for (const b of w.solid) if (b.owner === by && b.study === loot.tech) w.dropStudy(b);
    grant(w, me, loot.tech);
    return;
  }
  if (!them.free) {
    them.steel -= loot.steel;
    them.oil -= loot.oil;
  }
  me.steel += loot.steel;
  me.oil += loot.oil;
}
