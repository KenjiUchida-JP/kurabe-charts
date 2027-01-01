import { describe, expect, it } from 'vitest';
import type { BarChartOptions, BarPoint, BarSeries } from './bar-options.js';
import { planBarChart, type BarPlan } from './bar-plan.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 704, height: 320 };

const at = (year: number, month = 0, day = 1) => new Date(Date.UTC(year, month, day));
const monthly = (values: readonly (number | null)[], start = 0): BarPoint[] =>
    values.map((value, index) => ({ time: at(2024, start + index), value }));
const yearly = (values: readonly (number | null)[]): BarPoint[] =>
    values.map((value, index) => ({ time: at(2016 + index, 2, 31), value }));
const seriesOf = (id: string, data: readonly BarPoint[]): BarSeries => ({ id, name: `Name of ${id}`, data });
const chartOf = (data: readonly (readonly BarPoint[])[], rest: Partial<BarChartOptions> = {}): BarChartOptions => ({
    series: data.map((rows, index) => seriesOf(`s${String(index)}`, rows)),
    valueAxis: { unit: 'million yen' },
    ...rest,
});
const planOf = (data: readonly (readonly BarPoint[])[], rest: Partial<BarChartOptions> = {}, width = size.width, canWiden = false) =>
    planBarChart(chartOf(data, rest), { ...size, width, canWiden }, measureText);

const barsOf = (plan: BarPlan, index = 0) => plan.series[index]?.bars ?? [];
const centerOf = ({ x, width }: { x: number; width: number }) => x + width / 2;
const labelsOf = ({ timeTicks }: BarPlan) => timeTicks.map(({ label }) => label);
const valueOf = (label: string) => Number(label.replace('\u2212', '-').replaceAll(',', ''));
/** Reads coordinates back from the labels of the value axis. */
const scaleOf = ({ valueTicks }: BarPlan) => {
    const [first, last] = [valueTicks[0], valueTicks.at(-1)];
    if (!first || !last) throw new Error('The axis has no ticks');
    const slope = (last.position - first.position) / (valueOf(last.label) - valueOf(first.label));
    return (value: number) => first.position + (value - valueOf(first.label)) * slope;
};

describe('bars of one series', () => {
    it('draws one bar per period above the label of the period, from zero to the value', () => {
        const values = [120, 80, 200, 40];
        const plan = planOf([monthly(values)]);
        const y = scaleOf(plan);

        expect(labelsOf(plan)).toEqual(['2024-01', '2024-02', '2024-03', '2024-04']);
        expect(barsOf(plan)).toHaveLength(4);
        barsOf(plan).forEach((bar, index) => {
            expect(Math.abs(centerOf(bar) - (plan.timeTicks[index]?.position ?? NaN))).toBeLessThanOrEqual(1);
            expect(bar.y).toBeCloseTo(y(values[index] ?? NaN), 6);
            expect(bar.y + bar.height).toBeCloseTo(y(0), 6);
        });
        expect(plan.zeroY).toBeCloseTo(y(0), 6);
    });

    it.each([
        ['values far above zero', [1000, 1010, 1005]],
        ['only negative values', [-1000, -1010]],
        ['both signs', [-30, 50]],
        ['only zero', [0, 0]],
        ['tiny values', [0.00012, 0.0001]],
        ['a single value', [37]],
    ])('has zero on the value axis and every bar inside the plot for %s', (_, values) => {
        const plan = planOf([monthly(values)]);

        expect(plan.valueTicks.map(({ label }) => valueOf(label))).toContain(0);
        expect(plan.zeroY).toBeGreaterThanOrEqual(plan.plot.top - 1e-6);
        expect(plan.zeroY).toBeLessThanOrEqual(plan.plot.bottom + 1e-6);
        for (const { y, height } of barsOf(plan)) {
            expect(y).toBeGreaterThanOrEqual(plan.plot.top - 2);
            expect(y + height).toBeLessThanOrEqual(plan.plot.bottom + 2);
        }
    });

    it('keeps the lengths in proportion to the values', () => {
        const [whole, half, negative] = barsOf(planOf([monthly([400, 200, -100])]));

        expect((half?.height ?? 0) / (whole?.height ?? 0)).toBeCloseTo(0.5, 6);
        expect((negative?.height ?? 0) / (whole?.height ?? 0)).toBeCloseTo(0.25, 6);
    });

    it('draws a negative value downwards from zero', () => {
        const plan = planOf([monthly([50, -30])]);
        const [positive, negative] = barsOf(plan);

        expect((positive?.y ?? 0) + (positive?.height ?? 0)).toBeCloseTo(plan.zeroY, 6);
        expect(negative?.y).toBeCloseTo(plan.zeroY, 6);
        expect((negative?.y ?? 0) + (negative?.height ?? 0)).toBeCloseTo(scaleOf(plan)(-30), 6);
    });

    it('marks zero on both sides of the zero line, and leaves the place of a missing value empty', () => {
        const plan = planOf([monthly([100, 0, null, 50])]);
        const bars = barsOf(plan);

        expect(bars).toHaveLength(3);
        expect(bars[1]).toMatchObject({ y: plan.zeroY - 1.5, height: 3 });
        const centers = bars.map(centerOf);
        const distances = [(centers[1] ?? NaN) - (centers[0] ?? NaN), (centers[2] ?? NaN) - (centers[1] ?? NaN)] as const;
        expect(Math.abs(distances[1] - 2 * distances[0])).toBeLessThanOrEqual(3);
        expect(labelsOf(plan)).toEqual(['2024-01', '2024-02', '2024-03', '2024-04']);
    });

    it('keeps a value visible that is too small for the scale, on its side of zero', () => {
        const plan = planOf([monthly([1e6, 1, -1, -1e6])]);

        expect(barsOf(plan)[1]).toMatchObject({ y: plan.zeroY - 2, height: 2 });
        expect(barsOf(plan)[2]).toMatchObject({ y: plan.zeroY, height: 2 });
    });

    it('does not let a few bars become blocks that fill the plot', () => {
        for (const values of [[5], [5, 6]]) for (const { width } of barsOf(planOf([monthly(values)]))) expect(width).toBeLessThanOrEqual(48);
    });
});

describe('bars of several series', () => {
    const sevenSeries = Array.from({ length: 7 }, (_, index) => yearly(Array.from({ length: 10 }, (_, year) => 10 + index * year)));

    it('stands the bars of a period side by side in the order of the series, closer than the next period', () => {
        const plan = planOf([monthly([1, 2, 3]), monthly([4, 5, 6]), monthly([7, 8, 9])]);

        for (const period of [0, 1, 2]) {
            const group = plan.series.map(({ bars }) => bars[period] ?? { x: NaN, width: NaN });
            group.slice(1).forEach((bar, index) => {
                const previous = group[index] ?? bar;
                expect(bar.x).toBeGreaterThanOrEqual(previous.x + previous.width);
                expect(bar.x - previous.x - previous.width).toBeLessThanOrEqual(1);
            });
            const middle = ((group[0]?.x ?? NaN) + (group[2]?.x ?? NaN) + (group[2]?.width ?? NaN)) / 2;
            expect(Math.abs(middle - (plan.timeTicks[period]?.position ?? NaN))).toBeLessThanOrEqual(1);
            const next = plan.series[0]?.bars[period + 1];
            if (next) expect(next.x - (group[2]?.x ?? NaN) - (group[2]?.width ?? NaN)).toBeGreaterThan(5);
        }
    });

    it('keeps the place of a series in the group when a value before it is missing', () => {
        const complete = planOf([monthly([9, 9]), monthly([5, 6])], { observationInterval: 'month' });
        const missing = planOf([monthly([9, null]), monthly([5, 6])], { observationInterval: 'month' });

        expect(barsOf(missing, 1)).toEqual(barsOf(complete, 1));
    });

    it('draws 10 periods of 7 series inside the plot without overlaps and with bars of one width', () => {
        const plan = planOf(sevenSeries, { observationInterval: 'year' });
        const bars = plan.series.flatMap((series) => series.bars).sort((first, second) => first.x - second.x);

        expect(bars).toHaveLength(70);
        expect(new Set(bars.map(({ width }) => width)).size).toBe(1);
        expect(bars[0]?.x).toBeGreaterThanOrEqual(plan.plot.left);
        expect((bars.at(-1)?.x ?? NaN) + (bars.at(-1)?.width ?? NaN)).toBeLessThanOrEqual(plan.plot.right);
        bars.slice(1).forEach((bar, index) => {
            expect(bar.x).toBeGreaterThanOrEqual((bars[index]?.x ?? NaN) + (bars[index]?.width ?? NaN));
        });
        expect(labelsOf(plan)).toEqual(['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025']);
    });

    it('becomes wider when the bars would be too thin, and explains it when the width is fixed', () => {
        const plan = planOf(sevenSeries, { observationInterval: 'year' }, 160, true);

        expect(plan.width).toBeGreaterThan(160);
        const bars = plan.series.flatMap((series) => series.bars);
        for (const { x, width } of bars) {
            expect(width).toBeGreaterThanOrEqual(2);
            expect(x).toBeGreaterThanOrEqual(plan.plot.left);
            expect(x + width).toBeLessThanOrEqual(plan.plot.right);
        }
        const missing = Math.ceil(plan.width - 160);
        expect(() => planOf(sevenSeries, { observationInterval: 'year' }, 160)).toThrow(
            `width is too small to draw the bars next to their labels. Pass at least ${String(missing)} more pixels.`,
        );
        expect(() => planOf(sevenSeries, { observationInterval: 'year' }, 160 + missing)).not.toThrow();
    });
});

describe('periods of the bars', () => {
    it('fits two years of monthly bars into 160 px, each apart from the next', () => {
        const plan = planOf([monthly(Array.from({ length: 24 }, (_, index) => 900 + index * 10))], { observationInterval: 'month' }, 160);

        barsOf(plan).slice(1).forEach((bar, index) => {
            const previous = barsOf(plan)[index];
            expect(bar.width).toBeGreaterThanOrEqual(2);
            expect(bar.x - (previous?.x ?? NaN) - (previous?.width ?? NaN)).toBeGreaterThanOrEqual(1);
        });
    });

    it('gives a month without a row an empty place when the interval is monthly', () => {
        const rows = monthly([1, 2, 3, 4]).filter((_, index) => index !== 2);
        const plan = planOf([rows], { observationInterval: 'month' });

        expect(labelsOf(plan)).toEqual(['2024-01', '2024-02', '2024-03', '2024-04']);
        expect(barsOf(plan).map(centerOf).map((center) => plan.timeTicks.findIndex(({ position }) => Math.abs(position - center) <= 1))).toEqual([0, 1, 3]);
        expect(plan.periodTicks).toHaveLength(4);
    });

    it('puts rows of the same month in one group when the interval is monthly, whatever their day', () => {
        const ends = [at(2024, 0, 31), at(2024, 1, 29)].map((time) => ({ time, value: 5 }));
        const plan = planOf([monthly([1, 2]), ends], { observationInterval: 'month' });

        expect(labelsOf(plan)).toEqual(['2024-01', '2024-02']);
        expect((barsOf(plan, 1)[0]?.x ?? NaN) - (barsOf(plan, 0)[0]?.x ?? NaN)).toBeLessThan(50);
    });

    it('names years by the year of their rows, and gives a year without a row an empty place', () => {
        const rows = yearly([1, 2, 3, 4]).filter((_, index) => index !== 1);
        const plan = planOf([rows], { observationInterval: 'year' });

        expect(labelsOf(plan)).toEqual(['2016', '2017', '2018', '2019']);
        expect(barsOf(plan)).toHaveLength(3);
    });

    it('uses UTC for the month and the year of a row', () => {
        const time = new Date('2023-12-31T23:30:00Z');
        expect(labelsOf(planOf([[{ time, value: 1 }]], { observationInterval: 'month' }))).toEqual(['2023-12']);
        expect(labelsOf(planOf([[{ time, value: 1 }]], { observationInterval: 'year' }))).toEqual(['2023']);
    });

    it('handles years before 100, which the Date functions take for the 20th century', () => {
        const time = new Date('0050-03-01T00:00:00Z');
        expect(labelsOf(planOf([[{ time, value: 1 }]], { observationInterval: 'month' }))).toEqual(['0050-03']);
    });

    it('gives every time a place of the same width without an interval, and assumes nothing about absent rows', () => {
        const times = [at(2025, 0, 1), at(2025, 1, 15), at(2025, 5, 1), at(2025, 5, 20), at(2025, 11, 1)];
        const plan = planOf([times.map((time) => ({ time, value: 1 }))]);

        expect(labelsOf(plan)).toEqual(['2025-01-01', '2025-02-15', '2025-06-01', '2025-06-20', '2025-12-01']);
        const centers = plan.timeTicks.map(({ position }) => position);
        for (const [index, center] of centers.slice(2).entries()) {
            expect(center - (centers[index + 1] ?? NaN)).toBeCloseTo((centers[1] ?? NaN) - (centers[0] ?? NaN), 6);
        }
        expect(plan.periodTicks).toHaveLength(5);
    });

    it('labels every bar when the times are uneven, because the time of a bar between two labels could not be known', () => {
        const rows = monthly(Array.from({ length: 24 }, () => 1)).filter((_, index) => index !== 7);
        const plan = planOf([rows], {}, 300, true);

        expect(labelsOf(plan)).toHaveLength(23);
        expect(plan.width).toBeGreaterThan(300);
        expect(() => planOf([rows], {}, 300)).toThrow('width is too small');
        expect(planOf([rows], { observationInterval: 'month' }, 300).width).toBe(300);
    });

    it('shortens dates to months when full dates do not fit and every bar has a month of its own', () => {
        const rows = [at(2018, 2, 31), at(2019, 2, 31), at(2019, 11, 31), at(2020, 11, 31)].map((time) => ({ time, value: 1 }));

        expect(labelsOf(planOf([rows], {}, 500))).toEqual(['2018-03-31', '2019-03-31', '2019-12-31', '2020-12-31']);
        expect(labelsOf(planOf([rows], {}, 320))).toEqual(['2018-03', '2019-03', '2019-12', '2020-12']);
    });

    it('does not let the label of one time stand for a whole month or year without an interval', () => {
        expect(labelsOf(planOf([[{ time: at(2024), value: 1 }]]))).toEqual(['2024-01-01']);
        expect(labelsOf(planOf([[{ time: at(2024, 4, 1), value: 1 }]]))).toEqual(['2024-05-01']);
    });

    it.each([
        ['months', monthly(Array.from({ length: 24 }, () => 1)), { observationInterval: 'month' }, 400, ['2024-01', '2024-07', '2025-01', '2025-07']],
        ['months that start in May', monthly(Array.from({ length: 24 }, () => 1), 4), { observationInterval: 'month' }, 300, ['2024-07', '2025-01', '2025-07', '2026-01']],
        ['months without an interval', monthly(Array.from({ length: 24 }, () => 1)), {}, 400, ['2024-01', '2024-07', '2025-01', '2025-07']],
        ['years', yearly(Array.from({ length: 10 }, () => 1)), { observationInterval: 'year' }, 200, ['2020', '2025']],
    ] as const)('labels fewer %s at calendar steps when they do not fit, and keeps a mark for every period', (_, rows, rest, width, labels) => {
        const plan = planOf([rows], rest, width);

        expect(labelsOf(plan)).toEqual(labels);
        expect(plan.periodTicks).toHaveLength(rows.length);
    });

    const rowsAt = (times: readonly Date[]) => times.map((time) => ({ time, value: 1 }));
    const inMonths = (timeOf: (month: number) => Date) => rowsAt(Array.from({ length: 24 }, (_, month) => timeOf(month)));
    const lastDay = (month: number) => at(2024, month + 1, 0).getUTCDate();
    const hoursLater = (time: Date, hours: number) => new Date(time.getTime() + hours * 60 * 60 * 1000);
    /** Midnight in a place that is one hour ahead of UTC from April to October only. */
    const withSummerTime = (time: Date) => hoursLater(time, time.getUTCMonth() >= 3 && time.getUTCMonth() <= 9 ? -1 : 0);

    it.each([
        ['the 15th', inMonths((month) => at(2024, month, 15))],
        ['the last day', inMonths((month) => at(2024, month, lastDay(month)))],
        ['the 30th, or the last day of February', inMonths((month) => at(2024, month, Math.min(30, lastDay(month))))],
        ['the 29th, or the last day of February', inMonths((month) => at(2025, month, Math.min(29, at(2025, month + 1, 0).getUTCDate())))],
        ['the first day at midnight in Japan', inMonths((month) => hoursLater(at(2024, month, 1), -9))],
        ['the last day at midnight in Japan', inMonths((month) => hoursLater(at(2024, month, lastDay(month)), -9))],
        ['the 30th at midnight in Japan', inMonths((month) => hoursLater(at(2024, month, Math.min(30, lastDay(month))), -9))],
        ['the last day at midnight in New York', inMonths((month) => hoursLater(at(2024, month, lastDay(month)), 5))],
        ['the last day at midnight with summer time', inMonths((month) => withSummerTime(at(2024, month, lastDay(month))))],
        ['every seventh day', rowsAt(Array.from({ length: 24 }, (_, index) => at(2024, 0, 1 + index * 7)))],
        ['every 28th day', rowsAt(Array.from({ length: 24 }, (_, index) => at(2024, 0, 1 + index * 28)))],
        ['the last day of every quarter', rowsAt(Array.from({ length: 24 }, (_, index) => at(2020, index * 3 + 3, 0)))],
        ['31 March of every year', rowsAt(Array.from({ length: 24 }, (_, index) => at(2000 + index, 2, 31)))],
        ['the last day of February of every year', rowsAt(Array.from({ length: 24 }, (_, index) => at(2000 + index, 2, 0)))],
    ])('leaves out labels that do not fit for rows on %s', (_, rows) => {
        const plan = planOf([rows], {}, 300);

        expect(labelsOf(plan).length).toBeGreaterThanOrEqual(2);
        expect(labelsOf(plan).length).toBeLessThan(24);
        expect(plan.periodTicks).toHaveLength(24);
    });

    it.each([
        ['scattered days', inMonths((month) => at(2024, month, 3 + ((month * 7) % 20)))],
        ['days that differ by one or two', inMonths((month) => at(2024, month, 10 + (month % 3)))],
        ['the 30th, also of longer months, after a row on the 31st', inMonths((month) => at(2024, month, month === 0 ? 31 : Math.min(30, lastDay(month))))],
        ['the last day, but one day earlier once', inMonths((month) => at(2024, month, lastDay(month) - (month === 6 ? 1 : 0)))],
        ['the last day, without one of the months', inMonths((month) => at(2024, month + (month < 7 ? 1 : 2), 0))],
        ['the first day at midnight with summer time, which is in the month before in UTC', inMonths((month) => withSummerTime(at(2024, month, 1)))],
        ['every 30th day', rowsAt(Array.from({ length: 24 }, (_, index) => at(2025, 0, 31 + index * 30)))],
        ['every 30th day, each in the month after the one before', rowsAt(Array.from({ length: 24 }, (_, index) => at(2024, 1, 29 + index * 30)))],
        ['every 91st day', rowsAt(Array.from({ length: 24 }, (_, index) => at(2025, 0, 31 + index * 91)))],
        ['the last day of a year whose closing month changes', rowsAt(Array.from({ length: 24 }, (_, index) => at(2000 + index, index < 9 ? 3 : 12, 0)))],
    ])('labels every bar for rows on %s', (_, rows) => {
        expect(labelsOf(planOf([rows], {}, 300, true))).toHaveLength(24);
    });

    it('labels the same months for dates at the end of the month as for the first day', () => {
        const ends = Array.from({ length: 24 }, (_, index) => ({ time: at(2024, 4 + index, 0), value: 1 }));

        expect(labelsOf(planOf([ends], {}, 300))).toEqual(['2024-07', '2025-01', '2025-07', '2026-01']);
    });

    it('explains a date that is far away from the others instead of reserving thousands of empty places', () => {
        const rows = [{ time: at(2025), value: 1 }, { time: at(9999, 11, 31), value: null }];

        expect(() => planOf([rows], { observationInterval: 'month' }, 600, true)).toThrow(
            'The rows must span at most 5000 months when observationInterval is "month", but they span 95700. Check the earliest and the latest time, or omit observationInterval.',
        );
        expect(() => planOf([rows], { observationInterval: 'year' }, 600, true)).toThrow('at most 5000 years');
        expect(barsOf(planOf([rows], {}, 600))).toHaveLength(1);
    });

    it('accepts a span of 5000 periods, and measures few of their labels', () => {
        const spanning = (months: number) => [{ time: at(2025), value: 1 }, { time: at(2025, months - 1), value: 1 }];
        const measured: string[] = [];
        const plan = planBarChart(chartOf([spanning(5000)], { observationInterval: 'month' }), { ...size, canWiden: true }, (text) => {
            measured.push(text);
            return measureText(text);
        });

        expect(plan.periodTicks).toHaveLength(5000);
        expect(measured.length).toBeLessThan(500);
        expect(() => planOf([spanning(5001)], { observationInterval: 'month' }, 600, true)).toThrow('but they span 5001');
    });

    it('never labels more than 24 periods of even data', () => {
        const plan = planOf([monthly(Array.from({ length: 60 }, () => 1))], { observationInterval: 'month', timeAxis: { labelOrientation: 'slanted' } }, 3000);
        expect(labelsOf(plan).length).toBeLessThanOrEqual(24);
        expect(labelsOf(plan)[0]).toBe('2024-01');
    });

    it('keeps labels apart and inside the chart at any width', () => {
        for (const rows of [monthly([3, 1, 2]), monthly(Array.from({ length: 24 }, () => 1)), yearly(Array.from({ length: 10 }, () => 1e9))]) {
            for (const labelOrientation of ['horizontal', 'slanted'] as const) {
                for (let width = 160; width <= 1000; width += 37) {
                    const plan = planOf([rows], { timeAxis: { labelOrientation } }, width, true);
                    plan.timeTicks.forEach(({ position, label }, index) => {
                        const previous = plan.timeTicks[index - 1];
                        const needed = labelOrientation === 'horizontal' ? measureText(label) : 15;
                        if (previous) expect(position - previous.position).toBeGreaterThan(needed);
                        if (labelOrientation === 'horizontal') expect(position + measureText(label) / 2).toBeLessThanOrEqual(plan.width);
                    });
                }
            }
        }
    });
});

describe('bars without values', () => {
    it.each(['month', 'year'] as const)('shows the empty state for missing values that are far apart when the interval is a %s', (observationInterval) => {
        const plan = planOf([[{ time: at(2025), value: null }, { time: at(9999, 11, 31), value: null }], []], { observationInterval });

        expect(plan.emptyMessage).toBe('No data to show');
        expect(plan.periodTicks).toEqual([]);
    });

    it.each([
        ['no rows', []],
        ['only missing values', monthly([null, null])],
    ])('shows the empty state for %s', (_, rows) => {
        const plan = planOf([rows]);

        expect(plan.emptyMessage).toBe('No data to show');
        expect(barsOf(plan)).toEqual([]);
        expect(plan.timeTicks).toEqual([]);
        expect(plan.periodTicks).toEqual([]);
    });

    it('draws the others when one series has no value, and says which one it is', () => {
        const plan = planOf([monthly([null, null]), monthly([1, 2])]);

        expect(plan.series.map(({ label }) => label)).toEqual(['Name of s0 (no data)', 'Name of s1']);
        expect(barsOf(plan, 1)).toHaveLength(2);
    });
});
