import { ChartPage, expect, test, variants, type ContainerWidth, type Inspection } from './chart-page.ts';
import { expectations, readScales, seriesExpectations, stretchesOf } from './expected.ts';

const marksOf = ({ series }: Inspection) => series.map(({ points }) => points.length);
const isolatedOf = ({ series }: Inspection) => series.map(({ isolated }) => isolated.length);

/** Every value on a line has a mark where the labels of the axes say it is, and no missing value has one. */
const expectMarksOnValues = (inspection: Inspection, lines: readonly Parameters<typeof stretchesOf>[0][]): void => {
    const { x, y } = readScales(inspection);
    expect(inspection.series).toHaveLength(lines.length);
    inspection.series.forEach((drawn, series) => {
        const line = lines[series];
        if (!line) throw new Error(`${drawn.id} is not expected.`);
        const values = stretchesOf(line).filter((stretch) => stretch.length > 1).flat();
        expect(drawn.points, `marks of ${drawn.id}`).toHaveLength(values.length);
        values.forEach(({ time, value }, index) => {
            expect(drawn.points[index]?.x, `x of ${new Date(time).toISOString()}`).toBeCloseTo(x(time), 1);
            expect(drawn.points[index]?.y, `y of ${String(value)}`).toBeCloseTo(y(value ?? NaN), 1);
        });
    });
};

for (const variant of variants) {
    test.describe(`${variant.name}: marks on the points`, () => {
        test('are drawn only after the setting is turned on, on every value and nowhere else', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);

            for (const key of ['revenue', 'margin', 'gaps', 'irregular'] as const) {
                await chart.chooseData(key);
                await chart.setShowPoints(false);
                expect(marksOf(await chart.inspect()), key).toEqual([0]);

                await chart.setShowPoints(true);
                const inspection = await chart.inspect();
                expectMarksOnValues(inspection, [expectations[key]]);
            }
        });

        test('are left out for the whole series when the points are close, and come back when there is room', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.setShowPoints(true);

            const widths: readonly (readonly [ContainerWidth, number])[] = [[null, 24], [480, 24], [320, 0], [160, 0], [480, 24]];
            for (const [width, marks] of widths) {
                await chart.setContainerWidth(width);
                expect(marksOf(await chart.inspect()), `${String(width ?? 'full')} px`).toEqual([marks]);
            }

            await chart.setContainerWidth(null);
            await chart.setWindowWidth(360);
            expect(marksOf(await chart.inspect())).toEqual([0]);
            await chart.setWindowWidth(800);
            expect(marksOf(await chart.inspect())).toEqual([24]);
        });

        test('leave the values that stand alone visible when they are left out', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('regions');
            await chart.setShowPoints(true);
            await chart.setContainerWidth(320);
            const inspection = await chart.inspect();

            expect(marksOf(inspection)).toEqual([0, 0, 0, 0, 0, 0, 0]);
            expect(isolatedOf(inspection)).toEqual([1, 1, 1, 1, 1, 1, 1]);
        });

        test('are drawn on both sides of a break, and once on a value that a break leaves alone', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('breaks');
            await chart.setShowPoints(true);
            const inspection = await chart.inspect();

            expectMarksOnValues(inspection, Object.values(seriesExpectations.breaks.lines));
            // August, between two breaks, and December, after a missing value.
            expect(isolatedOf(inspection)).toEqual([2, 0]);
        });

        test('have the symbol of their series, as the legend shows it', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('regions');
            await chart.setShowPoints(true);
            const inspection = await chart.inspect();

            expectMarksOnValues(inspection, Object.values(seriesExpectations.regions.lines));
            for (const { id, points, pointShapes, isolatedShapes, legend } of inspection.series) {
                expect(points.length, id).toBeGreaterThan(0);
                expect(new Set([...pointShapes, ...isolatedShapes]), id).toEqual(new Set([legend?.shape]));
            }
            expect(new Set(inspection.series.map(({ pointShapes }) => pointShapes[0])).size).toBe(7);
        });

        test('are decided for each series on its own', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('mixed');
            await chart.setShowPoints(true);
            await chart.setContainerWidth(160);
            const inspection = await chart.inspect();

            // Only the quarterly series has room. The series without a value has nothing to mark.
            expect(marksOf(inspection)).toEqual([0, 4, 0, 0]);
            expect(isolatedOf(inspection)[0]).toBe(1);
        });
    });
}

/** The chart with marks, and the widths just above and below the spacing at which they are left out. */
const scenes = [
    { name: 'points-revenue-480', data: 'revenue', width: 480, grayscale: false },
    { name: 'points-revenue-320', data: 'revenue', width: 320, grayscale: false },
    { name: 'points-regions-gray-full', data: 'regions', width: null, grayscale: true },
    { name: 'points-mixed-160', data: 'mixed', width: 160, grayscale: false },
] as const;

for (const { name, data, width, grayscale } of scenes) {
    test(`looks the same as before: ${name}`, async ({ page }) => {
        const chart = new ChartPage(page);
        for (const variant of variants) {
            await chart.open(variant);
            await chart.chooseData(data);
            await chart.setShowPoints(true);
            if (grayscale) await chart.setGrayscale();
            await chart.setContainerWidth(width);
            await chart.isolate();

            await expect(chart.svg).toHaveScreenshot(`${name}.png`);
        }
    });
}
