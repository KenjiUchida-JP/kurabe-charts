import { describe, expect, it } from 'vitest';
import { assertComboChartOptions, type ComboChartOptions } from './combo-options.js';

const time = (month: number, day = 1) => new Date(Date.UTC(2024, month, day));
const bar = { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: [{ time: time(0), value: 1 }, { time: time(1), value: null }] } as const;
const line = { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: [{ time: time(0), value: 2 }] } as const;
const valid: ComboChartOptions = { series: [bar, line], valueAxis: { unit: 'million yen' }, rightValueAxis: { unit: '%' } };
const messageFor = (options: unknown): string => {
    try {
        assertComboChartOptions(options);
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    throw new Error('The options were accepted');
};
const withSeries = (...series: readonly object[]) => ({ ...valid, series });
const lineAt = (...data: readonly object[]) => withSeries(bar, { ...line, data });

describe('assertComboChartOptions', () => {
    it.each([
        ['bars and a line', valid],
        ['a monthly interval with rows on different days', { ...lineAt({ time: time(0, 31), value: 1 }), observationInterval: 'month' }],
        [
            'a yearly interval',
            {
                ...withSeries({ ...bar, data: [{ time: time(0), value: 1 }, { time: new Date(Date.UTC(2025, 0, 1)), value: 2 }] }, line),
                observationInterval: 'year',
            },
        ],
        ['lines only at any times', withSeries(line, { ...line, id: 'other', axis: 'left', data: [{ time: time(0, 9), value: 1 }] })],
        ['a line without a value at a time without a bar', lineAt({ time: time(0), value: 1 }, { time: time(0, 9), value: null })],
        ['a line with fewer rows than the bars', lineAt({ time: time(1), value: 1 })],
        ['bars without any row', withSeries({ ...bar, data: [] }, { ...line, data: [{ time: time(0, 9), value: 1 }] })],
        ['one side only, without the unit of the other', { series: [bar], valueAxis: { unit: 'yen' } }],
        ['breaks and points', { ...withSeries(bar, { ...line, breakBefore: [time(1)] }), showPoints: true }],
    ])('accepts %s', (_, options) => {
        expect(() => { assertComboChartOptions(options); }).not.toThrow();
    });

    it.each([
        ['a series without a type', withSeries({ ...bar, type: undefined }), 'series[0].type must be "bar" or "line", but received undefined.'],
        ['an unknown type', withSeries(bar, { ...line, type: 'area' }), 'series[1].type must be "bar" or "line"'],
        ['a series without an axis', withSeries(bar, { ...line, axis: undefined }), 'series[1].axis must be "left" or "right", but received undefined.'],
        ['a series on the right without its unit', { ...valid, rightValueAxis: undefined }, 'rightValueAxis must be an object, but received undefined.'],
        ['an empty unit on the right', { ...valid, rightValueAxis: { unit: '' } }, 'rightValueAxis.unit must be a non-empty string'],
        ['a missing unit on the left', { ...valid, valueAxis: {} }, 'valueAxis.unit must be a non-empty string'],
        ['a wrong break', withSeries(bar, { ...line, breakBefore: ['2024-01-01'] }), 'series[1].breakBefore[0] must be a valid Date'],
        ['a wrong showPoints', { ...valid, showPoints: 'yes' }, 'showPoints must be a boolean'],
        ['an unknown interval', { ...valid, observationInterval: 'week' }, 'observationInterval must be "month" or "year"'],
        ['eight series', withSeries(...Array.from({ length: 8 }, (_, index) => ({ ...line, id: String(index) }))), 'series must be an array of 1 to 7 series'],
        ['a value that is not a number', lineAt({ time: time(0), value: NaN }), 'series[1].data[0].value must be a finite number or null'],
    ])('rejects %s', (_, options, expected) => {
        expect(messageFor(options)).toContain(expected);
    });

    it.each([
        ['on another day of the same month', time(0, 31)],
        ['made as local midnight east of UTC', new Date(time(0).getTime() - 9 * 3_600_000)],
        ['in a period without any bar', time(2)],
    ])('rejects a value of a line %s without an interval, because it would look like another period', (_, at) => {
        const message = messageFor(lineAt({ time: at, value: 1 }));

        expect(message).toContain('series[1].data[0].time');
        expect(message).toContain('observationInterval');
    });
});
