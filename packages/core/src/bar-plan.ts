import type { BarChartOptions, BarPoint, BarSeries } from './bar-options.js';
import {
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
import { monthNumber, periodNumber } from './observation-interval.js';
import { assignStyles, type StyleAssignment } from './series-style.js';
import { createStops, exactLabels, type Mark, type Stops } from './stops.js';

export interface Bar {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** What is drawn for the values of one series. */
export interface BarMarks {
    /** One per value that is present, from the oldest to the newest. */
    readonly bars: readonly Bar[];
}

export interface BarPlan extends ChartPlan<BarMarks> {
    /** Center of every period, also of those without a label or a value. */
    readonly periodTicks: readonly number[];
}

/** Width of the sample of a bar in the legend, and the start of the name after it. */
export const LEGEND_BAR_SIZE = 12;
const LEGEND_TEXT_X = 18;
const MIN_BAR_WIDTH = 2;
/** Few bars would otherwise become blocks, whose area stands out more than their length. */
const MAX_BAR_WIDTH = 48;
/** Space that separates the periods at least. Groups need more of it than single bars to be seen as groups. */
const MIN_GAP = { bars: 1, groups: 2 };
/** Share of the width of a period that its bars take. */
const GROUP_SHARE = 0.8;
/** Bars at least this wide have a pixel between them. */
const SEPARATED_BAR_WIDTH = 5;
/** A value close to zero keeps this height, because without a mark it would look missing. */
const MIN_BAR_HEIGHT = 2;
const ZERO_HEIGHT = 3;
/** Longest span of an interval. A date that stands for "no end" would otherwise reserve a hundred thousand places. */
const MAX_PERIODS = 5000;

/** The places along the time axis, from left to right. Each holds the bars of one period and has the same width. */
export interface Periods {
    readonly indexOf: (time: Date) => number;
    /** Identifies the period of a time in every drawing: the number of its month or year with an interval, else the time. */
    readonly keyOf: (time: Date) => number;
    /** The keys of all places, from left to right. */
    readonly keys: () => readonly number[];
    /** What a series without a row in a period has there: with an interval the value is missing, else nothing is known. */
    readonly absent: null | undefined;
    /** Ways to write the periods, from the most to the least preferred. */
    readonly forms: readonly (readonly string[])[];
    /** Whether the period of a bar between two labels can be counted from them, so that labels may be left out. */
    readonly isEven: boolean;
    /** Periods in a year, or `undefined` if that is not a whole number above one. */
    readonly perYear: number | undefined;
}

const sameDistance = (numbers: readonly number[]): boolean =>
    numbers.every((number, index) => index < 2 || number - (numbers[index - 1] ?? 0) === (numbers[1] ?? 0) - (numbers[0] ?? 0));

const HOUR = 60 * 60 * 1000;
const SHORTEST_MONTH = 28 * 24 * HOUR;
const isLastDay = (date: Date): boolean => new Date(date.getTime() + 24 * HOUR).getUTCDate() === 1;

/** Whether all times are on the same day of the month, or on the last day of a month that is too short for it. */
const areOnOneDay = (times: readonly Date[]): boolean =>
    // 現地の 0 時で作った日付は、UTC より東では前の日になる。最も早い UTC+14 までの現地の日付でも調べる。
    [0, 14].some((offset) => {
        const dates = times.map((time) => new Date(time.getTime() + offset * HOUR));
        const day = dates.reduce((latest, date) => Math.max(latest, date.getUTCDate()), 0);
        return dates.every((date) => date.getUTCDate() === day || isLastDay(date));
    });

const toMonthLabel = (time: Date): string => time.toISOString().slice(0, -17);

export const periodsOf = (series: readonly Pick<BarSeries, 'data'>[], interval: BarChartOptions['observationInterval']): Periods => {
    const times = series.flatMap(({ data }) => data.map(({ time }) => time));
    if (interval) {
        const numbers = times.map((time) => periodNumber(time, interval));
        const first = numbers.reduce((lowest, number) => Math.min(lowest, number), Infinity);
        const last = numbers.reduce((highest, number) => Math.max(highest, number), -Infinity);
        const count = Math.max(0, last - first + 1);
        if (count > MAX_PERIODS) {
            throw new RangeError(
                `The rows must span at most ${String(MAX_PERIODS)} ${interval}s when observationInterval is "${interval}", but they span ${String(count)}. Check the earliest and the latest time, or omit observationInterval.`,
            );
        }
        const months = interval === 'month' ? 1 : 12;
        const labels = Array.from({ length: count }, (_, index) => {
            // `Date.UTC` は 0〜99 年を 1900 年代とみなすので、2000 年からの月数で渡す。
            const label = toMonthLabel(new Date(Date.UTC(2000, (first + index) * months - 24_000)));
            return interval === 'month' ? label : label.slice(0, -3);
        });
        return {
            indexOf: (time) => periodNumber(time, interval) - first,
            keyOf: (time) => periodNumber(time, interval),
            keys: () => labels.map((_, index) => first + index),
            absent: null,
            forms: [labels],
            isEven: true,
            perYear: interval === 'month' ? 12 : undefined,
        };
    }

    const instants = [...new Set(times.map((time) => time.getTime()))].sort((a, b) => a - b);
    const indexes = new Map(instants.map((instant, index) => [instant, index]));
    const dates = instants.map((instant) => new Date(instant));
    // 1 つの時刻を年や月だけで書くと、その期間全体の値に見える。
    const exact = exactLabels(dates);
    const months = dates.map(monthNumber);
    const hasOwnMonths = dates.length > 1 && new Set(months).size === dates.length;
    // 文字は UTC の日付なので、月を数えられるのは、UTC の月が等しい間隔で並ぶときだけである。
    const isCalendar = hasOwnMonths && sameDistance(months) && areOnOneDay(dates);
    const perYear = isCalendar ? 12 / ((months[1] ?? 0) - (months[0] ?? 0)) : 1;
    // 30 日おきのような行は、日がずれて月を飛ばすこともあるのに、毎月の行に見える。最も短い月までの間隔なら、月を飛ばさない。
    const isShortDistance = sameDistance(instants) && (instants[1] ?? 0) - (instants[0] ?? 0) <= SHORTEST_MONTH;
    return {
        indexOf: (time) => indexes.get(time.getTime()) ?? 0,
        keyOf: (time) => time.getTime(),
        keys: () => instants,
        absent: undefined,
        forms: hasOwnMonths && (exact[0]?.length ?? 0) > 7 ? [exact, dates.map(toMonthLabel)] : [exact],
        isEven: isCalendar || isShortDistance,
        perYear: perYear > 1 && Number.isInteger(perYear) ? perYear : undefined,
    };
};

export const periodEnds = ({ forms: [exact = []] }: Periods): Ends => [exact[0], exact.at(-1)];

/** Lists ways to label the periods, from every period to fewer of them. */
export function* listPeriodLabels({ forms, isEven, perYear }: Periods): Generator<TimeLabels> {
    const all = forms[0] ?? [];
    const count = all.length;
    const label = (indexes: readonly number[], texts: readonly string[]): TimeLabels => ({
        positions: indexes.map((index) => index + 0.5),
        labels: indexes.map((index) => texts[index] ?? ''),
    });
    // 1 月や、10 で割り切れる年を目盛りに含めると、間の期間を数えやすい。
    const anchor = Math.max(0, (forms.at(-1) ?? []).findIndex((text) => /-01$|^\d+0$/.test(text)));

    for (let step = 1; step < Math.max(2, count); step += 1) {
        // 前後の文字から数えられないと、文字のない棒がいつの値か分からないので、すべての棒に文字を付ける。
        if (step > 1 && !isEven) return;
        const isCalendarStep = perYear === undefined ? /^[125]0*$/.test(String(step)) : perYear % step === 0 || step % perYear === 0;
        if (!isCalendarStep || (isEven && count / step > MAX_TIME_TICKS)) continue;
        const first = anchor % step;
        const indexes = Array.from({ length: Math.ceil((count - first) / step) }, (_, index) => first + index * step);
        // 目盛りが 1 つでは、ほかの期間を読み取れない。
        if (step > 1 && indexes.length < 2) break;
        for (const texts of forms) yield label(indexes, texts);
    }
    if (count > 2) for (const texts of forms) yield label([0, count - 1], texts);
}

const planBar = (value: number, x: number, width: number, zeroY: number, y: number): Bar => {
    if (value === 0) return { x, y: zeroY - ZERO_HEIGHT / 2, width, height: ZERO_HEIGHT };
    const height = Math.max(Math.abs(y - zeroY), MIN_BAR_HEIGHT);
    return { x, y: value > 0 ? zeroY - height : zeroY, width, height };
};

/** Width that the bars of all periods need, when each period holds one bar of each series. */
export const minBarPlotWidth = (periodCount: number, seriesCount: number): number =>
    periodCount * (seriesCount * MIN_BAR_WIDTH + (seriesCount > 1 ? MIN_GAP.groups : MIN_GAP.bars));

/** Places the bars of the series that stands at `order` among `seriesCount` series of bars. */
export const placeBars = (
    data: readonly BarPoint[],
    order: number,
    seriesCount: number,
    indexOf: (time: Date) => number,
    x: (position: number) => number,
    y: (value: number) => number,
): Bar[] => {
    const room = Math.floor(((x(1) - x(0)) * GROUP_SHARE) / seriesCount);
    const pitch = Math.min(Math.max(room, MIN_BAR_WIDTH), MAX_BAR_WIDTH);
    const width = seriesCount > 1 && pitch >= SEPARATED_BAR_WIDTH ? pitch - 1 : pitch;
    return data.flatMap(({ time, value }) => {
        if (value === null) return [];
        // 左端を整数にそろえ、どの棒も同じ太さと濃さで描かれるようにする。
        const groupLeft = Math.round(x(indexOf(time) + 0.5) - (pitch * seriesCount) / 2);
        return [planBar(value, groupLeft + order * pitch, width, y(0), y(value))];
    });
};

/** One place for every period of a chart with bars. */
export const periodStops = (
    series: readonly Pick<BarSeries, 'data'>[],
    { keys, keyOf, absent, forms }: Periods,
    x: (position: number) => number,
    mark: (series: number, index: number, value: number) => Mark | undefined,
): Stops =>
    createStops(series, {
        keys: keys(),
        keyOf,
        absent,
        labels: forms[0] ?? [],
        x: (index) => x(index + 0.5),
        width: x(1) - x(0),
        mark,
    });

/** What the plan and the places to select both follow from. */
const prepare = ({ series, observationInterval }: BarChartOptions) => {
    const values = series.flatMap(({ data }) => data.flatMap(({ value }) => value ?? []));
    // 値がなければ軸を描かないので、離れた日付があっても、期間の場所を用意せずに空の状態を示す。
    const periods = periodsOf(values.length === 0 ? [] : series, observationInterval);
    const lowest = values.reduce((minimum, value) => Math.min(minimum, value), 0);
    const highest = values.reduce((maximum, value) => Math.max(maximum, value), 0);
    return { periods, count: periods.forms[0]?.length ?? 0, extent: [lowest, highest === lowest ? 1 : highest] as const };
};

/** The places of a bar chart that was planned with these options and has a value. */
export const barStops = (options: BarChartOptions, { plot }: BarPlan): Stops => {
    const { periods, count } = prepare(options);
    return periodStops(options.series, periods, timeScale(plot, count), () => undefined);
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planBarChart = (
    options: BarChartOptions,
    size: ChartSize,
    measureText: MeasureText,
    styles: StyleAssignment = assignStyles(options.series, new Map()),
): BarPlan => {
    const { series } = options;
    const { periods, count, extent } = prepare(options);

    const plan = planChart<BarMarks>(options, size, measureText, styles, {
        subject: 'the bars next to their labels',
        legendTextX: () => LEGEND_TEXT_X,
        hasValue: series.map(({ data }) => data.some(({ value }) => value !== null)),
        planValues: (top, bottom) => planValueAxis(extent, top, bottom, options.valueAxis.fractionDigits),
        period: periodEnds(periods),
        timeLength: count,
        listTimeLabels: () => listPeriodLabels(periods),
        minPlotWidth: minBarPlotWidth(count, series.length),
        planMarks: (index, x, y) => ({ bars: placeBars(series[index]?.data ?? [], index, series.length, periods.indexOf, x, y) }),
    });
    const center = timeScale(plan.plot, count);
    return {
        ...plan,
        periodTicks: plan.emptyMessage === undefined ? Array.from({ length: count }, (_, index) => center(index + 0.5)) : [],
    };
};
