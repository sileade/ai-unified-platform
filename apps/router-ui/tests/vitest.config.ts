import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 10000,
    include: ['tests/**/*.test.ts'],
    reporters: ['verbose', 'json'],
    outputFile: 'tests/results.json',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['server/**/*.ts'],
      exclude: ['tests/**', 'node_modules/**'],
    },
  },
});
