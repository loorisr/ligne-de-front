/**
 * Matchs IA contre IA, sans affichage. Usage : npm run tournoi -- [parties] [niveauA] [niveauB] [minutes max]
 * AGES=1-5 (de 1914 à aujourd'hui), 2-2 (1936-1945) ou 5-5 (aujourd'hui) ; SEED : première carte ; V=1 : détail minute par minute. */
import { TPS, type AgeId } from '../src/sim/data';
import type { Difficulty } from '../src/sim/types';
import { World } from '../src/sim/world';

const [games = '6', a = 'normal', b = 'normal', maxMin = '40'] = process.argv.slice(2);
const wins = [0, 0, 0];
const ages = process.env.AGES?.split('-').map(Number) as [AgeId, AgeId] | undefined;
const first = Number(process.env.SEED ?? 100);
for (let g = 0; g < Number(games); g++) {
  const w = new World({
    seed: first + g,
    size: 96,
    ages,
    players: [
      { name: 'A', color: 0, ai: a as Difficulty },
      { name: 'B', color: 1, ai: b as Difficulty },
    ],
  });
  const t0 = performance.now();
  let maxUnits = 0;
  let worst = 0;
  while (!w.over && w.tick < Number(maxMin) * 60 * TPS) {
    const s = performance.now();
    w.step();
    worst = Math.max(worst, performance.now() - s);
    maxUnits = Math.max(maxUnits, w.units.length);
    if (process.env.V && w.tick % (60 * TPS) === 0) {
      const line = w.players.map((p) => {
        const c: Record<string, number> = {};
        for (const u of w.units) if (u.owner === p.id) c[u.kind] = (c[u.kind] ?? 0) + 1;
        const bl: Record<string, number> = {};
        for (const u of w.solid) if (u.owner === p.id) bl[u.kind] = (bl[u.kind] ?? 0) + 1;
        return `[âge ${p.age} ${p.steel}a ${p.oil}p ${p.men}h ${JSON.stringify(c)} ${JSON.stringify(bl)}]`;
      });
      console.log(`  ${w.tick / TPS / 60}min ${line.join(' ')}`.replaceAll('"', ''));
    }
  }
  const who = w.over ? w.winners[0] : 2;
  wins[who]++;
  const ms = (performance.now() - t0) / w.tick;
  const st = w.players.map((p) => `${p.stats.trained} formés/${p.stats.losses} perdus/${p.stats.steel} acier`).join(' | ');
  console.log(
    `graine ${first + g}: ${who === 2 ? 'nul' : 'AB'[who]} en ${(w.tick / TPS / 60).toFixed(1)} min, ${maxUnits} unités max, ` +
      `${ms.toFixed(2)} ms/tic (pire ${worst.toFixed(0)}) ${st}`,
  );
}
console.log(`${a} (A) ${wins[0]} - ${wins[1]} ${b} (B), nuls ${wins[2]}`);
