import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import { layoutLegend, LEGEND_ROW_HEIGHT } from './line-legend.js';
import type { LineChartOptions, LineSeries } from './line-options.js';
import { splitIntoStretches, type PresentPoint } from './line-segments.js';
import { assignStyles, LINE_STYLES, type LineStyle, type StyleAssignment } from './line-style.js';
import { shorten } from './shorten.js';

/**
 * Returns the width of a text in CSS pixels. The title is drawn in a larger font than labels, and units in a smaller one.
 * The names in a legend are drawn in the font of the labels.
 */
export type MeasureText = (text: string, font: 'label' | 'title' | 'unit') => number;

export interface AxisTick {
    readonly position: number;
    readonly label: string;
}

export interface ChartSize {
    readonly width: number;
    readonly height: number;
    /** Allows a wider chart when the axis labels or the legend leave no room for the line. */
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
    /** Baseline of the time labels, and the angle in degrees by which each is turned around its anchor. */
    readonly timeLabel: { readonly y: number; readonly angle: number };
    readonly valueTicks: readonly AxisTick[];
    readonly unit: string;
    /** Unit to draw, shortened when it does not fit. */
    readonly unitLabel: string;
    /** Baseline of the unit, below the title or the legend. */
    readonly unitY: number;
    /** Whether the names are the entries of a legend. A single series has its name as the title instead. */
    readonly hasLegend: boolean;
    readonly lines: readonly {
        readonly id: string;
        readonly name: string;
        /** Name to draw, shortened when it does not fit. In a legend, it says when the series has no value. */
        readonly label: string;
        /** Start of the title or of the entry in the legend, and the baseline of its text. */
        readonly labelAt: { readonly x: number; readonly y: number };
        readonly hasValue: boolean;
        readonly style: LineStyle;
        /** Stretches of two or more values, each starting with `M`. A cut in the line starts a new stretch. */
        readonly path: string;
        /** Values with no neighbour on either side. They are drawn as points because a stretch would have no length. */
        readonly isolated: readonly { readonly x: number; readonly y: number }[];
    }[];
    /** Text that replaces the plot when there is no value to draw. */
    readonly emptyMessage?: string;
}

/** Font size of the tick labels. */
export const LABEL_FONT_SIZE = 12;
/** Height above the plot for a title or a single row of the legend, and the unit. */
const HEADER_HEIGHT = 52;
const NAME_BASELINE = 16;
const UNIT_BASELINE = 38;
const FOOTER_HEIGHT = 28;
const LABEL_GAP = 8;
const VALUE_TICK_SPACING = 48;
// 月次の 2 年分を毎月読める数。これより多いと、軸の下が文字の帯になり、値より目立つ。
const MAX_TIME_TICKS = 24;
const MIN_PLOT_SIZE = 40;
const SHORTEST_MONTH = 28 * 24 * 60 * 60 * 1000;
const EMPTY_MESSAGE = 'No data to show';

/** Where the labels of the time axis are drawn, and how much room each needs around its tick. */
interface TimeLabelStyle {
    readonly angle: number;
    /** Distance of the baseline below the axis. */
    readonly baseline: number;
    /** Room below the axis for labels up to this width. */
    readonly footer: (widest: number) => number;
    readonly reachLeft: (width: number) => number;
    readonly reachRight: (width: number) => number;
    /** Distance needed between two neighbouring ticks. */
    readonly spacing: (first: number, second: number) => number;
}

const HORIZONTAL_LABELS: TimeLabelStyle = {
    angle: 0,
    baseline: 20,
    footer: () => FOOTER_HEIGHT,
    reachLeft: (width) => width / 2,
    reachRight: (width) => width / 2,
    spacing: (first, second) => (first + second) / 2 + LABEL_GAP,
};

// 45 度では、文字の向きと、それに直交する向きが、縦と横に同じ割合で現れる。
const SLANT = Math.SQRT1_2;
const LINE_HEIGHT = LABEL_FONT_SIZE * 1.2;
// ベースラインより上と下に、文字が占めうる高さ。
const ASCENT = LABEL_FONT_SIZE;
const DESCENT = LABEL_FONT_SIZE / 4;
const SLANTED_BASELINE = 16;

const SLANTED_LABELS: TimeLabelStyle = {
    angle: -45,
    baseline: SLANTED_BASELINE,
    footer: (widest) => SLANTED_BASELINE + Math.ceil((widest + DESCENT) * SLANT) + 2,
    reachLeft: (width) => (width + ASCENT) * SLANT,
    reachRight: () => DESCENT * SLANT,
    // 平行に並ぶ文字列は、直交する向きに 1 行分離れていれば、長さによらず重ならない。
    spacing: () => LINE_HEIGHT / SLANT,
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

/** Lowest and highest value to show, widened around a single value so that it does not lie on an edge. */
const valueExtent = (stretches: readonly (readonly PresentPoint[])[]): [number, number] => {
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const stretch of stretches) {
        for (const { value } of stretch) {
            minimum = Math.min(minimum, value);
            maximum = Math.max(maximum, value);
        }
    }
    if (minimum === maximum) {
        const padding = Math.abs(minimum) * 0.1 || 1;
        minimum -= padding;
        maximum += padding;
    }
    return [minimum, maximum];
};

const planValueAxis = (extent: [number, number], top: number, bottom: number) => {
    const count = Math.max(2, Math.floor((bottom - top) / VALUE_TICK_SPACING));
    const scale = scaleLinear(extent, [bottom, top]).nice(count);
    const format = scale.tickFormat(count);
    const ticks = scale.ticks(count).map((value) => ({ position: scale(value), label: format(value) }));
    return { scale, ticks };
};

const tooSmall = (setting: 'width' | 'height', missing: number): RangeError =>
    new RangeError(
        `${setting} is too small to draw the line next to its labels. Pass at least ${String(Math.ceil(missing))} more pixels.`,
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

/** What the time axis needs to know about the rows of all series. */
interface Period {
    readonly start: Date;
    readonly end: Date;
    /** Number of different times, counted up to the largest number of labels. */
    readonly times: number;
    /** Shortest time between two rows of the same series. Infinite when no series has two rows. */
    readonly shortestInterval: number;
}

const periodOf = (series: readonly LineSeries[]): Period => {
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
    return { start: new Date(start), end: new Date(end), times: times.size, shortestInterval };
};

/** Lists ways to label the time axis, from the most to the least preferred. */
function* listTimeLabels({
    start,
    end,
    times,
    shortestInterval,
}: Period): Generator<{ tickTimes: readonly Date[]; labels: readonly string[] }> {
    if (times === 1) {
        // 年や月だけでは、1 点の日付が期間全体に見える。
        const [label = ''] = formatTimes([start]);
        yield { tickTimes: [start], labels: [label.length < 10 ? start.toISOString().slice(0, 10) : label] };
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
        if (!tooFine) yield { tickTimes, labels: formatTimes(tickTimes) };
    }

    const ends = [start, end];
    yield { tickTimes: ends, labels: formatTimes(ends) };
    for (const labels of shortenEnds(start, end)) yield { tickTimes: ends, labels };
}

/** Returns the number of missing pixels instead when the height leaves no room for the line. */
const planTimeAxis = (
    period: Period,
    top: number,
    planValues: (bottom: number) => ReturnType<typeof planValueAxis>,
    style: TimeLabelStyle,
    { width: requestedWidth, height, canWiden = false }: ChartSize,
    measureLabel: (text: string) => number,
) => {
    const domain = [period.start, period.end];
    const duration = period.end.getTime() - period.start.getTime();

    const measure = (
        { tickTimes, labels }: { tickTimes: readonly Date[]; labels: readonly string[] },
        labelWidths: readonly number[],
        bottom: number,
    ) => {
        const value = planValues(bottom);
        const valueLabelWidth = Math.max(0, ...value.ticks.map(({ label }) => measureLabel(label)));
        const left = Math.max(valueLabelWidth + LABEL_GAP * 2, style.reachLeft(labelWidths[0] ?? 0));
        const margin = Math.max(LABEL_GAP, style.reachRight(labelWidths.at(-1) ?? 0));
        const plotWidth = tickTimes.reduce((needed, time, index) => {
            const previous = tickTimes[index - 1];
            if (!previous) return needed;
            const distance = style.spacing(labelWidths[index - 1] ?? 0, labelWidths[index] ?? 0);
            return Math.max(needed, (distance * duration) / (time.getTime() - previous.getTime()));
        }, MIN_PLOT_SIZE);
        return { tickTimes, labels, bottom, value, left, margin, neededWidth: left + plotWidth + margin };
    };
    const place = ({ tickTimes, labels, left, margin, bottom, value }: ReturnType<typeof measure>, width: number) => {
        const right = width - margin;
        const scale = scaleUtc(domain, [left, right]);
        const ticks = tickTimes.map((time, index) => ({ position: scale(time), label: labels[index] ?? '' }));
        return { scale, width, left, right, bottom, value, ticks };
    };

    let narrowest: ReturnType<typeof measure> | undefined;
    let missingHeight = Infinity;
    for (const candidate of listTimeLabels(period)) {
        const labelWidths = candidate.labels.map(measureLabel);
        const bottom = height - style.footer(Math.max(...labelWidths));
        // 描画できる高さがないと、変化する値が平らな線に見える。斜めの文字は長いほど下に伸びるので、短い書き方を探す。
        const missing = MIN_PLOT_SIZE - (bottom - top);
        if (missing > 0) {
            missingHeight = Math.min(missingHeight, missing);
            continue;
        }
        const measured = measure(candidate, labelWidths, bottom);
        if (measured.neededWidth <= requestedWidth) return place(measured, requestedWidth);
        if (!narrowest || measured.neededWidth < narrowest.neededWidth) narrowest = measured;
    }
    if (!narrowest) return missingHeight;
    if (!canWiden) throw tooSmall('width', narrowest.neededWidth - requestedWidth);
    return place(narrowest, narrowest.neededWidth);
};

/** Returns the same result for the same argument without computing it again. */
const remember = <Argument, Result>(compute: (argument: Argument) => Result): ((argument: Argument) => Result) => {
    const results = new Map<Argument, Result>();
    return (argument) => {
        const known = results.get(argument);
        if (known !== undefined) return known;
        const result = compute(argument);
        results.set(argument, result);
        return result;
    };
};

/** Finds the smallest whole width at which the legend takes fewer rows than it does at this width. */
const widthForFewerRows = (width: number, rowsAt: (width: number) => number): number | undefined => {
    const rows = rowsAt(width);
    if (rows === 1) return undefined;
    let tooNarrow = Math.floor(width);
    let step = 1;
    while (rowsAt(tooNarrow + step) >= rows) step *= 2;
    while (step > 1) {
        step /= 2;
        if (rowsAt(tooNarrow + step) >= rows) tooNarrow += step;
    }
    return tooNarrow + 1;
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: ChartSize,
    measureText: MeasureText,
    styles: StyleAssignment = assignStyles(options.series, new Map()),
): LinePlan => {
    const { series, valueAxis, timeAxis, observationInterval } = options;
    const measureLabel = remember((text: string) => measureText(text, 'label'));
    const style = timeAxis?.labelOrientation === 'slanted' ? SLANTED_LABELS : HORIZONTAL_LABELS;

    const stretchesOf = series.map(({ data }) => splitIntoStretches(data, observationInterval));
    const allStretches = stretchesOf.flat();
    const isEmpty = allStretches.length === 0;

    const hasLegend = series.length > 1;
    const legendAt = (width: number) =>
        layoutLegend(
            series.map(({ name }, index) => ({ name, showNoData: !isEmpty && stretchesOf[index]?.length === 0 })),
            width,
            measureLabel,
        );

    const planAt = (width: number): LinePlan | number => {
        const legend = hasLegend ? legendAt(width) : undefined;
        const addedHeight = ((legend?.rows ?? 1) - 1) * LEGEND_ROW_HEIGHT;
        const top = HEADER_HEIGHT + addedHeight;
        const describe = (finalWidth: number) => ({
            width: finalWidth,
            unit: valueAxis.unit,
            unitLabel: shorten(`(${valueAxis.unit})`, finalWidth, (text) => measureText(text, 'unit')),
            unitY: UNIT_BASELINE + addedHeight,
            hasLegend,
        });
        const describeLine = ({ id, name, color }: LineSeries, index: number, finalWidth: number) => {
            const item = legend?.items[index];
            const defaults = LINE_STYLES[styles.get(id) ?? index] as LineStyle;
            return {
                id,
                name,
                label: item?.label ?? shorten(name, finalWidth, (text) => measureText(text, 'title')),
                labelAt: { x: item?.x ?? 0, y: NAME_BASELINE + (item?.row ?? 0) * LEGEND_ROW_HEIGHT },
                hasValue: stretchesOf[index]?.length !== 0,
                style: { ...defaults, color: color ?? defaults.color },
            };
        };

        if (isEmpty) {
            const bottom = size.height - FOOTER_HEIGHT;
            if (bottom - top < MIN_PLOT_SIZE) return MIN_PLOT_SIZE - (bottom - top);
            return {
                ...describe(width),
                plot: { left: LABEL_GAP, right: width - LABEL_GAP, top, bottom },
                timeTicks: [],
                timeLabel: { y: bottom + style.baseline, angle: style.angle },
                valueTicks: [],
                lines: series.map((item, index) => ({ ...describeLine(item, index, width), path: '', isolated: [] })),
                emptyMessage: shorten(EMPTY_MESSAGE, width, measureLabel),
            };
        }

        const extent = valueExtent(allStretches);
        const time = planTimeAxis(
            periodOf(series),
            top,
            remember((bottom: number) => planValueAxis(extent, top, bottom)),
            style,
            { ...size, width },
            measureLabel,
        );
        if (typeof time === 'number') return time;
        const { bottom, value } = time;

        const place = (point: PresentPoint) => ({ x: time.scale(point.time), y: value.scale(point.value) });
        const drawLine = line<PresentPoint>()
            .x((point) => time.scale(point.time))
            .y((point) => value.scale(point.value));

        return {
            ...describe(time.width),
            plot: { left: time.left, right: time.right, top, bottom },
            timeTicks: time.ticks,
            timeLabel: { y: bottom + style.baseline, angle: style.angle },
            valueTicks: value.ticks,
            lines: series.map((item, index) => {
                const stretches = stretchesOf[index] ?? [];
                return {
                    ...describeLine(item, index, time.width),
                    path: stretches
                        .filter((stretch) => stretch.length > 1)
                        .map((stretch) => drawLine(stretch) ?? '')
                        .join(''),
                    isolated: stretches.filter((stretch) => stretch.length === 1).map(([only]) => place(only as PresentPoint)),
                };
            }),
        };
    };

    if (!hasLegend) {
        const plan = planAt(size.width);
        if (typeof plan === 'number') throw tooSmall('height', plan);
        return plan;
    }

    const { minWidth } = legendAt(size.width);
    if (!size.canWiden && minWidth > size.width) throw tooSmall('width', minWidth - size.width);
    // 幅が変わると凡例の行数も変わるので、軸の文字のために広がったときと、行が多くて高さが足りないときは、広い幅で決め直す。
    for (let width = Math.max(size.width, minWidth); ; ) {
        const plan = planAt(width);
        if (typeof plan !== 'number') {
            if (plan.width <= width) return plan;
            width = plan.width;
            continue;
        }
        const wider = size.canWiden ? widthForFewerRows(width, (at) => legendAt(at).rows) : undefined;
        if (wider === undefined) throw tooSmall('height', plan);
        width = wider;
    }
};
