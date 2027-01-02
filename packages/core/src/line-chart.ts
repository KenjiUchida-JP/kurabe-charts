import { lineStops, planLineChart, type LinePlan } from './line-plan.js';
import { assertLineChartOptions, type LineChartOptions } from './line-options.js';
import { mountChart, type Attributes, type Chart, type ChartKind, type Draw } from './mount-chart.js';
import type { SeriesStyle } from './series-style.js';

export type LineChart = Chart<LineChartOptions>;

const POINT_RADIUS = 4;
/** Length of the piece of line in the legend. It shows each dash pattern at least once. */
const LEGEND_LINE_LENGTH = 34;
/** Center of the symbol in the legend. */
const LEGEND_SYMBOL_X = 44;

// 色を `color` で渡すと、`url()` のような色以外の値は使われず、解決できない色は文字の色になって線が消えない。
export const drawPath = (draw: Draw, { color, dashes }: SeriesStyle, d: string, attributes: Attributes = {}) =>
    draw('path', {
        ...attributes,
        d,
        fill: 'none',
        color,
        stroke: 'currentColor',
        'stroke-width': 2,
        'stroke-linejoin': 'round',
        ...(dashes === undefined ? { 'stroke-linecap': 'round' } : { 'stroke-dasharray': dashes }),
    });

export const drawSymbol = (draw: Draw, { color, symbol }: SeriesStyle, x: number, y: number, attributes: Attributes = {}) => {
    const paint = { ...attributes, color, fill: 'currentColor' };
    return symbol === undefined
        ? draw('circle', { ...paint, cx: x, cy: y, r: POINT_RADIUS })
        : draw('path', { ...paint, d: `M${String(x)},${String(y)}${symbol}` });
};

/** Draws two short slanted strokes across the line at each place. */
export const drawCutMarks = (draw: Draw, marks: LinePlan['series'][number]['cutMarks'], attributes: Attributes) =>
    draw('path', {
        ...attributes,
        d: marks.map(({ x, y }) => `M${String(x - 3.75)},${String(y + 6)}l4,-12m-0.5,12l4,-12`).join(''),
        fill: 'none',
        // 系列の色にすると値の急な変化に見えるので、文字の色にする。
        stroke: 'currentColor',
        'stroke-width': 1,
    });

/** The piece of line and the symbol that stand for a series in the legend. */
export const drawLineSample = (draw: Draw, style: SeriesStyle, x: number, middle: number): SVGElement[] => [
    // 丸い線端が左端で切れないように、1 px 内側から描く。
    drawPath(draw, style, `M${String(x + 1)},${String(middle)}h${String(LEGEND_LINE_LENGTH)}`),
    drawSymbol(draw, style, x + LEGEND_SYMBOL_X, middle),
];

const LINE_CHART: ChartKind<LineChartOptions, LinePlan> = {
    name: 'Line chart',
    assertOptions: assertLineChartOptions,
    plan: planLineChart,
    stops: lineStops,
    drawMarks: (draw, { series }) => [
        ...series.map(({ id, path, style }) => drawPath(draw, style, path, { 'data-series-id': id })),
        ...series.flatMap(({ id, points, style }) =>
            points.map(({ x, y }) => drawSymbol(draw, style, x, y, { 'data-point-of': id })),
        ),
        ...series.flatMap(({ id, cutMarks }) =>
            cutMarks.length > 0 ? [drawCutMarks(draw, cutMarks, { 'data-cut-of': id })] : [],
        ),
        // 孤立した値は線で位置を読み取れないので、ほかの系列の線や印に隠れないように、最後に描く。
        ...series.flatMap(({ id, isolated, style }) =>
            isolated.map(({ x, y }) => drawSymbol(draw, style, x, y, { 'data-isolated-of': id })),
        ),
    ],
    drawSample: drawLineSample,
};

/**
 * Draws a line chart inside the container, after its existing content.
 * Unless `width` is given, the chart follows the width of the container as long as it exists.
 * Call `destroy` when the chart is no longer needed.
 */
export const createLineChart = (container: Element, options: LineChartOptions): LineChart =>
    mountChart(container, options, LINE_CHART);
