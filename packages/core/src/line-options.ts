/** One observation on a line. */
export interface LinePoint {
    /** Instant of the observation. Axis labels show it in UTC. */
    readonly time: Date;
    readonly value: number;
}

/** A line and the text that identifies it to readers. */
export interface LineSeries {
    /** Stable identifier. It must not change when the name or the data changes. */
    readonly id: string;
    /** Name shown in the chart. It is always drawn as plain text. */
    readonly name: string;
    /** Observations from the oldest to the newest, without repeated times. */
    readonly data: readonly LinePoint[];
}

export interface ValueAxisOptions {
    /** Unit of the values, such as "million yen" or "%". */
    readonly unit: string;
}

export interface LineChartOptions {
    /** Series to draw. This version accepts exactly one. */
    readonly series: readonly [LineSeries];
    readonly valueAxis: ValueAxisOptions;
    /**
     * Width in CSS pixels. It throws when the axis labels leave no room for the line.
     * Defaults to the width of the container when the chart is drawn, or wider if the chart needs more room.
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

const assertData = (setting: string, data: unknown): void => {
    if (!Array.isArray(data) || data.length === 0) {
        throw invalidSetting(setting, 'an array with at least one point', data, 'Pass { time, value } objects.');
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
        previousTime = time.getTime();
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw invalidSetting(`${name}.value`, 'a finite number', value, 'Missing values are not supported yet.');
        }
    }
};

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertLineChartOptions(options: unknown): asserts options is LineChartOptions {
    if (!isRecord(options)) throw invalidSetting('options', 'an object', options, 'Pass { series, valueAxis }.');
    const { series, valueAxis, width, height } = options;

    if (!Array.isArray(series) || series.length !== 1) {
        throw invalidSetting('series', 'an array with exactly one series', series, 'Create one chart per series.');
    }
    const [first] = series as readonly unknown[];
    if (!isRecord(first)) throw invalidSetting('series[0]', 'an object', first, 'Pass { id, name, data }.');
    assertText('series[0].id', first.id, 'Pass an identifier that stays the same across updates.');
    assertText('series[0].name', first.name, 'Pass the name to show in the chart.');
    assertData('series[0].data', first.data);

    if (!isRecord(valueAxis)) throw invalidSetting('valueAxis', 'an object', valueAxis, 'Pass { unit }.');
    assertText('valueAxis.unit', valueAxis.unit, 'Pass the unit of the values, such as "%".');
    assertLength('width', width);
    assertLength('height', height);
}
