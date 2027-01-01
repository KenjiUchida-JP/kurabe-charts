import { expect, test } from '../tests/chart-page.ts';
import { datasets, isSelected, load, mode, open, openCdp, save, SLOWDOWN, variants } from './perf-page.ts';

// Moves the pointer over each chart once per frame, and measures the time between the frames and the work of each move.
// The tooltip belongs to core, and no React code runs while the pointer moves, so the quick run measures core only.

const MOVES = mode === 'full' ? 600 : 120;

test.setTimeout(300_000);

for (const { key } of datasets.filter((dataset) => dataset.chart !== 'sparkline' && isSelected(dataset))) {
    for (const variant of mode === 'full' ? variants : [variants[0]]) {
        test(`${variant.name}, ${key}: tooltip`, async ({ page, browserName }) => {
            const cdp = browserName === 'chromium' ? await openCdp(page) : undefined;
            const startLoad = load();
            const conditions = [];
            for (const rate of cdp ? [1, SLOWDOWN] : [1]) {
                // A new page for each condition, so that the first move of both runs code that has not run before,
                // and finds the places of a new drawing.
                await open(page, variant.path, key);
                await page.evaluate(async () => {
                    await window.__perf.first(true);
                });
                await cdp?.send('Emulation.setCPUThrottlingRate', { rate });
                const sweep = await page.evaluate((moves) => window.__perf.sweep(moves), MOVES);
                await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
                expect(sweep.intervals).toHaveLength(MOVES);
                expect(sweep.places, 'the moves show different places').toBeGreaterThanOrEqual(5);
                conditions.push({ rate, ...sweep });
            }
            save(`${browserName}-${variant.name}-${key}-tooltip`, { browser: browserName, variant: variant.name, dataset: key, mode, load: startLoad, conditions });
        });
    }
}
