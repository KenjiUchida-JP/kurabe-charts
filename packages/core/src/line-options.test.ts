import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { assertLineChartOptions } from './line-options.js';

const point = (month: number, value: unknown = month) => ({
    time: new Date(Date.UTC(2024, month, 1)),
    value,
});

const optionsWith = (series: object = {}, rest: object = {}) => ({
    series: [{ id: 'sales', name: 'Sales', data: [point(0), point(1)], ...series }],
    valueAxis: { unit: 'million yen' },
    ...rest,
});

describe('assertLineChartOptions', () => {
    it('accepts valid options', () => {
        expect(() => { assertLineChartOptions(optionsWith({}, { width: 600, height: 300 })); }).not.toThrow();
    });

    it('accepts dates created in another window', () => {
        const time: unknown = runInNewContext('new Date(0)');
        expect(() => { assertLineChartOptions(optionsWith({ data: [{ time, value: 1 }] })); }).not.toThrow();
    });

    it.each([
        ['missing options', undefined, 'options must be an object, but received undefined'],
        ['no series', { ...optionsWith(), series: [] }, 'series must be an array with exactly one series, but received an array of length 0'],
        ['an empty id', optionsWith({ id: '' }), 'series[0].id must be a non-empty string, but received an empty string'],
        ['a name of another type', optionsWith({ name: 1 }), 'series[0].name must be a non-empty string, but received a number'],
        ['no points', optionsWith({ data: [] }), 'series[0].data must be an array with at least one point, but received an array of length 0'],
        ['a null value', optionsWith({ data: [point(0), point(1, null)] }), 'series[0].data[1].value must be a finite number, but received null'],
        ['a numeric string', optionsWith({ data: [point(0, '12345')] }), 'series[0].data[0].value must be a finite number, but received a string'],
        ['a NaN value', optionsWith({ data: [point(0, NaN)] }), 'series[0].data[0].value must be a finite number, but received NaN'],
        ['a date string', optionsWith({ data: [{ time: '2024-01-01', value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received a string'],
        ['an invalid date', optionsWith({ data: [{ time: new Date('x'), value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received an invalid Date'],
        ['unsorted times', optionsWith({ data: [point(1), point(0)] }), 'series[0].data[1].time must be later than the time of the previous point'],
        ['repeated times', optionsWith({ data: [point(1), point(1)] }), 'series[0].data[1].time must be later than the time of the previous point'],
        ['a missing unit', optionsWith({}, { valueAxis: {} }), 'valueAxis.unit must be a non-empty string, but received undefined'],
        ['a zero width', optionsWith({}, { width: 0 }), 'width must be a positive finite number, but received 0'],
        ['a height of another type', optionsWith({}, { height: '300px' }), 'height must be a positive finite number, but received a string'],
    ])('rejects %s with the setting, the received type and a fix', (_, options, message) => {
        expect(() => { assertLineChartOptions(options); }).toThrow(message);
    });

    it('does not repeat the received data in the message', () => {
        expect(() => { assertLineChartOptions(optionsWith({ data: [point(0, 'secret-value')] })); }).toThrow(
            /^(?!.*secret-value)/,
        );
    });
});
