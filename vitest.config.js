import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        // Tests run against the source of core, so they do not need a build first.
        alias: {
            '@kurabe-charts/core': resolve(import.meta.dirname, 'packages/core/src/index.ts'),
        },
    },
    test: {
        include: ['packages/*/**/*.test.ts', 'e2e/*.test.ts', 'package-check/*.test.ts', 'perf/*.test.ts', 'release/*.test.ts'],
        exclude: ['**/node_modules/**', '**/dist/**'],
    },
});
