import { describe, expect, it } from 'vitest';
import type { BarPoint } from './bar-options.js';
import { planBarChart } from './bar-plan.js';
import type { ComboBarSeries, ComboChartOptions, ComboLineSeries, ComboSeries } from './combo-options.js';
import { planComboChart, type ComboPlan } from './combo-plan.js';
import { planLineChart } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const near = (value: number, digits: number) => expect.closeTo(value, digits) as number;
const size = { width: 704, height: 320 };

const at = (year: number, month = 0, day = 1) => new Date(Date.UTC(year, month, day));
const monthly = (values: readonly (number | null)[], start = 0): BarPoint[] =>
    values.map((value, index) => ({ time: at(2024, start + index), value }));
const monthEnds = (values: readonly (number | null)[]): BarPoint[] => values.map((value, index) => ({ time: at(2024, index + 1, 0), value }));
const barsOn = (axis: 'left' | 'right', data: readonly BarPoint[], id = 'sales'): ComboBarSeries => ({ type: 'bar', axis, id, name: `Name of ${id}`, data });
const lineOn = (axis: 'left' | 'right', data: readonly BarPoint[], rest: Partial<ComboLineSeries> = {}): ComboLineSeries => ({
    type: 'line',
    axis,
    id: 'margin',
    name: 'Name of margin',
    data,
    ...rest,
});
const chartOf = (series: readonly ComboSeries[], rest: Partial<ComboChartOptions> = {}): ComboChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    rightValueAxis: { unit: '%' },
    ...rest,
});
const planOf = (series: readonly ComboSeries[], rest: Partial<ComboChartOptions> = {}, width = size.width, canWiden = false) =>
    planComboChart(chartOf(series, rest), { ...size, width, canWiden }, measureText);

const seriesOfPlan = (plan: ComboPlan, id: string) => {
    const found = plan.series.find((series) => series.id === id);
    if (!found) throw new Error(`${id} is not planned`);
    return found;
};
const barsOf = (plan: ComboPlan, id = 'sales') => {
    const found = seriesOfPlan(plan, id);
    if (found.type !== 'bar') throw new Error(`${id} is not drawn as bars`);
    return found.bars;
};
const lineOf = (plan: ComboPlan, id = 'margin') => {
    const found = seriesOfPlan(plan, id);
    if (found.type !== 'line') throw new Error(`${id} is not drawn as a line`);
    return found;
};
const verticesOf = (path: string) => [...path.matchAll(/([ML])(-?[\d.e+-]+),(-?[\d.e+-]+)/g)].map(([, command, x, y]) => ({ command, x: Number(x), y: Number(y) }));
const centerOf = ({ x, width }: { x: number; width: number }) => x + width / 2;
const valueOf = (label: string) => Number(label.replace('\u2212', '-').replaceAll(',', ''));
/** Reads coordinates back from the labels of one value axis. */
const scaleOf = (ticks: ComboPlan['valueTicks']) => {
    const [first, last] = [ticks[0], ticks.at(-1)];
    if (!first?.label || !last?.label) throw new Error('The axis has no labelled ticks');
    const slope = (last.position - first.position) / (valueOf(last.label) - valueOf(first.label));
    return (value: number) => first.position + (value - valueOf(first.label)) * slope;
};

describe('bars and a line of the same periods', () => {
    const amounts = [420, 310, 280, 500, 530, 610];
    const ratios = [4.2, 3.1, -0.8, 2.9, 4.8, 5.3];

    it.each([
        ['with rows on the same days', monthly(amounts), monthly(ratios), {}],
        ['with a line on the last days of the months', monthly(amounts), monthEnds(ratios), { observationInterval: 'month' as const }],
        ['with bars on the last days of the months', monthEnds(amounts), monthly(ratios), { observationInterval: 'month' as const }],
        ['with both on the last days of the months', monthEnds(amounts), monthEnds(ratios), {}],
    ])('puts each point of the line in the middle of the bar of its period %s', (_, bars, line, rest) => {
        const plan = planOf([barsOn('left', bars), lineOn('right', line)], rest);
        const vertices = verticesOf(lineOf(plan).path);

        expect(vertices).toHaveLength(6);
        vertices.forEach((vertex, index) => {
            expect(Math.abs(vertex.x - centerOf(barsOf(plan)[index] ?? { x: NaN, width: NaN }))).toBeLessThanOrEqual(1);
            // The path is written with three decimals.
            expect(vertex.x).toBeCloseTo(plan.periodTicks[index] ?? NaN, 2);
        });
    });

    it('reads every value from the labels of its own axis', () => {
        const plan = planOf([barsOn('left', monthly(amounts)), lineOn('right', monthly(ratios))]);
        const [left, right] = [scaleOf(plan.valueTicks), scaleOf(plan.rightTicks)];

        barsOf(plan).forEach((bar, index) => {
            expect(bar.y).toBeCloseTo(left(amounts[index] ?? NaN), 6);
            expect(bar.y + bar.height).toBeCloseTo(left(0), 6);
        });
        verticesOf(lineOf(plan).path).forEach((vertex, index) => {
            expect(vertex.y).toBeCloseTo(right(ratios[index] ?? NaN), 2);
        });
        expect(plan.rightTicks.map(({ position }) => position)).toEqual(plan.valueTicks.map(({ position }) => position));
        expect(left(0)).toBeCloseTo(right(0), 6);
        expect(plan.zeroY).toBeCloseTo(left(0), 6);
    });

    it('keeps the line over its periods when rows are absent on one side or the other', () => {
        const plan = planOf(
            [barsOn('left', monthly(amounts).filter((_, index) => index !== 2)), lineOn('right', monthly(ratios).filter((_, index) => index !== 4))],
            { observationInterval: 'month' },
        );
        const line = lineOf(plan);

        expect(plan.periodTicks).toHaveLength(6);
        // May has no row, so the line is cut there and June stands alone.
        expect(verticesOf(line.path).map(({ command }) => command)).toEqual(['M', 'L', 'L', 'L']);
        expect(verticesOf(line.path).map(({ x }) => x)).toEqual(plan.periodTicks.slice(0, 4).map((tick) => near(tick, 2)));
        expect(line.isolated.map(({ x }) => x)).toEqual([near(plan.periodTicks[5] ?? NaN, 6)]);
        expect(barsOf(plan).map(centerOf).map((center) => plan.periodTicks.findIndex((tick) => Math.abs(tick - center) <= 1))).toEqual([0, 1, 3, 4, 5]);
    });

    it('cuts the line in a year without a row when the periods are years', () => {
        const years = (values: readonly number[], skip: number): BarPoint[] =>
            values.map((value, index) => ({ time: at(2016 + index, 2, 31), value })).filter((_, index) => index !== skip);
        const plan = planOf([barsOn('left', years(amounts, -1)), lineOn('right', years(ratios, 3))], { observationInterval: 'year' });

        expect(verticesOf(lineOf(plan).path).map(({ command }) => command)).toEqual(['M', 'L', 'L', 'M', 'L']);
    });

    it.each(['Asia/Tokyo', 'Europe/London', 'America/New_York', 'Pacific/Auckland'])('aligns dates that were both made as local midnight in %s', (timeZone) => {
        const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
        const local = (month: number) => {
            const noon = at(2024, month, 1);
            const offset = /GMT([+-]\d\d):(\d\d)/.exec(zone.format(noon));
            const minutes = offset ? Number(offset[1]) * 60 + Math.sign(Number(offset[1])) * Number(offset[2]) : 0;
            return new Date(noon.getTime() - minutes * 60_000);
        };
        const rows = Array.from({ length: 12 }, (_, month) => ({ time: local(month), value: month + 1 }));
        // In London, UTC puts two of these dates into one month, so every period keeps its label and needs more room.
        const plan = planOf([barsOn('left', rows), lineOn('right', rows)], {}, size.width, true);

        expect(verticesOf(lineOf(plan).path).map(({ x }) => x)).toEqual(plan.periodTicks.map((tick) => near(tick, 2)));
    });

    it('stands the bars of several series side by side around the point of the line', () => {
        const plan = planOf([barsOn('left', monthly(amounts)), lineOn('right', monthly(ratios)), barsOn('left', monthly(amounts), 'costs')]);
        const [first, second] = [barsOf(plan)[1], barsOf(plan, 'costs')[1]];
        const middle = ((first?.x ?? NaN) + (second?.x ?? NaN) + (second?.width ?? NaN)) / 2;

        expect(second?.x).toBeGreaterThanOrEqual((first?.x ?? NaN) + (first?.width ?? NaN));
        expect(Math.abs(middle - (verticesOf(lineOf(plan).path)[1]?.x ?? NaN))).toBeLessThanOrEqual(1);
    });

    it('chooses the same labels as a bar chart of the same periods', () => {
        const rows = monthly(Array.from({ length: 30 }, (_, month) => month + 1));
        const plan = planOf([barsOn('left', rows), lineOn('right', rows)]);
        const bars = planBarChart({ series: [{ id: 'a', name: 'A', data: rows }], valueAxis: { unit: 'yen' } }, size, measureText);

        expect(plan.timeTicks.map(({ label }) => label)).toEqual(bars.timeTicks.map(({ label }) => label));
    });
});

describe('the two value axes', () => {
    const months = monthly([1, 2, 3]);

    it.each([
        ['negative bars', [-400, 250, 600], [40, 42, 45]],
        ['a negative line', [400, 250, 600], [-4, -2, -1]],
        ['both crossing zero', [-400, 250, 600], [-4, 2, 5]],
        ['only negative bars and a positive line', [-400, -250, -600], [4, 2, 5]],
    ])('keeps zero on the axis of the bars, on the same line as any zero of the other axis, for %s', (_, amounts, ratios) => {
        const plan = planOf([barsOn('left', monthly(amounts)), lineOn('right', monthly(ratios))]);
        const zeroIn = (ticks: ComboPlan['valueTicks']) => ticks.find(({ label }) => valueOf(label) === 0)?.position;

        expect(zeroIn(plan.valueTicks)).toBeCloseTo(plan.zeroY, 6);
        if (zeroIn(plan.rightTicks) !== undefined) expect(zeroIn(plan.rightTicks)).toBeCloseTo(plan.zeroY, 6);
        if (Math.min(...ratios) < 0 && Math.max(...ratios) > 0) expect(zeroIn(plan.rightTicks)).toBeDefined();
        const right = scaleOf(plan.rightTicks);
        verticesOf(lineOf(plan).path).forEach((vertex, index) => {
            expect(vertex.y).toBeCloseTo(right(ratios[index] ?? NaN), 2);
        });
    });

    it('also keeps zero when the bars are on the right and the line is on the left', () => {
        const plan = planOf([barsOn('right', monthly([100, -50, 80])), lineOn('left', monthly([40, 42, 45]))]);

        expect(plan.rightTicks.map(({ label }) => valueOf(label))).toContain(0);
        expect(plan.zeroY).toBeCloseTo(scaleOf(plan.rightTicks)(0), 6);
    });

    it.each([
        ['differ only by rounding', [0.3, 0.1 + 0.2, 0.3]],
        ['are too close to zero to tell apart', [0, 1e-320, 0]],
    ])('labels each grid line differently when the values of a line %s', (_, ratios) => {
        for (const series of [[barsOn('left', months), lineOn('right', monthly(ratios))], [lineOn('right', monthly(ratios))]]) {
            const labels = planOf(series).rightTicks.map(({ label }) => label);

            expect(new Set(labels).size).toBe(labels.length);
            expect(Math.max(...labels.map((label) => label.length))).toBeLessThan(8);
        }
    });

    it('does not fail for bars that are too close to zero to tell apart', () => {
        expect(() => planOf([barsOn('left', monthly([0, 1e-320])), lineOn('right', monthly([1, 2]))])).not.toThrow();
    });

    it('still shows a small difference between large values', () => {
        const plan = planOf([barsOn('left', months), lineOn('right', monthly([1e12, 1e12 + 500, 1e12]))], {}, 704, true);
        const [first, second] = verticesOf(lineOf(plan).path);

        expect((first?.y ?? 0) - (second?.y ?? 0)).toBeGreaterThan(50);
    });

    it('shows both units, and drops neither when the chart is narrow', () => {
        const plan = planOf([barsOn('left', months), lineOn('right', months)], {}, 160);

        expect([plan.unitLabel, plan.rightUnitLabel]).toEqual(['(million yen)', '(%)']);
    });

    it('shortens units that do not fit next to each other', () => {
        const plan = planOf([barsOn('left', months), lineOn('right', months)], { rightValueAxis: { unit: 'percentage points against the plan' } }, 240);

        expect(measureText(plan.unitLabel) + measureText(plan.rightUnitLabel)).toBeLessThanOrEqual(plan.width);
        expect(plan.unitLabel).toBe('(million yen)');
        expect(plan.rightUnitLabel.endsWith('…')).toBe(true);
    });

    it.each([
        ['the bars', [null, null, null], [4, 2, 5]],
        ['the line', [400, 250, 600], [null, null, null]],
    ])('leaves the other side readable when every value of %s is missing', (_, amounts, ratios) => {
        const plan = planOf([barsOn('left', monthly(amounts)), lineOn('right', monthly(ratios))]);
        const [empty, filled] = amounts[0] === null ? [plan.valueTicks, plan.rightTicks] : [plan.rightTicks, plan.valueTicks];

        expect(empty.map(({ label }) => label).filter(Boolean)).toEqual([]);
        expect(filled.map(({ label }) => label).filter(Boolean).length).toBeGreaterThanOrEqual(2);
        expect([plan.unit, plan.rightUnit]).toEqual(['million yen', '%']);
        expect(plan.series.map(({ label }) => label)).toEqual(
            amounts[0] === null ? ['Name of sales (left, no data)', 'Name of margin (right)'] : ['Name of sales (left)', 'Name of margin (right, no data)'],
        );
        const scale = scaleOf(filled);
        if (amounts[0] === null) expect(verticesOf(lineOf(plan).path).map(({ y }) => y)).toEqual([4, 2, 5].map((value) => near(scale(value), 2)));
        else expect(barsOf(plan).map(({ y }) => y)).toEqual([400, 250, 600].map((value) => near(scale(value), 6)));
    });

    it('has no unit on a side without a series', () => {
        const plan = planOf([lineOn('right', months)]);

        expect([plan.unitLabel, plan.rightUnitLabel]).toEqual(['', '(%)']);
        expect(plan.valueTicks.map(({ label }) => label).filter(Boolean)).toEqual([]);
        expect(plan.valueTicks.map(({ position }) => position)).toEqual(plan.rightTicks.map(({ position }) => position));
    });

    it('names the axis of every series in its legend, also of a single one', () => {
        expect(planOf([lineOn('right', months)]).series.map(({ label }) => label)).toEqual(['Name of margin (right)']);
        expect(planOf([lineOn('right', months)]).hasLegend).toBe(true);
        const oneSide = { series: [barsOn('left', months), lineOn('left', months)], valueAxis: { unit: 'yen' } };
        expect(planComboChart(oneSide, size, measureText).series.map(({ label }) => label)).toEqual(['Name of sales (left)', 'Name of margin (left)']);
    });

    it('keeps the axis in a shortened legend entry', () => {
        const long = { ...lineOn('right', months), name: 'A very long name of a ratio that cannot fit into a narrow chart' };
        const [entry] = planOf([long], {}, 200).series;

        expect(entry?.label.endsWith('… (right)')).toBe(true);
    });

    it.each([160, 240, 320, 704])('keeps both columns of labels outside the plot at %i px', (width) => {
        const plan = planOf([barsOn('left', monthly([1_200_000, 900_000, 1_100_000])), lineOn('right', monthly([12.5, -3.5, 40]))], {}, width, true);
        const widest = (ticks: ComboPlan['valueTicks']) => Math.max(...ticks.map(({ label }) => measureText(label)));

        expect(plan.plot.left).toBeGreaterThanOrEqual(widest(plan.valueTicks) + 16);
        expect(plan.width - plan.plot.right).toBeGreaterThanOrEqual(widest(plan.rightTicks) + 16);
        for (const { x, width: barWidth } of barsOf(plan)) {
            expect(x).toBeGreaterThanOrEqual(plan.plot.left);
            expect(x + barWidth).toBeLessThanOrEqual(plan.plot.right);
        }
    });

    it('shows the empty state when no series has a value', () => {
        const plan = planOf([barsOn('left', monthly([null])), lineOn('right', [])]);

        expect(plan.emptyMessage).toBe('No data to show');
        expect([plan.valueTicks, plan.rightTicks, plan.periodTicks, plan.timeTicks]).toEqual([[], [], [], []]);
    });
});

describe('lines in a combined chart', () => {
    const narrow = (line: ComboLineSeries, rest: Partial<ComboChartOptions> = {}) =>
        planOf([barsOn('left', monthly(Array.from({ length: 24 }, () => 1))), line], rest, 160, true);

    it('marks every point only when asked and when they stand far enough apart', () => {
        const rows = monthly([1, 2, 3]);
        const line = lineOn('right', rows);
        const bars = barsOn('left', rows);

        expect(lineOf(planOf([bars, line])).points).toEqual([]);
        expect(lineOf(planOf([bars, line], { showPoints: true })).points).toHaveLength(3);
        expect(lineOf(narrow(lineOn('right', monthly(Array.from({ length: 24 }, () => 2))), { showPoints: true })).points).toEqual([]);
    });

    it('cuts before a break, and marks a cut that is too narrow to see', () => {
        const line = lineOn('right', monthly(Array.from({ length: 24 }, () => 2)), { breakBefore: [at(2024, 12)] });
        const wide = lineOf(planOf([barsOn('left', monthly(Array.from({ length: 24 }, () => 1))), line]));
        const dense = lineOf(narrow(line));

        expect(verticesOf(wide.path).filter(({ command }) => command === 'M')).toHaveLength(2);
        expect(wide.cutMarks).toEqual([]);
        expect(dense.cutMarks).toHaveLength(1);
    });

    it('draws a value with no neighbour as a point', () => {
        const plan = planOf([barsOn('left', monthly([1, 2, 3])), lineOn('right', monthly([null, 5, null]))]);

        expect(lineOf(plan).path).toBe('');
        expect(lineOf(plan).isolated.map(({ x }) => x)).toEqual([near(plan.periodTicks[1] ?? NaN, 6)]);
    });
});

describe('lines of two units without bars', () => {
    const prices = [3000, 3100, 3050].map((value, index) => ({ time: [at(2024), at(2024, 1), at(2024, 6)][index] ?? at(2024), value }));
    const ratios = prices.map(({ time }, index) => ({ time, value: [10, 12, 11][index] ?? null }));
    const series = [lineOn('left', prices, { id: 'price', name: 'Price' }), lineOn('right', ratios)];

    it('places the observations by their time, as a line chart does', () => {
        const plan = planOf(series);
        const line = planLineChart({ series: [{ id: 'price', name: 'Price', data: prices }], valueAxis: { unit: 'yen' } }, size, measureText);
        const shares = (vertices: readonly { x: number }[], { left, right }: ComboPlan['plot']) => vertices.map(({ x }) => (x - left) / (right - left));

        expect(plan.periodTicks).toEqual([]);
        expect(shares(verticesOf(lineOf(plan, 'price').path), plan.plot)).toEqual(
            shares(verticesOf(line.series[0]?.path ?? ''), line.plot).map((share) => near(share, 3)),
        );
        expect(plan.timeTicks.map(({ label }) => label)).toContain('2024-04');
    });

    it('gives each axis its own range with the same grid lines', () => {
        const plan = planOf(series);
        const [left, right] = [scaleOf(plan.valueTicks), scaleOf(plan.rightTicks)];

        expect(verticesOf(lineOf(plan, 'price').path).map(({ y }) => y)).toEqual([3000, 3100, 3050].map((value) => near(left(value), 2)));
        expect(verticesOf(lineOf(plan).path).map(({ y }) => y)).toEqual([10, 12, 11].map((value) => near(right(value), 2)));
        expect(plan.valueTicks.map(({ position }) => position)).toEqual(plan.rightTicks.map(({ position }) => position));
        expect(plan.valueTicks.map(({ label }) => valueOf(label))).not.toContain(0);
    });

    it('also places them by their time when the series of bars has no row', () => {
        const plan = planOf([barsOn('left', []), ...series]);

        expect(plan.periodTicks).toEqual([]);
        expect(verticesOf(lineOf(plan).path)).toHaveLength(3);
    });
});
