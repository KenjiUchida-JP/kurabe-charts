// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLineChart, type LineChartOptions, type LineSeries } from './index.js';

const seriesOf = (id: string, values: readonly (number | null)[] = [1, 2, 3], rest: Partial<LineSeries> = {}): LineSeries => ({
    id,
    name: `Name of ${id}`,
    data: values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value })),
    ...rest,
});
const chartOf = (...series: readonly LineSeries[]): LineChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    width: 600,
});

describe('several series drawn by createLineChart', () => {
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

    const find = (selector: string): Element => {
        const element = container.querySelector(selector);
        if (!element) throw new Error(`${selector} was not drawn`);
        return element;
    };
    /** What the line of a series looks like. */
    const styleOf = (id: string) =>
        ['color', 'stroke', 'stroke-dasharray'].map((name) => find(`[data-series-id="${id}"]`).getAttribute(name));
    const stylesOf = (ids: string) => Object.fromEntries(Array.from(ids, (id) => [id, styleOf(id)]));
    const entryOf = (id: string) => find(`[data-legend-of="${id}"]`);
    /** Path of a symbol without its position. A circle has none. */
    const shapeOf = (symbol: Element | null | undefined) => symbol?.getAttribute('d')?.replace(/^M[^m]*/, '') ?? symbol?.tagName;

    it('shows in the legend the dashes, the symbol, the color and the name of each series', () => {
        createLineChart(container, chartOf(seriesOf('a', [1, null, 3]), seriesOf('b', [4, null, 6]), seriesOf('c', [2, 3, 4])));

        expect([...container.querySelectorAll('[data-legend-of]')].map(({ textContent }) => textContent)).toEqual([
            'Name of a',
            'Name of b',
            'Name of c',
        ]);
        for (const id of ['a', 'b', 'c']) {
            const [line, symbol] = [...entryOf(id).children];
            expect(['color', 'stroke', 'stroke-dasharray'].map((name) => line?.getAttribute(name) ?? null)).toEqual(styleOf(id));
            expect(symbol?.getAttribute('color')).toBe(styleOf(id)[0]);
            for (const isolated of container.querySelectorAll(`[data-isolated-of="${id}"]`)) {
                expect(shapeOf(isolated)).toBe(shapeOf(symbol));
                expect(isolated.getAttribute('color')).toBe(styleOf(id)[0]);
            }
        }
        expect(shapeOf(find('[data-isolated-of="a"]'))).not.toBe(shapeOf(find('[data-isolated-of="b"]')));
    });

    it('draws no legend for one series', () => {
        createLineChart(container, chartOf(seriesOf('a')));

        expect(container.querySelector('[data-legend-of]')).toBeNull();
    });

    it('draws values that stand alone above the lines of all series', () => {
        createLineChart(container, chartOf(seriesOf('a', [1, null, 3]), seriesOf('b')));
        const drawn = [...container.querySelectorAll('[data-series-id], [data-isolated-of]')];

        expect(drawn.map((element) => element.hasAttribute('data-isolated-of'))).toEqual([false, false, true, true]);
    });

    it('keeps the style of the remaining series when series are reordered, renamed, removed and added', () => {
        const [a, b, c] = [seriesOf('a'), seriesOf('b'), seriesOf('c')] as const;
        const chart = createLineChart(container, chartOf(a, b, c));
        const before = stylesOf('abc');

        chart.update(chartOf(c, a, b));
        expect(stylesOf('abc')).toEqual(before);

        chart.update(chartOf({ ...c, name: 'Renamed' }, a, b));
        expect(stylesOf('abc')).toEqual(before);
        expect(entryOf('c').textContent).toBe('Renamed');

        chart.update(chartOf(c, b));
        expect(stylesOf('bc')).toEqual({ b: before.b, c: before.c });

        chart.update(chartOf(seriesOf('d'), c, seriesOf('e'), b));
        expect(stylesOf('bc')).toEqual({ b: before.b, c: before.c });
        expect(new Set(Object.values(stylesOf('bcde')).map(String)).size).toBe(4);

        chart.update(chartOf(c));
        expect(styleOf('c')).toEqual(before.c);
    });

    it('does not let an update that fails change the styles', () => {
        const [a, b] = [seriesOf('a'), seriesOf('b')];
        const chart = createLineChart(container, chartOf(a, b));
        const before = stylesOf('ab');
        const drawing = container.innerHTML;

        expect(() => { chart.update({ ...chartOf(b), height: 50 }); }).toThrow('height is too small');
        expect(() => { chart.update(chartOf(b, b)); }).toThrow('series[1].id must be unique');
        expect(container.innerHTML).toBe(drawing);

        chart.update(chartOf(b, a));
        expect(stylesOf('ab')).toEqual(before);
    });

    it('keeps the styles when the chart is removed and drawn again in the same container', () => {
        const first = createLineChart(container, chartOf(seriesOf('a'), seriesOf('b'), seriesOf('c')));
        const before = stylesOf('abc');
        first.update(chartOf(seriesOf('b'), seriesOf('c')));
        first.destroy();

        const second = createLineChart(container, chartOf(seriesOf('c'), seriesOf('b')));
        expect(stylesOf('bc')).toEqual({ b: before.b, c: before.c });

        // A second call to destroy the old chart must not bring its styles back.
        second.update(chartOf(seriesOf('x')));
        second.destroy();
        first.destroy();
        createLineChart(container, chartOf(seriesOf('b')));
        expect(styleOf('b')).toEqual(before.a);
    });

    it('draws a series in the given color, in the plot and in the legend, and changes it with an update', () => {
        const chart = createLineChart(container, chartOf(seriesOf('a'), seriesOf('b', [1, null, 3], { color: 'teal' })));
        const colorsOf = (id: string) =>
            [...container.querySelectorAll(`[data-series-id="${id}"], [data-isolated-of="${id}"], [data-legend-of="${id}"] > :not(text)`)].map(
                (element) => element.getAttribute('color'),
            );
        expect(colorsOf('b')).toEqual(Array(5).fill('teal'));

        chart.update(chartOf(seriesOf('a'), seriesOf('b', [1, null, 3], { color: 'var(--brand)' })));
        expect(colorsOf('b')).toEqual(Array(5).fill('var(--brand)'));
        expect(colorsOf('a')).not.toContain('var(--brand)');
    });

    it('shows the lines of the others when a series has no value, and says which one it is', () => {
        createLineChart(container, chartOf(seriesOf('a', [null, null]), seriesOf('b'), seriesOf('c', [])));

        expect(find('[data-series-id="a"]').getAttribute('d')).toBe('');
        expect(find('[data-series-id="b"]').getAttribute('d')).toMatch(/^M/);
        expect(entryOf('a').textContent).toBe('Name of a (no data)');
        expect(entryOf('b').textContent).toBe('Name of b');
        expect(entryOf('c').textContent).toBe('Name of c (no data)');
        expect(find('svg').getAttribute('aria-label')).toBe('Line chart of Name of a (no data), Name of b, Name of c (no data) (million yen), 2024-01 to 2024-03');
    });

    it('shows the empty state with the names when no series has a value', () => {
        createLineChart(container, chartOf(seriesOf('a', [null]), seriesOf('b', [])));

        expect([...container.querySelectorAll('text')].map(({ textContent }) => textContent)).toEqual([
            'Name of a',
            'Name of b',
            '(million yen)',
            'No data to show',
        ]);
        expect(find('svg').getAttribute('aria-label')).toBe('Line chart of Name of a, Name of b (million yen), no data');
    });

    it('keeps the full text of a shortened name in a title', () => {
        const name = 'A name that is much too long for a narrow chart';
        createLineChart(container, { ...chartOf(seriesOf('a', [1, 2], { name }), seriesOf('b')), width: 200 });

        expect(entryOf('a').querySelector('title')?.textContent).toBe(name);
        expect(entryOf('b').querySelector('title')).toBeNull();
    });

    it('shows HTML in names as plain text, also in the legend', () => {
        const html = '<img src=x onerror="alert(1)">';
        createLineChart(container, chartOf(seriesOf('a', [1, 2], { name: html }), seriesOf('"><b>', [1, 2])));

        expect(entryOf('a').textContent).toBe(html);
        expect(container.querySelector('img, b')).toBeNull();
    });
});
