import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

// The same browsers, page and server as the other tests, one test at a time so that tests do not slow each other down.
// The times have no limit, so a run fails only when the measurement itself is wrong.
export default defineConfig(base, {
    testDir: './perf-tests',
    fullyParallel: false,
    workers: 1,
    reporter: 'list',
});
