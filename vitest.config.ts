import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    jsx: { runtime: 'automatic', importSource: '@nano-ui/nano' },
  },
  resolve: {
    alias: [
      {
        // Compile JSX in tests against the sources, not the built package
        find: /^@nano-ui\/nano\/jsx-(dev-)?runtime$/,
        replacement: fileURLToPath(
          new URL('./packages/nano/src/jsx/runtime.ts', import.meta.url),
        ),
      },
    ],
  },
  test: {
    include: ['packages/**/*.test.{ts,tsx}'],
  },
});
