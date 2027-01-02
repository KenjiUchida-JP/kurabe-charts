import type { Page } from '@playwright/test';
import { ChartPage, expect, test, variants, type BarDataKey, type ComboDataKey, type SeriesDataKey } from './chart-page.ts';
import { readScales, seriesExpectations, stretchesOf } from './expected.ts';

/** Every dataset has ten years of rows, and the last one is in 2025. */
const datasets: readonly { readonly key: SeriesDataKey | BarDataKey | ComboDataKey; readonly three: string; readonly five: string; readonly all: string; readonly last: string }[] = [
    { key: 'decade-regions', three: '2023-01', five: '2021-01', all: '2016-01', last: '2025-12' },
    { key: 'bar-segments', three: '2023', five: '2021', all: '2016', last: '2025' },
    { key: 'combo-dense', three: '2023-01', five: '2021-01', all: '2016-01', last: '2025-12' },
];

/** The first and the last time that the keyboard can select. */
const selectable = async (page: Page, chart: ChartPage) => {
    const place = page.locator('[data-kurabe-tooltip] [data-place]');
    await page.locator('#toggle').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Home');
    const first = await place.textContent();
    await page.keyboard.press('End');
    const last = await place.textContent();
    await page.keyboard.press('Escape');
    await chart.settle();
    return { first, last };
};

for (const variant of variants) {
    test.describe(`${variant.name}: a time range`, () => {
        for (const { key, three, five, all, last } of datasets) {
            test(`of ${key} widens from three to five years and goes back to the same drawing`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);
                const drawing = () => chart.svg.evaluate((svg) => svg.innerHTML);
                const everything = await drawing();

                await chart.chooseYears(3);
                const before = await drawing();
                expect(await selectable(page, chart)).toEqual({ first: three, last });

                await chart.chooseYears(5);
                expect(await drawing()).not.toBe(before);
                expect(await selectable(page, chart)).toEqual({ first: five, last });

                await chart.chooseYears(3);
                expect(await drawing()).toBe(before);
                expect(await selectable(page, chart)).toEqual({ first: three, last });

                await chart.chooseYears(null);
                expect(await drawing()).toBe(everything);
                expect(await selectable(page, chart)).toEqual({ first: all, last });
            });
        }

        test('places the values of the range on its own axes and keeps the cuts inside it', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('decade');
            const expected = seriesExpectations.decade.lines.decade;
            if (!expected) throw new Error('The series is not expected.');

            for (const [years, since] of [[3, Date.UTC(2023, 0, 1)], [5, Date.UTC(2021, 0, 1)]] as const) {
                await chart.chooseYears(years);
                const inspection = await chart.inspect();
                const { x, y, times } = readScales(inspection);
                expect(times.every(({ text }) => Number(text.slice(0, 4)) >= 2026 - years)).toBe(true);

                const stretches = stretchesOf({ ...expected, observations: expected.observations.filter(({ time }) => time >= since) });
                // September 2023 has no row, so the line is cut there in both ranges.
                expect(stretches).toHaveLength(2);
                expect(inspection.stretches.map(({ length }) => length)).toEqual(stretches.map(({ length }) => length));
                stretches.flat().forEach(({ time, value }, index) => {
                    const drawn = inspection.stretches.flat()[index];
                    expect(drawn?.x).toBeCloseTo(x(time), 0);
                    expect(drawn?.y).toBeCloseTo(y(value ?? NaN), 0);
                });
                expect(inspection.stretches[0]?.[0]?.x).toBeCloseTo(inspection.plot?.left ?? NaN, 1);
                expect(inspection.stretches.at(-1)?.at(-1)?.x).toBeCloseTo(inspection.plot?.right ?? NaN, 1);
            }
        });

        test('widens the value axis to the lower values of the added years', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('decade-regions');
            const lowest = async () => Math.min(...readScales(await chart.inspect()).values.map(({ text }) => Number(text)));

            // The lowest value is 501 since 2023, and 423 since 2021.
            await chart.chooseYears(3);
            expect(await lowest()).toBe(500);
            await chart.chooseYears(5);
            expect(await lowest()).toBe(400);
            await chart.chooseYears(3);
            expect(await lowest()).toBe(500);
        });
    });
}
