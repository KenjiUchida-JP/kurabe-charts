import { assertChartOptions, invalidSetting, type TimeAxisOptions, type TimeRange, type ValueAxisOptions } from './chart-options.js';
import type { BarSeries } from './bar-options.js';
import { assertBreaks, type LineSeries, type ObservationInterval } from './line-options.js';

/** The value axis on one side of the plot. */
export type ValueAxisSide = 'left' | 'right';

/** Bars of a combined chart. */
export interface ComboBarSeries extends BarSeries {
    readonly type: 'bar';
    /** The value axis that the bars are read from. The legend says it. */
    readonly axis: ValueAxisSide;
}

/** A line of a combined chart. */
export interface ComboLineSeries extends LineSeries {
    readonly type: 'line';
    /** The value axis that the line is read from. The legend says it. */
    readonly axis: ValueAxisSide;
}

export type ComboSeries = ComboBarSeries | ComboLineSeries;

export interface ComboChartOptions {
    /**
     * One to seven series, each drawn as bars or as a line and read from the left or the right axis.
     * The bars of a period stand side by side in this order. Every series is named in the legend, together with its axis.
     */
    readonly series: readonly ComboSeries[];
    /**
     * The value axis on the left. An axis with bars always includes zero, and an axis with lines only shows the range of
     * their values. Both axes share their grid lines, and when both include zero, it is at the same height.
     */
    readonly valueAxis: ValueAxisOptions;
    /** The value axis on the right. It is required when a series uses it. */
    readonly rightValueAxis?: ValueAxisOptions;
    readonly timeAxis?: TimeAxisOptions;
    /**
     * The calendar period to show, the same for every series. Rows outside it are left out, and the axes and the tooltip
     * follow the rows inside it. Without it, all rows are shown.
     */
    readonly timeRange?: TimeRange;
    /**
     * The calendar period, in UTC, that each row stands for. A line is cut wherever a period has no row, and each series has
     * at most one row per period. In a chart with bars, bars and points of the same month or year then share a place,
     * whatever their times are. Lines without bars are placed by their times also with it.
     * Without it, a chart with bars has a place for every different time of its bars, and every value of a line must be at
     * one of these times. A chart with lines only places them by their times, as a line chart does.
     */
    readonly observationInterval?: ObservationInterval | 'year';
    /**
     * Marks every value of the lines with the symbol of its series. Defaults to `false`, which marks only the values that
     * stand alone. A series gets no other marks while two of its neighbouring values are closer than 16 CSS pixels.
     */
    readonly showPoints?: boolean;
    /**
     * Shows the exact values of the time under the pointer, and lets the keyboard move between the times.
     * The chart can then be focused with the Tab key. Defaults to `true`.
     */
    readonly tooltip?: boolean;
    /**
     * Width in CSS pixels. It throws when the bars, the lines and the axis labels do not fit.
     * Without it, the chart takes the width of the container and follows it until the chart is destroyed.
     * It becomes wider than the container if the bars, the axis labels or the legend need more room.
     */
    readonly width?: number;
    /** Height in CSS pixels. It throws when there is no room for the plot. Defaults to 320. */
    readonly height?: number;
}

type Unchecked = Readonly<Record<string, unknown>>;

const assertAxis = (setting: string, axis: unknown): void => {
    if (typeof axis !== 'object' || axis === null) throw invalidSetting(setting, 'an object', axis, 'Pass { unit } for the series whose axis is "right".');
    const { unit } = axis as Unchecked;
    if (typeof unit !== 'string' || unit === '') {
        throw invalidSetting(`${setting}.unit`, 'a non-empty string', unit, 'Pass the unit of the values, such as "%".');
    }
};

/**
 * Without an interval, the places of a chart with bars are the times of the bars. A value of a line at another time
 * would stand next to the bar of its period and look like the value of another one.
 */
const assertLinesAtBars = (series: readonly ComboSeries[]): void => {
    const barTimes = new Set(series.flatMap((item) => (item.type === 'bar' ? item.data.map(({ time }) => time.getTime()) : [])));
    if (barTimes.size === 0) return;
    for (const [index, { type, data }] of series.entries()) {
        if (type !== 'line') continue;
        const row = data.findIndex(({ time, value }) => value !== null && !barTimes.has(time.getTime()));
        if (row === -1) continue;
        throw new RangeError(
            `series[${String(index)}].data[${String(row)}].time matches no time of a bar series. Without observationInterval, a line is placed only at the times of the bars. Pass observationInterval, use the same time for the same period, or add a bar row with the value null.`,
        );
    }
};

/** Checks values that may come from outside TypeScript, before anything is drawn. */
export function assertComboChartOptions(options: unknown): asserts options is ComboChartOptions {
    assertChartOptions(options, {
        marks: 'series',
        intervals: ['month', 'year'],
        intervalFix: 'Pass the calendar period that each row stands for, or omit it.',
    });
    const { series, rightValueAxis, observationInterval, showPoints } = options as Unchecked;
    let usesRight = false;
    for (const [index, item] of (series as readonly Unchecked[]).entries()) {
        const name = `series[${String(index)}]`;
        const { type, axis, breakBefore } = item;
        if (type !== 'bar' && type !== 'line') throw invalidSetting(`${name}.type`, '"bar" or "line"', type, 'Pass how to draw the series.');
        if (axis !== 'left' && axis !== 'right') {
            throw invalidSetting(`${name}.axis`, '"left" or "right"', axis, 'Pass the value axis that the series is read from.');
        }
        if (type === 'line') assertBreaks(`${name}.breakBefore`, breakBefore);
        usesRight ||= axis === 'right';
    }
    if (usesRight || rightValueAxis !== undefined) assertAxis('rightValueAxis', rightValueAxis);
    if (showPoints !== undefined && typeof showPoints !== 'boolean') {
        throw invalidSetting('showPoints', 'a boolean', showPoints, 'Pass true to mark every point, or omit it.');
    }
    if (observationInterval === undefined) assertLinesAtBars(series as readonly ComboSeries[]);
}
