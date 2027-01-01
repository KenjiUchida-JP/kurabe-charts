import { ChartPage, expect, test, variants, type ContainerWidth, type DataKey, type SeriesDataKey } from './chart-page.ts';
import { readScales, seriesExpectations, stretchesOf } from './expected.ts';

/** Positions of the marks of one series, read from the middle of the two strokes of each. */
const marksOf = async (chart: ChartPage, id: string) => {
    const path = chart.svg.locator(`path[data-cut-of="${id}"]`);
    const d = (await path.count()) > 0 ? ((await path.getAttribute('d')) ?? '') : '';
    return [...d.matchAll(/M(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x) + 3.75, y: Number(y) - 6 }));
};

/** Where the line is cut between two values that are closer than 8 px, as the labels of the axes place them. */
const narrowCuts = async (chart: ChartPage, key: SeriesDataKey, id: string) => {
    const { x, y } = readScales(await chart.inspect());
    const line = seriesExpectations[key].lines[id];
    if (!line) throw new Error(`${id} is not expected.`);
    const stretches = stretchesOf(line);
    return stretches.slice(1).flatMap((stretch, index) => {
        const [before, after] = [stretches[index]?.at(-1), stretch[0]];
        if (!before || !after) return [];
        const [x1, y1, x2, y2] = [x(before.time), y(before.value ?? NaN), x(after.time), y(after.value ?? NaN)];
        if (Math.hypot(x2 - x1, y2 - y1) >= 8) return [];
        return [{ x: (x1 + x2) / 2, y: (y1 + y2) / 2, after: after.time }];
    });
};

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

for (const variant of variants) {
    test.describe(`${variant.name}: cuts that are too narrow to see`, () => {
        for (const key of ['decade', 'decade-regions'] as const) {
            test(`each have a mark on or next to them in ${key}, at any width`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);

                for (const width of [320, 480, null] as const) {
                    await chart.setContainerWidth(width);
                    for (const id of Object.keys(seriesExpectations[key].lines)) {
                        const cuts = await narrowCuts(chart, key, id);
                        const marks = await marksOf(chart, id);
                        for (const cut of cuts) {
                            const nearest = Math.min(...marks.map((mark) => distance(mark, cut)));
                            expect(nearest, `mark for the cut before ${new Date(cut.after).toISOString()} of ${id}`).toBeLessThan(4);
                        }
                        marks.forEach((mark, index) => {
                            expect(Math.min(...cuts.map((cut) => distance(mark, cut))), `a mark of ${id} without a cut`).toBeLessThan(0.2);
                            const previous = marks[index - 1];
                            if (previous) expect(distance(previous, mark)).toBeGreaterThanOrEqual(4 - 0.01);
                        });
                    }
                }
            });
        }

        test('include a time of breakBefore, a missing value and a month without a row at 320 px', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('decade');
            await chart.setContainerWidth(320);

            const cuts = await narrowCuts(chart, 'decade', 'decade');
            const marks = await marksOf(chart, 'decade');
            for (const after of [Date.UTC(2018, 3, 1), Date.UTC(2020, 10, 1), Date.UTC(2023, 9, 1)]) {
                const cut = cuts.find((candidate) => candidate.after === after);
                if (!cut) throw new Error(`The cut before ${new Date(after).toISOString()} is not narrow.`);
                expect(Math.min(...marks.map((mark) => distance(mark, cut)))).toBeLessThan(0.2);
            }
        });

        test('are the only places with a mark, so that charts whose cuts can be seen have none', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            const keys: readonly (DataKey | SeriesDataKey)[] = ['revenue', 'margin', 'gaps', 'irregular', 'large', 'empty', 'regions', 'mixed', 'breaks'];
            const widths: readonly ContainerWidth[] = [null, 480, 320, 160];

            for (const key of keys) {
                await chart.chooseData(key);
                for (const width of widths) {
                    await chart.setContainerWidth(width);
                    await expect(chart.svg.locator('[data-cut-of]'), `${key} at ${String(width ?? 'full')} px`).toHaveCount(0);
                }
            }
        });
    });
}
