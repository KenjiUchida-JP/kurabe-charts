import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

// The same browsers, image comparison and server as the other tests. The server serves the apps that `pnpm package-check` built
// from the packed files, in the folders /core/ and /react/.
export default defineConfig(base, { testDir: './package-tests' });
