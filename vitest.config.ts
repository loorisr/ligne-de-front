import { defineConfig } from 'vitest/config';

// Certains tests jouent des parties entières : sur une machine occupée,
// les 5 secondes par défaut ne suffisent pas.
export default defineConfig({ test: { testTimeout: 60_000 } });
