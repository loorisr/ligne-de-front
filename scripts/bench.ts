/** Coût du moteur de règles avec beaucoup d'unités. Usage : npm run bench -- [unités] [secondes simulées] [âge] */
import { TPS, type AgeId } from '../src/sim/data';
import { World } from '../src/sim/world';

const [n = '1000', s = '60', age = '1'] = process.argv.slice(2);
const w = new World({
  seed: 1,
  size: 96,
  ages: [Number(age) as AgeId, Number(age) as AgeId],
  stress: Number(n),
  players: [
    { name: 'A', color: 0, ai: null },
    { name: 'B', color: 1, ai: null },
  ],
});
const times: number[] = [];
for (let i = 0; i < Number(s) * TPS; i++) {
  const t = performance.now();
  w.step();
  times.push(performance.now() - t);
}
const kills = w.players.reduce((a, p) => a + p.stats.losses, 0);
times.splice(0, 20); // démarrage à froid
times.sort((a, b) => a - b);
const at = (q: number): string => times[Math.min(times.length - 1, Math.floor(times.length * q))].toFixed(2);
console.log(
  `${w.units.length} unités, ${s} s simulées, ${kills} pertes, ${w.fields.computed} champs calculés\n` +
    `par tic (budget ${1000 / TPS} ms) : médiane ${at(0.5)} ms, p95 ${at(0.95)} ms, p99 ${at(0.99)} ms, max ${at(1)} ms`,
);
