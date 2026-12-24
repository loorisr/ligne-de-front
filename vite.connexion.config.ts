import { defineConfig, runnerImport } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const { module } = await runnerImport<typeof import('./src/net/probe')>('./src/net/probe.ts');

// Page de test de connexion, à côté du jeu. La partie étalon est calculée ici une
// fois : chaque appareil compare son résultat à celui-là.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  define: { __PROBE__: JSON.stringify([...module.probe()]) },
  build: { target: 'es2022', emptyOutDir: false, chunkSizeWarningLimit: 4000, rolldownOptions: { input: 'connexion.html' } },
});
