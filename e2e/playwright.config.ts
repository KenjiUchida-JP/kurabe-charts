import { defineConfig, devices } from '@playwright/test';

const port = 4173;
// The device descriptors of Firefox and Safari have a screen density of 2, so the density is set after them.
const fixedScreen = { viewport: { width: 800, height: 700 }, deviceScaleFactor: 1 } as const;

// The tests run in the pinned Playwright image (see run.sh), so fonts, rendering and browser versions do not vary.
// An image must match exactly, because the image and the browsers are pinned. Do not widen the tolerance to hide an unstable test.
export default defineConfig({
    testDir: './tests',
    outputDir: './test-results/output',
    snapshotPathTemplate: '{testDir}/../screenshots/{arg}-{projectName}{ext}',
    fullyParallel: true,
    workers: 2,
    retries: 0,
    forbidOnly: process.env['CI'] !== undefined,
    updateSnapshots: process.env['CI'] === undefined ? 'missing' : 'none',
    reporter: process.env['CI'] === undefined ? 'list' : [['list'], ['github']],
    expect: {
        toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0, maxDiffPixels: 0 },
    },
    use: {
        baseURL: `http://127.0.0.1:${String(port)}`,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'light',
        reducedMotion: 'reduce',
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'], ...fixedScreen } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'], ...fixedScreen } },
        { name: 'webkit', use: { ...devices['Desktop Safari'], ...fixedScreen } },
    ],
    webServer: {
        command: 'node serve.ts',
        url: `http://127.0.0.1:${String(port)}/`,
        reuseExistingServer: false,
        timeout: 20_000,
    },
});
