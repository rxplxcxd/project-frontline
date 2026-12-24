import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@frontline/game-core': fileURLToPath(new URL('./packages/game-core/src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // large maps are furnished from files; the game fetches them, tests get them here
    setupFiles: ['tools/world/given.ts'],
    testTimeout: 60000,
  },
});
