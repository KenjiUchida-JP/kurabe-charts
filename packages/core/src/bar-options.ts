import { assertChartOptions, type TimeAxisOptions, type TimeRange, type ValueAxisOptions } from './chart-options.js';
import type { ObservationInterval } from './line-options.js';

/** The value of one period. */
export interface BarPoint {
    /** Instant that stands for the period, such as its first or its last day. It is read in UTC. */
    readonly time: Date;
    /** The value, or `null` when it is missing. A missing value leaves its place empty, while zero is drawn as a flat mark. */
    readonly value: number | null;
}

/** The bars of one color and the text that identifies them to readers. */
export interface BarSeries {
    /**
     * Stable identifier, different from the other series of the chart. It must not change when the name or the data changes.
     * The chart uses it to keep the color and the texture of the series across updates.
     */
    readonly id: string;
    /** Name shown in the chart. It is always drawn as plain text. */
    readonly name: string;
    /**
     * CSS color of the bars, such as `"#1f77b4"` or `"var(--brand)"`. Without it, the chart picks one that is
     * readable on light and dark backgrounds.
     */
    readonly color?: string;
    /**
     * One row per period from the oldest to the newest, without repeated times. It may be empty.
     * A series without a value is marked in the legend, and the chart shows an empty state when no series has a value.
     */
    readonly data: readonly BarPoint[];
}

export interface BarChartOptions {
    /**
     * One to seven series with the same unit. The bars of a period stand side by side in this order.
     * Two or more series get a legend.
     */
    readonly series: readonly BarSeries[];
    /** The value axis always includes zero. */
    readonly valueAxis: ValueAxisOptions;
    readonly timeAxis?: TimeAxisOptions;
    /**
     * The calendar period to show, the same for every series. Rows outside it are left out, and the axes and the tooltip
     * follow the rows inside it. Without it, all rows are shown.
     */
    readonly timeRange?: TimeRange;
    /**
     * The calendar period, in UTC, that each row stands for. Every month or year between the first and the last row then
     * has a place of the same width, and one without a row stays empty. Each series has at most one row per period,
     * and the rows span at most 5,000 periods unless every value is missing. Otherwise it throws.
     * Without it, every different time has a place, and nothing shows that a row is absent.
     */
    readonly observationInterval?: ObservationInterval | 'year';
    /**
     * Shows the exact values of the time under the pointer, and lets the keyboard move between the times.
     * The chart can then be focused with the Tab key. Defaults to `true`.
     */
    readonly tooltip?: boolean;
    /**
     * Width in CSS pixels. It throws when the bars and their labels do not fit.
     * Without it, the chart takes the width of the container and follows it until the chart is destroyed.
     * It becomes wider than the container if the bars, the axis labels or the legend need more room.
     */
    readonly width?: number;
    /** Height in CSS pixels. It throws when there is no room for the bars. Defaults to 320. */
    readonly height?: number;
}

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertBarChartOptions(options: unknown): asserts options is BarChartOptions {
    assertChartOptions(options, {
        marks: 'bars',
        intervals: ['month', 'year'],
        intervalFix: 'Pass the calendar period that each row stands for, or omit it to give every time a place of its own.',
    });
}
