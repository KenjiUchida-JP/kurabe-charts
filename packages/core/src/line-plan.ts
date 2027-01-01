import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import type { LineChartOptions } from './line-options.js';
import { splitIntoStretches, type PresentPoint } from './line-segments.js';

/** Returns the width of a text in CSS pixels. Titles are drawn in a larger font than labels, and units in a smaller one. */
export type MeasureText = (text: string, font: 'label' | 'title' | 'unit') => number;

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
    /** Baseline of the time labels, and the angle in degrees by which each is turned around its anchor. */
    readonly timeLabel: { readonly y: number; readonly angle: number };
    readonly valueTicks: readonly AxisTick[];
    readonly unit: string;
    /** Unit to draw, shortened when it does not fit. */
    readonly unitLabel: string;
    readonly lines: readonly {
        readonly id: string;
        readonly name: string;
        /** Name to draw, shortened when it does not fit. */
        readonly label: string;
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
const HEADER_HEIGHT = 52;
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

/** Lowest and highest value to show, widened around a single value so that it does not lie on an edge. */
const valueExtent = (stretches: readonly (readonly PresentPoint[])[]): [number, number] => {
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const { value } of stretches.flat()) {
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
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
        // 年や月だけでは、1 点の日付が期間全体に見える。
        const [label = ''] = formatTimes([start]);
        yield { tickTimes: [start], labels: [label.length < 10 ? start.toISOString().slice(0, 10) : label] };
        return;
    }

    const shortestInterval = times.reduce((shortest, time, index) => {
        const previous = times[index - 1];
        return previous ? Math.min(shortest, time.getTime() - previous.getTime()) : shortest;
    }, Infinity);
    // 暦の月や年は長さがそろわない（月は 28〜31 日）ので、月以上の観測間隔では、1 割までの短さを同じ間隔とみなす。
    const closestTicks = shortestInterval >= SHORTEST_MONTH ? shortestInterval * 0.9 : shortestInterval;
    let previousTicks = '';
    for (let count = Math.min(MAX_TIME_TICKS, times.length); count > 0; count -= 1) {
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

const planTimeAxis = (
    times: readonly Date[],
    planValues: (bottom: number) => ReturnType<typeof planValueAxis>,
    style: TimeLabelStyle,
    { width: requestedWidth, height, canWiden = false }: ChartSize,
    measureLabel: (text: string) => number,
) => {
    const domain = [times[0], times.at(-1)] as [Date, Date];
    const duration = domain[1].getTime() - domain[0].getTime();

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
    for (const candidate of listTimeLabels(times)) {
        const labelWidths = candidate.labels.map(measureLabel);
        const bottom = height - style.footer(Math.max(...labelWidths));
        // 描画できる高さがないと、変化する値が平らな線に見える。斜めの文字は長いほど下に伸びるので、短い書き方を探す。
        const missing = MIN_PLOT_SIZE - (bottom - HEADER_HEIGHT);
        if (missing > 0) {
            missingHeight = Math.min(missingHeight, missing);
            continue;
        }
        const measured = measure(candidate, labelWidths, bottom);
        if (measured.neededWidth <= requestedWidth) return place(measured, requestedWidth);
        if (!narrowest || measured.neededWidth < narrowest.neededWidth) narrowest = measured;
    }
    if (!narrowest) throw tooSmall('height', missingHeight);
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

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: ChartSize,
    measureText: MeasureText,
): LinePlan => {
    const [series] = options.series;
    const measureLabel = remember((text: string) => measureText(text, 'label'));
    const measureTitle = (text: string) => measureText(text, 'title');
    const measureUnit = (text: string) => measureText(text, 'unit');
    const style = options.timeAxis?.labelOrientation === 'slanted' ? SLANTED_LABELS : HORIZONTAL_LABELS;
    const top = HEADER_HEIGHT;

    const stretches = splitIntoStretches(series.data, options.observationInterval);
    const describe = (width: number) => ({
        unit: options.valueAxis.unit,
        unitLabel: shorten(`(${options.valueAxis.unit})`, width, measureUnit),
        line: { id: series.id, name: series.name, label: shorten(series.name, width, measureTitle) },
    });

    if (stretches.length === 0) {
        const bottom = size.height - FOOTER_HEIGHT;
        if (bottom - top < MIN_PLOT_SIZE) throw tooSmall('height', MIN_PLOT_SIZE - (bottom - top));
        const { line: heading, ...unit } = describe(size.width);
        return {
            width: size.width,
            plot: { left: LABEL_GAP, right: size.width - LABEL_GAP, top, bottom },
            timeTicks: [],
            timeLabel: { y: bottom + style.baseline, angle: style.angle },
            valueTicks: [],
            ...unit,
            lines: [{ ...heading, path: '', isolated: [] }],
            emptyMessage: shorten(EMPTY_MESSAGE, size.width, measureLabel),
        };
    }

    const extent = valueExtent(stretches);
    const time = planTimeAxis(
        series.data.map((point) => point.time),
        remember((bottom: number) => planValueAxis(extent, top, bottom)),
        style,
        size,
        measureLabel,
    );
    const { bottom, value } = time;

    const place = (point: PresentPoint) => ({ x: time.scale(point.time), y: value.scale(point.value) });
    const drawLine = line<PresentPoint>()
        .x((point) => time.scale(point.time))
        .y((point) => value.scale(point.value));
    const { line: heading, ...unit } = describe(time.width);

    return {
        width: time.width,
        plot: { left: time.left, right: time.right, top, bottom },
        timeTicks: time.ticks,
        timeLabel: { y: bottom + style.baseline, angle: style.angle },
        valueTicks: value.ticks,
        ...unit,
        lines: [
            {
                ...heading,
                path: stretches
                    .filter((stretch) => stretch.length > 1)
                    .map((stretch) => drawLine(stretch) ?? '')
                    .join(''),
                isolated: stretches.filter((stretch) => stretch.length === 1).map(([only]) => place(only as PresentPoint)),
            },
        ],
    };
};
