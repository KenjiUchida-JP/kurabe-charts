// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createComboChart, type ComboChartOptions, type ComboSeries } from './index.js';

const rows = (values: readonly (number | null)[]) => values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value }));
const sales: ComboSeries = { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: rows([100, 0, null, 300, 200]) };
const margin: ComboSeries = { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: rows([4, 2, 3, null, 5]) };
const chartOf = (series: readonly ComboSeries[], rest: Partial<ComboChartOptions> = {}): ComboChartOptions => ({
    series,
    valueAxis: { unit: 'million yen' },
    rightValueAxis: { unit: '%' },
    width: 600,
    ...rest,
});

describe('createComboChart', () => {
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
    const all = (selector: string) => [...container.querySelectorAll(selector)];
    const texts = () => all('text').map(({ textContent }) => textContent);
    const textOf = (content: string) => all('text').find(({ textContent }) => textContent === content);
    const order = (selector: string) => all('*').indexOf(find(selector));

    it('draws bars, the line over them, both units and the labels of both axes', () => {
        createComboChart(container, chartOf([sales, margin]));

        expect(find('[data-series-id="sales"]').getAttribute('d')).toContain('z');
        expect(find('[data-series-id="margin"]').getAttribute('stroke')).toBe('currentColor');
        expect(order('[data-series-id="margin"]')).toBeGreaterThan(order('[data-series-id="sales"]'));
        expect(texts()).toEqual(expect.arrayContaining(['(million yen)', '(%)', 'Sales (left)', 'Margin (right)', '300', '2024-01']));
        expect(all('[data-axis="right"]').length).toBeGreaterThanOrEqual(2);
        expect(find('svg').getAttribute('aria-label')).toBe('Combined chart of Sales (left axis, million yen), Margin (right axis, %), 2024-01 to 2024-05');
    });

    it('draws both units smaller than the numbers of the axes', () => {
        createComboChart(container, chartOf([sales, margin]));
        const base = Number(find('svg').getAttribute('font-size'));

        for (const unit of ['(million yen)', '(%)']) expect(Number(textOf(unit)?.getAttribute('font-size'))).toBeLessThan(base);
        expect(textOf('(%)')?.getAttribute('text-anchor')).toBe('end');
        expect(all('[data-axis="right"]').every((label) => !label.hasAttribute('font-size'))).toBe(true);
    });

    it('separates a line from the bars behind it, and keeps the mark of zero in front of it', () => {
        createComboChart(container, chartOf([sales, margin]));
        const halo = find('[data-halo-of="margin"]');

        // The application can set the color of its background, where it differs from the one of the browser.
        expect((halo as SVGElement).style.stroke).toBe('var(--kurabe-chart-background, Canvas)');
        expect(halo.getAttribute('d')).toBe(find('[data-series-id="margin"]').getAttribute('d'));
        expect(order('[data-halo-of="margin"]')).toBeGreaterThan(order('[data-series-id="sales"]'));
        expect(order('[data-halo-of="margin"]')).toBeLessThan(order('[data-series-id="margin"]'));
        expect(order('[data-flat-of="sales"]')).toBeGreaterThan(order('[data-series-id="margin"]'));
        expect(find('[data-flat-of="sales"]').getAttribute('d')?.match(/z/g)).toHaveLength(1);
    });

    it('draws the end of every bar again above the halo, so that no bar looks shorter than its value', () => {
        createComboChart(container, chartOf([{ ...sales, data: rows([100, -40, null, 300]) }, { ...margin, data: rows([4, 2, 3, 5]) }]));
        const bars = [...(find('[data-series-id="sales"]').getAttribute('d') ?? '').matchAll(/M([\d.]+),([\d.]+)h([\d.]+)v([\d.]+)/g)].map(
            ([, x, y, width, height]) => ({ x: Number(x), y: Number(y), width: Number(width), height: Number(height) }),
        );
        const ends = [...(find('[data-end-of="sales"]').getAttribute('d') ?? '').matchAll(/M([\d.]+),([\d.]+)h([\d.]+)/g)].map(
            ([, x, y, width]) => ({ x: Number(x), y: Number(y), width: Number(width) }),
        );
        const [positive, negative, large] = bars;

        expect(ends).toEqual([
            { x: positive?.x, y: (positive?.y ?? 0) + 0.5, width: positive?.width },
            { x: negative?.x, y: (negative?.y ?? 0) + (negative?.height ?? 0) - 0.5, width: negative?.width },
            { x: large?.x, y: (large?.y ?? 0) + 0.5, width: large?.width },
        ]);
        expect(order('[data-end-of="sales"]')).toBeGreaterThan(order('[data-halo-of="margin"]'));
        expect(order('[data-end-of="sales"]')).toBeLessThan(order('[data-series-id="margin"]'));
    });

    it('draws no halo without bars, so that a chart of lines looks like a line chart', () => {
        createComboChart(container, chartOf([{ ...margin, axis: 'left' }, { ...margin, id: 'other', name: 'Other' }]));

        expect(all('[data-halo-of]')).toEqual([]);
        expect(all('[data-series-id]')).toHaveLength(2);
    });

    it('shows how each series is drawn next to the axis in its legend', () => {
        createComboChart(container, chartOf([sales, margin]));
        const bar = find('[data-legend-of="sales"]');
        const line = find('[data-legend-of="margin"]');

        // A square for the bars, and a piece of line with the symbol of the series for the line.
        expect(bar.querySelectorAll('path')).toHaveLength(1);
        expect(bar.querySelector('path')?.getAttribute('d')).toMatch(/^M[\d.]+,[\d.]+h12v12h-12z$/);
        const [piece, symbol] = line.querySelectorAll('path');
        expect(piece?.getAttribute('stroke')).toBe('currentColor');
        expect(piece?.getAttribute('stroke-dasharray')).toBe(find('[data-series-id="margin"]').getAttribute('stroke-dasharray'));
        expect(symbol?.getAttribute('d')).toContain('h7v7h-7z');
    });

    it('describes a series without data and an empty chart', () => {
        const chart = createComboChart(container, chartOf([sales, { ...margin, data: rows([null]) }]));
        expect(find('svg').getAttribute('aria-label')).toBe('Combined chart of Sales (left axis, million yen), Margin (right axis, %, no data), 2024-01 to 2024-05');

        chart.update(chartOf([{ ...sales, data: [] }, { ...margin, data: [] }]));
        expect(find('svg').getAttribute('aria-label')).toBe('Combined chart of Sales (left axis, million yen), Margin (right axis, %), no data');
        expect(texts()).toContain('No data to show');
    });

    it('keeps the drawing when an update is invalid, and removes it when destroyed', () => {
        const chart = createComboChart(container, chartOf([sales, margin]));
        const before = container.innerHTML;

        const withoutRightUnit: ComboChartOptions = { series: [sales, margin], valueAxis: { unit: 'million yen' }, width: 600 };

        expect(() => { chart.update(withoutRightUnit); }).toThrow('rightValueAxis');
        expect(container.innerHTML).toBe(before);
        chart.destroy();
        expect(container.innerHTML).toBe('');
    });
});
