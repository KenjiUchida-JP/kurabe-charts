import { describe, expect, it } from 'vitest';
import type { LineChartOptions, ObservationInterval } from './line-options.js';
import { planLineChart, type LinePlan } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const HEIGHT = 260;
const DAY = 24 * 60 * 60 * 1000;

type Row = readonly [time: number, value: number | null];

const chartOf = (rows: readonly Row[], observationInterval?: ObservationInterval): LineChartOptions => ({
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: rows.map(([time, value]) => ({ time: new Date(time), value })),
        },
    ],
    valueAxis: { unit: 'million yen' },
    ...(observationInterval && { observationInterval }),
});

const planOf = (rows: readonly Row[], observationInterval?: ObservationInterval, width = 600): LinePlan =>
    planLineChart(chartOf(rows, observationInterval), { width, height: HEIGHT, canWiden: true }, measureText);

const month = (index: number, day = 1) => Date.UTC(2024, index, day);

const pointsOf = (subpath: string) =>
    [...subpath.matchAll(/[ML](-?[\d.]+(?:e[-+]?\d+)?),(-?[\d.]+(?:e[-+]?\d+)?)/g)].map(([, x, y]) => ({
        x: Number(x),
        y: Number(y),
    }));

/** One entry per unbroken stretch of the line, in drawing order. */
const stretchesOf = (plan: LinePlan) => (plan.series[0]?.path ?? '').split(/(?=M)/).filter(Boolean).map(pointsOf);

/** Coordinates in the path are rounded to three decimals. */
const expectNear = (actual: number | undefined, expected: number | undefined) => {
    expect(actual).toBeCloseTo(expected ?? NaN, 2);
};

const isolatedOf = (plan: LinePlan) => plan.series[0]?.isolated ?? [];

describe('missing values in a line', () => {
    const rows: readonly Row[] = [
        [month(0), 10],
        [month(1), 12],
        [month(2), null],
        [month(3), 14],
        [month(4), 16],
        [month(5), 18],
    ];

    it('breaks the line at an explicit missing value and fills nothing in', () => {
        const plan = planOf(rows);
        const stretches = stretchesOf(plan);
        const [january, february, , april, may, june] = [0, 1, 2, 3, 4, 5].map(
            (index) => plan.plot.left + ((month(index) - month(0)) / (month(5) - month(0))) * (plan.plot.right - plan.plot.left),
        );

        const xs = stretches.map((stretch) => stretch.map(({ x }) => x));
        expect(xs.map((stretch) => stretch.length)).toEqual([2, 3]);
        for (const [index, x] of xs.flat().entries()) expectNear(x, [january, february, april, may, june][index]);
        expect(isolatedOf(plan)).toEqual([]);
    });

    it('places the values on both sides of the gap by the value axis', () => {
        const plan = planOf(rows);
        const tick = (label: string) => plan.valueTicks.find((candidate) => candidate.label === label)?.position;
        const [first, second] = stretchesOf(plan);

        const expected = [tick('10'), tick('12'), tick('14'), tick('16'), tick('18')];
        expect(expected.every((position) => position !== undefined)).toBe(true);
        expect([first?.length, second?.length]).toEqual([2, 3]);
        for (const [index, { y }] of [...(first ?? []), ...(second ?? [])].entries()) expectNear(y, expected[index]);
    });

    it('breaks the line at every missing value, including the first and the last', () => {
        const plan = planOf([[month(0), null], [month(1), 1], [month(2), 2], [month(3), null], [month(4), 3], [month(5), 4], [month(6), null]]);

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([2, 2]);
        expect(isolatedOf(plan)).toEqual([]);
        expect(plan.timeTicks[0]?.position).toBe(plan.plot.left);
        expect(plan.timeTicks.at(-1)?.position).toBe(plan.plot.right);
    });

    it('draws a value between two missing values as a point, not as a stretch', () => {
        const plan = planOf([[month(0), 5], [month(1), null], [month(2), 7], [month(3), null], [month(4), 6], [month(5), 8]]);
        const [stretch] = stretchesOf(plan);
        const [first, alone, ...others] = isolatedOf(plan);
        const tick = (label: string) => plan.valueTicks.find((candidate) => candidate.label === label)?.position;
        const plotWidth = plan.plot.right - plan.plot.left;

        expect(stretchesOf(plan)).toHaveLength(1);
        expect(stretch).toHaveLength(2);
        expectNear(stretch?.[0]?.y, tick('6'));
        expectNear(stretch?.[1]?.y, tick('8'));
        expect(others).toEqual([]);
        expect(first?.x).toBeCloseTo(plan.plot.left, 6);
        expect(first?.y).toBeCloseTo(tick('5') ?? NaN, 6);
        expect(alone?.x).toBeCloseTo(plan.plot.left + (plotWidth * (month(2) - month(0))) / (month(5) - month(0)), 6);
        expect(alone?.y).toBeCloseTo(tick('7') ?? NaN, 6);
    });

    it.each([
        ['the first value', [[month(0), 3], [month(1), null], [month(2), 4], [month(3), 5]] as const, 0],
        ['the last value', [[month(0), 3], [month(1), 4], [month(2), null], [month(3), 5]] as const, 3],
    ])('draws %s as a point when only it is cut off', (_, data, index) => {
        const plan = planOf(data);
        const [alone] = isolatedOf(plan);

        expect(isolatedOf(plan)).toHaveLength(1);
        expect(stretchesOf(plan)).toHaveLength(1);
        expect(alone?.x).toBeCloseTo(
            plan.plot.left + (((data[index]?.[0] ?? 0) - month(0)) / (month(3) - month(0))) * (plan.plot.right - plan.plot.left),
            6,
        );
    });

    it('draws every value as a point when no two neighbours are both present', () => {
        const plan = planOf([[month(0), 1], [month(1), null], [month(2), 2], [month(3), null], [month(4), 3]]);

        expect(plan.series[0]?.path).toBe('');
        expect(isolatedOf(plan)).toHaveLength(3);
    });

    it('does not treat a missing value as zero when the axis is drawn', () => {
        const plan = planOf([[month(0), 1000], [month(1), null], [month(2), 1100]]);

        expect(plan.valueTicks.map(({ label }) => label)).not.toContain('0');
        expect(Number(plan.valueTicks[0]?.label.replaceAll(',', ''))).toBeGreaterThanOrEqual(1000);
    });
});

describe('the observation interval', () => {
    const withAbsentMonths: readonly Row[] = [
        [month(0), 10],
        [month(1), 12],
        [month(4), 14],
        [month(5), 16],
        [month(6), 18],
    ];

    it('breaks the line where a month has no row when the interval is monthly', () => {
        const plan = planOf(withAbsentMonths, 'month');

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([2, 3]);
        expect(isolatedOf(plan)).toEqual([]);
    });

    it('connects the same rows when no interval is given', () => {
        const plan = planOf(withAbsentMonths);

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([5]);
    });

    it('keeps the time axis by calendar position, so the gap takes the room of the absent months', () => {
        const plan = planOf(withAbsentMonths, 'month');
        const [first, second] = stretchesOf(plan);
        const gap = (second?.[0]?.x ?? 0) - (first?.[1]?.x ?? 0);
        const plotWidth = plan.plot.right - plan.plot.left;

        expectNear(gap, (plotWidth * (month(4) - month(1))) / (month(6) - month(0)));
    });

    it('breaks the line when consecutive rows skip only one month', () => {
        const plan = planOf([[month(0), 1], [month(2), 2], [month(3), 3]], 'month');

        expect(isolatedOf(plan)).toHaveLength(1);
        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([2]);
    });

    it('draws an absent month and an explicit missing value in the same way', () => {
        const absent = planOf([[month(0), 1], [month(1), 2], [month(3), 4], [month(4), 5]], 'month');
        const explicit = planOf([[month(0), 1], [month(1), 2], [month(2), null], [month(3), 4], [month(4), 5]], 'month');

        expect(absent.series[0]?.path).toBe(explicit.series[0]?.path);
        expect(stretchesOf(absent)).toHaveLength(2);
    });

    it('connects irregular points without an interval, whatever the spacing', () => {
        const times = [month(0), month(0, 3), month(1, 17), month(7), month(7, 2)];
        const plan = planOf(times.map((time, index): Row => [time, index]));

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([5]);
    });

    it('connects the adjacent months of a monthly series whatever the day of the month', () => {
        const plan = planOf([[month(0, 31), 1], [month(1, 1), 2], [month(2, 29), 3], [month(3, 1), 4]], 'month');

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([4]);
    });

    it('connects December to the next January', () => {
        const plan = planOf([[Date.UTC(2023, 11, 1), 1], [Date.UTC(2024, 0, 1), 2], [Date.UTC(2024, 2, 1), 3]], 'month');

        expect(stretchesOf(plan).map((stretch) => stretch.length)).toEqual([2]);
        expect(isolatedOf(plan)).toHaveLength(1);
    });
});

describe('the month boundary in any time zone', () => {
    const boundaries: readonly Row[] = [
        [Date.parse('2024-01-31T23:59:59.999Z'), 1],
        [Date.parse('2024-03-01T00:00:00.000Z'), 2],
        [Date.parse('2024-04-30T23:59:59.999Z'), 3],
        [Date.parse('2024-05-01T00:00:00.000Z'), 4],
        [Date.parse('2024-07-31T23:59:59.999Z'), 5],
        [Date.parse('2024-12-31T23:59:59.999Z'), 6],
        [Date.parse('2025-01-01T00:00:00.000Z'), 7],
    ];
    const zones = ['UTC', 'Asia/Tokyo', 'America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata'];

    it('does not change the line, whatever the time zone of the runtime', () => {
        const original = process.env.TZ;
        const offsets = new Set<number>();
        try {
            const plans = zones.map((zone) => {
                process.env.TZ = zone;
                offsets.add(new Date(2024, 0, 1).getTimezoneOffset());
                return planOf(boundaries, 'month');
            });

            expect(offsets.size).toBeGreaterThan(3);
            for (const plan of plans) expect(plan).toEqual(plans[0]);
            const [plan] = plans;
            expect(plan ? stretchesOf(plan).map((stretch) => stretch.length) : []).toEqual([3, 2]);
            expect(plan ? isolatedOf(plan).length : 0).toBe(2);
        } finally {
            if (original === undefined) delete process.env.TZ;
            else process.env.TZ = original;
        }
    });
});

describe('negative values', () => {
    it('places negative values below zero on an axis that labels them', () => {
        const plan = planOf([[month(0), -30], [month(1), -10], [month(2), 20], [month(3), -5]]);
        const ticks = plan.valueTicks.map(({ position, label }) => ({ position, value: Number(label.replace('\u2212', '-')) }));
        const zero = ticks.find(({ value }) => value === 0);
        const [stretch] = stretchesOf(plan);

        expect(ticks.every(({ value }) => Number.isFinite(value))).toBe(true);
        expect(ticks.some(({ value }) => value < 0)).toBe(true);
        expect(zero).toBeDefined();
        expect(stretch?.map(({ y }) => y > (zero?.position ?? 0))).toEqual([true, true, false, true]);
        for (const [index, tick] of ticks.entries()) {
            const next = ticks[index + 1];
            if (next) expect(next.position).toBeLessThan(tick.position);
        }
    });

    it('draws a series that is entirely negative or that stays at zero', () => {
        for (const value of [-7, -0.25, 0]) {
            const plan = planOf([[month(0), value], [month(1), value]]);
            const [stretch] = stretchesOf(plan);

            expect(plan.valueTicks.length).toBeGreaterThan(1);
            expect(stretch?.[0]?.y).toBe(stretch?.[1]?.y);
            for (const { label } of plan.valueTicks) expect(label).not.toMatch(/^[-\u2212]0(\.0+)?$/);
        }
    });
});

describe('a series that does not vary or has one point', () => {
    it('draws equal values as a flat line in the middle of an axis that includes them', () => {
        const plan = planOf([[month(0), 42], [month(1), 42], [month(2), 42]]);
        const [stretch] = stretchesOf(plan);
        const values = plan.valueTicks.map(({ label }) => Number(label));

        expect(stretch).toHaveLength(3);
        expect(new Set(stretch?.map(({ y }) => y)).size).toBe(1);
        expect(stretch?.[0]?.y).toBeGreaterThan(plan.plot.top);
        expect(stretch?.[0]?.y).toBeLessThan(plan.plot.bottom);
        expect(plan.valueTicks.length).toBeGreaterThan(1);
        expect(Math.min(...values)).toBeLessThan(42);
        expect(Math.max(...values)).toBeGreaterThan(42);
    });

    it('draws a single observation as a point inside the plot, with its date', () => {
        const plan = planOf([[month(4, 15), 12]]);
        const [alone] = isolatedOf(plan);

        expect(plan.series[0]?.path).toBe('');
        expect(isolatedOf(plan)).toHaveLength(1);
        expect(alone?.x).toBeGreaterThanOrEqual(plan.plot.left);
        expect(alone?.x).toBeLessThanOrEqual(plan.plot.right);
        expect(alone?.y).toBe(plan.valueTicks.find(({ label }) => label === '12')?.position);
        expect(plan.timeTicks.map(({ label }) => label)).toEqual(['2024-05-15']);
    });

    it.each([
        [Date.UTC(2024, 0, 1), '2024-01-01'],
        [Date.UTC(2024, 4, 1), '2024-05-01'],
        [Date.UTC(2024, 4, 15, 9, 30), '2024-05-15 09:30'],
    ])('labels a single observation at %d with its full date, never with a year or a month alone', (time, label) => {
        expect(planOf([[time, 1]]).timeTicks.map((tick) => tick.label)).toEqual([label]);
    });

    it('draws a single value after missing values as a point at the end of the axis', () => {
        const plan = planOf([[month(0), null], [month(1), null], [month(2), 3]]);

        expect(isolatedOf(plan)).toHaveLength(1);
        expect(isolatedOf(plan)[0]?.x).toBe(plan.plot.right);
    });
});

describe('an empty state', () => {
    const emptyCases: readonly (readonly [string, readonly Row[]])[] = [
        ['no rows', []],
        ['only missing values', [[month(0), null], [month(1), null], [month(2), null]]],
        ['one missing value', [[month(0), null]]],
    ];

    it.each(emptyCases)('is planned for %s, without axes or a line', (_, rows) => {
        const plan = planOf(rows, 'month');

        expect(plan.emptyMessage).toBe('No data to show');
        expect(plan.valueTicks).toEqual([]);
        expect(plan.timeTicks).toEqual([]);
        expect(plan.series[0]?.path).toBe('');
        expect(isolatedOf(plan)).toEqual([]);
        expect(plan.series).toMatchObject([{ id: 'sales', name: 'Sales' }]);
        expect(plan.unit).toBe('million yen');
    });

    it('is not planned when a single value is present', () => {
        expect(planOf([[month(0), null], [month(1), 1]]).emptyMessage).toBeUndefined();
    });

    it('keeps the width that was asked for and does not need room for labels', () => {
        const plan = planLineChart(chartOf([]), { width: 50, height: HEIGHT }, measureText);

        expect(plan.width).toBe(50);
        expect(measureText(plan.emptyMessage ?? '')).toBeLessThanOrEqual(50);
    });
});

describe('every combination of gap position, kind of data, size of values and width', () => {
    const SECOND = 1000;
    const COUNT = 14;
    const kinds: readonly (readonly [name: string, interval: ObservationInterval | undefined, times: readonly number[]])[] = [
        ['monthly rows', 'month', Array.from({ length: COUNT }, (_, index) => month(index))],
        ['monthly rows, no interval', undefined, Array.from({ length: COUNT }, (_, index) => month(index))],
        ['monthly rows with absent months', 'month', [0, 1, 2, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 20].map((index) => month(index))],
        ['mid-month rows with absent months', 'month', [0, 1, 3, 4, 5, 6, 8, 9, 10, 13, 14, 15, 16, 17].map((index) => month(index, 20))],
        ['irregular rows, no interval', undefined, [0, 1, 2, 5, 6, 7, 11, 12, 18, 19, 20, 26, 27, 28].map((index) => month(index, 9))],
        ['daily rows', undefined, Array.from({ length: COUNT }, (_, index) => month(0) + index * DAY)],
        ['rows a few seconds apart', undefined, Array.from({ length: COUNT }, (_, index) => Date.UTC(2024, 0, 1, 9, 30, 15) + index * 7 * SECOND)],
    ];
    const gaps: readonly (readonly [name: string, missing: readonly number[]])[] = [
        ['no gap', []],
        ['the first', [0]],
        ['the last', [COUNT - 1]],
        ['both ends', [0, COUNT - 1]],
        ['one in the middle', [6]],
        ['two neighbours', [5, 6]],
        ['every other value', Array.from({ length: COUNT / 2 }, (_, index) => index * 2 + 1)],
        ['all but one', Array.from({ length: COUNT - 1 }, (_, index) => index + 1)],
        ['all', Array.from({ length: COUNT }, (_, index) => index)],
    ];
    const magnitudes: readonly (readonly [name: string, base: number, step: number])[] = [
        ['small whole numbers', 0, 1],
        ['negative numbers', -50, 12.5],
        ['thousand millions', 1_200_000_000, 1],
        ['fractions', 0, 0.0004],
        ['one repeated value', 7, 0],
        ['small negative fractions', -0.003, 0.001],
    ];
    const widths = Array.from({ length: 56 }, (_, index) => 40 + index * 12);

    const parseValue = (label: string) => Number(label.replaceAll('\u2212', '-').replaceAll(',', ''));
    /**
     * The span of time a label can stand for, from its precision. A label with only a time of day belongs to the date
     * of the first label, which is how the two ends of a single day are shortened.
     */
    const parseTimeSpan = (label: string, firstLabel: string): readonly [start: number, end: number] => {
        const full = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{3}))?)?Z?)?)?)?$/.exec(label);
        const timeOnly = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{3}))?)?$/.exec(label);
        const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(firstLabel);
        const found = full ?? (timeOnly && date ? [label, date[1], date[2], date[3], ...timeOnly.slice(1)] : undefined);
        if (!found) throw new Error(`The time label "${label}" has a form this test cannot read.`);

        const parts = found.slice(1).filter((part) => part !== undefined).map(Number);
        const start = (values: readonly number[]) =>
            Date.UTC(values[0] ?? 0, (values[1] ?? 1) - 1, values[2] ?? 1, values[3] ?? 0, values[4] ?? 0, values[5] ?? 0, values[6] ?? 0);
        return [start(parts), start(parts.map((part, index) => (index === parts.length - 1 ? part + 1 : part)))];
    };

    const expectedStretches = (rows: readonly Row[], interval: ObservationInterval | undefined) => {
        const monthOf = (time: number) => new Date(time).getUTCFullYear() * 12 + new Date(time).getUTCMonth();
        const stretches: Row[][] = [];
        let current: Row[] = [];
        let previous: Row | undefined;
        for (const row of rows) {
            if (row[1] === null || (interval && previous && monthOf(row[0]) - monthOf(previous[0]) !== 1)) {
                if (current.length > 0) stretches.push(current);
                current = [];
            }
            if (row[1] !== null) current.push(row);
            previous = row;
        }
        if (current.length > 0) stretches.push(current);
        return stretches;
    };

    const expectFaithful = (plan: LinePlan, rows: readonly Row[], interval: ObservationInterval | undefined) => {
        const expected = expectedStretches(rows, interval);
        if (expected.length === 0) {
            expect(plan.emptyMessage).toBeDefined();
            expect(plan.series[0]?.path).toBe('');
            expect(isolatedOf(plan)).toEqual([]);
            return;
        }
        expect(plan.emptyMessage).toBeUndefined();

        const [valueA, valueB] = plan.valueTicks;
        expect(plan.valueTicks.length).toBeGreaterThan(1);
        const slope = ((valueB?.position ?? 0) - (valueA?.position ?? 0)) / (parseValue(valueB?.label ?? '') - parseValue(valueA?.label ?? ''));
        const yOf = (value: number) => (valueA?.position ?? 0) + (value - parseValue(valueA?.label ?? '')) * slope;
        for (const { label } of plan.valueTicks) expect(label).not.toMatch(/^[-\u2212]0(\.0*)?$/);
        for (const { position, label } of plan.valueTicks) expect(position).toBeCloseTo(yOf(parseValue(label)), 6);

        const first = rows[0]?.[0] ?? 0;
        const last = rows.at(-1)?.[0] ?? 0;
        const width = plan.plot.right - plan.plot.left;
        const xOf = (time: number) => (last === first ? plan.plot.left + width / 2 : plan.plot.left + ((time - first) / (last - first)) * width);
        for (const { position, label } of plan.timeTicks) {
            const span = parseTimeSpan(label, plan.timeTicks[0]?.label ?? '');
            expect(position).toBeGreaterThanOrEqual(xOf(span[0]) - 1e-6);
            expect(position).toBeLessThanOrEqual(xOf(span[1]) + 1e-6);
        }

        const drawn = stretchesOf(plan);
        const alone = isolatedOf(plan);
        const longStretches = expected.filter((stretch) => stretch.length > 1);
        const singles = expected.filter((stretch) => stretch.length === 1);

        expect(drawn).toHaveLength(longStretches.length);
        expect(alone).toHaveLength(singles.length);
        for (const [index, stretch] of longStretches.entries()) {
            expect(drawn[index]).toHaveLength(stretch.length);
            for (const [at, [time, value]] of stretch.entries()) {
                expectNear(drawn[index]?.[at]?.x, xOf(time));
                expectNear(drawn[index]?.[at]?.y, yOf(value ?? NaN));
            }
        }
        for (const [index, [only]] of singles.entries()) {
            const [time, value] = only as Row;
            expect(alone[index]?.x).toBeCloseTo(xOf(time), 6);
            expect(alone[index]?.y).toBeCloseTo(yOf(value ?? NaN), 6);
        }
        for (const { x, y } of [...drawn.flat(), ...alone]) {
            expect(x).toBeGreaterThanOrEqual(plan.plot.left - 1e-2);
            expect(x).toBeLessThanOrEqual(plan.plot.right + 1e-2);
            expect(y).toBeGreaterThanOrEqual(plan.plot.top - 1e-2);
            expect(y).toBeLessThanOrEqual(plan.plot.bottom + 1e-2);
        }
    };

    it.each(kinds)('draws the gaps and the values of %s as given', (_, interval, times) => {
        for (const [, missing] of gaps) {
            for (const [, base, step] of magnitudes) {
                const rows = times.map((time, index): Row => [time, missing.includes(index) ? null : base + ((index * 5) % 7) * step]);
                for (const width of widths) {
                    const plan = planOf(rows, interval, width);
                    try {
                        expectFaithful(plan, rows, interval);
                    } catch (error) {
                        const description = `gaps ${missing.join(',')}, values ${String(base)}+${String(step)}k, width ${String(width)}`;
                        throw new Error(description, { cause: error });
                    }
                }
            }
        }
    });

    it.each(kinds)('keeps the labels of %s apart and inside the chart while values are missing', (_, interval, times) => {
        for (const [, missing] of gaps) {
            for (const [, base, step] of magnitudes) {
                const rows = times.map((time, index): Row => [time, missing.includes(index) ? null : base + index * step]);
                for (const width of widths) {
                    const plan = planOf(rows, interval, width);
                    if (plan.emptyMessage !== undefined) continue;

                    let end = -Infinity;
                    for (const { position, label } of plan.timeTicks) {
                        const half = measureText(label) / 2;
                        expect(position - half).toBeGreaterThanOrEqual(Math.max(0, end) - 1e-6);
                        end = position + half;
                    }
                    expect(end).toBeLessThanOrEqual(plan.width + 1e-6);
                    expect(plan.plot.left).toBeGreaterThan(Math.max(...plan.valueTicks.map(({ label }) => measureText(label))));
                }
            }
        }
    });
});
