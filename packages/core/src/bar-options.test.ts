import { describe, expect, it } from 'vitest';
import { assertBarChartOptions, type BarChartOptions } from './bar-options.js';
import type { LineChartOptions } from './line-options.js';

const time = (month: number, year = 2024) => new Date(Date.UTC(year, month, 1));
const valid: BarChartOptions = {
    series: [{ id: 'sales', name: 'Sales', data: [{ time: time(0), value: 1 }, { time: time(1), value: null }] }],
    valueAxis: { unit: '%' },
};
const messageFor = (options: unknown): string => {
    try {
        assertBarChartOptions(options);
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    throw new Error('The options were accepted');
};
const withData = (data: unknown, rest: object = {}) => ({ ...valid, series: [{ id: 'sales', name: 'Sales', data }], ...rest });

describe('assertBarChartOptions', () => {
    it.each([
        ['a monthly interval', { ...valid, observationInterval: 'month' }],
        ['a yearly interval', withData([{ time: time(2, 2023), value: 1 }, { time: time(2), value: 2 }], { observationInterval: 'year' })],
        ['several rows per month without an interval', withData([{ time: time(0), value: 1 }, { time: new Date(Date.UTC(2024, 0, 9)), value: 2 }])],
        ['no rows', withData([])],
        ['slanted labels and a size', { ...valid, timeAxis: { labelOrientation: 'slanted' }, width: 400, height: 200 }],
    ])('accepts %s', (_, options) => {
        expect(() => { assertBarChartOptions(options); }).not.toThrow();
    });

    it.each([
        ['options', null, 'options must be an object, but received null. Pass { series, valueAxis }.'],
        ['series', { ...valid, series: [] }, 'series must be an array of 1 to 7 series, but received an array of length 0. Pass [{ id, name, data }].'],
        [
            'more series than can be told apart',
            { ...valid, series: Array.from('abcdefgh', (id) => ({ id, name: id, data: [] })) },
            'series must be an array of 1 to 7 series, but received an array of length 8. More bars cannot be told apart. Show fewer series, or split them into several charts.',
        ],
        ['a value', withData([{ time: time(0), value: NaN }]), 'series[0].data[0].value must be a finite number or null, but received NaN. Pass null for a missing value. NaN, undefined and empty strings are not accepted.'],
        ['a time', withData([{ time: '2024-01-01', value: 1 }]), 'series[0].data[0].time must be a valid Date, but received a string. Convert it to a Date first.'],
        [
            'the interval',
            { ...valid, observationInterval: 'week' },
            'observationInterval must be "month" or "year", but received a string. Pass the calendar period that each row stands for, or omit it to give every time a place of its own.',
        ],
        [
            'two rows in a year of a yearly interval',
            withData([{ time: time(0), value: 1 }, { time: time(11), value: 2 }], { observationInterval: 'year' }),
            'series[0].data[1].time must be in a later year than the previous point when observationInterval is "year". Pass one row per year, or omit observationInterval.',
        ],
        ['the unit', { ...valid, valueAxis: {} }, 'valueAxis.unit must be a non-empty string, but received undefined. Pass the unit of the values, such as "%".'],
        ['the width', { ...valid, width: -1 }, 'width must be a positive finite number, but received a negative number. Pass a size in CSS pixels or omit it.'],
    ])('names the setting, the kind of value and the fix for %s', (_, options, message) => {
        expect(messageFor(options)).toBe(message);
    });

    it('does not repeat the data in a message', () => {
        expect(messageFor(withData([{ time: time(0), value: 'secret' }]))).not.toContain('secret');
    });

    it('limits the settings of each kind of chart by type', () => {
        // @ts-expect-error A line chart has no yearly interval.
        const line: LineChartOptions = { ...valid, observationInterval: 'year' };
        // @ts-expect-error Bars cannot be stacked.
        const stacked: BarChartOptions = { ...valid, stacked: true };
        expect([line, stacked]).toHaveLength(2);
    });
});
