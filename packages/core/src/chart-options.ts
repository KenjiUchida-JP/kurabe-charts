import { periodNumber } from './observation-interval.js';
import { MAX_SERIES } from './series-style.js';

export interface ValueAxisOptions {
    /** Unit of the values, such as "million yen" or "%". */
    readonly unit: string;
    /**
     * Number of decimal places, from 0 to 20, for the labels of this axis and its values in the tooltip. Values are rounded
     * half away from zero, and zeros are added to reach the number. Labels of the axis are never rounded: they get more
     * decimal places where its steps need them. It changes only the text, not where values are drawn.
     * Without it, the axis has as many as its steps need, and the tooltip shows every digit.
     */
    readonly fractionDigits?: number;
}

export interface TimeAxisOptions {
    /**
     * Direction of the labels.
     * - `"horizontal"` (default)
     * - `"slanted"`: turned by 45 degrees, so that more labels fit into the same width. It needs more room below the plot.
     */
    readonly labelOrientation?: 'horizontal' | 'slanted';
}

/**
 * The part of the time axis to show, counted back from its end on the calendar in UTC. Pass either `years` or `months`.
 *
 * The row at `end` is included, and the one exactly the given length earlier is not. From the last day of a month, it
 * counts back to the last day of a month. When `observationInterval` is set, whole months or years are compared instead:
 * the one that contains `end` is the last, and the given length is the number of them.
 *
 * Make `end` and the times of the rows at midnight in UTC. Days and months of local midnights can differ in UTC.
 */
export type TimeRange = {
    /** The latest instant to show. */
    readonly end: Date;
} & (
    | {
          /** Number of calendar years up to `end`, a positive whole number. */
          readonly years: number;
          readonly months?: never;
      }
    | {
          /** Number of calendar months up to `end`, a positive whole number. It must be a multiple of 12 when each row stands for a year. */
          readonly months: number;
          readonly years?: never;
      }
);

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null;

/** Unlike `instanceof`, this also accepts dates created in another window. */
export const isDate = (value: unknown): value is Date => Object.prototype.toString.call(value) === '[object Date]';

/** Describes the kind of a value without repeating its content. */
const describeKind = (value: unknown): string => {
    if (value === undefined || value === null || value === 0) return String(value);
    if (value === '') return 'an empty string';
    if (Array.isArray(value)) return `an array of length ${String(value.length)}`;
    if (isDate(value)) return Number.isNaN(value.getTime()) ? 'an invalid Date' : 'a Date';
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) return String(value);
        return value < 0 ? 'a negative number' : 'a number';
    }
    return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
};

export const invalidSetting = (setting: string, expected: string, received: unknown, fix: string): TypeError =>
    new TypeError(`${setting} must be ${expected}, but received ${describeKind(received)}. ${fix}`);

export const assertText = (setting: string, value: unknown, fix: string): void => {
    if (typeof value !== 'string' || value === '') throw invalidSetting(setting, 'a non-empty string', value, fix);
};

export const assertLength = (setting: string, value: unknown): void => {
    if (value === undefined) return;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw invalidSetting(setting, 'a positive finite number', value, 'Pass a size in CSS pixels or omit it.');
    }
};

const isElement = (value: unknown): value is Element => isRecord(value) && value.nodeType === 1;

export const assertContainer = (container: unknown): void => {
    if (!isElement(container)) {
        throw invalidSetting('container', 'an Element', container, 'Check that the element exists before drawing.');
    }
};

export const assertValueAxis = (setting: string, axis: unknown, fix: string): void => {
    if (!isRecord(axis)) throw invalidSetting(setting, 'an object', axis, fix);
    const { unit, fractionDigits: digits } = axis;
    assertText(`${setting}.unit`, unit, 'Pass the unit of the values, such as "%".');
    if (digits !== undefined && !(Number.isInteger(digits) && (digits as number) >= 0 && (digits as number) <= 20)) {
        throw invalidSetting(`${setting}.fractionDigits`, 'a whole number from 0 to 20', digits, 'Pass the number of decimal places, or omit it.');
    }
};

const assertTimeAxis = (timeAxis: unknown): void => {
    if (timeAxis === undefined) return;
    if (!isRecord(timeAxis)) throw invalidSetting('timeAxis', 'an object', timeAxis, 'Pass { labelOrientation }, or omit it.');
    const { labelOrientation } = timeAxis;
    if (labelOrientation === undefined || labelOrientation === 'horizontal' || labelOrientation === 'slanted') return;
    throw invalidSetting(
        'timeAxis.labelOrientation',
        '"horizontal" or "slanted"',
        labelOrientation,
        'Pass "slanted", or omit it to keep the labels horizontal.',
    );
};

const assertTimeRange = (timeRange: unknown, interval: Interval | undefined): void => {
    if (timeRange === undefined) return;
    if (!isRecord(timeRange)) throw invalidSetting('timeRange', 'an object', timeRange, 'Pass { end, years } or { end, months }, or omit it to show all rows.');
    const { end, years, months } = timeRange;
    if (!isDate(end) || Number.isNaN(end.getTime())) throw invalidSetting('timeRange.end', 'a valid Date', end, 'Pass the latest time to show.');
    if ((years === undefined) === (months === undefined)) {
        throw new TypeError('timeRange must have either years or months. Pass one of them, such as { end, years: 3 }.');
    }
    const [unit, length] = years === undefined ? ['months', months] : ['years', years];
    if (!Number.isInteger(length) || (length as number) <= 0) {
        throw invalidSetting(`timeRange.${unit}`, 'a positive whole number', length, `Pass the number of calendar ${unit} to show.`);
    }
    if (interval === 'year' && unit === 'months' && (length as number) % 12 !== 0) {
        throw new RangeError('timeRange.months must be a multiple of 12 when observationInterval is "year", because each row stands for a whole year. Pass years instead.');
    }
};

type Interval = Parameters<typeof periodNumber>[1];

export const assertData = (setting: string, data: unknown, interval: Interval | undefined): void => {
    if (!Array.isArray(data)) {
        throw invalidSetting(setting, 'an array', data, 'Pass an array of { time, value } objects, which may be empty.');
    }
    let previousTime = -Infinity;
    for (const [index, point] of (data as readonly unknown[]).entries()) {
        const name = `${setting}[${String(index)}]`;
        if (!isRecord(point)) throw invalidSetting(name, 'an object', point, 'Pass a { time, value } object.');
        const { time, value } = point;
        if (!isDate(time) || Number.isNaN(time.getTime())) {
            throw invalidSetting(`${name}.time`, 'a valid Date', time, 'Convert it to a Date first.');
        }
        if (time.getTime() <= previousTime) {
            throw new RangeError(
                `${name}.time must be later than the time of the previous point. Sort the data by time and remove repeated times.`,
            );
        }
        if (interval && previousTime > -Infinity && periodNumber(time, interval) === periodNumber(new Date(previousTime), interval)) {
            throw new RangeError(
                `${name}.time must be in a later ${interval} than the previous point when observationInterval is "${interval}". Pass one row per ${interval}, or omit observationInterval.`,
            );
        }
        previousTime = time.getTime();
        if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
            throw invalidSetting(
                `${name}.value`,
                'a finite number or null',
                value,
                'Pass null for a missing value. NaN, undefined and empty strings are not accepted.',
            );
        }
    }
};

export const assertColor = (setting: string, color: unknown): void => {
    if (color === undefined) return;
    const fix = 'Pass a CSS color such as "#1f77b4" or "var(--brand)", or omit it.';
    assertText(setting, color, fix);
    // サーバーやテストなど、ブラウザ以外の環境では、CSS がないか、一部の関数しかない。
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && !CSS.supports('color', color as string)) throw invalidSetting(setting, 'a CSS color', color, fix);
};

const assertSeries = (series: unknown, interval: Interval | undefined, marks: string): void => {
    const expected = `an array of 1 to ${String(MAX_SERIES)} series`;
    if (!Array.isArray(series) || series.length === 0) {
        throw invalidSetting('series', expected, series, 'Pass [{ id, name, data }].');
    }
    if (series.length > MAX_SERIES) {
        throw invalidSetting('series', expected, series, `More ${marks} cannot be told apart. Show fewer series, or split them into several charts.`);
    }
    const firstIndex = new Map<unknown, number>();
    for (const [index, item] of (series as readonly unknown[]).entries()) {
        const name = `series[${String(index)}]`;
        if (!isRecord(item)) throw invalidSetting(name, 'an object', item, 'Pass { id, name, data }.');
        assertText(`${name}.id`, item.id, 'Pass an identifier that stays the same across updates.');
        const earlier = firstIndex.get(item.id);
        if (earlier !== undefined) {
            throw new RangeError(
                `${name}.id must be unique, but series[${String(earlier)}] has the same id. Give each series its own id, and keep it the same across updates.`,
            );
        }
        firstIndex.set(item.id, index);
        assertText(`${name}.name`, item.name, 'Pass the name to show in the chart.');
        assertColor(`${name}.color`, item.color);
        assertData(`${name}.data`, item.data, interval);
    }
};

/** What differs between the kinds of charts when their options are checked. */
export interface OptionRules {
    /** What a series is drawn as. */
    readonly marks: 'lines' | 'bars' | 'series';
    readonly intervals: readonly Interval[];
    /** How to fix an interval that is not one of them. */
    readonly intervalFix: string;
}

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export const assertChartOptions = (options: unknown, { marks, intervals, intervalFix }: OptionRules): void => {
    if (!isRecord(options)) throw invalidSetting('options', 'an object', options, 'Pass { series, valueAxis }.');
    const { series, valueAxis, timeAxis, timeRange, observationInterval, width, height, tooltip } = options;
    const interval = intervals.find((known) => known === observationInterval);
    if (observationInterval !== undefined && interval === undefined) {
        const expected = intervals.map((known) => `"${known}"`).join(' or ');
        throw invalidSetting('observationInterval', expected, observationInterval, intervalFix);
    }
    assertSeries(series, interval, marks);

    assertValueAxis('valueAxis', valueAxis, 'Pass { unit }.');
    assertTimeAxis(timeAxis);
    assertTimeRange(timeRange, interval);
    assertLength('width', width);
    assertLength('height', height);
    if (tooltip !== undefined && typeof tooltip !== 'boolean') {
        throw invalidSetting('tooltip', 'a boolean', tooltip, 'Pass false to turn the tooltip off, or omit it.');
    }
};
