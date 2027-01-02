import { scaleUtc } from 'd3-scale';
import {
    formatTimes,
    MAX_TIME_TICKS,
    planChart,
    planValueAxis,
    timeScale,
    type ChartPlan,
    type ChartSize,
    type Ends,
    type MeasureText,
    type TimeLabels,
} from './chart-plan.js';
import type { LineChartOptions, LineSeries } from './line-options.js';
import { splitIntoStretches, type PresentPoint } from './line-segments.js';
import { assignStyles, type StyleAssignment } from './series-style.js';
import { exactLabels, timeStops, type Stops } from './stops.js';

/** What is drawn for the values of one series. */
export interface LineMarks {
    /** Stretches of two or more values, each starting with `M`. A cut in the line starts a new stretch. */
    readonly path: string;
    /** Values with no neighbour on either side. They are drawn as points because a stretch would have no length. */
    readonly isolated: readonly { readonly x: number; readonly y: number }[];
    /** The other values, each of which gets a mark. Empty unless points are shown and there is room for all of them. */
    readonly points: readonly { readonly x: number; readonly y: number }[];
    /** Halfway between the values on both sides of the cuts that are too narrow to see. Cuts close together share one. */
    readonly cutMarks: readonly { readonly x: number; readonly y: number }[];
}

export type LinePlan = ChartPlan<LineMarks>;

/** Start of a name in the legend, after the piece of line and the symbol. */
const LEGEND_TEXT_X = 54;
const SHORTEST_MONTH = 28 * 24 * 60 * 60 * 1000;
// 円の印の直径の 2 倍。これより狭いと、印が連なり、間の線と破線の種類を読み取りにくい。
const MIN_POINT_SPACING = 16;
// 切れ目の両側の値がこれより近いと印を付ける。この間隔があれば、丸い線端のある実線でも背景が 6 px 見え、
// 破線のすき間（3 px）と区別できる。孤立した値の記号の脇では、背景が狭くても記号が切れ目の手がかりになる。
const MIN_UNMARKED_CUT = 8;
// 前の印がこれより近い切れ目は、その印の 2 本の斜線の間かすぐ横にあるので、印を共有する。
const CUT_MARK_SPACING = 4;

/** Whether there is room from left to right for a mark on every value. It stops at the first value that has none. */
const haveRoom = (stretches: readonly (readonly PresentPoint[])[], x: (point: PresentPoint) => number): boolean => {
    let previous = -Infinity;
    return stretches.every((stretch) =>
        stretch.every((point) => {
            const position = x(point);
            // 座標の丸め誤差で、ちょうどの間隔を狭いとみなさない。
            const isApart = position - previous > MIN_POINT_SPACING - 1e-6;
            previous = position;
            return isApart;
        }),
    );
};

const distance = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Where to mark the cuts between neighbouring stretches. A cut near the previous mark shares it. */
const placeCutMarks = (
    stretches: readonly (readonly PresentPoint[])[],
    place: (point: PresentPoint) => { x: number; y: number },
) => {
    const marks: { x: number; y: number }[] = [];
    let end: PresentPoint | undefined;
    for (const stretch of stretches) {
        const [start] = stretch;
        if (end && start) {
            const before = place(end);
            const after = place(start);
            if (distance(before, after) < MIN_UNMARKED_CUT) {
                const mark = { x: (before.x + after.x) / 2, y: (before.y + after.y) / 2 };
                const previous = marks.at(-1);
                if (!previous || distance(previous, mark) >= CUT_MARK_SPACING) marks.push(mark);
            }
        }
        end = stretch.at(-1);
    }
    return marks;
};

// この相対差以下は計算の丸め誤差（0.3 と 0.1 + 0.2 など）とみなす。刻むと同じ数値の目盛りが並ぶ。
const ROUNDING_NOISE = Number.EPSILON * 16;
/** Differences below this cannot be stepped through with distinct numbers. */
export const SMALLEST_RANGE = 1e-300;

/** Lowest and highest value to show, widened around a single value so that it does not lie on an edge. */
export const valueExtent = (stretches: readonly (readonly PresentPoint[])[]): [number, number] => {
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const stretch of stretches) {
        for (const { value } of stretch) {
            minimum = Math.min(minimum, value);
            maximum = Math.max(maximum, value);
        }
    }
    const magnitude = Math.max(Math.abs(minimum), Math.abs(maximum));
    if (minimum <= maximum && maximum - minimum <= magnitude * ROUNDING_NOISE + SMALLEST_RANGE) {
        const padding = magnitude > SMALLEST_RANGE ? Math.abs(minimum) * 0.1 : 1;
        minimum -= padding;
        maximum += padding;
    }
    return [minimum, maximum];
};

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

/** What the time axis needs to know about the rows of all series. */
interface Period {
    readonly start: Date;
    readonly end: Date;
    /** Number of different times, counted up to the largest number of labels. */
    readonly times: number;
    /** Shortest time between two rows of the same series. Infinite when no series has two rows. */
    readonly shortestInterval: number;
    /** The first and the last time, as the tooltip writes them among all times. */
    readonly ends: Ends;
}

export const periodOf = (series: readonly Pick<LineSeries, 'data'>[]): Period => {
    let start = Infinity;
    let end = -Infinity;
    let shortestInterval = Infinity;
    const times = new Set<number>();
    for (const { data } of series) {
        let previous = -Infinity;
        for (const point of data) {
            const time = point.time.getTime();
            shortestInterval = Math.min(shortestInterval, time - previous);
            previous = time;
            if (times.size < MAX_TIME_TICKS) times.add(time);
        }
        if (data[0]) {
            start = Math.min(start, data[0].time.getTime());
            end = Math.max(end, previous);
        }
    }
    const [first, last] = [new Date(start), new Date(end)];
    const all = series.flatMap(({ data }) => data.map(({ time }) => time));
    const labels = exactLabels(all.length === 0 ? [] : times.size > 1 ? [first, last] : [first], all);
    return { start: first, end: last, times: times.size, shortestInterval, ends: [labels[0], labels.at(-1)] };
};

/** Lists ways to label the time axis, from the most to the least preferred. */
export function* listTimeLabels({
    start,
    end,
    times,
    shortestInterval,
}: Period): Generator<TimeLabels> {
    const at = (tickTimes: readonly Date[], labels: readonly string[]): TimeLabels => ({
        positions: tickTimes.map((time) => time.getTime() - start.getTime()),
        labels,
    });

    if (times === 1) {
        // 年や月だけでは、1 点の日付が期間全体に見える。
        const [label = ''] = formatTimes([start]);
        yield at([start], [label.length < 10 ? start.toISOString().slice(0, 10) : label]);
        return;
    }

    // 暦の月や年は長さがそろわない（月は 28〜31 日）ので、月以上の観測間隔では、1 割までの短さを同じ間隔とみなす。
    const closestTicks = shortestInterval >= SHORTEST_MONTH ? shortestInterval * 0.9 : shortestInterval;
    let previousTicks = '';
    for (let count = times; count > 0; count -= 1) {
        const tickTimes = scaleUtc([start, end], [0, 1]).ticks(count);
        const [first, second] = tickTimes;
        // 目盛りが 1 つでは期間を読み取れない。
        if (!first || !second || tickTimes.length > MAX_TIME_TICKS) continue;
        const ticks = `${String(tickTimes.length)} ${String(first.getTime())} ${String(second.getTime())}`;
        if (ticks === previousTicks) continue;
        previousTicks = ticks;
        // 観測間隔より細かいと、ない観測があるように見える。月末をまたぐ日の区切りのように、一部だけ細かい場合もある。
        const tooFine = tickTimes.some((time, index) => {
            const previous = tickTimes[index - 1];
            return previous !== undefined && time.getTime() - previous.getTime() < closestTicks;
        });
        if (!tooFine) yield at(tickTimes, formatTimes(tickTimes));
    }

    const ends = [start, end];
    yield at(ends, formatTimes(ends));
    for (const labels of shortenEnds(start, end)) yield at(ends, labels);
}

// 小数 3 桁に丸めて、パスの文字列を短くする。
const round = (coordinate: number): number => Math.round(coordinate * 1000) / 1000;

const pathThrough = (points: readonly { readonly x: number; readonly y: number }[]): string =>
    points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${String(round(x))},${String(round(y))}`).join('');

/** What is drawn for the stretches of one line, at the places that `x` gives to the times and `y` to the values. */
export const placeLine = (
    stretches: readonly (readonly PresentPoint[])[],
    x: (time: Date) => number,
    y: (value: number) => number,
    showPoints: boolean,
): LineMarks => {
    const place = ({ time, value }: PresentPoint) => ({ x: x(time), y: y(value) });
    // 一部だけ省くと、印のない位置に観測値がないように見えるので、系列のすべての値で判断する。
    const marksAll = showPoints && haveRoom(stretches, (point) => place(point).x);
    return {
        points: marksAll ? stretches.filter((stretch) => stretch.length > 1).flat().map(place) : [],
        path: stretches
            .filter((stretch) => stretch.length > 1)
            .map((stretch) => pathThrough(stretch.map(place)))
            .join(''),
        isolated: stretches.filter((stretch) => stretch.length === 1).map(([only]) => place(only as PresentPoint)),
        cutMarks: placeCutMarks(stretches, place),
    };
};

/** What the plan and the places to select both follow from. */
const prepare = ({ series, observationInterval }: LineChartOptions) => {
    const stretchesOf = series.map(({ data, breakBefore }) => splitIntoStretches(data, observationInterval, breakBefore));
    const period = periodOf(series);
    const start = period.start.getTime();
    return { stretchesOf, period, start, timeLength: period.end.getTime() - start, extent: valueExtent(stretchesOf.flat()) };
};

/** The places of a line chart that was planned with these options and has a value. */
export const lineStops = (options: LineChartOptions, { plot }: LinePlan): Stops => {
    const { start, timeLength, extent } = prepare(options);
    const x = timeScale(plot, timeLength);
    const { scale } = planValueAxis(extent, plot.top, plot.bottom);
    return timeStops(options.series, (time) => x(time - start), (_, value) => scale(value));
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: ChartSize,
    measureText: MeasureText,
    styles: StyleAssignment = assignStyles(options.series, new Map()),
): LinePlan => {
    const { showPoints = false } = options;
    const { stretchesOf, period, start, timeLength, extent } = prepare(options);

    return planChart(options, size, measureText, styles, {
        subject: 'the line next to its labels',
        legendTextX: () => LEGEND_TEXT_X,
        hasValue: stretchesOf.map((stretches) => stretches.length > 0),
        planValues: (top, bottom) => planValueAxis(extent, top, bottom, options.valueAxis.fractionDigits),
        period: period.ends,
        timeLength,
        listTimeLabels: () => listTimeLabels(period),
        planMarks: (index, x, y) => placeLine(stretchesOf[index] ?? [], (time) => x(time.getTime() - start), y, showPoints),
    });
};
