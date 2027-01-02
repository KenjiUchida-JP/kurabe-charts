import { ChartPage, expect, labelOrientations, test, variants, type ComboDataKey, type ContainerWidth, type Inspection } from './chart-page.ts';
import { EDGE_ROUNDING, expectTextsApart } from './geometry.ts';

type Values = readonly (number | null)[];
type Side = 'left' | 'right';

interface ExpectedSeries {
    readonly name: string;
    readonly type: 'bar' | 'line';
    readonly axis: Side;
    /** Values by period. `null` is a period without a value: a missing value or an absent row. */
    readonly values: Values;
    /** Periods before which the line is cut by the series, besides the periods without a value. */
    readonly cutBefore?: readonly number[];
}

interface Expected {
    readonly units: Readonly<Record<Side, string>>;
    readonly periods: number;
    readonly series: Readonly<Record<string, ExpectedSeries>>;
}

// The values are written out again here, so that a change in the playground is noticed by the tests.
const expectations: Readonly<Record<'combo-margin' | 'combo-profit' | 'combo-segments' | 'combo-units', Expected>> = {
    'combo-margin': {
        units: { left: 'million yen', right: '%' },
        periods: 12,
        series: {
            revenue: { name: 'Revenue', type: 'bar', axis: 'left', values: [1200, 1260, 1180, 1340, 1290, 1420, 1380, 1460, 1510, 1470, 1580, 1660] },
            margin: { name: 'Margin', type: 'line', axis: 'right', values: [4.2, 3.1, 1.4, -0.8, -2.5, null, 0.6, 2.9, 4.8, 5.3, 6.1, 5.7] },
        },
    },
    'combo-profit': {
        units: { left: 'million yen', right: '%' },
        periods: 12,
        series: {
            profit: { name: 'Profit', type: 'bar', axis: 'left', values: [420, 310, null, 0, -250, -120, 1, 290, null, 530, 610, 570] },
            equity: { name: 'Equity ratio', type: 'line', axis: 'right', values: [41.2, 41.8, 42.5, 42.1, 40.3, 40.8, 41, 42.2, 43.1, 43.8, 44.6, 45] },
        },
    },
    'combo-segments': {
        units: { left: 'million yen', right: '%' },
        periods: 10,
        series: {
            retail: { name: 'Retail', type: 'bar', axis: 'left', values: [520, 560, 540, 610, 480, 430, 590, 650, 700, 730] },
            foods: { name: 'Foods', type: 'bar', axis: 'left', values: [310, 330, 360, null, 340, 380, 400, 420, 410, 450] },
            operating: { name: 'Operating margin', type: 'line', axis: 'right', values: [6.1, 6.4, 5.8, 6.9, 3.2, -1.4, 4.1, 5.5, 6, 6.6], cutBefore: [5] },
            equity: { name: 'Equity ratio', type: 'line', axis: 'right', values: [38, 40, 41, null, 39, null, 42, 44, 45, 47] },
        },
    },
    'combo-units': {
        units: { left: 'yen', right: 'times' },
        periods: 12,
        series: {
            price: { name: 'Share price', type: 'line', axis: 'left', values: [3120, 3240, 3180, 3350, 3410, 3290, 3380, 3520, 3610, 3480, 3700, 3820] },
            multiple: { name: 'Price to earnings', type: 'line', axis: 'right', values: [14.2, 14.8, 14.1, 15.6, 16.2, null, 15.1, 15.9, 16.4, 15.2, 16.8, 17.3] },
        },
    },
};

interface Point {
    readonly x: number;
    readonly y: number;
}

interface Rect extends Point {
    readonly width: number;
    readonly height: number;
}

interface ComboInspection {
    readonly bars: Readonly<Record<string, readonly Rect[]>>;
    /** Every place where a line has a value: the vertices of its stretches and the points that stand alone, from left to right. */
    readonly lines: Readonly<Record<string, { readonly points: readonly Point[]; readonly starts: readonly number[] }>>;
    readonly periodCenters: readonly number[];
    readonly labels: Readonly<Record<Side, readonly { readonly value: number; readonly y: number; readonly left: number; readonly right: number; readonly fontSize: number }[]>>;
    readonly unitFontSizes: readonly number[];
    readonly halos: readonly string[];
    readonly legend: Readonly<Record<string, string>>;
}

const inspectCombo = (chart: ChartPage): Promise<ComboInspection> =>
    chart.svg.evaluate((svg): ComboInspection => {
        const origin = svg.getBoundingClientRect().left;
        const number = (element: Element, name: string) => Number(element.getAttribute(name));
        const idOf = (element: Element, name: string) => element.getAttribute(name) ?? '';
        const marks = [...svg.querySelectorAll('path[data-series-id]')];
        const isBar = (mark: Element) => (mark.getAttribute('d') ?? '').includes('z');
        const labelsOf = (texts: readonly Element[]) =>
            texts.map((text) => {
                const box = text.getBoundingClientRect();
                return {
                    value: Number((text.textContent ?? '').replace('\u2212', '-').replaceAll(',', '')),
                    y: number(text, 'y'),
                    left: box.left - origin,
                    right: box.right - origin,
                    fontSize: Number(getComputedStyle(text).fontSize.replace('px', '')),
                };
            });
        const valueTexts = [...svg.querySelectorAll('text[text-anchor="end"]:not([data-unit]):not([transform])')];
        const units = [...svg.querySelectorAll('text[font-size="11"]')];
        const axis = [...svg.children].find(
            (element) => element.tagName === 'path' && ![...element.attributes].some(({ name }) => name.startsWith('data-')),
        );
        return {
            bars: Object.fromEntries(
                marks.filter(isBar).map((mark) => [
                    idOf(mark, 'data-series-id'),
                    [...(mark.getAttribute('d') ?? '').matchAll(/M([-\d.e]+),([-\d.e]+)h([\d.e]+)v([\d.e-]+)/g)].map(([, x, y, width, height]) => ({
                        x: Number(x),
                        y: Number(y),
                        width: Number(width),
                        height: Number(height),
                    })),
                ]),
            ),
            lines: Object.fromEntries(
                marks
                    .filter((mark) => !isBar(mark))
                    .map((mark) => {
                        const id = idOf(mark, 'data-series-id');
                        const vertices = [...(mark.getAttribute('d') ?? '').matchAll(/([ML])(-?[\d.e+-]+),(-?[\d.e+-]+)/g)];
                        const alone = [...svg.querySelectorAll(`[data-isolated-of="${id}"]`)].map((symbol) => {
                            if (symbol.tagName === 'circle') return { x: number(symbol, 'cx'), y: number(symbol, 'cy') };
                            const [, x, y] = /^M([\d.]+),([\d.]+)/.exec(symbol.getAttribute('d') ?? '') ?? [];
                            return { x: Number(x), y: Number(y) };
                        });
                        return [
                            id,
                            {
                                points: [...vertices.map(([, , x, y]) => ({ x: Number(x), y: Number(y) })), ...alone].sort((a, b) => a.x - b.x),
                                starts: [...vertices.filter(([, command]) => command === 'M').map(([, , x]) => Number(x)), ...alone.map(({ x }) => x)].sort(
                                    (a, b) => a - b,
                                ),
                            },
                        ];
                    }),
            ),
            periodCenters: [...(axis?.getAttribute('d') ?? '').matchAll(/M([\d.]+),/g)].map(([, x]) => Number(x)),
            labels: { left: labelsOf(valueTexts), right: labelsOf([...svg.querySelectorAll('text[data-axis="right"]')]) },
            unitFontSizes: units.map((unit) => Number(getComputedStyle(unit).fontSize.replace('px', ''))),
            halos: [...svg.querySelectorAll('[data-halo-of]')].map((halo) => idOf(halo, 'data-halo-of')),
            legend: Object.fromEntries(
                [...svg.querySelectorAll('[data-legend-of]')].map((entry) => [idOf(entry, 'data-legend-of'), entry.querySelector('text')?.firstChild?.textContent ?? '']),
            ),
        };
    });

/** Turns a value into a coordinate, as the labels of one axis show it. */
const scaleOf = (labels: ComboInspection['labels'][Side]) => {
    const [first, last] = [labels[0], labels.at(-1)];
    if (!first || !last || first === last) throw new Error('The axis has no labels');
    const slope = (last.y - first.y) / (last.value - first.value);
    return (value: number) => first.y + (value - first.value) * slope;
};

/** Every value stands in the place of its period, at the height that the labels of its own axis show. */
const expectValuesInPlace = (inspection: Inspection, drawn: ComboInspection, { series, periods }: Expected): void => {
    const scales = { left: scaleOf(drawn.labels.left), right: scaleOf(drawn.labels.right) };
    const plot = inspection.plot ?? { left: NaN, right: NaN, top: NaN, bottom: NaN };
    const hasBars = Object.values(series).some(({ type }) => type === 'bar');
    expect(drawn.periodCenters).toHaveLength(hasBars ? periods : 0);

    // Both columns label the same grid lines, and zero, where both have it, is on one of them.
    expect(drawn.labels.right.map(({ y }) => y)).toEqual(drawn.labels.left.map(({ y }) => y));
    const zeros = (['left', 'right'] as const).flatMap((side) => drawn.labels[side].filter(({ value }) => value === 0).map(({ y }) => y));
    expect(new Set(zeros).size).toBeLessThanOrEqual(1);
    for (const label of drawn.labels.left) expect(label.right, 'left label outside the plot').toBeLessThanOrEqual(plot.left);
    for (const label of drawn.labels.right) {
        expect(label.left, 'right label outside the plot').toBeGreaterThanOrEqual(plot.right);
        expect(label.right, 'right label inside the drawing').toBeLessThanOrEqual(inspection.drawing.width + EDGE_ROUNDING);
    }
    expect(drawn.unitFontSizes).toHaveLength(2);
    for (const size of drawn.unitFontSizes) expect(size).toBeLessThan(drawn.labels.left[0]?.fontSize ?? 0);

    for (const [id, { name, type, axis, values, cutBefore = [] }] of Object.entries(series)) {
        // A shortened entry keeps the axis.
        expect(drawn.legend[id]?.endsWith(`(${axis})`), `axis of ${id} in the legend`).toBe(true);
        if (!drawn.legend[id]?.includes('…')) expect(drawn.legend[id]).toBe(`${name} (${axis})`);
        const y = scales[axis];
        const present = values.flatMap((value, period) => (value === null ? [] : [{ value, period }]));

        if (type === 'bar') {
            const bars = drawn.bars[id] ?? [];
            expect(bars, `number of bars of ${id}`).toHaveLength(present.length);
            const periodWidth = (drawn.periodCenters[1] ?? NaN) - (drawn.periodCenters[0] ?? NaN);
            present.forEach(({ value, period }, index) => {
                const bar = bars[index] ?? { x: NaN, y: NaN, width: NaN, height: NaN };
                const center = drawn.periodCenters[period] ?? NaN;
                expect(bar.x, `${id} in ${String(period)}`).toBeGreaterThanOrEqual(center - periodWidth / 2);
                expect(bar.x + bar.width).toBeLessThanOrEqual(center + periodWidth / 2);
                if (value === 0) expect(bar.y + bar.height / 2).toBeCloseTo(y(0), 1);
                else if (value > 0) {
                    expect(bar.y + bar.height, `foot of ${id} in ${String(period)}`).toBeCloseTo(y(0), 1);
                    expect(bar.y).toBeCloseTo(Math.min(y(value), y(0) - 2), 1);
                } else {
                    expect(bar.y).toBeCloseTo(y(0), 1);
                    expect(bar.y + bar.height).toBeCloseTo(Math.max(y(value), y(0) + 2), 1);
                }
            });
        } else {
            const { points, starts } = drawn.lines[id] ?? { points: [], starts: [] };
            expect(points, `number of values of ${id}`).toHaveLength(present.length);
            const first = points[0]?.x ?? NaN;
            const last = points.at(-1)?.x ?? NaN;
            present.forEach(({ value, period }, index) => {
                const point = points[index] ?? { x: NaN, y: NaN };
                // Without bars, the months are placed by their time, between the first and the last of them.
                if (hasBars) expect(point.x, `${id} in ${String(period)}`).toBeCloseTo(drawn.periodCenters[period] ?? NaN, 1);
                else {
                    const time = (month: number) => Date.UTC(2025, month, 1);
                    const share = (time(period) - time(present[0]?.period ?? 0)) / (time(present.at(-1)?.period ?? 0) - time(present[0]?.period ?? 0));
                    expect(point.x, `${id} in ${String(period)}`).toBeCloseTo(first + (last - first) * share, 1);
                }
                expect(point.y, `${id} in ${String(period)}`).toBeCloseTo(y(value), 1);
                // Firefox reports the ends of the grid lines with the error of its single precision numbers.
                expect(point.x).toBeGreaterThanOrEqual(plot.left - 0.01);
                expect(point.x).toBeLessThanOrEqual(plot.right + 0.01);
            });
            // The line starts again after every period without a value, and where the series cuts it.
            const expectedStarts = present.filter(({ period }, index) => index === 0 || present[index - 1]?.period !== period - 1 || cutBefore.includes(period));
            expect(starts).toEqual(expectedStarts.map((start) => expect.closeTo(points[present.indexOf(start)]?.x ?? NaN, 1) as unknown));
        }
    }
    const lineIds = Object.entries(series).flatMap(([id, { type }]) => (type === 'line' ? [id] : []));
    expect(drawn.halos).toEqual(hasBars ? lineIds : []);
};

const widths: readonly ContainerWidth[] = [null, 480, 320, 160];

for (const variant of variants) {
    for (const orientation of labelOrientations) {
        for (const [key, expected] of Object.entries(expectations) as [keyof typeof expectations, Expected][]) {
            test(`${variant.name}: ${key} with ${orientation} labels reads every value from its own axis, at any width`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);
                await chart.chooseLabels(orientation);
                const names = Object.values(expected.series).map(({ name, axis }) => `${name} (${axis} axis, ${expected.units[axis]})`);

                for (const width of widths) {
                    await test.step(`${String(width ?? 'full')} px`, async () => {
                        await chart.setContainerWidth(width);
                        const inspection = await chart.inspect();

                        expect(inspection.drawing.label).toContain(`Combined chart of ${names.join(', ')}, 20`);
                        expectTextsApart(inspection, { allowShortened: width === 160 });
                        expectValuesInPlace(inspection, await inspectCombo(chart), expected);
                    });
                }
            });
        }
    }

    test(`${variant.name}: when every amount is missing, the ratios are still readable from the right axis`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        await chart.chooseData('combo-planned');
        const inspection = await chart.inspect();
        const drawn = await inspectCombo(chart);
        const y = scaleOf(drawn.labels.right);

        expect(drawn.labels.left).toEqual([]);
        expect(drawn.legend).toEqual({ plan: 'Plan (left, no data)', rate: 'Rate (right)' });
        expect(drawn.lines.rate?.points.map((point) => point.y)).toEqual([2.4, 3.1, 2.8, 3.6].map((value) => expect.closeTo(y(value), 1) as unknown));
        expectTextsApart(inspection);
    });

    test(`${variant.name}: cuts of a line over many bars are marked, and points are left out until they fit`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        await chart.chooseData('combo-dense' satisfies ComboDataKey);
        await chart.setShowPoints(true);
        await chart.setContainerWidth(480);
        const cuts = page.locator('#chart [data-cut-of="index"]');
        const points = page.locator('#chart [data-point-of="index"]');

        await expect(cuts).toHaveCount(1);
        await expect(points).toHaveCount(0);
        // The marks of the values are shown again for the margin of 12 months, which has room for them.
        await chart.chooseData('combo-margin');
        await chart.setContainerWidth(null);
        await expect(page.locator('#chart [data-point-of="margin"]')).toHaveCount(11);
    });

    test(`${variant.name}: the edge around a line over bars takes the background color that the application sets`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        await chart.chooseData('combo-margin');
        await chart.setShowPoints(true);
        const edges = () =>
            page.locator('#chart [data-halo-of="margin"], #chart [data-point-of="margin"]').evaluateAll((marks) => [...new Set(marks.map((mark) => getComputedStyle(mark).stroke))]);
        const background = await page.evaluate(() => {
            const probe = document.body.appendChild(document.createElement('div'));
            probe.style.color = 'Canvas';
            const color = getComputedStyle(probe).color;
            probe.remove();
            return color;
        });

        expect(await edges()).toEqual([background]);
        await page.addStyleTag({ content: 'main { --kurabe-chart-background: rgb(10, 20, 30); }' });
        expect(await edges()).toEqual(['rgb(10, 20, 30)']);
    });

    test(`${variant.name}: changing between the kinds of charts leaves one chart`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        for (const key of ['combo-margin', 'revenue', 'combo-units', 'bar-orders', 'combo-planned'] as const) await chart.chooseData(key);
        await expect(chart.svg).toHaveCount(1);
        expect((await chart.inspect()).drawing.label).toContain('Combined chart of Plan (left axis, million yen, no data), Rate (right axis, %), 20');
    });
}
