import { assertBarChartOptions, type BarChartOptions } from './bar-options.js';
import { barStops, LEGEND_BAR_SIZE, planBarChart, type Bar, type BarPlan } from './bar-plan.js';
import { texturePath } from './bar-texture.js';
import { drawRule, mountChart, type Attributes, type Chart, type ChartKind, type Draw } from './mount-chart.js';
import type { SeriesStyle } from './series-style.js';

export type BarChart = Chart<BarChartOptions>;

/** Opacity of the fill below a texture. It keeps the area of the bar visible and the strokes readable. */
const TEXTURED_FILL = 0.25;

// 色を `color` で渡すと、`url()` のような色以外の値は使われず、解決できない色は文字の色になって棒が消えない。
export const drawBars = (draw: Draw, { color, texture }: SeriesStyle, bars: readonly Bar[], attributes: Attributes = {}): SVGElement[] => {
    const shape = bars
        .map(({ x, y, width, height }) => `M${String(x)},${String(y)}h${String(width)}v${String(height)}h${String(-width)}z`)
        .join('');
    const fill = { ...attributes, d: shape, color, fill: 'currentColor' };
    if (texture === undefined) return [draw('path', fill)];
    return [
        draw('path', { ...fill, 'fill-opacity': TEXTURED_FILL }),
        draw('path', { d: bars.map((bar) => texturePath(bar, texture)).join(''), color, fill: 'none', stroke: 'currentColor' }),
    ];
};

/** The square that stands for a series of bars in the legend. */
export const drawBarSample = (draw: Draw, style: SeriesStyle, x: number, middle: number): SVGElement[] =>
    drawBars(draw, style, [{ x, y: middle - LEGEND_BAR_SIZE / 2, width: LEGEND_BAR_SIZE, height: LEGEND_BAR_SIZE }]);

const BAR_CHART: ChartKind<BarChartOptions, BarPlan> = {
    name: 'Bar chart',
    assertOptions: assertBarChartOptions,
    plan: planBarChart,
    stops: barStops,
    drawMarks: (draw, { plot, zeroY, periodTicks, series }) => [
        draw('path', {
            d: periodTicks.map((x) => `M${String(x)},${String(plot.bottom)}v3`).join(''),
            stroke: 'currentColor',
            'stroke-opacity': 0.6,
        }),
        ...(plot.bottom - zeroY > 0.5 ? [drawRule(draw, plot.left, zeroY, plot.right, zeroY, 0.6)] : []),
        // 0 を表す印が隠れないように、0 の線の上に描く。
        ...series.flatMap(({ id, bars, style }) => drawBars(draw, style, bars, { 'data-series-id': id })),
    ],
    drawSample: drawBarSample,
};

/**
 * Draws a bar chart inside the container, after its existing content.
 * Unless `width` is given, the chart follows the width of the container as long as it exists.
 * Call `destroy` when the chart is no longer needed.
 */
export const createBarChart = (container: Element, options: BarChartOptions): BarChart =>
    mountChart(container, options, BAR_CHART);
