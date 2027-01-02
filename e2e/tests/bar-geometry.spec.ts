import { ChartPage, expect, labelOrientations, test, variants, type BarDataKey, type ContainerWidth, type Inspection } from './chart-page.ts';
import { readValueScale } from './expected.ts';
import { EDGE_ROUNDING, expectTextsApart } from './geometry.ts';

interface Expected {
    readonly unit: string;
    /** Labels of all periods, as they are written when there is room for them. */
    readonly periods: readonly string[];
    /** Values of each series by period. `null` is a period without a bar: a missing value or an absent row. */
    readonly series: Readonly<Record<string, { readonly name: string; readonly values: readonly (number | null)[] }>>;
}

const months = (year: number, count: number) =>
    Array.from({ length: count }, (_, index) => new Date(Date.UTC(year, index, 1)).toISOString().slice(0, 7));
const years = Array.from({ length: 10 }, (_, index) => String(2016 + index));

// The values are written out again here, so that a change in the playground is noticed by the tests.
const expectations: Readonly<Record<Exclude<BarDataKey, 'bar-empty'>, Expected>> = {
    'bar-profit': {
        unit: 'million yen',
        periods: months(2025, 12),
        series: { profit: { name: 'Profit', values: [420, 310, null, 0, -250, -120, 1, 290, null, 530, 610, 570] } },
    },
    'bar-orders': {
        unit: 'orders',
        periods: months(2024, 24),
        series: { orders: { name: 'Orders', values: Array.from({ length: 24 }, (_, month) => Math.round(820 + month * 11 + 160 * Math.sin(month / 2))) } },
    },
    'bar-plan': {
        unit: '%',
        periods: ['2025-01', '2025-04', '2025-07', '2025-10'],
        series: { plan: { name: 'Plan', values: [3, 4.5, 4, 5] }, actual: { name: 'Actual', values: [3.6, 2.8, -1.2, null] } },
    },
    'bar-segments': {
        unit: 'million yen',
        periods: years,
        series: Object.fromEntries(
            ['Retail', 'Foods', 'Energy', 'Logistics', 'Finance', 'Travel', 'Media'].map((name, index) => [
                name.toLowerCase(),
                {
                    name,
                    values: years.map((_, year) => {
                        if (year === index + 1) return null;
                        if (year === (index + 5) % 10) return 0;
                        return Math.round(460 - index * 60 + year * 9 + 70 * Math.sin(year * 1.3 + index * 2)) * (index > 4 && year > 5 ? -1 : 1);
                    }),
                },
            ]),
        ),
    },
    'bar-changed': {
        unit: 'million yen',
        periods: ['2018-03-31', '2019-03-31', '2019-12-31', '2020-12-31', '2021-12-31'],
        series: { sales: { name: 'Sales', values: [940, 1010, 780, 990, 1120] } },
    },
};

interface Bar {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

interface BarInspection {
    readonly bars: Readonly<Record<string, readonly Bar[]>>;
    /** Centers of all periods, from their marks on the axis. */
    readonly periodCenters: readonly number[];
    readonly legend: readonly { readonly id: string; readonly fill: string; readonly opacity: string; readonly barFill: string; readonly barOpacity: string }[];
    /** Extent of everything that is drawn for the values, as the browser reports it, relative to the drawing. */
    readonly extent: { readonly left: number; readonly right: number };
}

const inspectBars = (chart: ChartPage): Promise<BarInspection> =>
    chart.svg.evaluate((svg): BarInspection => {
        const marks = [...svg.querySelectorAll('path[data-series-id]')];
        const idOf = (element: Element, name: string) => element.getAttribute(name) ?? '';
        const axis = [...svg.children].find((element) => element.tagName === 'path' && !element.hasAttribute('data-series-id'));
        const origin = svg.getBoundingClientRect().left;
        const boxes = marks.map((mark) => mark.getBoundingClientRect()).filter(({ width }) => width > 0);
        return {
            bars: Object.fromEntries(
                marks.map((mark) => [
                    idOf(mark, 'data-series-id'),
                    [...(mark.getAttribute('d') ?? '').matchAll(/M([-\d.e]+),([-\d.e]+)h([\d.e]+)v([\d.e-]+)/g)].map(([, x, y, width, height]) => ({
                        x: Number(x),
                        y: Number(y),
                        width: Number(width),
                        height: Number(height),
                    })),
                ]),
            ),
            periodCenters: [...(axis?.getAttribute('d') ?? '').matchAll(/M([\d.]+),/g)].map(([, x]) => Number(x)),
            legend: [...svg.querySelectorAll('[data-legend-of]')].map((entry) => {
                const id = idOf(entry, 'data-legend-of');
                const sample = entry.querySelector('path');
                const mark = marks.find((candidate) => idOf(candidate, 'data-series-id') === id);
                if (!sample || !mark) throw new Error(`${id} has no bars or no sample.`);
                const [sampleStyle, markStyle] = [getComputedStyle(sample), getComputedStyle(mark)];
                return { id, fill: sampleStyle.fill, opacity: sampleStyle.fillOpacity, barFill: markStyle.fill, barOpacity: markStyle.fillOpacity };
            }),
            extent: { left: Math.min(...boxes.map(({ left }) => left)) - origin, right: Math.max(...boxes.map(({ right }) => right)) - origin },
        };
    });

const MIN_BAR_HEIGHT = 2;

/** Every bar stands in the place of its period and reaches from zero to its value, both read from the labels of the axes. */
const expectBarsInPlace = (inspection: Inspection, drawn: BarInspection, { periods, series }: Expected): void => {
    const y = readValueScale(inspection);
    const { periodCenters } = drawn;
    expect(periodCenters).toHaveLength(periods.length);
    const periodWidth = (periodCenters[1] ?? NaN) - (periodCenters[0] ?? NaN);

    for (const label of inspection.texts.filter(({ kind }) => kind === 'time')) {
        const index = periods.findIndex((period) => period === label.text || period.slice(0, 7) === label.text);
        expect(index, `period of the label "${label.text}"`).toBeGreaterThanOrEqual(0);
        expect(label.x, `position of the label "${label.text}"`).toBeCloseTo(periodCenters[index] ?? NaN, 1);
    }

    const ids = Object.keys(series);
    expect(Object.keys(drawn.bars)).toEqual(ids);
    ids.forEach((id, order) => {
        const expected = (series[id]?.values ?? []).flatMap((value, period) => (value === null ? [] : [{ value, period }]));
        const bars = drawn.bars[id] ?? [];
        expect(bars, `number of bars of ${id}`).toHaveLength(expected.length);
        expected.forEach(({ value, period }, index) => {
            const bar = bars[index] ?? { x: NaN, y: NaN, width: NaN, height: NaN };
            const name = `${id} in ${String(periods[period])}`;
            const center = periodCenters[period] ?? NaN;
            expect(bar.width, name).toBeGreaterThanOrEqual(2);
            expect(bar.x, name).toBeGreaterThanOrEqual(center - periodWidth / 2);
            expect(bar.x + bar.width, name).toBeLessThanOrEqual(center + periodWidth / 2);
            const next = drawn.bars[ids[order + 1] ?? '']?.find(({ x }) => Math.abs(x - center) <= periodWidth / 2 && x > center - periodWidth / 2);
            if (next) expect(bar.x + bar.width, `${name} before the next series`).toBeLessThanOrEqual(next.x);

            const [top, bottom] = [bar.y, bar.y + bar.height];
            if (value === 0) {
                expect((top + bottom) / 2, name).toBeCloseTo(y(0), 1);
                expect(bar.height, name).toBe(3);
            } else if (value > 0) {
                expect(bottom, name).toBeCloseTo(y(0), 1);
                expect(top, name).toBeCloseTo(Math.min(y(value), y(0) - MIN_BAR_HEIGHT), 1);
            } else {
                expect(top, name).toBeCloseTo(y(0), 1);
                expect(bottom, name).toBeCloseTo(Math.max(y(value), y(0) + MIN_BAR_HEIGHT), 1);
            }
        });
    });
};

const widths: readonly ContainerWidth[] = [null, 480, 320, 160];

for (const variant of variants) {
    for (const orientation of labelOrientations) {
        for (const [key, expected] of Object.entries(expectations) as [keyof typeof expectations, Expected][]) {
            test(`${variant.name}: ${key} with ${orientation} labels draws every value where the labels say, at any width`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);
                await chart.chooseLabels(orientation);
                const names = Object.values(expected.series).map(({ name }) => name);

                for (const width of widths) {
                    await test.step(`${String(width ?? 'full')} px`, async () => {
                        await chart.setContainerWidth(width);
                        const inspection = await chart.inspect();
                        const drawn = await inspectBars(chart);

                        // 70 bars, or a horizontal label for each of the uneven periods, need more than a narrow container.
                        const needsMore =
                            (width === 160 && key === 'bar-segments') || ((width === 160 || width === 320) && key === 'bar-changed' && orientation === 'horizontal');
                        if (needsMore) expect(inspection.drawing.width).toBeGreaterThan(inspection.available);
                        else expect(inspection.drawing.width).toBe(inspection.available);
                        expect(inspection.drawing.label).toContain(`Bar chart of ${names.join(', ')} (${expected.unit}), 20`);
                        expectTextsApart(inspection);
                        expectBarsInPlace(inspection, drawn, expected);
                        expect(drawn.extent.left).toBeGreaterThanOrEqual((inspection.plot?.left ?? NaN) - EDGE_ROUNDING);
                        expect(drawn.extent.right).toBeLessThanOrEqual((inspection.plot?.right ?? NaN) + EDGE_ROUNDING);
                        expect(drawn.legend.map(({ id }) => id)).toEqual(names.length > 1 ? Object.keys(expected.series) : []);
                        for (const { id, fill, opacity, barFill, barOpacity } of drawn.legend) {
                            expect([fill, opacity], `sample of ${id}`).toEqual([barFill, barOpacity]);
                        }
                    });
                }
            });
        }
    }

    test(`${variant.name}: bars without values show the empty state`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        await chart.chooseData('bar-empty');
        const inspection = await chart.inspect();

        expect(inspection.texts.map(({ text }) => text)).toEqual(['Nothing observed', '(%)', 'No data to show']);
        expectTextsApart(inspection);
    });

    test(`${variant.name}: a series keeps its color when the others are removed, and uses the color that is given`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        await chart.chooseData('bar-segments');
        const colors = async () => Object.fromEntries((await inspectBars(chart)).legend.map(({ id, barFill }) => [id, barFill]));
        const before = await colors();
        expect(new Set(Object.values(before)).size).toBe(7);

        await chart.arrange('reversed');
        expect(await colors()).toEqual(before);
        await chart.arrange('without-first');
        expect({ retail: before.retail, ...(await colors()) }).toEqual(before);

        await chart.arrange('all');
        await chart.colorFirst('rgb(10, 120, 130)');
        expect((await inspectBars(chart)).legend[0]).toMatchObject({ fill: 'rgb(10, 120, 130)', barFill: 'rgb(10, 120, 130)' });
    });

    test(`${variant.name}: changing between lines and bars leaves one chart`, async ({ page }) => {
        const chart = new ChartPage(page);
        await chart.open(variant);
        for (const key of ['bar-plan', 'revenue', 'bar-orders', 'mixed', 'bar-empty'] as const) await chart.chooseData(key);
        await expect(chart.svg).toHaveCount(1);
        expect((await chart.inspect()).drawing.label).toBe('Bar chart of Nothing observed (%), no data');
    });
}

test('an invalid color is explained, and the bars stay', async ({ page }) => {
    const chart = new ChartPage(page);
    await chart.open(variants[0]);
    await chart.chooseData('bar-plan');
    const before = await inspectBars(chart);

    await chart.colorFirst('not a color');
    await expect(page.locator('#message')).toContainText('series[0].color must be a CSS color, but received a string.');
    expect(await inspectBars(chart)).toEqual(before);
});
