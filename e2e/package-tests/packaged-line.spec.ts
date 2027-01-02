import { ChartPage, expect, test } from '../tests/chart-page.ts';
import { readScales } from '../tests/expected.ts';

// These tests open two apps that `pnpm package-check` made outside the repository. Each app installed only the packed files of
// the packages and runs the example of the README as written, so they show what a user sees after installing.
const apps = [
    { name: 'core', path: '/core/' },
    { name: 'react', path: '/react/' },
] as const;

// The values of the example in the README.
const observations = [
    { time: Date.UTC(2025, 0, 1), value: 1200 },
    { time: Date.UTC(2025, 1, 1), value: 1260 },
    { time: Date.UTC(2025, 2, 1), value: 1230 },
] as const;

for (const app of apps) {
    test.describe(`${app.name} app installed from the packed files`, () => {
        test('draws the line of the README example where its labels say it is', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(app);
            const inspection = await chart.inspect();
            const { x, y } = readScales(inspection);

            expect(inspection.drawing.role).toBe('slider');
            expect(inspection.drawing.label).toBe('Line chart of Revenue (million yen), 2025-01 to 2025-03');
            expect(inspection.texts.map(({ text }) => text)).toContain('(million yen)');
            expect(inspection.stretches).toHaveLength(1);
            expect(inspection.isolated).toEqual([]);
            const [stretch] = inspection.stretches;
            expect(stretch).toHaveLength(observations.length);
            observations.forEach(({ time, value }, index) => {
                expect(stretch?.[index]?.x, `x of point ${String(index)}`).toBeCloseTo(x(time), 1);
                expect(stretch?.[index]?.y, `y of point ${String(index)}`).toBeCloseTo(y(value), 1);
            });
        });

        test('looks like the image that both apps are compared with', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(app);
            await expect(chart.svg).toHaveScreenshot('packaged-line.png');
        });
    });
}

test('the core app and the React app draw the same chart', async ({ page }) => {
    const markup: string[] = [];
    for (const app of apps) {
        const chart = new ChartPage(page);
        await chart.open(app);
        markup.push(await chart.svg.evaluate((svg) => svg.outerHTML));
    }
    expect(markup[1]).toBe(markup[0]);
});
