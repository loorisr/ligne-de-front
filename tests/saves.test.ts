import { beforeEach, describe, expect, it } from 'vitest';
import { clearAuto, importSave, listSaves, parseSave, rawSave, removeSave, seatIn, writeAuto, writeSave, FullError, type SaveFile } from '../src/client/saves';
import { Runner, type HostSave } from '../src/host/runner';
import { loadWorld } from '../src/sim/save';
import type { GameConfig } from '../src/sim/types';

const config: GameConfig = {
  seed: 5,
  size: 96,
  ages: [3, 4],
  players: [
    { name: 'Toi', color: 0, ai: null },
    { name: 'IA', color: 1, ai: 'normal' },
  ],
};

/** Moteur tel que la page l'utilise, avec sa dernière sauvegarde. */
function engine(from?: HostSave): { runner: Runner; save: () => HostSave } {
  let last: HostSave | null = null;
  const runner = new Runner(config, 0, (m) => {
    if (m.type === 'save') last = m.save;
  }, from);
  return {
    runner,
    save: () => {
      runner.receive({ type: 'save', id: 1 });
      return JSON.parse(JSON.stringify(last)) as HostSave;
    },
  };
}

const file = (game: string, host: HostSave): SaveFile => ({
  app: 'ligne-de-front',
  v: 1,
  game,
  kind: 'play',
  client: { target: { x: 1, y: 2 }, zoom: 30, speed: 1, squads: [], seen: [], steps: [], talked: false },
  host,
});

/** Stockage du navigateur, avec une limite de taille. */
class FakeStorage {
  data = new Map<string, string>();
  limit = Infinity;
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    let n = v.length;
    for (const [q, x] of this.data) if (q !== k) n += x.length;
    if (n > this.limit) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

let store: FakeStorage;
beforeEach(() => {
  store = new FakeStorage();
  (globalThis as unknown as { localStorage: FakeStorage }).localStorage = store;
});

describe('sauvegardes côté page', () => {
  it("garde les ordres donnés mais pas encore exécutés, et la suite est identique", () => {
    const a = engine();
    a.runner.receive({ type: 'skip', ticks: 300 });
    const first = loadWorld(a.save().world);
    const units = first.units.filter((u) => u.owner === 0 && u.kind !== 'worker').map((u) => u.id);
    a.runner.receive({ type: 'cmd', cmd: { t: 'move', units, x: 48, y: 48 } });
    const middle = a.save();
    expect(middle.pending).toHaveLength(1);
    const b = engine(middle);
    a.runner.receive({ type: 'skip', ticks: 400 });
    b.runner.receive({ type: 'skip', ticks: 400 });
    const [wa, wb] = [loadWorld(a.save().world), loadWorld(b.save().world)];
    expect(wb.hash()).toBe(wa.hash());
    const moved = wa.units.find((u) => u.id === units[0])!;
    const start = first.units.find((u) => u.id === units[0])!;
    expect(Math.hypot(moved.x - start.x, moved.y - start.y)).toBeGreaterThan(3);
  });

  it('liste, relit, importe et efface', () => {
    const e = engine();
    e.runner.receive({ type: 'skip', ticks: 40 });
    writeSave(file('g1', e.save()));
    writeSave(file('g1', e.save()), true);
    writeSave(file('g1', e.save()), true);
    // La sauvegarde rapide remplace la précédente.
    expect(listSaves()).toHaveLength(2);
    const [m] = listSaves();
    expect(m).toMatchObject({ tick: 40, age: 3, ages: [3, 4], camps: 2, level: 'normal', auto: false });
    const text = rawSave(m.id)!;
    expect(parseSave(text).host.world.tick).toBe(40);
    importSave(text);
    expect(listSaves()).toHaveLength(3);
    listSaves().forEach((x) => removeSave(x.id));
    expect(listSaves()).toHaveLength(0);
    expect(store.data.size).toBe(1);
  });

  it("n'écrase pas la sauvegarde automatique d'une autre partie, et l'efface à la fin", () => {
    const h = engine().save();
    writeAuto(file('ancienne', h));
    writeAuto(file('ancienne', h));
    expect(listSaves()).toHaveLength(1);
    writeAuto(file('nouvelle', h));
    expect(listSaves().map((m) => m.game).sort()).toEqual(['ancienne', 'nouvelle']);
    expect(parseSave(rawSave(listSaves().find((m) => m.game === 'ancienne')!.id)).game).toBe('ancienne');
    clearAuto('nouvelle');
    expect(listSaves().map((m) => m.game)).toEqual(['ancienne']);
  });

  it('refuse un fichier étranger ou abîmé, et signale un stockage plein sans rien perdre', () => {
    const h = engine().save();
    expect(() => parseSave('{"app":"autre"}')).toThrow();
    expect(() => parseSave('pas du JSON')).toThrow();
    const broken = file('g', JSON.parse(JSON.stringify(h)) as HostSave);
    broken.host.world.units[0][2] = 'licorne' as never;
    expect(() => parseSave(JSON.stringify(broken))).toThrow();
    writeSave(file('g', h));
    store.limit = [...store.data.values()].reduce((n, v) => n + v.length, 0) + 500;
    expect(() => writeSave(file('g', h))).toThrow(FullError);
    expect(listSaves()).toHaveLength(1);
    expect(parseSave(rawSave(listSaves()[0].id)).game).toBe('g');
  });

  it('retient qui tenait quel camp dans une partie à plusieurs', () => {
    const { runner, save } = engine();
    for (let t = 0; t < 2000; t += 50) runner.advance(t);
    const solo = file('seul', save());
    const f: SaveFile = { ...file('amis', save()), net: { player: 1, was: ['Ana', 'Bob'], level: 'hard' } };
    writeAuto(solo);
    writeAuto(f);
    // La partie jouée seul est gardée à côté.
    expect(listSaves().map((m) => m.game).sort()).toEqual(['amis', 'seul']);
    expect(listSaves().find((m) => m.game === 'amis')).toMatchObject({ auto: true, net: { player: 1, was: ['Ana', 'Bob'] } });
    expect([seatIn('amis'), seatIn('seul'), seatIn('ailleurs')]).toEqual([1, null, null]);
    // Sauvegarder pour tous remplace la copie précédente de la même partie.
    writeSave(f, true);
    writeSave(f, true);
    expect(listSaves().filter((m) => m.game === 'amis')).toHaveLength(2);
    expect(parseSave(JSON.stringify(f)).net).toEqual(f.net);
    for (const net of [{ player: 5, was: ['Ana', 'Bob'], level: 'hard' }, { player: 0, was: ['Ana'], level: 'hard' }, { player: 0, level: 'hard' }]) {
      expect(() => parseSave(JSON.stringify({ ...f, net }))).toThrow();
    }
  });
});
