import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import type { LineChartOptions, LinePoint } from './line-options.js';

/** Returns the width of a text in CSS pixels. Titles are drawn in a larger font than labels. */
export type MeasureText = (text: string, font: 'label' | 'title') => number;

export interface AxisTick {
    readonly position: number;
    readonly label: string;
}

export interface LinePlan {
    readonly plot: {
        readonly left: number;
        readonly right: number;
        readonly top: number;
        readonly bottom: number;
    };
    readonly timeTicks: readonly AxisTick[];
    readonly valueTicks: readonly AxisTick[];
    readonly unit: string;
    /** Unit to draw, shortened when it does not fit. */
    readonly unitLabel: string;
    readonly lines: readonly {
        readonly id: string;
        readonly name: string;
        /** Name to draw, shortened when it does not fit. */
        readonly label: string;
        readonly path: string;
    }[];
}

const HEADER_HEIGHT = 52;
const FOOTER_HEIGHT = 28;
const LABEL_GAP = 8;
const VALUE_TICK_SPACING = 48;
const MAX_TIME_TICKS = 10;
const MIN_PLOT_SIZE = 40;

const shorten = (text: string, maxWidth: number, measure: (text: string) => number): string => {
    if (measure(text) <= maxWidth) return text;
    const characters = Array.from(text);
    const keep = (length: number) => `${characters.slice(0, length).join('')}…`;
    let shortest = 0;
    let longest = characters.length - 1;
    while (shortest < longest) {
        const middle = Math.ceil((shortest + longest) / 2);
        if (measure(keep(middle)) <= maxWidth) shortest = middle;
        else longest = middle - 1;
    }
    return keep(shortest);
};

/** Uses the shortest ISO 8601 form that still tells every tick apart. */
const formatTimes = (times: readonly Date[]): string[] => {
    const texts = times.map((time) => time.toISOString());
    const endsWith = (suffix: string) => texts.every((text) => text.endsWith(suffix));

    if (endsWith('-01-01T00:00:00.000Z')) return texts.map((text) => text.slice(0, -20));
    if (endsWith('-01T00:00:00.000Z')) return texts.map((text) => text.slice(0, -17));
    if (endsWith('T00:00:00.000Z')) return texts.map((text) => text.slice(0, -14));
    if (endsWith(':00.000Z')) return texts.map((text) => text.slice(0, -8).replace('T', ' '));
    return texts;
};

const planValueAxis = (data: readonly LinePoint[], top: number, bottom: number) => {
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const { value } of data) {
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
    }
    if (minimum === maximum) {
        const padding = Math.abs(minimum) * 0.1 || 1;
        minimum -= padding;
        maximum += padding;
    }

    const count = Math.max(2, Math.floor((bottom - top) / VALUE_TICK_SPACING));
    const scale = scaleLinear([minimum, maximum], [bottom, top]).nice(count);
    const format = scale.tickFormat(count);
    const ticks = scale.ticks(count).map((value) => ({ position: scale(value), label: format(value) }));
    return { scale, ticks };
};

const planTimeAxis = (
    data: readonly LinePoint[],
    valueLabelWidth: number,
    width: number,
    measureLabel: (text: string) => number,
) => {
    const times = data.map(({ time }) => time);
    const domain = [times[0], times.at(-1)] as [Date, Date];
    const shortestInterval = times.reduce((shortest, time, index) => {
        const previous = times[index - 1];
        return previous ? Math.min(shortest, time.getTime() - previous.getTime()) : shortest;
    }, Infinity);

    const place = (tickTimes: readonly Date[]) => {
        const labels = formatTimes(tickTimes);
        const labelWidth = Math.max(0, ...labels.map(measureLabel));
        const left = Math.max(valueLabelWidth + LABEL_GAP * 2, labelWidth / 2);
        const right = width - Math.max(LABEL_GAP, labelWidth / 2);
        const scale = scaleUtc(domain, [left, right]);
        const ticks = tickTimes.map((time, index) => ({ position: scale(time), label: labels[index] ?? '' }));
        const fits = ticks.every(({ position }, index) => {
            const previous = ticks[index - 1];
            return !previous || position - previous.position >= labelWidth + LABEL_GAP;
        });
        return { scale, left, right, ticks, fits };
    };

    for (let count = Math.min(MAX_TIME_TICKS, times.length); count > 0; count -= 1) {
        const tickTimes = scaleUtc(domain, [0, 1]).ticks(count);
        const [first, second] = tickTimes;
        // 目盛りが 1 つでは期間を読み取れず、観測間隔より細かいと、ない観測があるように見える。
        if (!first || !second || second.getTime() - first.getTime() < shortestInterval) continue;
        const placed = place(tickTimes);
        if (placed.fits) return placed;
    }

    const ends = place(times.length > 1 ? domain : [domain[0]]);
    return ends.fits ? ends : place([domain[0]]);
};

/** A plot without room would draw changing values as a straight line. */
const assertPlotSize = (setting: 'width' | 'height', plotSize: number): void => {
    if (plotSize >= MIN_PLOT_SIZE) return;
    throw new RangeError(
        `${setting} is too small to draw the line next to its axis labels. Pass at least ${String(Math.ceil(MIN_PLOT_SIZE - plotSize))} more pixels.`,
    );
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: { readonly width: number; readonly height: number },
    measureText: MeasureText,
): LinePlan => {
    const [series] = options.series;
    const measureLabel = (text: string) => measureText(text, 'label');
    const measureTitle = (text: string) => measureText(text, 'title');
    const top = HEADER_HEIGHT;
    const bottom = size.height - FOOTER_HEIGHT;
    assertPlotSize('height', bottom - top);

    const value = planValueAxis(series.data, top, bottom);
    const valueLabelWidth = Math.max(0, ...value.ticks.map(({ label }) => measureLabel(label)));
    const time = planTimeAxis(series.data, valueLabelWidth, size.width, measureLabel);
    assertPlotSize('width', time.right - time.left);

    const path = line<LinePoint>()
        .x((point) => time.scale(point.time))
        .y((point) => value.scale(point.value))(series.data);

    return {
        plot: { left: time.left, right: time.right, top, bottom },
        timeTicks: time.ticks,
        valueTicks: value.ticks,
        unit: options.valueAxis.unit,
        unitLabel: shorten(`(${options.valueAxis.unit})`, size.width, measureLabel),
        lines: [
            {
                id: series.id,
                name: series.name,
                label: shorten(series.name, size.width, measureTitle),
                path: path ?? '',
            },
        ],
    };
};
