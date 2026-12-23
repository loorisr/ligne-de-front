/** Grille de 12 raccourcis, repérés par leur position sur le clavier. */
export const GRID = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];

const AZERTY: Record<string, string> = { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W' };
const labels = new Map<string, string>();
let azerty = navigator.language.startsWith('fr');

/** Lettre imprimée sur la touche, selon la disposition du clavier. */
export function keyLabel(code: string): string {
  const known = labels.get(code);
  if (known) return known;
  if (azerty && AZERTY[code]) return AZERTY[code];
  return code.replace(/^Key|^Digit/, '');
}

export async function detectLayout(onChange: () => void): Promise<void> {
  try {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard;
    if (!kb) return;
    const map = await kb.getLayoutMap();
    for (const code of GRID) {
      const l = map.get(code);
      if (l) labels.set(code, l.toUpperCase());
    }
    onChange();
  } catch {
    // Non disponible (Firefox, cadre restreint) : on apprend au fil des touches.
  }
}

/** Retient la lettre réellement produite par une touche. Renvoie vrai si elle change. */
export function learnKey(e: KeyboardEvent): boolean {
  if (e.key.length !== 1 || !GRID.includes(e.code) || e.ctrlKey || e.altKey || e.metaKey) return false;
  const l = e.key.toUpperCase();
  if (keyLabel(e.code) === l) return false;
  // Une touche qui contredit la disposition supposée la corrige en entier.
  if (AZERTY[e.code] === l) azerty = true;
  else if (e.code === `Key${l}`) azerty = false;
  labels.set(e.code, l);
  return true;
}
