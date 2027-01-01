// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLineChart, type LineChartOptions, type LinePoint, type LineSeries } from './index.js';
import { planLineChart, type LinePlan } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };

const day = (index: number) => new Date(Date.UTC(2024, 0, 1 + index));
const daily = (values: readonly (number | null)[]): LinePoint[] => values.map((value, index) => ({ time: day(index), value }));
const onDays = (...days: readonly number[]): LinePoint[] => days.map((index) => ({ time: day(index), value: index % 7 }));
const seriesOf = (id: string, data: readonly LinePoint[]): LineSeries => ({ id, name: id, data });
const chartOf = (series: readonly LineSeries[], rest: Partial<LineChartOptions> = {}): LineChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    ...rest,
});
const shownChartOf = (...series: readonly LineSeries[]) => chartOf(series, { showPoints: true });

const vertices = (path: string) =>
    [...path.matchAll(/[ML]([-\d.]+),([-\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
const only = (plan: LinePlan) => {
    const [line] = plan.series;
    if (!line) throw new Error('No series was planned');
    return line;
};
const rounded = (points: readonly { x: number; y: number }[]) => points.map(({ x, y }) => ({ x: x.toFixed(2), y: y.toFixed(2) }));
/** Smallest horizontal distance between two neighbouring values of a series. */
const closest = ({ path, isolated }: LinePlan['series'][number]) => {
    const xs = [...vertices(path), ...isolated].map(({ x }) => x).sort((a, b) => a - b);
    return Math.min(...xs.slice(1).map((x, index) => x - (xs[index] ?? 0)));
};

/** Two stretches, a value that stands alone between two missing ones, and 16 days in all. */
const gapped = daily([1, 2, 3, null, 5, null, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

describe('marks on the points of a line', () => {
    it.each([undefined, false])('marks only the values that stand alone when showPoints is %s', (showPoints) => {
        const plan = planLineChart(chartOf([seriesOf('a', gapped)], showPoints === undefined ? {} : { showPoints }), size, measureText);

        expect(only(plan).points).toEqual([]);
        expect(only(plan).isolated).toHaveLength(1);
    });

    it('marks every value, and no missing one, when showPoints is true', () => {
        const line = only(planLineChart(shownChartOf(seriesOf('a', gapped)), size, measureText));

        expect(rounded(line.points)).toEqual(rounded(vertices(line.path)));
        expect(line.points).toHaveLength(13);
        expect(line.isolated).toHaveLength(1);
    });

    it('marks all values of a series or none of them, at every width, and keeps the values that stand alone', () => {
        const shown = new Set<boolean>();
        for (let width = 160; width <= 600; width += 1) {
            const line = only(planLineChart(shownChartOf(seriesOf('a', gapped)), { width, height: 320 }, measureText));
            const roomy = closest(line) >= 16 - 0.01;

            expect(line.points, `marks at ${String(width)} px`).toHaveLength(roomy ? 13 : 0);
            expect(line.isolated).toHaveLength(1);
            shown.add(roomy);
        }
        expect(shown).toEqual(new Set([false, true]));
    });

    it.each([
        ['two values on a line', onDays(0, 1, 100, 200, 300)],
        ['a value that stands alone', [...onDays(0, 100, 200), { time: day(201), value: null }, { time: day(202), value: 1 }, { time: day(203), value: null }]],
    ])('leaves out every mark of a series when only one pair is close, formed by %s', (_, data) => {
        const line = only(planLineChart(shownChartOf(seriesOf('a', data)), size, measureText));

        expect(line.points).toEqual([]);
    });

    it('does not count a missing value as a point that is close', () => {
        const data: LinePoint[] = [
            { time: day(0), value: 1 },
            { time: day(1), value: null },
            { time: day(100), value: 2 },
            { time: day(200), value: 3 },
            { time: day(299), value: null },
            { time: day(300), value: 4 },
        ];
        const line = only(planLineChart(shownChartOf(seriesOf('a', data)), size, measureText));

        expect(line.points).toHaveLength(2);
        expect(line.isolated).toHaveLength(2);
    });

    it('decides for each series on its own', () => {
        const plan = planLineChart(
            shownChartOf(seriesOf('daily', daily(Array.from({ length: 301 }, (_, index) => index))), seriesOf('sparse', onDays(0, 100, 200, 300))),
            size,
            measureText,
        );

        expect(plan.series.map(({ points }) => points.length)).toEqual([0, 4]);
    });
});

describe('marks drawn by createLineChart', () => {
    let container: HTMLElement;

    beforeEach(() => {
        // happy-dom は文字幅を測れない。
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        container = document.createElement('div');
        document.body.append(container);
    });

    afterEach(() => {
        container.remove();
    });

    const count = (selector: string) => container.querySelectorAll(selector).length;
    /** Path of a symbol without its position. A circle has none. */
    const shapeOf = (symbol: Element | null | undefined) => symbol?.getAttribute('d')?.replace(/^M[^m]*/, '') ?? symbol?.tagName;

    it('marks the points of each series with the symbol and the color of its legend, above all lines', () => {
        const ids = ['a', 'b', 'c'];
        createLineChart(container, { ...shownChartOf(...ids.map((id) => seriesOf(id, daily([1, null, 3, 4])))), width: 600 });

        for (const id of ids) {
            const [, symbol] = [...(container.querySelector(`[data-legend-of="${id}"]`)?.children ?? [])];
            const marks = [...container.querySelectorAll(`[data-point-of="${id}"], [data-isolated-of="${id}"]`)];
            expect(marks).toHaveLength(3);
            for (const mark of marks) {
                expect(shapeOf(mark)).toBe(shapeOf(symbol));
                expect(mark.getAttribute('color')).toBe(symbol?.getAttribute('color'));
            }
        }
        const order = [...container.querySelectorAll('[data-series-id], [data-point-of], [data-isolated-of]')].map(
            (element) => ['data-series-id', 'data-point-of', 'data-isolated-of'].findIndex((name) => element.hasAttribute(name)),
        );
        // 孤立した値は線で位置を読み取れないので、ほかの系列の印にも隠れないようにする。
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('adds and removes the marks when the setting or the width changes', () => {
        const options = { ...chartOf([seriesOf('a', gapped)]), width: 600 };
        const chart = createLineChart(container, options);
        expect(count('[data-point-of]')).toBe(0);

        chart.update({ ...options, showPoints: true });
        expect(count('[data-point-of="a"]')).toBe(13);

        chart.update({ ...options, showPoints: true, width: 200 });
        expect(count('[data-point-of]')).toBe(0);
        expect(count('[data-isolated-of="a"]')).toBe(1);

        chart.update({ ...options, showPoints: true });
        expect(count('[data-point-of="a"]')).toBe(13);

        chart.update(options);
        expect(count('[data-point-of]')).toBe(0);
        chart.destroy();
    });
});
