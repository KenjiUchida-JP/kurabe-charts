import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import type { LineChartOptions, LinePoint } from './line-options.js';

/** Returns the width of a text in CSS pixels. */
export type MeasureText = (text: string) => number;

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
    readonly lines: readonly {
        readonly id: string;
        readonly name: string;
        readonly path: string;
    }[];
}

const HEADER_HEIGHT = 52;
const FOOTER_HEIGHT = 28;
const LABEL_GAP = 8;
const VALUE_TICK_SPACING = 48;
const MAX_TIME_TICKS = 10;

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
    const scale = scaleLinear([minimum, maximum], [top, bottom]).nice(count);
    const format = scale.tickFormat(count);
    const ticks = scale.ticks(count).map((value) => ({ position: scale(value), label: format(value) }));
    return { scale, ticks };
};

const planTimeAxis = (
    data: readonly LinePoint[],
    valueLabelWidth: number,
    width: number,
    measureText: MeasureText,
) => {
    const times = data.map(({ time }) => time);
    const domain = [times[0], times.at(-1)] as [Date, Date];

    // 観測点より細かい目盛りは、データのない時点に値があるように見えるため出さない。
    for (let count = Math.min(MAX_TIME_TICKS, times.length); ; count -= 1) {
        const tickTimes = scaleUtc(domain, [0, 1]).ticks(count);
        const labels = formatTimes(tickTimes);
        const labelWidth = Math.max(0, ...labels.map(measureText));
        const left = Math.max(valueLabelWidth + LABEL_GAP * 2, labelWidth / 2);
        const right = Math.max(left, width - Math.max(LABEL_GAP, labelWidth / 2));
        const scale = scaleUtc(domain, [left, right]);
        const ticks = tickTimes.map((time, index) => ({ position: scale(time), label: labels[index] ?? '' }));
        const fits = ticks.every(({ position }, index) => {
            const previous = ticks[index - 1];
            return !previous || position - previous.position >= labelWidth + LABEL_GAP;
        });
        if (fits || count <= 1) return { scale, left, right, ticks: fits ? ticks : ticks.slice(0, 1) };
    }
};

/** Decides every position and label of the chart. It does not touch the DOM. */
export const planLineChart = (
    options: LineChartOptions,
    size: { readonly width: number; readonly height: number },
    measureText: MeasureText,
): LinePlan => {
    const [series] = options.series;
    const top = HEADER_HEIGHT;
    const bottom = Math.max(top, size.height - FOOTER_HEIGHT);

    const value = planValueAxis(series.data, top, bottom);
    const valueLabelWidth = Math.max(0, ...value.ticks.map(({ label }) => measureText(label)));
    const time = planTimeAxis(series.data, valueLabelWidth, size.width, measureText);

    const path = line<LinePoint>()
        .x((point) => time.scale(point.time))
        .y((point) => value.scale(point.value))(series.data);

    return {
        plot: { left: time.left, right: time.right, top, bottom },
        timeTicks: time.ticks,
        valueTicks: value.ticks,
        unit: options.valueAxis.unit,
        lines: [{ id: series.id, name: series.name, path: path ?? '' }],
    };
};
