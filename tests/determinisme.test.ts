import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TPS } from '../src/sim/data';
import type { PlayerCommand } from '../src/sim/types';
import { as, newWorld } from './helpers';

describe('déterminisme', () => {
  it('deux parties identiques restent identiques tic par tic', () => {
    const a = newWorld(42, ['normal', 'hard']);
    const b = newWorld(42, ['normal', 'hard']);
    for (let i = 0; i < 6 * 60 * TPS; i++) {
      a.step();
      b.step();
      if (i % 200 === 0) expect(a.hash()).toBe(b.hash());
    }
    expect(a.hash()).toBe(b.hash());
    expect(a.units.length).toBeGreaterThan(20);
  });

  it("reste identique à travers un changement d'âge et des combats aériens", () => {
    const a = newWorld(42, ['normal', 'hard'], [1, 2]);
    const b = newWorld(42, ['normal', 'hard'], [1, 2]);
    const seen = new Set<string>();
    for (let i = 0; i < 11 * 60 * TPS && !a.over; i++) {
      a.step();
      b.step();
      if (i % 200 !== 0) continue;
      expect(a.hash()).toBe(b.hash());
      for (const u of a.units) seen.add(u.kind);
    }
    // L'IA a bien changé d'âge et fait décoller des avions.
    expect(a.players.some((p) => p.age === 2)).toBe(true);
    expect(seen.has('soldier') && seen.has('fighter')).toBe(true);
  });

  it('rejouer les ordres sérialisés redonne la même partie', () => {
    const a = newWorld(5, [null, 'normal']);
    const log: string[] = [];
    for (let i = 0; i < 2400; i++) {
      const cmds: PlayerCommand[] = [];
      if (i % 97 === 3) {
        const ids = a.units.filter((u) => u.owner === 0).map((u) => u.id);
        cmds.push(as(0, { t: 'move', units: ids, x: 20 + (i % 50), y: 30 + (i % 31), attack: i % 2 === 0 }));
      }
      log.push(JSON.stringify(cmds));
      a.step(cmds);
    }
    const b = newWorld(5, [null, 'normal']);
    for (const line of log) b.step(JSON.parse(line));
    expect(b.hash()).toBe(a.hash());
  });

  it('une graine différente donne une partie différente', () => {
    const a = newWorld(1, ['easy', 'easy']);
    const b = newWorld(2, ['easy', 'easy']);
    for (let i = 0; i < 400; i++) {
      a.step();
      b.step();
    }
    expect(a.hash()).not.toBe(b.hash());
  });

  it("le moteur et l'IA n'utilisent rien qui varie d'une machine à l'autre", () => {
    // Math.sin et compagnie peuvent différer d'un navigateur à l'autre.
    const banned =
      /Math\.(random|sin|cos|tan|asin|acos|atan2?|pow|exp|log\w*|hypot|cbrt|sinh|cosh|tanh)\b|\bDate\b|performance\.|setTimeout|toLocale|\bwindow\b|\bdocument\b/;
    for (const dir of ['src/sim', 'src/ai']) {
      for (const f of readdirSync(dir)) {
        readFileSync(join(dir, f), 'utf8')
          .split('\n')
          .forEach((line, i) => {
            const code = line.replace(/\/\/.*$|^\s*\*.*$|\/\*.*$/g, '');
            expect(banned.test(code), `${dir}/${f}:${i + 1} ${line.trim()}`).toBe(false);
          });
      }
    }
  });
});
