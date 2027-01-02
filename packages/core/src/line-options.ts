import { assertChartOptions, invalidSetting, isDate, type TimeAxisOptions, type TimeRange, type ValueAxisOptions } from './chart-options.js';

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
    /**
     * Stable identifier, different from the other series of the chart. It must not change when the name or the data changes.
     * The chart uses it to keep the color, the dashes and the symbol of the series across updates.
     */
    readonly id: string;
    /** Name shown in the chart. It is always drawn as plain text. */
    readonly name: string;
    /**
     * CSS color of the line, such as `"#1f77b4"` or `"var(--brand)"`. Without it, the chart picks one that is
     * readable on light and dark backgrounds.
     */
    readonly color?: string;
    /**
     * Observations from the oldest to the newest, without repeated times. It may be empty.
     * A series without a value is marked in the legend, and the chart shows an empty state when no series has a value.
     */
    readonly data: readonly LinePoint[];
    /**
     * Times before which the line of this series is cut, for values that cannot be compared across them. An observation
     * at exactly such a time belongs to the later side. The times need no order and need not match an observation.
     */
    readonly breakBefore?: readonly Date[];
}

export interface LineChartOptions {
    /** One to seven series with the same unit. Two or more get a legend. */
    readonly series: readonly LineSeries[];
    readonly valueAxis: ValueAxisOptions;
    readonly timeAxis?: TimeAxisOptions;
    /**
     * The calendar period to show, the same for every series. Rows outside it are left out, and the axes and the tooltip
     * follow the rows inside it. Without it, all rows are shown.
     */
    readonly timeRange?: TimeRange;
    /**
     * How often observations of every series are expected. With `"month"`, a line is cut wherever a month has no row.
     * Without it, rows are connected however far apart they are, and only `null` values and `breakBefore` cut the line.
     */
    readonly observationInterval?: ObservationInterval;
    /**
     * Marks every value with the symbol of its series. Defaults to `false`, which marks only the values that stand alone.
     * While any two neighbouring values of a series are closer than 16 CSS pixels from left to right,
     * that series gets marks only on the values that stand alone.
     */
    readonly showPoints?: boolean;
    /**
     * Shows the exact values of the time under the pointer, and lets the keyboard move between the times.
     * The chart can then be focused with the Tab key. Defaults to `true`.
     */
    readonly tooltip?: boolean;
    /**
     * Width in CSS pixels. It throws when the line and its axis labels do not fit.
     * Without it, the chart takes the width of the container and follows it until the chart is destroyed.
     * It becomes wider than the container if the axis labels or the legend need more room.
     */
    readonly width?: number;
    /** Height in CSS pixels. It throws when there is no room for the line. Defaults to 320. */
    readonly height?: number;
}

export const assertBreaks = (setting: string, breakBefore: unknown): void => {
    if (breakBefore === undefined) return;
    if (!Array.isArray(breakBefore)) {
        throw invalidSetting(setting, 'an array', breakBefore, "Pass an array such as [new Date('2025-04-01')], or omit it.");
    }
    for (const [index, time] of (breakBefore as readonly unknown[]).entries()) {
        if (!isDate(time) || Number.isNaN(time.getTime())) {
            throw invalidSetting(`${setting}[${String(index)}]`, 'a valid Date', time, 'Convert it to a Date first.');
        }
    }
};

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertLineChartOptions(options: unknown): asserts options is LineChartOptions {
    assertChartOptions(options, {
        marks: 'lines',
        intervals: ['month'],
        intervalFix: 'Pass "month", or omit it to connect rows at any spacing.',
    });
    const { series, showPoints } = options as Readonly<Record<string, unknown>>;
    for (const [index, item] of (series as readonly Readonly<Record<string, unknown>>[]).entries()) {
        assertBreaks(`series[${String(index)}].breakBefore`, item.breakBefore);
    }
    if (showPoints !== undefined && typeof showPoints !== 'boolean') {
        throw invalidSetting('showPoints', 'a boolean', showPoints, 'Pass true to mark every point, or omit it.');
    }
}
