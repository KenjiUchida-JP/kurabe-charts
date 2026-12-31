import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import type { LineChartOptions, LinePoint } from './line-options.js';

/** Returns the width of a text in CSS pixels. Titles are drawn in a larger font than labels. */
export type MeasureText = (text: string, font: 'label' | 'title') => number;

export interface AxisTick {
    readonly position: number;
    readonly label: string;
}

export interface ChartSize {
    readonly width: number;
    readonly height: number;
    /** Allows a wider chart when the axis labels leave no room for the line. */
    readonly canWiden?: boolean;
}

export interface LinePlan {
    readonly width: number;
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
    const characters = Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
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

const tooSmall = (setting: 'width' | 'height', missing: number): RangeError =>
    new RangeError(
        `${setting} is too small to draw the line next to its axis labels. Pass at least ${String(Math.ceil(missing))} more pixels.`,
    );

/** Labels both ends in shorter forms that keep the date and still tell the ends apart. */
const shortenEnds = (start: Date, end: Date): string[][] => {
    const [first, last] = [start.toISOString(), end.toISOString()];
    const [firstDate, lastDate] = [first.slice(0, 10), last.slice(0, 10)];
    if (firstDate !== lastDate) return [[firstDate, lastDate]];

    const isWhole = (suffix: string) => first.endsWith(suffix) && last.endsWith(suffix);
    const exactLength = isWhole(':00.000Z') ? 16 : isWhole('.000Z') ? 19 : 23;
    return [23, 19, 16]
        .filter((length) => length <= exactLength && first.slice(0, length) !== last.slice(0, length))
        .map((length) => [first.slice(0, length).replace('T', ' '), last.slice(11, length)]);
};

/** Lists ways to label the time axis, from the most to the least preferred. */
function* listTimeLabels(times: readonly Date[]): Generator<{ tickTimes: readonly Date[]; labels: readonly string[] }> {
    const [start, end] = [times[0], times.at(-1)] as [Date, Date];
    if (times.length === 1) {
        yield { tickTimes: [start], labels: formatTimes([start]) };
        return;
    }

    const shortestInterval = times.reduce((shortest, time, index) => {
        const previous = times[index - 1];
        return previous ? Math.min(shortest, time.getTime() - previous.getTime()) : shortest;
    }, Infinity);
    for (let count = Math.min(MAX_TIME_TICKS, times.length); count > 0; count -= 1) {
        const tickTimes = scaleUtc([start, end], [0, 1]).ticks(count);
        const [first, second] = tickTimes;
        // 目盛りが 1 つでは期間を読み取れず、観測間隔より細かいと、ない観測があるように見える。
        if (!first || !second || second.getTime() - first.getTime() < shortestInterval) continue;
        yield { tickTimes, labels: formatTimes(tickTimes) };
    }

    const ends = [start, end];
    yield { tickTimes: ends, labels: formatTimes(ends) };
    for (const labels of shortenEnds(start, end)) yield { tickTimes: ends, labels };
}

const planTimeAxis = (
    data: readonly LinePoint[],
    valueLabelWidth: number,
    { width: requestedWidth, canWiden = false }: ChartSize,
    measureLabel: (text: string) => number,
) => {
    const times = data.map(({ time }) => time);
    const domain = [times[0], times.at(-1)] as [Date, Date];
    const duration = domain[1].getTime() - domain[0].getTime();

    const measure = ({ tickTimes, labels }: { tickTimes: readonly Date[]; labels: readonly string[] }) => {
        const labelWidths = labels.map(measureLabel);
        const left = Math.max(valueLabelWidth + LABEL_GAP * 2, (labelWidths[0] ?? 0) / 2);
        const margin = Math.max(LABEL_GAP, (labelWidths.at(-1) ?? 0) / 2);
        const plotWidth = tickTimes.reduce((needed, time, index) => {
            const previous = tickTimes[index - 1];
            if (!previous) return needed;
            const distance = ((labelWidths[index - 1] ?? 0) + (labelWidths[index] ?? 0)) / 2 + LABEL_GAP;
            return Math.max(needed, (distance * duration) / (time.getTime() - previous.getTime()));
        }, MIN_PLOT_SIZE);
        return { tickTimes, labels, left, margin, neededWidth: left + plotWidth + margin };
    };
    const place = ({ tickTimes, labels, left, margin }: ReturnType<typeof measure>, width: number) => {
        const right = width - margin;
        const scale = scaleUtc(domain, [left, right]);
        const ticks = tickTimes.map((time, index) => ({ position: scale(time), label: labels[index] ?? '' }));
        return { scale, width, left, right, ticks };
    };

    let narrowest: ReturnType<typeof measure> | undefined;
    for (const candidate of listTimeLabels(times)) {
        const measured = measure(candidate);
        if (measured.neededWidth <= requestedWidth) return place(measured, requestedWidth);
        if (!narrowest || measured.neededWidth < narrowest.neededWidth) narrowest = measured;
    }
    if (!narrowest) throw new Error('A time axis needs at least one observation.');
    if (!canWiden) throw tooSmall('width', narrowest.neededWidth - requestedWidth);
    return place(narrowest, narrowest.neededWidth);
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: ChartSize,
    measureText: MeasureText,
): LinePlan => {
    const [series] = options.series;
    const measureLabel = (text: string) => measureText(text, 'label');
    const measureTitle = (text: string) => measureText(text, 'title');
    const top = HEADER_HEIGHT;
    const bottom = size.height - FOOTER_HEIGHT;
    // 描画できる高さがないと、変化する値が平らな線に見える。
    if (bottom - top < MIN_PLOT_SIZE) throw tooSmall('height', MIN_PLOT_SIZE - (bottom - top));

    const value = planValueAxis(series.data, top, bottom);
    const valueLabelWidth = Math.max(0, ...value.ticks.map(({ label }) => measureLabel(label)));
    const time = planTimeAxis(series.data, valueLabelWidth, size, measureLabel);

    const path = line<LinePoint>()
        .x((point) => time.scale(point.time))
        .y((point) => value.scale(point.value))(series.data);

    return {
        width: time.width,
        plot: { left: time.left, right: time.right, top, bottom },
        timeTicks: time.ticks,
        valueTicks: value.ticks,
        unit: options.valueAxis.unit,
        unitLabel: shorten(`(${options.valueAxis.unit})`, time.width, measureLabel),
        lines: [
            {
                id: series.id,
                name: series.name,
                label: shorten(series.name, time.width, measureTitle),
                path: path ?? '',
            },
        ],
    };
};
