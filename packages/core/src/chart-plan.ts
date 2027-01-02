import { scaleLinear } from 'd3-scale';
import type { TimeAxisOptions, ValueAxisOptions } from './chart-options.js';
import { formatValue } from './format-value.js';
import { layoutLegend, LEGEND_ROW_HEIGHT } from './legend.js';
import { SERIES_STYLES, type SeriesStyle, type StyleAssignment } from './series-style.js';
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
    /** Allows a wider chart when the axis labels, the legend or the plot need more room. */
    readonly canWiden?: boolean;
}

export type Ends = readonly [first: string | undefined, last: string | undefined];

interface Plot {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

export interface SeriesPlan {
    readonly id: string;
    readonly name: string;
    /** Name to draw, shortened when it does not fit. In a legend, it says when the series has no value. */
    readonly label: string;
    /** Start of the title or of the entry in the legend, and the baseline of its text. */
    readonly labelAt: { readonly x: number; readonly y: number };
    /** In a legend, start of the name after the sample of how the series is drawn. */
    readonly textX: number;
    readonly hasValue: boolean;
    readonly style: SeriesStyle;
}

/** Everything to draw. `Marks` is what a kind of chart draws for the values of a series. */
export interface ChartPlan<Marks> {
    readonly width: number;
    readonly plot: Plot;
    readonly timeTicks: readonly AxisTick[];
    /** Baseline of the time labels, and the angle in degrees by which each is turned around its anchor. */
    readonly timeLabel: { readonly y: number; readonly angle: number };
    readonly valueTicks: readonly AxisTick[];
    /** Coordinate of the value zero. It is outside the plot when the value axis does not include zero. */
    readonly zeroY: number;
    readonly unit: string;
    /** Decimal places of the values in the tooltip, which shows every digit without it. */
    readonly fractionDigits: number | undefined;
    /** Unit to draw, shortened when it does not fit. */
    readonly unitLabel: string;
    /** Baseline of the unit, below the title or the legend. */
    readonly unitY: number;
    /** Whether the names are the entries of a legend. A single series has its name as the title instead. */
    readonly hasLegend: boolean;
    readonly series: readonly (SeriesPlan & Marks)[];
    /** The first and the last place of the time axis, as the tooltip writes them. They are equal when there is only one. */
    readonly period: Ends;
    /** Text that replaces the plot when there is no value to draw. */
    readonly emptyMessage?: string;
}

/** Labels for the time axis, at positions in the unit that the kind of chart uses along the axis. */
export interface TimeLabels {
    readonly positions: readonly number[];
    readonly labels: readonly string[];
}

/** The value axis of a plot of a certain height. */
export interface ValueAxisPlan {
    /** Coordinate of a value. */
    readonly scale: (value: number) => number;
    /** The grid lines, with their labels on the left of the plot. A label may be empty. */
    readonly ticks: readonly AxisTick[];
    /** Labels on the right of the plot, for a second value axis on the same grid lines. */
    readonly rightTicks?: readonly AxisTick[];
}

/** What a kind of chart decides about its plot. */
export interface PlotRules<Marks> {
    /** The marks and their labels, as they are called in an error message. */
    readonly subject: string;
    /** Start of a name in the legend, after the sample of how the series is drawn. */
    readonly legendTextX: (series: number) => number;
    /** Says in the legend which value axis each series uses. A legend is then shown also for a single series. */
    readonly legendSides?: readonly string[];
    /** Whether each series has a value. */
    readonly hasValue: readonly boolean[];
    readonly planValues: (top: number, bottom: number) => ValueAxisPlan;
    readonly period: Ends;
    /** Length of the time axis, in the unit of the positions. At length zero, everything is in the middle. */
    readonly timeLength: number;
    /** Lists ways to label the time axis, from the most to the least preferred. */
    readonly listTimeLabels: () => Iterable<TimeLabels>;
    /** Width that the marks need, without the axes. */
    readonly minPlotWidth?: number;
    readonly planMarks: (series: number, x: (position: number) => number, y: (value: number) => number) => Marks;
}

/** Font size of the tick labels. */
export const LABEL_FONT_SIZE = 12;
/** Height above the plot for a title or a single row of the legend, and the unit. */
const HEADER_HEIGHT = 52;
const NAME_BASELINE = 16;
const UNIT_BASELINE = 38;
const FOOTER_HEIGHT = 28;
const LABEL_GAP = 8;
export const VALUE_TICK_SPACING = 48;
// 月次の 2 年分を毎月読める数。これより多いと、軸の下が文字の帯になり、値より目立つ。
export const MAX_TIME_TICKS = 24;
const MIN_PLOT_SIZE = 40;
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

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

/** Uses the shortest ISO 8601 form that still tells all of `among` apart, which are the written times unless given. */
export const formatTimes = (times: readonly Date[], among = times): string[] => {
    // 10 万点でも速く調べられるように、文字にせずに数値で比べる。
    const areWhole = (unit: number) => among.every((time) => time.getTime() % unit === 0);
    if (!areWhole(MINUTE)) return times.map((time) => time.toISOString());
    let cut = 8;
    if (areWhole(DAY)) {
        cut = 14;
        if (among.every((time) => time.getUTCDate() === 1)) cut = among.every((time) => time.getUTCMonth() === 0) ? 20 : 17;
    }
    return times.map((time) => time.toISOString().slice(0, -cut).replace('T', ' '));
};

/** Turns a position on the time axis into a coordinate. */
export const timeScale =
    ({ left, right }: Pick<Plot, 'left' | 'right'>, length: number) =>
    (position: number): number => {
        const share = length === 0 ? 0.5 : position / length;
        return left * (1 - share) + right * share;
    };

// `toLocaleString` が受け付ける桁数の上限。
const MAX_FRACTION_DIGITS = 100;

/** Turns a value into a coordinate. Its type names nothing of D3, because apps get the declarations without the types of D3. */
interface LinearScale {
    (value: number): number;
    readonly tickFormat: (count: number) => (value: number) => string;
}

/** Places and labels of `count` equal steps of an axis. The labels have more decimal places than asked for where the steps need them. */
export const labelTicks = (
    scale: LinearScale,
    values: readonly number[],
    count: number,
    fractionDigits: number | undefined,
): AxisTick[] => {
    let format: (value: number) => string = scale.tickFormat(count);
    if (fractionDigits !== undefined) {
        // 目盛りを丸めると、0.5 刻みの「1」のように、隣と同じ文字や、位置と違う数値になる。
        const exponent = Number(((values[1] ?? 0) - (values[0] ?? 0)).toExponential(0).slice(2));
        const digits = Math.max(fractionDigits, -exponent);
        format = (value) => formatValue(value, digits > MAX_FRACTION_DIGITS ? undefined : digits);
    }
    return values.map((value) => ({ position: scale(value), label: format(value) }));
};

/** A value axis that includes the extent, with round values at its ends and grid lines. */
export const planValueAxis = (
    extent: readonly [number, number],
    top: number,
    bottom: number,
    fractionDigits?: number,
): ValueAxisPlan => {
    const count = Math.max(2, Math.floor((bottom - top) / VALUE_TICK_SPACING));
    const scale = scaleLinear(extent, [bottom, top]).nice(count);
    return { scale, ticks: labelTicks(scale, scale.ticks(count), count, fractionDigits) };
};

const tooSmall = (setting: 'width' | 'height', subject: string, missing: number): RangeError =>
    new RangeError(
        `${setting} is too small to draw ${subject}. Pass at least ${String(Math.ceil(missing))} more pixels.`,
    );

/** Returns the number of missing pixels instead when the height leaves no room for the plot. */
const planAxes = (
    { subject, timeLength, listTimeLabels, minPlotWidth = 0 }: PlotRules<unknown>,
    top: number,
    minWidth: number,
    planValues: (bottom: number) => ValueAxisPlan,
    style: TimeLabelStyle,
    { width: requestedWidth, height, canWiden = false }: ChartSize,
    measureLabel: (text: string) => number,
) => {
    const measure = ({ positions, labels }: TimeLabels, labelWidths: readonly number[], bottom: number) => {
        const value = planValues(bottom);
        const valueLabelWidth = Math.max(0, ...value.ticks.map(({ label }) => measureLabel(label)));
        const left = Math.max(valueLabelWidth + LABEL_GAP * 2, style.reachLeft(labelWidths[0] ?? 0));
        const rightLabelWidth = Math.max(0, ...(value.rightTicks ?? []).map(({ label }) => measureLabel(label)));
        const margin = Math.max(
            rightLabelWidth > 0 ? rightLabelWidth + LABEL_GAP * 2 : LABEL_GAP,
            style.reachRight(labelWidths.at(-1) ?? 0),
        );
        const plotWidth = positions.reduce((needed, position, index) => {
            const previous = positions[index - 1];
            if (previous === undefined) return needed;
            const distance = style.spacing(labelWidths[index - 1] ?? 0, labelWidths[index] ?? 0);
            return Math.max(needed, (distance * timeLength) / (position - previous));
        }, Math.max(MIN_PLOT_SIZE, minPlotWidth));
        return { positions, labels, bottom, value, left, margin, neededWidth: Math.max(minWidth, left + plotWidth + margin) };
    };
    const place = ({ positions, labels, left, margin, bottom, value }: ReturnType<typeof measure>, width: number) => {
        const right = width - margin;
        const x = timeScale({ left, right }, timeLength);
        const ticks = positions.map((position, index) => ({ position: x(position), label: labels[index] ?? '' }));
        return { x, width, left, right, bottom, value, ticks };
    };

    let narrowest: ReturnType<typeof measure> | undefined;
    let missingHeight = Infinity;
    for (const candidate of listTimeLabels()) {
        const labelWidths = candidate.labels.map(measureLabel);
        const bottom = height - style.footer(Math.max(...labelWidths));
        // 描画できる高さがないと、値の違いが見えない。斜めの文字は長いほど下に伸びるので、短い書き方を探す。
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
    if (!canWiden) throw tooSmall('width', subject, narrowest.neededWidth - requestedWidth);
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

/** The options that every kind of chart has. */
interface ChartOptions {
    readonly series: readonly { readonly id: string; readonly name: string; readonly color?: string }[];
    readonly valueAxis: ValueAxisOptions;
    readonly timeAxis?: TimeAxisOptions;
}

/** Decides every position and label of a chart. It does not touch the DOM. */
export const planChart = <Marks>(
    { series, valueAxis, timeAxis }: ChartOptions,
    size: ChartSize,
    measureText: MeasureText,
    styles: StyleAssignment,
    rules: PlotRules<Marks>,
): ChartPlan<Marks> => {
    const { subject, hasValue, legendTextX, legendSides, planMarks } = rules;
    const measureLabel = remember((text: string) => measureText(text, 'label'));
    const style = timeAxis?.labelOrientation === 'slanted' ? SLANTED_LABELS : HORIZONTAL_LABELS;
    const isEmpty = !hasValue.includes(true);

    const hasLegend = series.length > 1 || legendSides !== undefined;
    const noteOf = (index: number): string => {
        const notes = [legendSides?.[index], !isEmpty && !hasValue[index] ? 'no data' : undefined].filter(Boolean);
        return notes.length > 0 ? ` (${notes.join(', ')})` : '';
    };
    const legendAt = (width: number) =>
        layoutLegend(
            series.map(({ name }, index) => ({ name, note: noteOf(index), textX: legendTextX(index) })),
            width,
            measureLabel,
        );

    const planAt = (width: number): ChartPlan<Marks> | number => {
        const legend = hasLegend ? legendAt(width) : undefined;
        const addedHeight = ((legend?.rows ?? 1) - 1) * LEGEND_ROW_HEIGHT;
        const top = HEADER_HEIGHT + addedHeight;
        const describe = (
            finalWidth: number,
            bottom: number,
            x: (position: number) => number,
            y: (value: number) => number,
        ) => ({
            width: finalWidth,
            timeLabel: { y: bottom + style.baseline, angle: style.angle },
            zeroY: y(0),
            unit: valueAxis.unit,
            fractionDigits: valueAxis.fractionDigits,
            unitLabel: shorten(`(${valueAxis.unit})`, finalWidth, (text) => measureText(text, 'unit')),
            unitY: UNIT_BASELINE + addedHeight,
            hasLegend,
            period: rules.period,
            series: series.map(({ id, name, color }, index) => {
                const item = legend?.items[index];
                const defaults = SERIES_STYLES[styles.get(id) ?? index] as SeriesStyle;
                return {
                    id,
                    name,
                    label: item?.label ?? shorten(name, finalWidth, (text) => measureText(text, 'title')),
                    labelAt: { x: item?.x ?? 0, y: NAME_BASELINE + (item?.row ?? 0) * LEGEND_ROW_HEIGHT },
                    textX: legendTextX(index),
                    hasValue: hasValue[index] === true,
                    style: { ...defaults, color: color ?? defaults.color },
                    ...planMarks(index, x, y),
                };
            }),
        });

        if (isEmpty) {
            const bottom = size.height - FOOTER_HEIGHT;
            if (bottom - top < MIN_PLOT_SIZE) return MIN_PLOT_SIZE - (bottom - top);
            return {
                ...describe(width, bottom, () => 0, () => 0),
                plot: { left: LABEL_GAP, right: width - LABEL_GAP, top, bottom },
                timeTicks: [],
                valueTicks: [],
                emptyMessage: shorten(EMPTY_MESSAGE, width, measureLabel),
            };
        }

        const axes = planAxes(
            rules,
            top,
            legend?.minWidth ?? 0,
            remember((bottom: number) => rules.planValues(top, bottom)),
            style,
            { ...size, width },
            measureLabel,
        );
        if (typeof axes === 'number') return axes;
        const { x, value, left, right, bottom, ticks } = axes;
        return {
            ...describe(axes.width, bottom, x, (at) => value.scale(at)),
            plot: { left, right, top, bottom },
            timeTicks: ticks,
            valueTicks: value.ticks,
        };
    };

    // 幅が変わると凡例の行数も変わるので、軸や凡例の文字のために広がったときと、行が多くて高さが足りないときは、広い幅で決め直す。
    for (let { width } = size; ; ) {
        const plan = planAt(width);
        if (typeof plan !== 'number') {
            if (!hasLegend || plan.width <= width) return plan;
            width = plan.width;
            continue;
        }
        const wider = hasLegend && size.canWiden ? widthForFewerRows(width, (at) => legendAt(at).rows) : undefined;
        if (wider === undefined) throw tooSmall('height', subject, plan);
        width = wider;
    }
};
