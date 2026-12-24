import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/stardos-stencil/latin-700.css';
import './connexion.css';
import { TPS } from '../sim/data';
import { grade, measure, STALL } from './delays';
import { Link, type LinkData, type Route } from './link';
import { digest, probe, PROBE_EVERY, PROBE_TICKS, split } from './probe';
import ProbeWorker from './probe.worker?worker&inline';

/** Empreintes de la partie étalon, calculées à la compilation. */
declare const __PROBE__: number[] | undefined;
const REF = typeof __PROBE__ === 'undefined' ? null : __PROBE__;
const VERSION = REF ? digest(REF) : 'essai';

/** Un aller-retour toutes les 200 ms, au rythme où le jeu enverra ses ordres. */
const PING_EVERY = 200;
const PING_COUNT = 150;
const STEPS = PROBE_TICKS / PROBE_EVERY;
/** Sans I, L, O, 0 ni 1, faciles à confondre. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

interface Peer {
  id: string;
  name: string;
  version: string;
  /** Attente avant d'être reliés, en ms. */
  found: number;
  /** Déroulé de la partie étalon chez lui. */
  hashes: number[] | null;
  route: Route | null;
  trips: number[];
  /** Allers-retours en attente : numéro, heure de départ. */
  flying: Map<number, number>;
  sent: number;
  away: boolean;
  gone: boolean;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const num = (v: number): string => Math.round(v).toLocaleString('fr-FR');

function deviceName(ua: string): string {
  const pick = (list: [RegExp, string][]): string => list.find(([re]) => re.test(ua))?.[1] ?? '';
  const version = (re: RegExp): string => re.exec(ua)?.[1] ?? '';
  const browser = pick([
    [/SamsungBrowser\//, `Samsung Internet ${version(/SamsungBrowser\/(\d+)/)}`],
    [/Firefox\/|FxiOS\//, `Firefox ${version(/(?:Firefox|FxiOS)\/(\d+)/)}`],
    [/Edg/, `Edge ${version(/Edg\w*\/(\d+)/)}`],
    [/OPR\//, `Opera ${version(/OPR\/(\d+)/)}`],
    [/Chrome\/|CriOS\//, `Chrome ${version(/(?:Chrome|CriOS)\/(\d+)/)}`],
    [/Safari\//, `Safari ${version(/Version\/(\d+)/)}`],
  ]);
  const system = pick([
    [/Android/, 'Android'],
    [/iPhone|iPad/, 'iOS'],
    [/Windows/, 'Windows'],
    [/CrOS/, 'ChromeOS'],
    [/Mac OS/, 'macOS'],
    [/Linux/, 'Linux'],
  ]);
  return [browser || 'Navigateur inconnu', system].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------- partie étalon

let mine: number[] | null = null;
let pace = 0;

function calculate(): void {
  const list: number[] = [];
  const t0 = performance.now();
  const got = (hash: number): void => {
    list.push(hash);
    $<HTMLProgressElement>('progress').value = list.length / STEPS;
    if (list.length < STEPS) return;
    pace = (PROBE_TICKS / TPS) * 1000 / (performance.now() - t0);
    mine = list;
    showDevice();
    link?.send(card());
  };
  const inPage = (): void => {
    list.length = 0;
    const run = probe();
    const next = (): void => {
      const r = run.next();
      if (r.done) return;
      got(r.value);
      setTimeout(next);
    };
    next();
  };
  try {
    const worker = new ProbeWorker();
    worker.onmessage = (e: MessageEvent<number>) => got(e.data);
    worker.onerror = () => {
      worker.terminate();
      if (!mine) inPage();
    };
  } catch {
    inPage();
  }
}

function showDevice(): void {
  const at = REF && mine ? split(REF, mine) : -1;
  const ok = at < 0;
  const p = $('device');
  p.replaceChildren(
    text('span', ok ? 'ok' : 'ko', ok ? (REF ? 'Calcul identique à la référence.' : 'Calcul terminé.') : `Calcul différent de la référence, dès ${clock(at)} de jeu.`),
    ` ${num(pace)} fois plus vite que le temps réel${pace < 4 ? ' : cet appareil risque de ralentir les grandes parties' : ''}.`,
  );
  $('progress').hidden = true;
}

/** Moment de la partie où tombe une étape. */
const clock = (step: number): string => {
  const s = ((step + 1) * PROBE_EVERY) / TPS;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
};

function text(tag: string, cls: string, content: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = content;
  return e;
}

// ---------------------------------------------------------------- liaison

const peers = new Map<string, Peer>();
let link: Link | null = null;
let code = '';
let opened = 0;
let refused = false;

const card = (): LinkData => ({ t: 'card', name: deviceName(navigator.userAgent), version: VERSION, hashes: mine, away: document.hidden });
const sinceOpen = (): number => performance.now() - opened;

function join(next: string): void {
  void link?.leave();
  peers.clear();
  code = next;
  opened = performance.now();
  refused = false;
  history.replaceState(null, '', `#${code}`);
  $('code').textContent = code;
  // Pour les essais : ?relais=ws://… remplace les relais publics.
  const relays = new URLSearchParams(location.search).getAll('relais');
  link = new Link(
    code,
    {
      join(id) {
        refused = false;
        // L'écran d'un téléphone qui s'éteint arrêterait la mesure.
        void navigator.wakeLock?.request('screen').catch(() => {});
        peers.set(id, { id, name: '', version: '', found: sinceOpen(), hashes: null, route: null, trips: [], flying: new Map(), sent: 0, away: false, gone: false });
        link?.send(card(), id);
        // Le premier arrivé a surtout attendu : seul le délai du second compte.
        link?.send({ t: 'found', ms: sinceOpen() }, id);
        render();
      },
      leave(id) {
        const p = peers.get(id);
        if (!p) return;
        if (p.trips.length === 0) peers.delete(id);
        p.gone = true;
        render();
      },
      message: hear,
      refused() {
        refused = true;
        render();
      },
    },
    relays.length > 0 ? relays : undefined,
  );
  render();
}

/** Ce que dit l'autre joueur n'est jamais cru sur parole : tout est vérifié. */
function hear(id: string, data: LinkData): void {
  const p = peers.get(id);
  if (!p || !data || typeof data !== 'object' || Array.isArray(data)) return;
  if (data.t === 'ping') return link?.send({ t: 'pong', n: data.n }, id);
  if (data.t === 'pong' && typeof data.n === 'number') {
    const at = p.flying.get(data.n);
    if (at === undefined) return;
    p.flying.delete(data.n);
    p.trips.push(performance.now() - at);
  } else if (data.t === 'found' && typeof data.ms === 'number') {
    p.found = Math.min(p.found, Math.max(0, data.ms));
  } else if (data.t === 'card') {
    p.name = String(data.name).slice(0, 60);
    p.version = String(data.version).slice(0, 12);
    p.away = data.away === true;
    if (p.away) p.flying.clear();
    if (Array.isArray(data.hashes) && data.hashes.length === STEPS && data.hashes.every((h) => typeof h === 'number')) p.hashes = data.hashes as number[];
    render();
  }
}

setInterval(() => {
  if (!mine || document.hidden) return;
  for (const p of peers.values()) {
    if (p.gone || p.away || !p.hashes || p.sent >= PING_COUNT) continue;
    p.sent++;
    p.flying.set(p.sent, performance.now());
    link?.send({ t: 'ping', n: p.sent }, p.id);
  }
}, PING_EVERY);

setInterval(() => {
  for (const p of peers.values()) {
    if (!p.gone && !p.route) void link?.route(p.id).then((r) => (p.route = r ?? p.route));
  }
  render();
}, 500);

// Un téléphone endort la page dès qu'on la quitte : la mesure attend le retour.
document.addEventListener('visibilitychange', () => {
  for (const p of peers.values()) p.flying.clear();
  link?.send(card());
});

// ---------------------------------------------------------------- affichage

const ROUTES: Record<Route, string> = { local: 'même réseau', ipv6: 'internet, en IPv6', ipv4: 'internet, en IPv4', relay: 'par un relais' };

/** Mesure à cet instant, en comptant les messages restés sans réponse. */
function delays(p: Peer): ReturnType<typeof measure> {
  const now = performance.now();
  return measure([...p.trips, ...[...p.flying.values()].map((at) => now - at).filter((t) => t > STALL)]);
}
const finished = (p: Peer): boolean => p.sent >= PING_COUNT && (p.flying.size === 0 || [...p.flying.values()].every((at) => performance.now() - at > 5000));

function verdict(p: Peer): [cls: string, text: string] {
  if (p.version && p.version !== VERSION) return ['ko', "Vos pages n'ont pas la même version : rechargez-les toutes les deux."];
  if (mine && p.hashes) {
    const at = split(mine, p.hashes);
    if (at >= 0) return ['ko', `Vos appareils ne calculent pas la même partie : écart à ${clock(at)} de jeu. C'est un défaut du jeu, pas de votre réseau.`];
  }
  const d = delays(p);
  if (p.gone && !finished(p)) return ['warn', 'Parti avant la fin de la mesure.'];
  if (!d || !finished(p)) return ['', p.away ? "Ton ami a quitté la page : la mesure attend son retour." : p.hashes && mine ? `Mesure en cours, ${Math.max(0, Math.ceil(((PING_COUNT - p.sent) * PING_EVERY) / 1000))} s…` : "Reliés. Attente de la fin du calcul sur l'autre appareil."];
  const g = grade(d);
  if (g === 'good') return ['ok', 'Tout est bon : vous pourrez jouer ensemble.'];
  if (g === 'fair') return ['warn', 'Jouable, avec des ordres un peu retardés.'];
  return ['ko', 'Liaison trop lente ou trop irrégulière. Essayez un autre réseau.'];
}

function facts(p: Peer): [string, string][] {
  const d = delays(p);
  return [
    ['Liaison', `${p.route ? ROUTES[p.route] : 'directe'}, établie en ${(p.found / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0s`],
    ['Aller-retour', d ? `${num(d.median)}\u00a0ms en général, 95\u00a0% sous ${num(d.high)}\u00a0ms` : 'pas encore mesuré'],
    ['Accrocs', d ? (d.stalls === 0 ? `aucun sur ${d.count} messages` : `${d.stalls} sur ${d.count} messages, au pire ${num(d.worst)}\u00a0ms`) : 'pas encore mesurés'],
    ['Calcul', mine && p.hashes ? (split(mine, p.hashes) < 0 ? 'même partie sur les deux appareils' : 'parties différentes') : 'en cours'],
  ];
}

let shown = '';
function render(): void {
  const n = Link.relays();
  const live = [...peers.values()].filter((p) => !p.gone).length;
  const waited = sinceOpen();
  const state = $('state');
  const [cls, line] = refused && live === 0
    ? ['ko', "Vous vous êtes trouvés, mais vos réseaux refusent la liaison directe. L'un de vous peut passer du Wi-Fi à la 4G, ou l'inverse, puis recharger la page."]
    : live > 0
      ? ['ok', live > 1 ? `Relié à ${live} appareils.` : 'Vous êtes reliés.']
      : n > 0
        ? ['', `En attente de ton ami. ${n > 1 ? `${n} relais publics joints` : 'Un relais public joint'}.${waited > 60_000 ? " S'il a déjà ouvert le lien, vérifiez que vous avez le même code, ou essayez un autre réseau." : ''}`]
        : waited > 10_000
          ? ['ko', 'Aucun relais public ne répond. Ce réseau les bloque peut-être : essaie en 4G ou sur un autre Wi-Fi.']
          : ['', 'Recherche des relais publics…'];
  if (state.textContent !== line) {
    state.textContent = line;
    state.className = cls;
  }
  $('empty').hidden = peers.size > 0;
  $('copy').hidden = ![...peers.values()].some(finished);
  const list = [...peers.values()];
  const key = JSON.stringify(list.map((p) => [p.name, p.gone, verdict(p), facts(p)]));
  if (key === shown) return;
  shown = key;
  $('peers').replaceChildren(
    ...list.map((p) => {
      const box = document.createElement('article');
      if (p.gone) box.className = 'gone';
      const dl = document.createElement('dl');
      for (const [k, v] of facts(p)) dl.append(text('dt', '', k), text('dd', '', v));
      const [c, v] = verdict(p);
      box.append(text('h3', '', `${p.name || 'Appareil trouvé'}${p.gone ? ', parti' : ''}`), text('p', c, v), dl);
      return box;
    }),
  );
}

function report(): string {
  const at = REF && mine ? split(REF, mine) : -1;
  return [
    `Test de connexion, Ligne de front, version ${VERSION}`,
    `Moi : ${deviceName(navigator.userAgent)}. Calcul ${!mine ? 'en cours' : at < 0 ? 'identique à la référence' : `différent de la référence à ${clock(at)}`}, ${num(pace)} fois le temps réel.`,
    ...[...peers.values()].map((p) => `Autre : ${p.name}. ${verdict(p)[1]} ${facts(p).map(([k, v]) => `${k} : ${v}.`).join(' ')}`),
  ].join('\n');
}

// ---------------------------------------------------------------- boutons

async function copy(content: string, done: string): Promise<void> {
  const note = $('copied');
  try {
    await navigator.clipboard.writeText(content);
    note.textContent = done;
  } catch {
    note.textContent = content;
  }
}
const address = (): string => `${location.origin}${location.pathname}#${code}`;

$('share').addEventListener('click', () => {
  if (navigator.share) void navigator.share({ title: 'Ligne de front', text: 'Test de connexion', url: address() }).catch(() => {});
  else void copyLink();
});
async function copyLink(): Promise<void> {
  const b = $('copy-link');
  await copy(address(), '');
  b.textContent = 'Lien copié';
  setTimeout(() => (b.textContent = 'Copier le lien'), 2500);
}
$('copy-link').addEventListener('click', () => void copyLink());
$('copy').addEventListener('click', () => void copy(report(), 'Résultat copié. Tu peux le coller où tu veux.'));
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  const box = $<HTMLInputElement>('other');
  const next = clean(box.value);
  if (!next) {
    box.setCustomValidity('Un code a 6 lettres ou chiffres.');
    return box.reportValidity();
  }
  if (next !== code) join(next);
  box.value = '';
});
$('other').addEventListener('input', () => $<HTMLInputElement>('other').setCustomValidity(''));

/** Code valable, ou null. */
function clean(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 6 && [...c].every((l) => LETTERS.includes(l)) ? c : null;
}
const fresh = (): string => [...crypto.getRandomValues(new Uint8Array(6))].map((v) => LETTERS[v % LETTERS.length]).join('');

if (!navigator.share) $('share').hidden = true;
window.addEventListener('hashchange', () => {
  const next = clean(location.hash);
  if (next && next !== code) join(next);
});
window.addEventListener('pagehide', () => void link?.leave());
if (typeof RTCPeerConnection === 'undefined') {
  $('state').textContent = 'Ce navigateur ne permet pas de liaison directe. Essaie avec une version récente de Chrome, Firefox ou Edge.';
} else join(clean(location.hash) ?? fresh());
calculate();
