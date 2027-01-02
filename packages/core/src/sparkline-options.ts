import {
    assertColor,
    assertData,
    assertLength,
    assertText,
    invalidSetting,
    isRecord,
} from './chart-options.js';
import { assertBreaks, type LinePoint, type ObservationInterval } from './line-options.js';

/** One line without axes, followed by its latest value. */
export interface SparklineOptions {
    /** Name of the line, such as the name of the table row. It is not shown. Assistive technology reads it. */
    readonly name: string;
    /** Unit of the values, such as "million yen" or "%". */
    readonly unit: string;
    /**
     * Observations from the oldest to the newest, without repeated times. It may be empty. The last row is the latest
     * value. When it is `null`, the chart says that the value is missing and shows no earlier one in its place.
     */
    readonly data: readonly LinePoint[];
    /**
     * Times before which the line is cut, for values that cannot be compared across them. An observation at exactly such
     * a time belongs to the later side. The times need no order and need not match an observation.
     */
    readonly breakBefore?: readonly Date[];
    /** With `"month"`, the line is cut wherever a month in UTC has no row. */
    readonly observationInterval?: ObservationInterval;
    /** CSS color of the line. Without it, a blue that is readable on light and dark backgrounds. */
    readonly color?: string;
    /** Writes the unit after the latest value. Defaults to `true`. Turn it off when the table shows the unit. */
    readonly showUnit?: boolean;
    /**
     * Width of the line in CSS pixels, at least 24. The latest value stands beside it and takes its own width.
     * Without it, the line is 96 pixels wide, and narrower where the container has less room.
     */
    readonly width?: number;
    /** Height of the line in CSS pixels, at least 12. Defaults to 24. */
    readonly height?: number;
}

const assertAtLeast = (setting: 'width' | 'height', value: unknown, minimum: number): void => {
    assertLength(setting, value);
    if (value !== undefined && (value as number) < minimum) {
        throw new RangeError(
            `${setting} must be ${String(minimum)} or more to draw the line, but received a smaller number. Pass ${String(minimum)} or more, or omit it.`,
        );
    }
};

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertSparklineOptions(options: unknown): asserts options is SparklineOptions {
    if (!isRecord(options)) throw invalidSetting('options', 'an object', options, 'Pass { name, unit, data }.');
    const { name, unit, data, breakBefore, observationInterval, color, showUnit, width, height } = options;
    assertText('name', name, 'Pass the name of the line, which assistive technology reads.');
    assertText('unit', unit, 'Pass the unit of the values, such as "%".');
    if (observationInterval !== undefined && observationInterval !== 'month') {
        throw invalidSetting('observationInterval', '"month"', observationInterval, 'Pass "month", or omit it to connect rows at any spacing.');
    }
    assertData('data', data, observationInterval);
    assertBreaks('breakBefore', breakBefore);
    assertColor('color', color);
    if (showUnit !== undefined && typeof showUnit !== 'boolean') {
        throw invalidSetting('showUnit', 'a boolean', showUnit, 'Pass false to leave out the unit, or omit it.');
    }
    assertAtLeast('width', width, 24);
    assertAtLeast('height', height, 12);
}
