import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    // 'server-only' throws outside Next's server bundles; tests run server code directly.
    alias: { 'server-only': here('./tests/stubs/empty.ts'), '@': here('./') },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000, // the first run may download the mongod binary
  },
});
