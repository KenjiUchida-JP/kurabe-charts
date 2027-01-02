import { describe, expect, it } from 'vitest';
import { assertBarChartOptions } from './bar-options.js';
import type { TimeRange } from './chart-options.js';
import { assertLineChartOptions } from './line-options.js';
import { withinTimeRange } from './time-range.js';

const rows = (dates: readonly string[]) => dates.map((date, index) => ({ time: new Date(date), value: index }));

const everyMonth = (from: string, count: number, day: 'first' | 'last' = 'first'): string[] => {
    const start = new Date(from);
    return Array.from({ length: count }, (_, index) =>
        new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index + (day === 'last' ? 1 : 0), day === 'last' ? 0 : 1)).toISOString(),
    );
};

const datesWithin = (dates: readonly string[], timeRange: TimeRange, observationInterval?: 'month' | 'year'): string[] => {
    const { series } = withinTimeRange({
        series: [{ id: 'sales', data: rows(dates) }],
        timeRange,
        ...(observationInterval && { observationInterval }),
    });
    return (series[0]?.data ?? []).map(({ time }) => time.toISOString().replace('T00:00:00.000Z', ''));
};

describe('withinTimeRange', () => {
    it('counts years on the calendar, not rows, when months are absent', () => {
        const dates = everyMonth('2020-01-01', 72).filter((date) => !/^(2023-05|2024-02|2024-03)/.test(date));

        for (const interval of [undefined, 'month'] as const) {
            const kept = datesWithin(dates, { end: new Date('2025-12-01'), years: 3 }, interval);
            expect(kept[0]).toBe('2023-01-01');
            expect(kept.at(-1)).toBe('2025-12-01');
            expect(kept).toHaveLength(33);
        }
    });

    it('includes the row at the end and excludes the one exactly the given length earlier', () => {
        const dates = ['2022-06-15', '2022-06-15T00:00:00.001Z', '2025-06-15', '2025-06-15T00:00:00.001Z'];

        expect(datesWithin(dates, { end: new Date('2025-06-15'), years: 3 })).toEqual(['2022-06-15T00:00:00.001Z', '2025-06-15']);
        expect(datesWithin(dates, { end: new Date('2025-06-15'), months: 36 })).toEqual(['2022-06-15T00:00:00.001Z', '2025-06-15']);
    });

    it.each([
        ['2025-02-28', 12, '2024-03-31'],
        ['2024-02-29', 12, '2023-03-31'],
        ['2025-04-30', 1, '2025-04-30'],
        ['2025-12-31', 36, '2023-01-31'],
    ])('keeps whole months up to a month end: %s, %i months', (end, months, first) => {
        const kept = datesWithin(everyMonth('2020-01-01', 72, 'last'), { end: new Date(end), months });

        expect(kept[0]).toBe(first);
        expect(kept.at(-1)).toBe(end);
        expect(kept).toHaveLength(months);
    });

    it('uses the last day of a month that is too short for the day of the end', () => {
        const dates = ['2025-02-27', '2025-02-28', '2025-03-01', '2025-05-30'];

        expect(datesWithin(dates, { end: new Date('2025-05-30'), months: 3 })).toEqual(['2025-03-01', '2025-05-30']);
    });

    it('compares whole months or years with an interval, wherever in them the rows and the end are', () => {
        const starts = datesWithin(everyMonth('2024-01-01', 24), { end: new Date('2025-06-10'), months: 3 }, 'month');
        const ends = datesWithin(everyMonth('2024-01-01', 24, 'last'), { end: new Date('2025-06-10'), months: 3 }, 'month');
        expect(starts).toEqual(['2025-04-01', '2025-05-01', '2025-06-01']);
        expect(ends).toEqual(['2025-04-30', '2025-05-31', '2025-06-30']);

        const years = ['2021-03-31', '2022-03-31', '2023-03-31', '2024-12-31', '2025-12-31'];
        expect(datesWithin(years, { end: new Date('2025-03-31'), years: 3 }, 'year')).toEqual(['2023-03-31', '2024-12-31', '2025-12-31']);
        expect(datesWithin(years, { end: new Date('2025-03-31'), months: 12 }, 'year')).toEqual(['2025-12-31']);
    });

    it('keeps every row up to the end when the length reaches before the earliest possible date', () => {
        for (const interval of [undefined, 'month', 'year'] as const) {
            expect(datesWithin(['0001-01-01', '2024-01-01', '2026-01-01'], { end: new Date('2025-01-01'), years: 1e9 }, interval)).toEqual([
                '0001-01-01',
                '2024-01-01',
            ]);
        }
    });

    it('applies the same range to every series and leaves the given rows as they are', () => {
        const long = Object.freeze(rows(['2020-01-01', '2024-01-01', '2025-01-01']));
        const short = Object.freeze(rows(['2019-01-01']));
        const options = Object.freeze({
            series: Object.freeze([Object.freeze({ id: 'a', data: long }), Object.freeze({ id: 'b', data: short })]),
            timeRange: Object.freeze({ end: new Date('2025-01-01'), years: 3 }),
        });

        const { series } = withinTimeRange(options);

        expect(series.map(({ id, data }) => [id, data.length])).toEqual([['a', 2], ['b', 0]]);
        expect(long).toHaveLength(3);
        expect(short).toHaveLength(1);
    });

    it('returns the same options without a range', () => {
        const options = { series: [{ id: 'sales', data: rows(['2025-01-01']) }] };

        expect(withinTimeRange(options)).toBe(options);
    });
});

describe('the check of timeRange', () => {
    const options = (timeRange: unknown, rest: object = {}) => ({
        series: [{ id: 'sales', name: 'Sales', data: rows(['2025-01-01']) }],
        valueAxis: { unit: '%' },
        timeRange,
        ...rest,
    });
    const end = new Date('2025-01-01');

    it.each([
        [3, /^timeRange must be an object, but received a number\./],
        [{ years: 3 }, /^timeRange\.end must be a valid Date, but received undefined\./],
        [{ end: new Date(NaN), years: 3 }, /^timeRange\.end must be a valid Date, but received an invalid Date\./],
        [{ end }, /^timeRange must have either years or months/],
        [{ end, years: 3, months: 36 }, /^timeRange must have either years or months/],
        [{ end, years: 0 }, /^timeRange\.years must be a positive whole number, but received 0\./],
        [{ end, months: 1.5 }, /^timeRange\.months must be a positive whole number, but received a number\./],
        [{ end, years: '3' }, /^timeRange\.years must be a positive whole number, but received a string\./],
    ])('rejects %o', (timeRange, message) => {
        expect(() => { assertLineChartOptions(options(timeRange)); }).toThrow(message);
        expect(() => { assertBarChartOptions(options(timeRange)); }).toThrow(message);
    });

    it('rejects a part of a year when each row stands for a year', () => {
        expect(() => { assertBarChartOptions(options({ end, months: 18 }, { observationInterval: 'year' })); }).toThrow(
            /^timeRange\.months must be a multiple of 12 when observationInterval is "year"/,
        );
        expect(() => { assertBarChartOptions(options({ end, months: 24 }, { observationInterval: 'year' })); }).not.toThrow();
        expect(() => { assertBarChartOptions(options({ end, months: 18 }, { observationInterval: 'month' })); }).not.toThrow();
    });

    it('accepts an omitted range, and undefined for the length that is not used', () => {
        expect(() => { assertLineChartOptions(options(undefined)); }).not.toThrow();
        expect(() => { assertLineChartOptions(options({ end, years: 3, months: undefined })); }).not.toThrow();
    });
});
