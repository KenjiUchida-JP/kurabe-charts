import { drawBars, drawBarSample } from './bar-chart.js';
import type { Bar } from './bar-plan.js';
import { assertComboChartOptions, type ComboChartOptions } from './combo-options.js';
import { comboStops, planComboChart, type ComboPlan } from './combo-plan.js';
import { drawCutMarks, drawLineSample, drawPath, drawSymbol } from './line-chart.js';
import { drawRule, mountChart, UNIT_FONT, type Attributes, type Chart, type ChartKind } from './mount-chart.js';

export type ComboChart = Chart<ComboChartOptions>;

/** Bars up to this height are the marks of zero and of values close to it. */
const FLAT_BAR_HEIGHT = 3;
/** Width of the band of background around a line, and around a symbol, that separates them from the bars. */
const HALO_WIDTH = 5;
const SYMBOL_HALO_WIDTH = 3;
/** The background of the browser. An application with another background sets the variable on the container or above it. */
const HALO_COLOR = 'var(--kurabe-chart-background, Canvas)';

// `style` の指定は CSP で止められないように、属性ではなくプロパティで設定する。
const edged = <Element extends SVGElement>(element: Element): Element => {
    element.style.stroke = HALO_COLOR;
    return element;
};

/** Middle of a stroke of 1 px along the end of a bar that is away from zero: the bottom of a negative value, else the top. */
const valueEndOf = ({ y, height }: Bar, zeroY: number): number => (y < zeroY - 0.01 ? y + 0.5 : y + height - 0.5);

// 凡例と同じく、系列ごとに軸を示す。
const describeCombo = ({ series, unit, rightUnit, emptyMessage }: ComboPlan): string => {
    const isEmpty = emptyMessage !== undefined;
    const names = series.map(({ name, axis, hasValue }) => {
        const noData = hasValue || isEmpty ? '' : ', no data';
        return `${name} (${axis} axis, ${axis === 'left' ? unit : rightUnit}${noData})`;
    });
    return `${names.join(', ')}${isEmpty ? ': no data' : ''}`;
};

const COMBO_CHART: ChartKind<ComboChartOptions, ComboPlan> = {
    assertOptions: assertComboChartOptions,
    plan: planComboChart,
    stops: comboStops,
    describe: describeCombo,
    drawHeadings: (draw, { width, unitY, rightUnit, rightUnitLabel }) => {
        if (!rightUnitLabel) return [];
        const attributes = { x: width, y: unitY, fill: 'currentColor', 'text-anchor': 'end', 'data-unit': 'right', ...UNIT_FONT };
        const text = draw('text', attributes, rightUnitLabel);
        if (rightUnitLabel !== `(${rightUnit})`) text.append(draw('title', {}, `(${rightUnit})`));
        return [text];
    },
    drawMarks: (draw, { plot, zeroY, periodTicks, rightTicks, series }) => {
        const bars = series.filter((item) => item.type === 'bar');
        const lines = series.filter((item) => item.type === 'line');
        const hasBars = bars.some((item) => item.bars.length > 0);
        // 棒の色は線の色と明るさが近いので、背景の色の縁を付けて、白黒でも線を読めるようにする。
        const symbolHalo: Attributes = hasBars ? { 'stroke-width': SYMBOL_HALO_WIDTH, 'paint-order': 'stroke' } : {};
        const drawLineSymbol: typeof drawSymbol = (...args) => {
            const symbol = drawSymbol(...args);
            return hasBars ? edged(symbol) : symbol;
        };

        return [
            ...(periodTicks.length > 0
                ? [
                      draw('path', {
                          d: periodTicks.map((x) => `M${String(x)},${String(plot.bottom)}v3`).join(''),
                          stroke: 'currentColor',
                          'stroke-opacity': 0.6,
                      }),
                  ]
                : []),
            ...(hasBars && plot.bottom - zeroY > 0.5 ? [drawRule(draw, plot.left, zeroY, plot.right, zeroY, 0.6)] : []),
            ...rightTicks.map(({ position, label }) =>
                draw(
                    'text',
                    {
                        x: plot.right + 8,
                        y: position,
                        fill: 'currentColor',
                        'text-anchor': 'start',
                        'dominant-baseline': 'middle',
                        'data-axis': 'right',
                    },
                    label,
                ),
            ),
            ...bars.flatMap(({ id, bars: own, style }) => drawBars(draw, style, own, { 'data-series-id': id })),
            ...(hasBars
                ? lines.map(({ id, path }) =>
                      edged(
                          draw('path', {
                              d: path,
                              fill: 'none',
                              'stroke-width': HALO_WIDTH,
                              'stroke-linejoin': 'round',
                              'data-halo-of': id,
                          }),
                      ),
                  )
                : []),
            // 縁が棒の端に重なると棒が短く見えて値を読み違えるので、値の端を縁の上に描き直す。
            ...(hasBars && lines.length > 0
                ? bars.map(({ id, bars: own, style }) =>
                      draw('path', {
                          d: own.map((bar) => `M${String(bar.x)},${String(valueEndOf(bar, zeroY))}h${String(bar.width)}`).join(''),
                          color: style.color,
                          stroke: 'currentColor',
                          'data-end-of': id,
                      }),
                  )
                : []),
            ...lines.map(({ id, path, style }) => drawPath(draw, style, path, { 'data-series-id': id })),
            // 0 の印は低いので、線に隠れると欠損に見える。線の上に描き直す。
            ...bars.flatMap(({ id, bars: own, style }) => {
                const flat = own.filter(({ height }) => height <= FLAT_BAR_HEIGHT);
                return flat.length > 0 ? drawBars(draw, style, flat, { 'data-flat-of': id }) : [];
            }),
            ...lines.flatMap(({ id, cutMarks }) => (cutMarks.length > 0 ? [drawCutMarks(draw, cutMarks, { 'data-cut-of': id })] : [])),
            ...lines.flatMap(({ id, points, style }) =>
                points.map(({ x, y }) => drawLineSymbol(draw, style, x, y, { ...symbolHalo, 'data-point-of': id })),
            ),
            // 孤立した値は線で位置を読み取れないので、ほかの系列に隠れないように、最後に描く。
            ...lines.flatMap(({ id, isolated, style }) =>
                isolated.map(({ x, y }) => drawLineSymbol(draw, style, x, y, { ...symbolHalo, 'data-isolated-of': id })),
            ),
        ];
    },
    drawSample: (draw, style, x, middle, { type }) =>
        (type === 'bar' ? drawBarSample : drawLineSample)(draw, style, x, middle),
};

/**
 * Draws a chart of bars and lines with a value axis on each side inside the container, after its existing content.
 * Lines of different units can also be drawn without bars.
 * Unless `width` is given, the chart follows the width of the container as long as it exists.
 * Call `destroy` when the chart is no longer needed.
 */
export const createComboChart = (container: Element, options: ComboChartOptions): ComboChart =>
    mountChart(container, options, COMBO_CHART);
