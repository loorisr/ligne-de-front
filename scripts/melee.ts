/**
 * Parties IA à plusieurs camps, sans affichage.
 * Usage : npm run melee -- [parties] [camps] [libre|equipes|guerre] [niveau] [minutes max]
 * AGES=1-5 (de 1914 à aujourd'hui), 2-2 (1936-1945) ou 5-5 (aujourd'hui) ; SEED : première carte ; V=1 : journal diplomatique.
 */
import { TPS, type AgeId } from '../src/sim/data';
import { MAP_SIZES } from '../src/sim/map';
import { power } from '../src/sim/diplomacy';
import type { Difficulty } from '../src/sim/types';
import { World } from '../src/sim/world';
import { temperOf } from '../src/ai/diplomat';

const [games = '4', c = '4', mode = 'libre', level = 'normal', maxMin = '45'] = process.argv.slice(2);
const camps = Number(c);
const first = Number(process.env.SEED ?? 100);
const wins = new Array<number>(camps).fill(0);
const total: Record<string, number> = {};
let draws = 0;
const ages = process.env.AGES?.split('-').map(Number) as [AgeId, AgeId] | undefined;
for (let g = 0; g < Number(games); g++) {
  const seed = first + g;
  const w = new World({
    seed,
    size: MAP_SIZES[camps],
    ages,
    diplomacy: mode === 'libre',
    players: Array.from({ length: camps }, (_, i) => ({
      name: 'ABCD'[i],
      color: i,
      ai: level as Difficulty,
      team: mode === 'equipes' ? Math.floor(i / 2) : undefined,
    })),
  });
  const t0 = performance.now();
  let worst = 0;
  let units = 0;
  const count: Record<string, number> = {};
  const log: string[] = [];
  const n = (i: number): string => 'ABCD'[i];
  while (!w.over && w.tick < Number(maxMin) * 60 * TPS) {
    const s = performance.now();
    w.step();
    worst = Math.max(worst, performance.now() - s);
    units = Math.max(units, w.units.length);
    for (const e of w.events) {
      let text = '';
      if (e.t === 'relation') text = `${n(e.a)}-${n(e.b)} ${{ ally: 'alliance', neutral: 'trêve', enemy: 'guerre' }[e.now]}`;
      else if (e.t === 'breach') text = `${n(e.from)} rompt avec ${n(e.to)}`;
      else if (e.t === 'offer') text = `${n(e.from)}→${n(e.to)} propose ${e.kind}`;
      else if (e.t === 'refused') text = `${n(e.from)} refuse à ${n(e.to)}`;
      else if (e.t === 'defeat') text = `${n(e.player)} éliminé`;
      else if (e.t === 'gift') text = `${n(e.from)}→${n(e.to)} don ${e.steel}`;
      else if (e.t === 'signal') text = `${n(e.from)} appelle (${e.kind})`;
      if (!text) continue;
      const key = e.t === 'relation' ? e.now : e.t;
      count[key] = (count[key] ?? 0) + 1;
      if (e.t !== 'offer' && e.t !== 'refused') log.push(`${(w.tick / TPS / 60).toFixed(1)} ${text}`);
    }
  }
  if (w.over) for (const i of w.winners) wins[i]++;
  else draws++;
  for (const [k, v] of Object.entries(count)) total[k] = (total[k] ?? 0) + v;
  console.log(
    `carte ${seed} (${w.players.map((p) => `${n(p.id)} ${temperOf(seed, p.id)}`).join(', ')}) : ${w.over ? w.winners.map(n).join('+') : 'inachevée'} ` +
      `en ${(w.tick / TPS / 60).toFixed(1)} min, ${units} unités max, ${((performance.now() - t0) / w.tick).toFixed(2)} ms/tic (pire ${worst.toFixed(0)}) ` +
      `puissance ${power(w).join('/')} ${JSON.stringify(count).replaceAll('"', '')}`,
  );
  if (process.env.V) console.log(`   ${log.join(' | ')}`);
}
console.log(`victoires ${wins.map((v, i) => `${'ABCD'[i]} ${v}`).join(', ')}, inachevées ${draws}, ${JSON.stringify(total).replaceAll('"', '')}`);
