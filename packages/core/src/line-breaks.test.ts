import { describe, expect, it } from 'vitest';
import { assertLineChartOptions, type LineChartOptions, type LinePoint, type LineSeries } from './line-options.js';
import { planLineChart, type LinePlan } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };

const month = (index: number, day = 1) => new Date(Date.UTC(2025, index, day));
const monthly = (values: readonly (number | null)[]): LinePoint[] => values.map((value, index) => ({ time: month(index), value }));
const seriesOf = (id: string, data: readonly LinePoint[], breakBefore?: readonly Date[]): LineSeries => ({
    id,
    name: id,
    data,
    ...(breakBefore && { breakBefore }),
});
const chartOf = (series: readonly LineSeries[], rest: Partial<LineChartOptions> = {}): LineChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    ...rest,
});
const planOf = (series: readonly LineSeries[], rest: Partial<LineChartOptions> = {}): LinePlan =>
    planLineChart(chartOf(series, rest), size, measureText);

const pointsOf = (subpath: string) =>
    [...subpath.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => `${Number(x).toFixed(2)},${Number(y).toFixed(2)}`);

/** Number of values in each stretch of a series, and the values that stand alone. */
const shapeOf = (plan: LinePlan, index = 0) => {
    const line = plan.series[index];
    if (!line) throw new Error('The series was not planned');
    return {
        stretches: line.path.split(/(?=M)/).filter(Boolean).map((subpath) => pointsOf(subpath).length),
        isolated: line.isolated.length,
    };
};
/** Positions of all values of a series, from left to right. */
const positionsOf = (plan: LinePlan, index = 0) => {
    const line = plan.series[index];
    if (!line) throw new Error('The series was not planned');
    const isolated = line.isolated.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`);
    return [...pointsOf(line.path), ...isolated].sort((a, b) => parseFloat(a) - parseFloat(b));
};

const six = monthly([1, 2, 3, 4, 5, 6]);

describe('breaks in a line', () => {
    it('cuts the line before the given time and shows every value where it was', () => {
        const broken = planOf([seriesOf('a', six, [month(3)])]);

        expect(shapeOf(broken)).toEqual({ stretches: [3, 3], isolated: 0 });
        expect(positionsOf(broken)).toEqual(positionsOf(planOf([seriesOf('a', six)])));
    });

    it.each([
        ['the time of an observation, which starts the new stretch', month(3), [3, 3]],
        ['just after an observation, which ends the old stretch', new Date(month(3).getTime() + 1), [4, 2]],
        ['a time without an observation', month(2, 15), [3, 3]],
    ])('cuts at %s', (_, time, stretches) => {
        expect(shapeOf(planOf([seriesOf('a', six, [time])])).stretches).toEqual(stretches);
    });

    it('shows a value that a break leaves alone as a point', () => {
        expect(shapeOf(planOf([seriesOf('a', six, [month(1)])]))).toEqual({ stretches: [5], isolated: 1 });
        expect(shapeOf(planOf([seriesOf('a', six, [month(3), month(4)])]))).toEqual({ stretches: [3, 2], isolated: 1 });
    });

    it('cuts at every position, in any order and however often it is given', () => {
        const breaks = [month(4), month(2), month(4), month(1, 10), month(1, 20)];

        expect(shapeOf(planOf([seriesOf('a', six, breaks)]))).toEqual({ stretches: [2, 2, 2], isolated: 0 });
        expect(breaks).toEqual([month(4), month(2), month(4), month(1, 10), month(1, 20)]);
    });

    it.each([
        ['no position', []],
        ['a position before the first observation', [month(-5)]],
        ['the time of the first observation', [month(0)]],
        ['a position after the last observation', [month(9)]],
    ])('leaves the line whole with %s', (_, breaks) => {
        const plan = planOf([seriesOf('a', six, breaks)]);

        expect(plan).toEqual(planOf([seriesOf('a', six)]));
    });

    it.each([
        ['a missing value just before it', [1, 2, null, 4, 5, 6], month(3), { stretches: [2, 3], isolated: 0 }],
        ['a missing value just after it', [1, 2, 3, null, 5, 6], month(3), { stretches: [3, 2], isolated: 0 }],
        ['a missing value elsewhere', [1, null, 3, 4, 5, 6], month(4), { stretches: [2, 2], isolated: 1 }],
    ])('cuts in the right place next to %s', (_, values, time, expected) => {
        expect(shapeOf(planOf([seriesOf('a', monthly(values), [time])]))).toEqual(expected);
    });

    it('cuts in the right place with a monthly interval and a month without a row', () => {
        const data = monthly([1, 2, 3, 4, 5, 6, 7, 8]).filter((_, index) => index !== 2);
        const plan = planOf([seriesOf('a', data, [month(5)])], { observationInterval: 'month' });

        expect(shapeOf(plan)).toEqual({ stretches: [2, 2, 3], isolated: 0 });
        expect(shapeOf(planOf([seriesOf('a', data, [month(2)])], { observationInterval: 'month' })).stretches).toEqual([2, 5]);
    });

    it('cuts only the series that has the position', () => {
        const plan = planOf([
            seriesOf('a', six, [month(3)]),
            seriesOf('b', six),
            seriesOf('c', six, [month(2)]),
        ]);

        expect([0, 1, 2].map((index) => shapeOf(plan, index).stretches)).toEqual([[3, 3], [6], [2, 4]]);
    });

    it('marks every value once when points are shown', () => {
        const plan = planOf([seriesOf('a', six, [month(1), month(4)])], { showPoints: true });
        const [line] = plan.series;

        expect(shapeOf(plan)).toEqual({ stretches: [3, 2], isolated: 1 });
        expect(line?.points).toHaveLength(5);
        expect(line?.points.map(({ x }) => x)).not.toContain(line?.isolated[0]?.x);
    });

    it.each([
        ['UTC', undefined],
        ['Asia/Tokyo', 'month'],
        ['America/New_York', undefined],
        // 夏時間の間は、現地の午前 0 時が UTC では前日になる。
        ['Europe/London', undefined],
        ['Pacific/Kiritimati', undefined],
    ] as const)('cuts between the intended observations when data and breaks are made in %s', (zone, observationInterval) => {
        const original = process.env.TZ;
        process.env.TZ = zone;
        try {
            const data = Array.from({ length: 12 }, (_, index) => ({ time: new Date(2025, index, 1), value: index }));
            const plan = planOf(
                [seriesOf('a', data, [new Date(2025, 3, 1), new Date(2025, 10, 1)])],
                observationInterval ? { observationInterval } : {},
            );

            expect(shapeOf(plan)).toEqual({ stretches: [3, 7, 2], isolated: 0 });
        } finally {
            if (original === undefined) delete process.env.TZ;
            else process.env.TZ = original;
        }
    });

    it('compares instants, so a position at local midnight in Japan cuts before a month that starts in UTC', () => {
        const plan = planOf([seriesOf('a', six, [new Date('2025-04-01T00:00:00+09:00')])]);

        expect(shapeOf(plan).stretches).toEqual([3, 3]);
    });
});

describe('invalid breaks', () => {
    const withBreaks = (breakBefore: unknown) => ({
        ...chartOf([seriesOf('a', six)]),
        series: [seriesOf('a', six), { ...seriesOf('b', six), breakBefore }],
    });
    const arrayFix = "Pass an array such as [new Date('2025-04-01')], or omit it.";

    it.each([
        ['a date on its own', month(3), `series[1].breakBefore must be an array, but received a Date. ${arrayFix}`],
        ['a string', '2025-04-01', `series[1].breakBefore must be an array, but received a string. ${arrayFix}`],
        ['null', null, `series[1].breakBefore must be an array, but received null. ${arrayFix}`],
        [
            'a date string in the array',
            [month(3), '2025-04-01'],
            'series[1].breakBefore[1] must be a valid Date, but received a string. Convert it to a Date first.',
        ],
        ['a timestamp', [1743465600000], 'series[1].breakBefore[0] must be a valid Date, but received a number. Convert it to a Date first.'],
        [
            'an invalid date',
            [new Date('x')],
            'series[1].breakBefore[0] must be a valid Date, but received an invalid Date. Convert it to a Date first.',
        ],
    ])('rejects %s with the setting, the received type and a fix', (_, breakBefore, message) => {
        expect(() => { assertLineChartOptions(withBreaks(breakBefore)); }).toThrow(message);
    });

    it('rejects a hole in the array', () => {
        expect(() => { assertLineChartOptions(withBreaks(new Array<Date>(1))); }).toThrow(
            'series[1].breakBefore[0] must be a valid Date, but received undefined',
        );
    });
});
