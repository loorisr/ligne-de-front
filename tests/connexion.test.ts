import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grade, measure } from '../src/net/delays';
import { digest, probe, PROBE_EVERY, PROBE_TICKS, split } from '../src/net/probe';

describe('test de connexion', () => {
  it('résume les allers-retours', () => {
    expect(measure([])).toBeNull();
    const trips = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(measure(trips)).toEqual({ count: 100, median: 51, high: 96, worst: 100, stalls: 0 });
    expect(measure([40, 1500, 50])).toMatchObject({ worst: 1500, stalls: 1 });
  });

  it('juge la liaison sur ses pires moments, pas sur sa moyenne', () => {
    const with_ = (n: number, slow: number): number[] => [...Array<number>(150 - n).fill(50), ...Array<number>(n).fill(slow)];
    expect(grade(measure(with_(0, 0))!)).toBe('good');
    expect(grade(measure(with_(20, 400))!)).toBe('fair');
    expect(grade(measure(with_(1, 1200))!)).toBe('fair');
    expect(grade(measure(with_(20, 900))!)).toBe('bad');
    expect(grade(measure(with_(6, 1500))!)).toBe('bad');
  });

  it('rejoue la partie étalon à l’identique et situe le premier écart', () => {
    const a = [...probe()];
    const b = [...probe()];
    expect(a).toHaveLength(PROBE_TICKS / PROBE_EVERY);
    expect(new Set(a).size).toBe(a.length);
    expect(split(a, b)).toBe(-1);
    expect(digest(a)).toBe(digest(b));
    b[17]++;
    expect(split(a, b)).toBe(17);
    expect(split(a, a.slice(0, 5))).toBe(5);
    expect(digest(a)).not.toBe(digest(b));
  });

  it('garde Trystero dans un seul fichier, hors des règles du jeu', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    const using = files.filter((f) => /from 'trystero/.test(readFileSync(join('src', f), 'utf8')));
    expect(using.map((f) => f.replaceAll('\\', '/'))).toEqual(['net/link.ts']);
    for (const f of files.filter((x) => /^(sim|ai)[\\/]/.test(x))) expect(readFileSync(join('src', f), 'utf8')).not.toMatch(/from '\.\.\/net/);
  });
});
