import { scaleLinear } from 'd3-scale';
import { listPeriodLabels, minBarPlotWidth, periodEnds, periodsOf, periodStops, placeBars, type Bar } from './bar-plan.js';
import {
    labelTicks,
    planChart,
    planValueAxis,
    timeScale,
    VALUE_TICK_SPACING,
    type AxisTick,
    type ChartPlan,
    type ChartSize,
    type MeasureText,
    type ValueAxisPlan,
} from './chart-plan.js';
import { shareTicks, type Extent } from './combo-axes.js';
import type { ComboChartOptions, ComboSeries, ValueAxisSide } from './combo-options.js';
import { listTimeLabels, periodOf, placeLine, SMALLEST_RANGE, valueExtent, type LineMarks } from './line-plan.js';
import { splitIntoStretches, type PresentPoint } from './line-segments.js';
import { assignStyles, type StyleAssignment } from './series-style.js';
import { shorten } from './shorten.js';
import { timeStops, type Stops } from './stops.js';

/** What is drawn for the values of one series, by the way it is drawn. */
export type ComboMarks = { readonly axis: ValueAxisSide } & (
    | { readonly type: 'bar'; readonly bars: readonly Bar[] }
    | ({ readonly type: 'line' } & LineMarks)
);

export interface ComboPlan extends ChartPlan<ComboMarks> {
    /** Labels of the right axis, on the grid lines. Empty when no series with a value uses it. */
    readonly rightTicks: readonly AxisTick[];
    /** Unit of the right axis, and the text to draw at the right end. Empty when no series uses the axis. */
    readonly rightUnit: string;
    readonly rightFractionDigits: number | undefined;
    readonly rightUnitLabel: string;
    /** Center of every period. Empty when the lines are placed by their times. */
    readonly periodTicks: readonly number[];
}

/** Start of a name in the legend, after the piece of line and the symbol, or after the square of a bar. */
const LINE_TEXT_X = 54;
const BAR_TEXT_X = 18;
const UNIT_GAP = 8;

/** The two value axes of a plot. `scale` is the one that places zero. */
interface ValueAxes extends ValueAxisPlan {
    readonly leftScale: (value: number) => number;
    readonly rightScale: (value: number) => number;
    readonly rightTicks: readonly AxisTick[];
}

/** What the axis on one side must include, or `undefined` when no series on that side has a value. */
const extentOf = (
    series: readonly ComboSeries[],
    stretchesOf: readonly (readonly (readonly PresentPoint[])[])[],
    side: ValueAxisSide,
): Extent | undefined => {
    const onSide = series.flatMap((item, index) => (item.axis === side ? [{ item, stretches: stretchesOf[index] ?? [] }] : []));
    const barValues = onSide.flatMap(({ item }) => (item.type === 'bar' ? item.data.flatMap(({ value }) => value ?? []) : []));
    const stretches = onSide.flatMap((one) => one.stretches);
    if (barValues.length === 0 && stretches.length === 0) return undefined;
    if (!onSide.some(({ item }) => item.type === 'bar')) return valueExtent(stretches);
    // 棒の長さは 0 からの距離なので、棒のある軸は 0 を含める。
    const values = [...barValues, ...stretches.flatMap((stretch) => stretch.map(({ value }) => value))];
    const lowest = values.reduce((minimum, value) => Math.min(minimum, value), 0);
    const highest = values.reduce((maximum, value) => Math.max(maximum, value), 0);
    return highest - lowest < SMALLEST_RANGE ? [0, 1] : [lowest, highest];
};

const planAxes = (
    left: Extent | undefined,
    right: Extent | undefined,
    top: number,
    bottom: number,
    leftDigits: number | undefined,
    rightDigits: number | undefined,
): ValueAxes => {
    if (left && right) {
        const count = Math.max(2, Math.floor((bottom - top) / VALUE_TICK_SPACING));
        const axisOf = (values: readonly number[], digits: number | undefined) => {
            const scale = scaleLinear([values[0] ?? 0, values.at(-1) ?? 0], [bottom, top]);
            return { scale, values, ticks: labelTicks(scale, values, values.length - 1, digits) };
        };
        const [leftValues, rightValues] = shareTicks(left, right, count);
        const [leftAxis, rightAxis] = [axisOf(leftValues, leftDigits), axisOf(rightValues, rightDigits)];
        const zeroOnLeft = leftAxis.values.includes(0) || !rightAxis.values.includes(0);
        return {
            scale: zeroOnLeft ? leftAxis.scale : rightAxis.scale,
            leftScale: leftAxis.scale,
            rightScale: rightAxis.scale,
            ticks: leftAxis.ticks,
            rightTicks: rightAxis.ticks,
        };
    }
    const only = planValueAxis(left ?? right ?? [0, 1], top, bottom, left ? leftDigits : rightDigits);
    return {
        scale: only.scale,
        leftScale: only.scale,
        rightScale: only.scale,
        ticks: left ? only.ticks : only.ticks.map(({ position }) => ({ position, label: '' })),
        rightTicks: right ? only.ticks : [],
    };
};

/** What the plan and the places to select both follow from. */
const prepare = ({ series, observationInterval, valueAxis, rightValueAxis }: ComboChartOptions) => {
    const barSeries = series.filter((item) => item.type === 'bar');
    const stretchesOf = series.map((item) =>
        item.type === 'line' ? splitIntoStretches(item.data, observationInterval, item.breakBefore) : [],
    );
    const hasValue = series.map(({ data }) => data.some(({ value }) => value !== null));

    // 棒があるときは期間ごとに同じ幅の場所を割り当て、線の点もその中央に置く。時刻に比例して置くと、別の期間の値に読める。
    const usesPeriods = barSeries.some(({ data }) => data.length > 0);
    const periods = usesPeriods
        ? periodsOf(hasValue.includes(true) ? (observationInterval ? series : barSeries) : [], observationInterval)
        : undefined;
    const periodCount = periods?.forms[0]?.length ?? 0;
    const observed = periodOf(series);
    const start = observed.start.getTime();
    const timeLength = periods ? periodCount : observed.end.getTime() - start;
    const positionOf = (time: Date) => (periods ? periods.indexOf(time) + 0.5 : time.getTime() - start);

    const left = extentOf(series, stretchesOf, 'left');
    const right = extentOf(series, stretchesOf, 'right');
    const planValues = (top: number, bottom: number) =>
        planAxes(left, right, top, bottom, valueAxis.fractionDigits, rightValueAxis?.fractionDigits);
    return { barSeries, stretchesOf, hasValue, periods, periodCount, observed, start, timeLength, positionOf, planValues };
};

/** The places of a combined chart that was planned with these options and has a value. */
export const comboStops = (options: ComboChartOptions, { plot }: ComboPlan): Stops => {
    const { series } = options;
    const { periods, start, timeLength, planValues } = prepare(options);
    const x = timeScale(plot, timeLength);
    const { leftScale, rightScale } = planValues(plot.top, plot.bottom);
    const yOf = (index: number, value: number) => ((series[index] as ComboSeries).axis === 'left' ? leftScale : rightScale)(value);
    if (!periods) return timeStops(series, (time) => x(time - start), yOf);
    return periodStops(series, periods, x, (item, index, value) =>
        (series[item] as ComboSeries).type === 'line' ? { x: x(index + 0.5), y: yOf(item, value) } : undefined,
    );
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planComboChart = (
    options: ComboChartOptions,
    size: ChartSize,
    measureText: MeasureText,
    styles: StyleAssignment = assignStyles(options.series, new Map()),
): ComboPlan => {
    const { series, valueAxis, rightValueAxis, showPoints = false } = options;
    const { barSeries, stretchesOf, hasValue, periods, periodCount, observed, timeLength, positionOf, planValues } = prepare(options);

    const plan = planChart<object>(options, size, measureText, styles, {
        subject: 'the chart next to its labels',
        legendTextX: (index) => (series[index]?.type === 'bar' ? BAR_TEXT_X : LINE_TEXT_X),
        legendSides: series.map(({ axis }) => axis),
        hasValue,
        planValues,
        period: periods ? periodEnds(periods) : observed.ends,
        timeLength,
        listTimeLabels: () => (periods ? listPeriodLabels(periods) : listTimeLabels(observed)),
        minPlotWidth: periods ? minBarPlotWidth(periodCount, barSeries.length) : 0,
        planMarks: () => ({}),
    });

    const isEmpty = plan.emptyMessage !== undefined;
    const x = timeScale(plan.plot, timeLength);
    const axes = isEmpty ? undefined : planValues(plan.plot.top, plan.plot.bottom);
    const marksOf = (item: ComboSeries, index: number): ComboMarks => {
        const { axis } = item;
        const y = (axis === 'left' ? axes?.leftScale : axes?.rightScale) ?? (() => 0);
        if (item.type === 'line') {
            return { axis, type: 'line', ...placeLine(stretchesOf[index] ?? [], (time) => x(positionOf(time)), y, showPoints) };
        }
        const order = barSeries.indexOf(item);
        return { axis, type: 'bar', bars: periods ? placeBars(item.data, order, barSeries.length, periods.indexOf, x, y) : [] };
    };

    const units = [
        series.some(({ axis }) => axis === 'left') ? `(${valueAxis.unit})` : '',
        series.some(({ axis }) => axis === 'right') ? `(${rightValueAxis?.unit ?? ''})` : '',
    ] as const;
    const measureUnit = (text: string) => measureText(text, 'unit');
    // 左右の単位は同じ行に並べる。収まらないときは半分ずつとし、短い単位の残りは長い方に回す。
    const fitUnit = (own: string, other: string) =>
        own && shorten(own, other ? Math.max((plan.width - UNIT_GAP) / 2, plan.width - UNIT_GAP - measureUnit(other)) : plan.width, measureUnit);

    return {
        ...plan,
        series: plan.series.map((drawn, index) => ({ ...drawn, ...marksOf(series[index] as ComboSeries, index) })),
        rightTicks: axes?.rightTicks ?? [],
        unit: units[0] ? valueAxis.unit : '',
        unitLabel: fitUnit(units[0], units[1]),
        rightUnit: units[1] ? (rightValueAxis?.unit ?? '') : '',
        rightFractionDigits: rightValueAxis?.fractionDigits,
        rightUnitLabel: fitUnit(units[1], units[0]),
        periodTicks: isEmpty ? [] : Array.from({ length: periodCount }, (_, index) => x(index + 0.5)),
    };
};
