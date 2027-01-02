import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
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

const seriesWithIds = (ids: string) => ({
    ...optionsWith(),
    series: Array.from(ids, (id) => ({ id, name: 'Sales', data: [point(0)] })),
});

describe('assertLineChartOptions', () => {
    it('accepts up to seven series', () => {
        expect(() => { assertLineChartOptions(seriesWithIds('abcdefg')); }).not.toThrow();
    });

    it('accepts series with the same name, because only the id identifies them', () => {
        expect(() => { assertLineChartOptions(seriesWithIds('ab')); }).not.toThrow();
    });

    it('checks the color where the browser can, and accepts any text elsewhere', () => {
        const options = optionsWith({ color: 'secret-color' });
        expect(() => { assertLineChartOptions(options); }).not.toThrow();

        try {
            // A test environment may define only a part of the object.
            vi.stubGlobal('CSS', { escape: String });
            expect(() => { assertLineChartOptions(options); }).not.toThrow();

            vi.stubGlobal('CSS', { supports: (_property: string, value: string) => value === 'teal' });
            expect(() => { assertLineChartOptions(optionsWith({ color: 'teal' })); }).not.toThrow();
            expect(() => { assertLineChartOptions(options); }).toThrow(
                /^series\[0\]\.color must be a CSS color, but received a string\. Pass a CSS color(?!.*secret-color)/,
            );
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('accepts valid options', () => {
        expect(() => { assertLineChartOptions(optionsWith({}, { width: 600, height: 300 })); }).not.toThrow();
    });

    it.each([{}, { labelOrientation: 'horizontal' }, { labelOrientation: 'slanted' }])('accepts the time axis %o', (timeAxis) => {
        expect(() => { assertLineChartOptions(optionsWith({}, { timeAxis })); }).not.toThrow();
    });

    it.each([undefined, true, false])('accepts showPoints %s', (showPoints) => {
        expect(() => { assertLineChartOptions(optionsWith({}, { showPoints })); }).not.toThrow();
    });

    it.each([
        ['a string', 'true', 'a string'],
        ['a number', 1, 'a number'],
        ['null', null, 'null'],
    ])('explains how to fix showPoints given as %s', (_, showPoints, kind) => {
        expect(() => { assertLineChartOptions(optionsWith({}, { showPoints })); }).toThrow(
            new TypeError(`showPoints must be a boolean, but received ${kind}. Pass true to mark every point, or omit it.`),
        );
    });

    it('accepts dates created in another window', () => {
        const time: unknown = runInNewContext('new Date(0)');
        expect(() => { assertLineChartOptions(optionsWith({ data: [{ time, value: 1 }] })); }).not.toThrow();
    });

    it('accepts missing values written as null, in any position', () => {
        const data = [point(0, null), point(1), point(2, null), point(3, null), point(4), point(5, null)];
        expect(() => { assertLineChartOptions(optionsWith({ data })); }).not.toThrow();
    });

    it.each([
        ['no rows', []],
        ['only missing values', [point(0, null), point(1, null)]],
    ])('accepts %s so that the chart can show an empty state', (_, data) => {
        expect(() => { assertLineChartOptions(optionsWith({ data })); }).not.toThrow();
    });

    it('accepts observations in the same month unless the interval is monthly', () => {
        const data = [{ time: new Date(Date.UTC(2024, 0, 1)), value: 1 }, { time: new Date(Date.UTC(2024, 0, 20)), value: 2 }];

        expect(() => { assertLineChartOptions(optionsWith({ data })); }).not.toThrow();
        expect(() => { assertLineChartOptions(optionsWith({ data }, { observationInterval: 'month' })); }).toThrow(
            'series[0].data[1].time must be in a later month than the previous point',
        );
    });

    it.each(['UTC', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
        'judges the month in UTC when the runtime uses %s',
        (zone) => {
            const original = process.env.TZ;
            process.env.TZ = zone;
            try {
                const data = [
                    { time: new Date('2024-01-31T23:59:59.999Z'), value: 1 },
                    { time: new Date('2024-02-01T00:00:00.000Z'), value: 2 },
                ];
                expect(() => { assertLineChartOptions(optionsWith({ data }, { observationInterval: 'month' })); }).not.toThrow();

                const sameMonth = [
                    { time: new Date('2024-01-01T00:00:00.000Z'), value: 1 },
                    { time: new Date('2024-01-31T23:59:59.999Z'), value: 2 },
                ];
                expect(() => { assertLineChartOptions(optionsWith({ data: sameMonth }, { observationInterval: 'month' })); }).toThrow(
                    'in a later month',
                );
            } finally {
                if (original === undefined) delete process.env.TZ;
                else process.env.TZ = original;
            }
        },
    );

    it('does not accept a missing value in a row that also lacks a valid time', () => {
        const data = [{ time: new Date('x'), value: null }];
        expect(() => { assertLineChartOptions(optionsWith({ data })); }).toThrow(
            'series[0].data[0].time must be a valid Date, but received an invalid Date',
        );
    });

    it.each([
        ['missing options', undefined, 'options must be an object, but received undefined'],
        ['no series', { ...optionsWith(), series: [] }, 'series must be an array of 1 to 7 series, but received an array of length 0'],
        ['series that are not an array', { ...optionsWith(), series: {} }, 'series must be an array of 1 to 7 series, but received an object'],
        ['more series than can be told apart', seriesWithIds('abcdefgh'), 'series must be an array of 1 to 7 series, but received an array of length 8. More lines cannot be told apart. Show fewer series, or split them into several charts.'],
        ['a series of another type', { ...optionsWith(), series: [...optionsWith().series, null] }, 'series[1] must be an object, but received null'],
        ['a repeated id', seriesWithIds('abca'), 'series[3].id must be unique, but series[0] has the same id. Give each series its own id, and keep it the same across updates.'],
        ['an invalid value in a later series', { ...optionsWith(), series: [...optionsWith().series, { id: 'b', name: 'B', data: [point(0, NaN)] }] }, 'series[1].data[0].value must be a finite number or null, but received NaN'],
        ['a color of another type', optionsWith({ color: 255 }), 'series[0].color must be a non-empty string, but received a number'],
        ['an empty color', optionsWith({ color: '' }), 'series[0].color must be a non-empty string, but received an empty string'],
        ['an empty id', optionsWith({ id: '' }), 'series[0].id must be a non-empty string, but received an empty string'],
        ['a name of another type', optionsWith({ name: 1 }), 'series[0].name must be a non-empty string, but received a number'],
        ['data that is not an array', optionsWith({ data: {} }), 'series[0].data must be an array, but received an object'],
        ['an undefined value', optionsWith({ data: [point(0), { time: new Date(Date.UTC(2024, 1, 1)), value: undefined }] }), 'series[0].data[1].value must be a finite number or null, but received undefined'],
        ['a numeric string', optionsWith({ data: [point(0, '12345')] }), 'series[0].data[0].value must be a finite number or null, but received a string'],
        ['an empty string', optionsWith({ data: [point(0, '')] }), 'series[0].data[0].value must be a finite number or null, but received an empty string'],
        ['a boolean value', optionsWith({ data: [point(0, false)] }), 'series[0].data[0].value must be a finite number or null, but received a boolean'],
        ['a bigint value', optionsWith({ data: [point(0, 1n)] }), 'series[0].data[0].value must be a finite number or null, but received a bigint'],
        ['a NaN value', optionsWith({ data: [point(0, NaN)] }), 'series[0].data[0].value must be a finite number or null, but received NaN'],
        ['an infinite value', optionsWith({ data: [point(0), point(1, -Infinity)] }), 'series[0].data[1].value must be a finite number or null, but received -Infinity'],
        ['an interval of another type', optionsWith({}, { observationInterval: 1 }), 'observationInterval must be "month", but received a number'],
        ['an interval that is not supported', optionsWith({}, { observationInterval: 'week' }), 'observationInterval must be "month", but received a string'],
        ['a null interval', optionsWith({}, { observationInterval: null }), 'observationInterval must be "month", but received null'],
        ['a row without a time', optionsWith({ data: [{ value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received undefined'],
        ['a timestamp number', optionsWith({ data: [{ time: 1704067200000, value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received a number'],
        ['a date string', optionsWith({ data: [{ time: '2024-01-01', value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received a string'],
        ['an invalid date', optionsWith({ data: [{ time: new Date('x'), value: 1 }] }), 'series[0].data[0].time must be a valid Date, but received an invalid Date'],
        ['unsorted times', optionsWith({ data: [point(1), point(0)] }), 'series[0].data[1].time must be later than the time of the previous point'],
        ['repeated times', optionsWith({ data: [point(1), point(1)] }), 'series[0].data[1].time must be later than the time of the previous point'],
        ['a missing unit', optionsWith({}, { valueAxis: {} }), 'valueAxis.unit must be a non-empty string, but received undefined'],
        ['a time axis of another type', optionsWith({}, { timeAxis: 'slanted' }), 'timeAxis must be an object, but received a string'],
        ['a null time axis', optionsWith({}, { timeAxis: null }), 'timeAxis must be an object, but received null'],
        ['an angle as a label direction', optionsWith({}, { timeAxis: { labelOrientation: 45 } }), 'timeAxis.labelOrientation must be "horizontal" or "slanted", but received a number'],
        ['a label direction that is not supported', optionsWith({}, { timeAxis: { labelOrientation: 'vertical' } }), 'timeAxis.labelOrientation must be "horizontal" or "slanted", but received a string'],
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
