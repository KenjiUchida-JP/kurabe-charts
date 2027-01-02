import {
    ChartPage,
    expect,
    labelOrientations,
    test,
    variants,
    type ContainerWidth,
    type DrawnSeries,
    type Inspection,
    type SeriesDataKey,
} from './chart-page.ts';
import { readScales, seriesExpectations, stretchesOf } from './expected.ts';
import { EDGE_ROUNDING, expectTextsApart } from './geometry.ts';

const keys: readonly SeriesDataKey[] = ['regions', 'mixed', 'breaks', 'decade-regions'];
const widths: readonly ContainerWidth[] = [null, 480, 320, 160];

const styleOf = ({ color, dashes }: DrawnSeries) => ({ color, dashes });
const stylesById = ({ series }: Inspection) => Object.fromEntries(series.map((line) => [line.id, styleOf(line)]));

/** Every entry of the legend has the look of its line, and nothing of the legend reaches another text, the lines or the axes. */
const expectLegendReadable = ({ series, texts, plot, drawing }: Inspection, labels: readonly string[]): void => {
    expect(series.map(({ legend }) => legend?.text)).toEqual(labels);
    const samples = series.map(({ id, color, dashes, isolatedShapes, legend }) => {
        if (!legend) throw new Error(`${id} is not in the legend.`);
        expect(legend.color, `color of ${id}`).toBe(color);
        expect(legend.dashes, `dashes of ${id}`).toBe(dashes);
        for (const shape of isolatedShapes) expect(shape, `symbol of ${id}`).toBe(legend.shape);
        return { id, ...legend.sample };
    });
    const [firstGrid] = texts.filter(({ kind }) => kind === 'value').map(({ top }) => top).sort((a, b) => a - b);
    for (const text of texts.filter(({ kind }) => kind === 'heading')) {
        expect(text.bottom, `"${text.text}" against the plot`).toBeLessThan(Math.min(plot?.top ?? NaN, firstGrid ?? NaN));
    }
    samples.forEach((sample, index) => {
        expect(sample.left).toBeGreaterThanOrEqual(-EDGE_ROUNDING);
        expect(sample.right).toBeLessThanOrEqual(drawing.width + EDGE_ROUNDING);
        expect(sample.bottom, `sample of ${sample.id} against the plot`).toBeLessThan(plot?.top ?? NaN);
        for (const other of [...texts, ...samples.slice(index + 1)]) {
            const overlapX = Math.min(sample.right, other.right) - Math.max(sample.left, other.left);
            const overlapY = Math.min(sample.bottom, other.bottom) - Math.max(sample.top, other.top);
            expect(overlapX > 0 && overlapY > 0, `sample of ${sample.id} overlaps another part of the legend`).toBe(false);
        }
    });
};

const expectValuesInPlace = (inspection: Inspection, key: SeriesDataKey): void => {
    const { x, y } = readScales(inspection);
    const { lines } = seriesExpectations[key];
    for (const { id, stretches, isolated } of inspection.series) {
        const expected = lines[id];
        if (!expected) throw new Error(`${id} is not expected.`);
        const all = stretchesOf(expected);
        const drawn = [...stretches, ...isolated.map((point) => [point])];
        const inOrder = [...all.filter(({ length }) => length > 1), ...all.filter(({ length }) => length === 1)];
        expect(drawn.map(({ length }) => length), `stretches of ${id}`).toEqual(inOrder.map(({ length }) => length));
        inOrder.forEach((stretch, index) => {
            stretch.forEach(({ time, value }, position) => {
                expect(drawn[index]?.[position]?.x, `x of ${id} at ${new Date(time).toISOString()}`).toBeCloseTo(x(time), 1);
                expect(drawn[index]?.[position]?.y, `y of ${id} for ${String(value)}`).toBeCloseTo(y(value ?? NaN), 1);
            });
        });
    }
};

for (const variant of variants) {
    for (const orientation of labelOrientations) {
        for (const key of keys) {
            test(`${variant.name}: ${key} with ${orientation} labels names every line and draws it where the labels say, at any width`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);
                await chart.chooseLabels(orientation);
                const { lines, unit } = seriesExpectations[key];
                const names = Object.values(lines).map(({ name, observations }) =>
                    observations.some(({ value }) => value !== null) ? name : `${name} (no data)`,
                );

                for (const width of widths) {
                    await test.step(`${String(width ?? 'full')} px`, async () => {
                        await chart.setContainerWidth(width);
                        const inspection = await chart.inspect();
                        expect(inspection.drawing.width).toBe(inspection.available);
                        expect(inspection.drawing.label).toContain(`Line chart of ${names.join(', ')} (${unit}), 20`);
                        expect(inspection.series.map(({ id }) => id)).toEqual(Object.keys(lines));
                        expectTextsApart(inspection);
                        expectLegendReadable(inspection, names);
                        expectValuesInPlace(inspection, key);

                        await chart.toggle();
                        await expect(chart.svg).toHaveCount(0);
                        await chart.toggle();
                        expect(await chart.inspect()).toEqual(inspection);
                    });
                }
            });
        }
    }

    test.describe(`${variant.name}: several series`, () => {
        test('have different colors, dashes and symbols', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('regions');
            const { series } = await chart.inspect();

            expect(new Set(series.map(({ color }) => color)).size).toBe(7);
            expect(new Set(series.map(({ dashes }) => dashes)).size).toBe(7);
            expect(new Set(series.map(({ isolatedShapes }) => isolatedShapes.join())).size).toBe(7);
        });

        test('keep their look when they are reordered, renamed, removed and added', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('regions');
            const before = stylesById(await chart.inspect());

            await chart.arrange('reversed');
            await chart.renameFirst('Renamed');
            const reversed = await chart.inspect();
            expect(reversed.series.map(({ id }) => id)).toEqual(Object.keys(before).reverse());
            expect(reversed.series.at(-1)?.legend?.text).toBe('Renamed');
            expect(stylesById(reversed)).toEqual(before);

            await chart.arrange('without-first');
            const { north, ...others } = before;
            expect(stylesById(await chart.inspect())).toEqual(others);

            await chart.arrange('all');
            expect(stylesById(await chart.inspect())).toEqual({ north, ...others });
        });

        test('use the color that the application gives, also from a custom property', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await page.addStyleTag({ content: ':root { --brand: rgb(10, 120, 130); }' });
            await chart.chooseData('mixed');
            expect((await chart.inspect()).series[2]?.color).toBe('rgb(0, 128, 128)');

            await chart.colorFirst('var(--brand)');
            expect((await chart.inspect()).series[0]).toMatchObject({
                color: 'rgb(10, 120, 130)',
                legend: { color: 'rgb(10, 120, 130)' },
            });
        });

        test('stay visible and request nothing when a color cannot be resolved', async ({ page }) => {
            const requests: string[] = [];
            page.on('request', (request) => requests.push(request.url()));
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('mixed');
            requests.length = 0;
            const textColor = await chart.svg.evaluate((svg) => getComputedStyle(svg).color);

            for (const color of ['var(--undefined)', 'var(--undefined, url("/other.svg#paint"))']) {
                await chart.colorFirst(color);
                expect((await chart.inspect()).series[0]?.color).toBe(textColor);
            }
            expect(requests).toEqual([]);
        });
    });
}

test('a value that is not a color is explained, and the drawing stays', async ({ page }) => {
    const chart = new ChartPage(page);
    await chart.open(variants[0]);
    await chart.chooseData('regions');
    const before = await chart.inspect();

    for (const value of ['not a color', 'url("/other.svg#paint")']) {
        await chart.colorFirst(value);
        await expect(page.locator('#message')).toContainText('series[0].color must be a CSS color, but received a string.');
        expect(await chart.inspect()).toEqual(before);
    }
});
