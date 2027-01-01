import { describe, expect, it } from 'vitest';
import type { LineChartOptions, LinePoint, LineSeries } from './line-options.js';
import { planLineChart, type LinePlan } from './line-plan.js';
import { assignStyles, SERIES_STYLES, MAX_SERIES } from './series-style.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };

const month = (index: number, day = 1) => new Date(Date.UTC(2024, index, day));
const monthly = (values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, index) => ({ time: month(index), value }));
const seriesOf = (id: string, data: readonly LinePoint[] = monthly([1, 2, 3]), name = `Name of ${id}`): LineSeries => ({ id, name, data });
const chartOf = (series: readonly LineSeries[], rest: Partial<LineChartOptions> = {}): LineChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    ...rest,
});
const manySeries = (count: number) => Array.from({ length: count }, (_, index) => seriesOf(`s${String(index)}`));

const vertices = (path: string) =>
    [...path.matchAll(/[ML]([-\d.]+),([-\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
const lineOf = (plan: LinePlan, id: string) => {
    const line = plan.series.find((candidate) => candidate.id === id);
    if (!line) throw new Error(`${id} was not planned`);
    return line;
};

/** Reads positions back from the labels of the axes. */
const scalesOf = (plan: LinePlan) => {
    const between = (ticks: readonly { position: number; label: string }[], read: (label: string) => number) => {
        const [first, last] = [ticks[0], ticks.at(-1)];
        if (!first || !last) throw new Error('The axis has no ticks');
        const slope = (last.position - first.position) / (read(last.label) - read(first.label));
        return (at: number) => first.position + (at - read(first.label)) * slope;
    };
    return {
        x: between(plan.timeTicks, (label) => Date.parse(label)),
        y: between(plan.valueTicks, (label) => Number(label.replace('\u2212', '-').replaceAll(',', ''))),
    };
};

const expectAt = (plan: LinePlan, points: readonly { x: number; y: number }[], expected: readonly (readonly [Date, number])[]) => {
    const { x, y } = scalesOf(plan);
    expect(points).toHaveLength(expected.length);
    expected.forEach(([time, value], index) => {
        expect(points[index]?.x).toBeCloseTo(x(time.getTime()), 1);
        expect(points[index]?.y).toBeCloseTo(y(value), 1);
    });
};

describe('styles of the series', () => {
    it('has as many different colors, dash patterns and symbols as series it accepts', () => {
        expect(MAX_SERIES).toBe(7);
        for (const key of ['color', 'dashes', 'symbol'] as const) {
            expect(new Set(SERIES_STYLES.map((style) => style[key])).size, key).toBe(MAX_SERIES);
        }
    });

    it('has colors with a contrast of at least 3 to 1 on a light and on a dark page', () => {
        const luminance = (color: string) => {
            const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
                const channel = parseInt(color.slice(start, start + 2), 16) / 255;
                return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        };
        const contrast = (first: number, second: number) => (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);

        for (const { color } of SERIES_STYLES) {
            for (const background of ['#ffffff', '#1e1e1e', '#000000']) {
                expect(contrast(luminance(color), luminance(background)), `${color} on ${background}`).toBeGreaterThanOrEqual(3);
            }
        }
    });

    const assign = (ids: string, previous: ReadonlyMap<string, number> = new Map()) =>
        assignStyles(Array.from(ids, (id) => ({ id })), previous);

    it('gives each series a style of its own in the order of the series', () => {
        expect(Object.fromEntries(assign('abcdefg'))).toEqual({ a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6 });
    });

    it('keeps the style of each remaining series when others are moved, removed or added', () => {
        const first = assign('abcd');
        const reordered = assign('dbca', first);
        expect(reordered).toEqual(first);

        const removed = assign('bd', reordered);
        expect(Object.fromEntries(removed)).toEqual({ b: 1, d: 3 });

        const added = assign('xydbz', removed);
        expect(Object.fromEntries(added)).toEqual({ x: 0, y: 2, d: 3, b: 1, z: 4 });
    });

    it('gives the first style to a series that replaces all others', () => {
        expect(Object.fromEntries(assign('b', assign('a')))).toEqual({ b: 0 });
    });

    it('never gives two series the same style, however the series change', () => {
        let current: ReadonlyMap<string, number> = new Map();
        for (let step = 0; step < 300; step += 1) {
            const ids = Array.from({ length: 1 + (step % 7) }, (_, index) => String.fromCharCode(97 + ((step * 5 + index * 3) % 11)));
            const next = assign([...new Set(ids)].join(''), current);
            expect(new Set(next.values()).size).toBe(next.size);
            expect(Math.max(...next.values())).toBeLessThan(MAX_SERIES);
            for (const [id, style] of next) if (current.has(id)) expect(style).toBe(current.get(id));
            current = next;
        }
    });
});

describe('several series in one chart', () => {
    it('draws each series in its order with a style of its own', () => {
        const plan = planLineChart(chartOf(manySeries(7)), size, measureText);

        expect(plan.series.map(({ id }) => id)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6']);
        expect(plan.series.map(({ style }) => style)).toEqual(SERIES_STYLES);
    });

    it('uses the given color and keeps the dash pattern and the symbol that tell the line apart without color', () => {
        const [first, second] = manySeries(2) as [LineSeries, LineSeries];
        const plan = planLineChart(chartOf([first, { ...second, color: 'var(--brand)' }]), size, measureText);

        expect(plan.series[1]?.style).toEqual({ ...SERIES_STYLES[1], color: 'var(--brand)' });
    });

    it('places every series on the same axes, also when their times and missing values differ', () => {
        const plan = planLineChart(
            chartOf(
                [
                    seriesOf('a', [
                        { time: month(1), value: 10 },
                        { time: month(3), value: null },
                        { time: month(4), value: 30 },
                        { time: month(5), value: 40 },
                    ]),
                    seriesOf('b', [
                        { time: month(0, 15), value: -20 },
                        { time: month(2, 10), value: 5 },
                        { time: month(6, 20), value: null },
                        { time: month(7, 20), value: 12 },
                    ]),
                ],
            ),
            size,
            measureText,
        );

        expectAt(plan, vertices(lineOf(plan, 'a').path), [[month(4), 30], [month(5), 40]]);
        expectAt(plan, lineOf(plan, 'a').isolated, [[month(1), 10]]);
        expectAt(plan, vertices(lineOf(plan, 'b').path), [[month(0, 15), -20], [month(2, 10), 5]]);
        expectAt(plan, lineOf(plan, 'b').isolated, [[month(7, 20), 12]]);
        const { x } = scalesOf(plan);
        expect(x(month(0, 15).getTime())).toBeCloseTo(plan.plot.left, 1);
        expect(x(month(7, 20).getTime())).toBeCloseTo(plan.plot.right, 1);
    });

    it('places a series the same way whatever the order of the series is', () => {
        const series = [seriesOf('a', monthly([5, 6, 7])), seriesOf('b', monthly([null, 90, 3, 2])), seriesOf('c', monthly([1]))];
        const [forward, backward] = [series, [...series].reverse()].map((order) => planLineChart(chartOf(order), size, measureText));

        for (const { id, path, isolated } of forward?.series ?? []) expect(lineOf(backward as LinePlan, id)).toMatchObject({ path, isolated });
    });

    it('cuts each series at its own absent months when the interval is monthly', () => {
        const rows = (months: readonly number[]) => months.map((index) => ({ time: month(index), value: index }));
        const plan = planLineChart(
            chartOf([seriesOf('a', rows([0, 1, 3, 4])), seriesOf('b', rows([0, 1, 2, 3, 4]))], { observationInterval: 'month' }),
            size,
            measureText,
        );

        expect(lineOf(plan, 'a').path.split(/(?=M)/)).toHaveLength(2);
        expect(lineOf(plan, 'b').path.split(/(?=M)/)).toHaveLength(1);
    });

    it('does not label the time axis finer than the observations of a series when two series are observed on different days', () => {
        const rows = (day: number) => Array.from({ length: 6 }, (_, index) => ({ time: month(index, day), value: index }));
        const plan = planLineChart(chartOf([seriesOf('a', rows(1)), seriesOf('b', rows(2))]), { ...size, width: 2000 }, measureText);

        expect(plan.timeTicks.map(({ label }) => label)).toEqual(['2024-01', '2024-02', '2024-03', '2024-04', '2024-05', '2024-06']);
    });

    it('labels both ends of the period when each series has a single row', () => {
        const plan = planLineChart(
            chartOf([seriesOf('a', [{ time: month(0), value: 1 }]), seriesOf('b', [{ time: month(4), value: 2 }])]),
            size,
            measureText,
        );

        expect(plan.timeTicks.map(({ label }) => label)).toEqual(['2024-01', '2024-05']);
        expect(plan.series.map(({ isolated }) => isolated.length)).toEqual([1, 1]);
    });

    it('labels the date when the only rows of all series are at the same time', () => {
        const plan = planLineChart(chartOf([seriesOf('a', monthly([1])), seriesOf('b', monthly([2]))]), size, measureText);

        expect(plan.timeTicks.map(({ label }) => label)).toEqual(['2024-01-01']);
    });

    it.each([
        ['no rows', []],
        ['only missing values', monthly([null, null, null])],
    ])('draws the other series and says in the legend which one has %s', (_, data) => {
        const plan = planLineChart(chartOf([seriesOf('a', data, 'Empty'), seriesOf('b', monthly([1, 2, 3]), 'Full')]), size, measureText);

        expect(plan.emptyMessage).toBeUndefined();
        expect(plan.series.map(({ label, hasValue }) => [label, hasValue])).toEqual([['Empty (no data)', false], ['Full', true]]);
        expect(lineOf(plan, 'a')).toMatchObject({ path: '', isolated: [] });
        expect(vertices(lineOf(plan, 'b').path)).toHaveLength(3);
    });

    it('shows one empty state when no series has a value', () => {
        const plan = planLineChart(chartOf([seriesOf('a', [], 'A'), seriesOf('b', monthly([null]), 'B')]), size, measureText);

        expect(plan.emptyMessage).toBe('No data to show');
        expect(plan.series.map(({ label }) => label)).toEqual(['A', 'B']);
    });
});

describe('legend', () => {
    const SAMPLE = 54;
    const ROW = 18;

    /** Checks that no entry of the legend touches another one, the unit, the plot or an edge. */
    const expectLegendApart = (plan: LinePlan) => {
        expect(plan.hasLegend).toBe(true);
        const boxes = plan.series.map(({ label, labelAt }) => ({
            left: labelAt.x,
            right: labelAt.x + SAMPLE + measureText(label),
            baseline: labelAt.y,
        }));
        boxes.forEach((box, index) => {
            expect(box.left).toBeGreaterThanOrEqual(0);
            expect(box.right).toBeLessThanOrEqual(plan.width);
            expect(plan.unitY - box.baseline).toBeGreaterThanOrEqual(ROW);
            for (const other of boxes.slice(index + 1)) {
                const apart = Math.abs(box.baseline - other.baseline) >= ROW || box.right < other.left || other.right < box.left;
                expect(apart).toBe(true);
            }
        });
        expect(plan.plot.top).toBeGreaterThan(plan.unitY + 4);
    };

    it('is shown for two or more series, and one series keeps its name as the title', () => {
        expect(planLineChart(chartOf(manySeries(1)), size, measureText).hasLegend).toBe(false);
        expect(planLineChart(chartOf(manySeries(2)), size, measureText).hasLegend).toBe(true);
    });

    it('wraps into as many rows as it needs and never reaches the plot, at any width and number of series', () => {
        for (const count of [2, 3, 7]) {
            for (const labelOrientation of ['horizontal', 'slanted'] as const) {
                for (let width = 160; width <= 1200; width += 13) {
                    const plan = planLineChart(chartOf(manySeries(count), { timeAxis: { labelOrientation } }), { ...size, width }, measureText);
                    expectLegendApart(plan);
                    expect(plan.plot.bottom - plan.plot.top).toBeGreaterThanOrEqual(40);
                }
            }
        }
    });

    it('shortens a long name but not the note that the series has no data', () => {
        const name = 'A very long name that does not fit';
        const plan = planLineChart(chartOf([seriesOf('a', [], name), seriesOf('b')]), { ...size, width: 200 }, measureText);

        expect(plan.series[0]?.label).toMatch(/^A very.*… \(no data\)$/);
        expect(plan.series[0]?.name).toBe(name);
        expectLegendApart(plan);
    });

    it('measures the note together with the name, because browsers ignore the space at the start of a text', () => {
        const measure = (text: string) => text.trimStart().length * 7;
        for (let width = 150; width < 260; width += 1) {
            const plan = planLineChart(chartOf([seriesOf('a', [], 'A long series name'), seriesOf('b')]), { ...size, width }, measure);
            expect(SAMPLE + measure(plan.series[0]?.label ?? '')).toBeLessThanOrEqual(width);
        }
    });

    it.each([
        [
            'in the middle',
            ['Cash flow from operating activities', 'Cash flow from investing activities', 'Cash flow from financing'],
            [/^…operating.*…$/, /^…investing.*…$/, /^…(from )?financing$/],
        ],
        [
            'at the end',
            ['Forecast of the revenue for 2024', 'Forecast of the revenue for 2025'],
            [/^….*for 2024$/, /^….*for 2025$/],
        ],
        ['after a shared joined emoji', ['\u{1F468}\u200D\u{1F469} '.repeat(8) + 'north', '\u{1F468}\u200D\u{1F469} '.repeat(8) + 'south'], [/north$/, /south$/]],
    ])('shows where long names that start alike differ: %s', (_, names, expected) => {
        const plan = planLineChart(
            chartOf(names.map((name, index) => seriesOf(String(index), monthly([1, 2]), name))),
            { ...size, width: 160 },
            measureText,
        );

        plan.series.forEach(({ label }, index) => { expect(label).toMatch(expected[index] as RegExp); });
        expectLegendApart(plan);
    });

    it('shows where names differ also when only one of them has the note', () => {
        const names = ['Cash flow from operating activities', 'Cash flow from investing activities'];
        for (let width = 185; width <= 330; width += 5) {
            const plan = planLineChart(
                chartOf(names.map((name, index) => seriesOf(String(index), index === 0 ? [] : monthly([1, 2]), name))),
                { ...size, width },
                measureText,
            );
            const [empty, full] = plan.series.map(({ label }) => label);
            expect(empty, `width ${String(width)}`).toMatch(/(from |… ?)o.* \(no data\)$/);
            expect(full, `width ${String(width)}`).toMatch(/(from |… ?)i/);
            expectLegendApart(plan);
        }
    });

    it.each([
        ['the start of it is the whole name of another series', ['Revenue', 'Revenue from overseas subsidiaries'], /^Revenue from.*…$/],
        ['nothing is left of the name of another series', ['', 'Revenue from overseas subsidiaries'], /^Revenue.*…$/],
    ])('keeps the start of a long name when %s', (_, [other = '', long = ''], expected) => {
        for (const width of [160, 180, 200]) {
            // A name of one wide character cannot be shown at all.
            const measure = (text: string) => (text.includes('\u{1F4C8}') ? 1000 : measureText(text));
            const plan = planLineChart(
                chartOf([seriesOf('a', monthly([1, 2]), other || '\u{1F4C8}'), seriesOf('b', monthly([1, 2]), long)]),
                { ...size, width },
                measure,
            );
            expect(plan.series[1]?.label).toMatch(expected);
        }
    });

    it('does not cut the note off in a narrow chart, but asks for more width', () => {
        const options = chartOf([seriesOf('a', []), seriesOf('b')]);
        const needed = SAMPLE + measureText('… (no data)');

        expect(() => planLineChart(options, { ...size, width: needed - 1 }, measureText)).toThrow(
            'width is too small to draw the line next to its labels. Pass at least 1 more pixels.',
        );
        expectLegendApart(planLineChart(options, { ...size, width: needed }, measureText));
        expectLegendApart(planLineChart(options, { ...size, width: 60, canWiden: true }, measureText));

        // The axes need even more room here, so the error names what is enough for both.
        const large = chartOf([seriesOf('a', []), seriesOf('b', monthly([1e15, 2e15]))]);
        const plan = (width: number) => () => planLineChart(large, { ...size, width }, measureText);
        let message = '';
        try {
            plan(60)();
        } catch (error) {
            message = (error as Error).message;
        }
        expect(message).toContain('width is too small');
        expect(plan(60 + Number(/at least (\d+)/.exec(message)?.[1]))).not.toThrow();
    });

    it('uses the whole width when the labels of the axes make the chart wider than its container', () => {
        const large = (id: string, name: string) => seriesOf(id, monthly([1_000_000_000_000, 1_200_000_000_000]), name);
        const options = chartOf([large('a', 'Name of 20 letters a'), large('b', 'Name of 20 letters b')]);
        const plan = planLineChart(options, { width: 160, height: 320, canWiden: true }, measureText);

        expect(plan.width).toBeGreaterThan(SAMPLE + 20 * 7);
        expect(plan.series.map(({ label }) => label)).toEqual(['Name of 20 letters a', 'Name of 20 letters b']);
        expectLegendApart(plan);
    });

    it('makes an automatic width wider when the legend leaves no height for the lines', () => {
        const options = chartOf(manySeries(7));
        const short = { width: 160, height: 190 };

        expect(() => planLineChart(options, short, measureText)).toThrow('height is too small');
        const plan = planLineChart(options, { ...short, canWiden: true }, measureText);
        expect(plan.width).toBeGreaterThan(160);
        expect(plan.plot.bottom - plan.plot.top).toBeGreaterThanOrEqual(40);
        expectLegendApart(plan);
        expect(() => planLineChart(options, { ...short, width: plan.width - 1 }, measureText)).toThrow('height is too small');
    });

    it('can follow any narrower width once it has been drawn at a wider one', () => {
        for (const labelOrientation of ['horizontal', 'slanted'] as const) {
            for (const data of [monthly([1, 2, 3]), monthly([null])]) {
                const options = chartOf(
                    manySeries(7).map((series) => ({ ...series, data })),
                    { timeAxis: { labelOrientation } },
                );
                for (const height of [150, 170, 190, 240]) {
                    planLineChart(options, { width: 1600, height, canWiden: true }, measureText);
                    for (let width = 160; width < 1600; width += 31) {
                        expect(() => planLineChart(options, { width, height, canWiden: true }, measureText)).not.toThrow();
                    }
                }
            }
        }
    });

    it('says how much taller the chart must be', () => {
        const options = chartOf(manySeries(7));
        const plan = (height: number) => () => planLineChart(options, { width: 160, height }, measureText);
        let message = '';
        try {
            plan(150)();
        } catch (error) {
            message = (error as Error).message;
        }
        const missing = Number(/at least (\d+) more/.exec(message)?.[1]);

        expect(plan(150 + missing)).not.toThrow();
        expect(plan(150 + missing - 1)).toThrow('height is too small');
    });
});
