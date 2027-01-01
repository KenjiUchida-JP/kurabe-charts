import { monthNumber } from './line-segments.js';

/** One observation on a line. */
export interface LinePoint {
    /** Instant of the observation. Axis labels show it in UTC, and so does the monthly interval. */
    readonly time: Date;
    /** The value, or `null` when it is missing. A missing value cuts the line. It is never drawn as zero or filled in. */
    readonly value: number | null;
}

/**
 * How often observations are expected.
 * - `"month"`: one observation per calendar month in UTC. A month without a row cuts the line, like a missing value.
 */
export type ObservationInterval = 'month';

/** A line and the text that identifies it to readers. */
export interface LineSeries {
    /** Stable identifier. It must not change when the name or the data changes. */
    readonly id: string;
    /** Name shown in the chart. It is always drawn as plain text. */
    readonly name: string;
    /**
     * Observations from the oldest to the newest, without repeated times. It may be empty.
     * The chart shows an empty state when it has no row or no value.
     */
    readonly data: readonly LinePoint[];
}

export interface ValueAxisOptions {
    /** Unit of the values, such as "million yen" or "%". */
    readonly unit: string;
}

export interface TimeAxisOptions {
    /**
     * Direction of the labels.
     * - `"horizontal"` (default)
     * - `"slanted"`: turned by 45 degrees, so that more labels fit into the same width. It needs more room below the line.
     */
    readonly labelOrientation?: 'horizontal' | 'slanted';
}

export interface LineChartOptions {
    /** Series to draw. This version accepts exactly one. */
    readonly series: readonly [LineSeries];
    readonly valueAxis: ValueAxisOptions;
    readonly timeAxis?: TimeAxisOptions;
    /**
     * How often observations are expected. With `"month"`, the line is cut wherever a month has no row.
     * Without it, rows are connected however far apart they are, and only `null` values cut the line.
     */
    readonly observationInterval?: ObservationInterval;
    /**
     * Width in CSS pixels. It throws when the line and its axis labels do not fit.
     * Without it, the chart takes the width of the container and follows it until the chart is destroyed.
     * It becomes wider than the container if the chart needs more room.
     */
    readonly width?: number;
    /** Height in CSS pixels. It throws when there is no room for the line. Defaults to 320. */
    readonly height?: number;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null;

/** Unlike `instanceof`, this also accepts dates created in another window. */
const isDate = (value: unknown): value is Date => Object.prototype.toString.call(value) === '[object Date]';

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

const assertText = (setting: string, value: unknown, fix: string): void => {
    if (typeof value !== 'string' || value === '') throw invalidSetting(setting, 'a non-empty string', value, fix);
};

const assertLength = (setting: string, value: unknown): void => {
    if (value === undefined) return;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw invalidSetting(setting, 'a positive finite number', value, 'Pass a size in CSS pixels or omit it.');
    }
};

function assertInterval(value: unknown): asserts value is ObservationInterval | undefined {
    if (value === undefined || value === 'month') return;
    throw invalidSetting('observationInterval', '"month"', value, 'Pass "month", or omit it to connect rows at any spacing.');
}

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

const assertData = (setting: string, data: unknown, interval: ObservationInterval | undefined): void => {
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
        if (interval === 'month' && previousTime > -Infinity && monthNumber(time) === monthNumber(new Date(previousTime))) {
            throw new RangeError(
                `${name}.time must be in a later month than the previous point when observationInterval is "month". Pass one row per month, or omit observationInterval.`,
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

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertLineChartOptions(options: unknown): asserts options is LineChartOptions {
    if (!isRecord(options)) throw invalidSetting('options', 'an object', options, 'Pass { series, valueAxis }.');
    const { series, valueAxis, timeAxis, observationInterval, width, height } = options;
    assertInterval(observationInterval);

    if (!Array.isArray(series) || series.length !== 1) {
        throw invalidSetting('series', 'an array with exactly one series', series, 'Create one chart per series.');
    }
    const [first] = series as readonly unknown[];
    if (!isRecord(first)) throw invalidSetting('series[0]', 'an object', first, 'Pass { id, name, data }.');
    assertText('series[0].id', first.id, 'Pass an identifier that stays the same across updates.');
    assertText('series[0].name', first.name, 'Pass the name to show in the chart.');
    assertData('series[0].data', first.data, observationInterval);

    if (!isRecord(valueAxis)) throw invalidSetting('valueAxis', 'an object', valueAxis, 'Pass { unit }.');
    assertText('valueAxis.unit', valueAxis.unit, 'Pass the unit of the values, such as "%".');
    assertTimeAxis(timeAxis);
    assertLength('width', width);
    assertLength('height', height);
}
