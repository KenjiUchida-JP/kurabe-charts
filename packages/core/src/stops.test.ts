import { describe, expect, it } from 'vitest';
import { barStops, planBarChart } from './bar-plan.js';
import { comboStops, planComboChart } from './combo-plan.js';
import { lineStops, planLineChart } from './line-plan.js';
import type { Stops } from './stops.js';

const size = { width: 600, height: 320 };
const measure = (text: string) => text.length * 7;
const on = (date: string, value: number | null) => ({ time: new Date(date), value });
const series = (id: string, ...data: ReturnType<typeof on>[]) => ({ id, name: id, data });
const valueAxis = { unit: 'items' };

const readAll = (stops: Stops, seriesCount: number) =>
    Array.from({ length: stops.count }, (_, index) => [
        stops.label(index),
        ...Array.from({ length: seriesCount }, (_, item) => stops.read(item, index).value),
    ]);

const line = (options: Parameters<typeof planLineChart>[0]) => {
    const plan = planLineChart(options, size, measure);
    return { plan, stops: lineStops(options, plan) };
};
const bar = (options: Parameters<typeof planBarChart>[0]) => {
    const plan = planBarChart(options, size, measure);
    return { plan, stops: barStops(options, plan) };
};
const combo = (options: Parameters<typeof planComboChart>[0]) => {
    const plan = planComboChart(options, size, measure);
    return { plan, stops: comboStops(options, plan) };
};

describe('places of a line chart', () => {
    const options = {
        series: [
            series('a', on('2025-01-01', 1), on('2025-02-01', null), on('2025-04-01', 4)),
            series('b', on('2025-01-15', 10), on('2025-02-01', 20)),
        ],
        valueAxis,
    };

    it('has a place for every time of any series, and never reads a value of another time', () => {
        expect(readAll(line(options).stops, 2)).toEqual([
            ['2025-01-01', 1, undefined],
            ['2025-01-15', undefined, 10],
            ['2025-02-01', null, 20],
            ['2025-04-01', 4, undefined],
        ]);
    });

    it('places every time and mark where the line has them', () => {
        const { plan, stops } = line(options);

        expect(stops.x(0)).toBe(plan.plot.left);
        expect(stops.x(3)).toBe(plan.plot.right);
        // The line of `b` runs from its first to its second value.
        const [, x1, y1, x2, y2] = (/^M([\d.]+),([\d.]+)L([\d.]+),([\d.]+)$/.exec(plan.series[1]?.path ?? '') ?? []).map(Number);
        const marks = [stops.read(1, 1).mark, stops.read(1, 2).mark] as readonly { readonly x: number; readonly y: number }[];
        const ends = [
            [x1, y1],
            [x2, y2],
        ];
        // The path holds the coordinates with three decimals.
        for (const [index, [x, y]] of ends.entries()) {
            expect(marks[index]?.x).toBeCloseTo(x ?? Number.NaN, 2);
            expect(marks[index]?.y).toBeCloseTo(y ?? Number.NaN, 2);
        }
        expect(stops.read(0, 2).mark).toBeUndefined();
    });

    it('writes all times in one form, and a single time with its whole date', () => {
        const hours = line({ series: [series('a', on('2025-01-01T00:00Z', 1), on('2025-01-01T06:00Z', 2))], valueAxis });
        expect([0, 1].map((index) => hours.stops.label(index))).toEqual(['2025-01-01 00:00', '2025-01-01 06:00']);

        const single = line({ series: [series('a', on('2025-01-01', 1))], valueAxis });
        expect(single.stops.label(0)).toBe('2025-01-01');
    });
});

describe('places of a bar chart', () => {
    const data = [
        series('a', on('2025-01-01', 1), on('2025-03-05', 3)),
        series('b', on('2025-01-01', null), on('2025-03-25', -2)),
    ];

    it('has a place for every period of the interval, and tells a period without a row as missing', () => {
        const { stops } = bar({ series: data, valueAxis, observationInterval: 'month' });
        expect(readAll(stops, 2)).toEqual([
            ['2025-01', 1, null],
            ['2025-02', null, null],
            ['2025-03', 3, -2],
        ]);
    });

    it('has a place for every time without an interval, where a series without a row was not observed', () => {
        expect(readAll(bar({ series: data, valueAxis }).stops, 2)).toEqual([
            ['2025-01-01', 1, null],
            ['2025-03-05', 3, undefined],
            ['2025-03-25', undefined, -2],
        ]);
    });

    it('gives the place of every period the width that holds its bars', () => {
        const { plan, stops } = bar({ series: data, valueAxis, observationInterval: 'month' });

        expect(stops.x(1)).toBe(plan.periodTicks[1]);
        expect(stops.width).toBeCloseTo((plan.periodTicks[1] ?? 0) - (plan.periodTicks[0] ?? 0));
        for (const [item, index, drawn] of [[0, 2, plan.series[0]?.bars[1]], [1, 2, plan.series[1]?.bars[0]]] as const) {
            expect(stops.read(item, index).mark).toBeUndefined();
            expect(drawn?.x).toBeGreaterThanOrEqual(stops.x(index) - (stops.width ?? 0) / 2);
            expect((drawn?.x ?? 0) + (drawn?.width ?? 0)).toBeLessThanOrEqual(stops.x(index) + (stops.width ?? 0) / 2);
        }
    });

    it('identifies a period by itself, so that it is found again after earlier periods are added', () => {
        const { stops: before } = bar({ series: data, valueAxis, observationInterval: 'month' });
        const wider = [series('a', on('2024-12-01', 9), ...(data[0]?.data as ReturnType<typeof on>[]))];
        const { stops: after } = bar({ series: wider, valueAxis, observationInterval: 'month' });

        expect(after.keyAt(1)).toBe(before.keyAt(0));
    });
});

describe('places of a combined chart', () => {
    const bars = { type: 'bar' as const, axis: 'left' as const, ...series('bars', on('2025-01-01', 100), on('2025-02-01', 200)) };
    const ratio = { type: 'line' as const, axis: 'right' as const, ...series('line', on('2025-01-31', 5)) };
    const rightValueAxis = { unit: '%' };

    it('reads the row of the period with bars and an interval', () => {
        const { plan, stops } = combo({ series: [bars, ratio], valueAxis, rightValueAxis, observationInterval: 'month' });

        expect(readAll(stops, 2)).toEqual([
            ['2025-01', 100, 5],
            ['2025-02', 200, null],
        ]);
        expect(stops.read(0, 0).mark).toBeUndefined();
        expect(stops.read(1, 0).mark).toEqual((plan.series[1] as unknown as { isolated: unknown[] }).isolated[0]);
    });

    it('does not give a missing value of a line at another time to a period', () => {
        const other = { ...ratio, data: [on('2025-01-01', 5), on('2025-01-20', null)] };
        const { stops } = combo({ series: [bars, other], valueAxis, rightValueAxis });

        expect(readAll(stops, 2)).toEqual([
            ['2025-01', 100, 5],
            ['2025-02', 200, undefined],
        ]);
    });

    it('places lines without bars by their times', () => {
        const other = { ...ratio, axis: 'left' as const, id: 'other', name: 'other', data: [on('2025-01-01', 1)] };
        const { plan, stops } = combo({ series: [ratio, other], valueAxis, rightValueAxis });

        expect(readAll(stops, 2)).toEqual([
            ['2025-01-01', undefined, 1],
            ['2025-01-31', 5, undefined],
        ]);
        expect([stops.x(0), stops.x(1)]).toEqual([plan.plot.left, plan.plot.right]);
    });
});
