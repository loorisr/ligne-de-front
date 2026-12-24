import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Empreinte de tout ce qui doit être identique chez deux joueurs : règles, IA, échanges. */
function rules(): string {
  const files = ['src/sim', 'src/ai', 'src/net'].flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`)).filter((f) => !/connexion|probe|delays/.test(f));
  const h = createHash('sha256');
  for (const f of [...files, 'src/host/runner.ts'].sort()) h.update(f).update(readFileSync(f, 'utf8').replace(/\r/g, ''));
  return h.digest('hex').slice(0, 10);
}

// Le jeu tient dans un seul fichier HTML : il s'ouvre d'un double-clic,
// sans serveur ni connexion.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  define: { __RULES__: JSON.stringify(rules()) },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
