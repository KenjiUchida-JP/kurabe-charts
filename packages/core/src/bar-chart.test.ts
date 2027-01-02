// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBarChart, createLineChart, type BarChartOptions, type BarSeries } from './index.js';

const seriesOf = (id: string, values: readonly (number | null)[] = [1, 2, 3], rest: Partial<BarSeries> = {}): BarSeries => ({
    id,
    name: `Name of ${id}`,
    data: values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value })),
    ...rest,
});
const chartOf = (...series: readonly BarSeries[]): BarChartOptions => ({ series, valueAxis: { unit: 'million yen' }, width: 600 });

describe('createBarChart', () => {
    let container: HTMLElement;
    const view = () => document.defaultView as unknown as Record<string, unknown>;
    const original = {} as Record<string, unknown>;

    beforeEach(() => {
        // happy-dom は文字幅を測れない。
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        for (const key of ['ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame']) original[key] = view()[key];
        container = document.createElement('div');
        container.innerHTML = '<p>existing</p>';
        document.body.append(container);
    });

    afterEach(() => {
        container.remove();
        Object.assign(view(), original);
        vi.restoreAllMocks();
    });

    const find = (selector: string): Element => {
        const element = container.querySelector(selector);
        if (!element) throw new Error(`${selector} was not drawn`);
        return element;
    };
    const texts = () => [...container.querySelectorAll('text')].map(({ textContent }) => textContent);
    const barCount = (id: string) => (find(`[data-series-id="${id}"]`).getAttribute('d')?.match(/z/g) ?? []).length;
    const colorOf = (id: string) => find(`[data-series-id="${id}"]`).getAttribute('color');

    it('draws the bars with both axes, the unit and the name', () => {
        createBarChart(container, chartOf(seriesOf('a', [100, 120, null, 0])));

        expect(barCount('a')).toBe(3);
        expect(texts()).toEqual(expect.arrayContaining(['Name of a', '(million yen)', '2024-01', '2024-04', '0', '120']));
        expect(find('svg').getAttribute('aria-label')).toBe('Bar chart of Name of a (million yen), 2024-01 to 2024-04');
        expect(container.querySelector('[data-legend-of]')).toBeNull();
    });

    it('draws the unit smaller than the numbers of the value axis', () => {
        createBarChart(container, chartOf(seriesOf('a')));
        const unit = [...container.querySelectorAll('text')].find(({ textContent }) => textContent === '(million yen)');

        expect(Number(unit?.getAttribute('font-size'))).toBeLessThan(Number(find('svg').getAttribute('font-size')));
    });

    it('shows each series in the legend with the color and the texture of its bars', () => {
        createBarChart(container, chartOf(...Array.from('abcdefg', (id) => seriesOf(id))));
        const looks = Array.from('abcdefg', (id) => {
            const bars = find(`[data-series-id="${id}"]`);
            const [fill, texture] = [...find(`[data-legend-of="${id}"]`).querySelectorAll('path')];
            expect(fill?.getAttribute('color')).toBe(bars.getAttribute('color'));
            expect(fill?.getAttribute('fill-opacity')).toBe(bars.getAttribute('fill-opacity'));
            const path = texture?.getAttribute('d');
            const start = Number(/^M([\d.]+)/.exec(path ?? '')?.[1]);
            return path?.replace(/([\d.]+),[\d.]+/g, (_, x) => `${String(Number(x) - start)} `);
        });

        expect(looks[0]).toBeUndefined();
        expect(new Set(looks).size).toBe(7);
    });

    it('keeps the colors of the remaining series when series are reordered, removed and added', () => {
        const chart = createBarChart(container, chartOf(seriesOf('a'), seriesOf('b'), seriesOf('c')));
        const [, b, c] = ['a', 'b', 'c'].map(colorOf);

        chart.update(chartOf(seriesOf('c'), seriesOf('b')));
        expect([colorOf('b'), colorOf('c')]).toEqual([b, c]);
        chart.update(chartOf(seriesOf('d'), seriesOf('c'), seriesOf('b')));
        expect([colorOf('b'), colorOf('c')]).toEqual([b, c]);
        expect([b, c]).not.toContain(colorOf('d'));
    });

    it('gives a series the color that it had as a line in the same container', () => {
        const line = createLineChart(container, { series: [seriesOf('a'), seriesOf('b')], valueAxis: { unit: '%' }, width: 600 });
        const color = colorOf('b');
        line.destroy();

        createBarChart(container, chartOf(seriesOf('b')));
        expect(colorOf('b')).toBe(color);
    });

    it('draws the bars and the legend in the given color', () => {
        createBarChart(container, chartOf(seriesOf('a'), seriesOf('b', [1, 2], { color: 'var(--brand)' })));

        const colors = [...find('[data-legend-of="b"]').querySelectorAll('path')].map((path) => path.getAttribute('color'));
        expect([colorOf('b'), ...colors]).toEqual(['var(--brand)', 'var(--brand)', 'var(--brand)']);
    });

    it.each([
        ['no rows', []],
        ['only missing values', [null, null]],
    ])('shows the empty state for %s', (_, values) => {
        createBarChart(container, chartOf(seriesOf('a', values)));

        expect(texts()).toEqual(['Name of a', '(million yen)', 'No data to show']);
        expect(find('svg').getAttribute('aria-label')).toBe('Bar chart of Name of a (million yen), no data');
        expect(container.querySelector('[data-series-id]')).toBeNull();
    });

    it('keeps the drawing when an update is invalid, and adds nothing when the first options are', () => {
        const chart = createBarChart(container, chartOf(seriesOf('a')));
        const before = container.innerHTML;
        expect(() => { chart.update(chartOf(seriesOf('a', [NaN]))); }).toThrow('series[0].data[0].value must be a finite number or null');
        expect(() => { chart.update({ ...chartOf(seriesOf('a')), width: 30 }); }).toThrow('width is too small to draw the bars next to their labels.');
        expect(() => { chart.update({ ...chartOf(seriesOf('a')), height: 60 }); }).toThrow('height is too small to draw the bars next to their labels.');
        expect(container.innerHTML).toBe(before);

        chart.destroy();
        expect(() => createBarChart(container, chartOf(seriesOf('a', [NaN])))).toThrow();
        expect(container.innerHTML).toBe('<p>existing</p>');
    });

    it('shows HTML in names as plain text', () => {
        const html = '<img src=x onerror="alert(1)">';
        createBarChart(container, chartOf(seriesOf('a', [1], { name: html }), seriesOf('b')));

        expect(find('[data-legend-of="a"]').textContent).toBe(html);
        expect(container.querySelector('img')).toBeNull();
    });

    it('removes its elements, its size observer and its scheduled frame when it is destroyed', () => {
        const disconnect = vi.fn();
        let notify = () => {};
        view().ResizeObserver = class {
            constructor(callback: () => void) {
                notify = callback;
            }
            observe() {}
            disconnect = disconnect;
        };
        const frames = new Set<number>();
        view().requestAnimationFrame = () => {
            frames.add(1);
            return 1;
        };
        view().cancelAnimationFrame = (id: number) => frames.delete(id);

        const following: BarChartOptions = { series: [seriesOf('a'), seriesOf('b')], valueAxis: { unit: '%' } };
        const chart = createBarChart(container, following);
        notify();
        expect(frames.size).toBe(1);
        chart.destroy();

        expect(frames.size).toBe(0);
        expect(disconnect).toHaveBeenCalledTimes(1);
        expect(container.innerHTML).toBe('<p>existing</p>');
        expect(() => { chart.update(following); }).toThrow('This chart was destroyed.');
    });
});
