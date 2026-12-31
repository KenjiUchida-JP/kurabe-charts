// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLineChart, type LineChartOptions } from './index.js';

const monthly = (values: readonly (number | null)[], name = 'Sales'): LineChartOptions => ({
    series: [
        {
            id: 'sales',
            name,
            data: values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value })),
        },
    ],
    valueAxis: { unit: 'million yen' },
    width: 600,
});

const texts = (root: Element) => [...root.querySelectorAll('text')].map(({ textContent }) => textContent);
const linePath = (root: Element) => root.querySelector('[data-series-id="sales"]')?.getAttribute('d');

describe('createLineChart', () => {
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
        container.innerHTML = '<p>existing</p>';
        document.body.append(container);
    });

    afterEach(() => {
        container.remove();
        vi.restoreAllMocks();
    });

    it('draws the line with a time axis, a value axis, the unit and the name', () => {
        createLineChart(container, monthly([100, 120, 140]));

        expect(linePath(container)).toMatch(/^M[\d.,]+L[\d.,]+L[\d.,]+$/);
        expect(texts(container)).toEqual(
            expect.arrayContaining(['Sales', '(million yen)', '2024-01', '2024-03', '100', '140']),
        );
        expect(container.querySelector('svg')?.getAttribute('aria-label')).toBe('Sales (million yen)');
    });

    it('updates the line and both axes when the data is replaced', () => {
        const chart = createLineChart(container, monthly([100, 120, 140]));
        const before = linePath(container);

        chart.update(monthly([5, 9, 6, 7]));

        expect(linePath(container)).not.toBe(before);
        expect(texts(container)).toContain('2024-04');
        expect(texts(container)).toContain('5');
        expect(texts(container)).not.toContain('140');
        expect(container.querySelectorAll('svg')).toHaveLength(1);
    });

    it('draws a cut in the line as separate stretches and a lone value as a point', () => {
        createLineChart(container, monthly([1, 2, null, 4, null, 6, 7, 8]));

        const subpaths = (linePath(container) ?? '').split(/(?=M)/);
        const points = [...container.querySelectorAll('circle[data-isolated-of="sales"]')];

        expect(subpaths.map((subpath) => subpath.match(/[ML]/g)?.length)).toEqual([2, 3]);
        expect(points).toHaveLength(1);
        expect(Number(points[0]?.getAttribute('r'))).toBeGreaterThan(2);
        expect(points[0]?.getAttribute('fill')).toBe(container.querySelector('path')?.getAttribute('stroke'));
        const [x, y] = [points[0]?.getAttribute('cx'), points[0]?.getAttribute('cy')];
        expect(subpaths.join('')).not.toContain(`${String(x)},${String(y)}`);
    });

    it('draws a single value as a point with its date and no line', () => {
        createLineChart(container, monthly([5]));

        expect(container.querySelectorAll('circle')).toHaveLength(1);
        expect(container.querySelector('path')?.getAttribute('d')).toBe('');
        expect(texts(container)).toContain('2024-01-01');
    });

    it.each([
        ['no rows', []],
        ['only missing values', [null, null, null]],
    ])('shows an empty state for %s', (_, values) => {
        createLineChart(container, monthly(values));

        expect(texts(container)).toEqual(expect.arrayContaining(['Sales', '(million yen)', 'No data to show']));
        expect(texts(container)).toHaveLength(3);
        expect(container.querySelector('path, circle, line')).toBeNull();
        expect(container.querySelector('svg')?.getAttribute('aria-label')).toBe('Sales (million yen): no data');
    });

    it('moves between a drawing and an empty state when the data is replaced', () => {
        const chart = createLineChart(container, monthly([1, 2]));

        chart.update(monthly([null, null]));
        expect(texts(container)).toContain('No data to show');
        chart.update(monthly([3, 4, 5]));
        expect(texts(container)).not.toContain('No data to show');
        expect(linePath(container)).toMatch(/^M/);
        expect(container.querySelectorAll('svg')).toHaveLength(1);
    });

    it('explains an interval that is not supported and keeps the drawing', () => {
        const chart = createLineChart(container, monthly([1, 2]));
        const before = container.innerHTML;

        expect(() => { chart.update({ ...monthly([1, 2]), observationInterval: 'week' as 'month' }); }).toThrow(
            'observationInterval must be "month", but received a string',
        );
        expect(container.innerHTML).toBe(before);
    });

    it('cuts the line at an absent month only when the interval is monthly', () => {
        const rows = [0, 1, 3, 4].map((month) => ({ time: new Date(Date.UTC(2024, month, 1)), value: month }));
        const { series, valueAxis } = monthly([]);
        const [first] = series;
        const width = 600;

        createLineChart(container, { series: [{ ...first, data: rows }], valueAxis, width, observationInterval: 'month' });
        expect((linePath(container) ?? '').split(/(?=M)/)).toHaveLength(2);

        const other = document.createElement('div');
        document.body.append(other);
        createLineChart(other, { series: [{ ...first, data: rows }], valueAxis, width });
        expect((linePath(other) ?? '').split(/(?=M)/)).toHaveLength(1);
        other.remove();
    });

    it('keeps the current drawing when an update is invalid', () => {
        const chart = createLineChart(container, monthly([1, 2]));
        const before = container.innerHTML;

        expect(() => { chart.update(monthly([1, NaN])); }).toThrow('series[0].data[1].value');
        expect(container.innerHTML).toBe(before);
    });

    it('removes only what it added, and leaves no listeners or scheduled drawing', () => {
        const before = container.innerHTML;
        const spies = [
            vi.spyOn(EventTarget.prototype, 'addEventListener'),
            vi.spyOn(window, 'requestAnimationFrame'),
            vi.spyOn(window, 'setTimeout'),
        ];

        const chart = createLineChart(container, monthly([1, 2]));
        chart.update(monthly([2, 1]));
        chart.destroy();
        chart.destroy();

        expect(container.innerHTML).toBe(before);
        for (const spy of spies) expect(spy).not.toHaveBeenCalled();
        expect(() => { chart.update(monthly([1, 2])); }).toThrow('destroyed');
        expect(container.innerHTML).toBe(before);
    });

    it('shows HTML in names and units as plain text', () => {
        const html = '<img src=x onerror="alert(1)"><b>Sales</b>';
        createLineChart(container, { ...monthly([1, 2], html), valueAxis: { unit: '<i>%</i>' } });

        expect(texts(container)).toEqual(expect.arrayContaining([html, '(<i>%</i>)']));
        expect(container.querySelector('img, b, i')).toBeNull();
    });

    it('uses the width inside the container padding unless a width is given', () => {
        vi.spyOn(container, 'clientWidth', 'get').mockReturnValue(480);
        container.style.padding = '0 20px';
        const { series, valueAxis } = monthly([1, 2]);
        createLineChart(container, { series, valueAxis });

        expect(container.querySelector('svg')?.getAttribute('width')).toBe('440');
    });

    it('is not held open by its previous width when the container shrinks', () => {
        let available = 900;
        vi.spyOn(container, 'clientWidth', 'get').mockImplementation(() =>
            Math.max(available, Number(container.querySelector('svg')?.getAttribute('width') ?? 0)),
        );
        const { series, valueAxis } = monthly([1, 2]);
        const chart = createLineChart(container, { series, valueAxis });
        available = 500;
        chart.update({ series, valueAxis });

        expect(container.querySelector('svg')?.getAttribute('width')).toBe('500');
    });

    it('estimates the width of Japanese names while the browser cannot measure text', () => {
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', { configurable: true, value: () => 0 });
        createLineChart(container, { ...monthly([1, 2], '売上高'.repeat(7)), width: 200 });

        expect(texts(container)[0]).toContain('…');
    });

    it('leaves the page unchanged when the chart cannot be created', () => {
        const before = container.innerHTML;

        expect(() => createLineChart(container, { ...monthly([1, 2]), height: 60 })).toThrow('height is too small');
        expect(container.innerHTML).toBe(before);
    });

    it('explains a missing container', () => {
        expect(() => createLineChart(null as unknown as Element, monthly([1, 2]))).toThrow(
            'container must be an Element, but received null',
        );
    });
});
