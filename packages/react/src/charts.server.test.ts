import { createElement, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BarChart, LineChart } from './index.js';

const props = {
    series: [{ id: 'sales', name: 'Sales', data: [{ time: new Date(Date.UTC(2024, 0, 1)), value: 1 }] }],
    valueAxis: { unit: '%' },
};

describe.each([
    ['LineChart', LineChart],
    ['BarChart', BarChart],
])('%s on the server', (_, Chart) => {
    const chart = createElement(Chart, props);

    it('renders without a DOM, and leaves the drawing to the browser', () => {
        expect(typeof document).toBe('undefined');
        expect(typeof window).toBe('undefined');
        const error = vi.spyOn(console, 'error');
        const warn = vi.spyOn(console, 'warn');

        const html = renderToString(createElement(StrictMode, null, chart));

        expect(html).toBe('<div></div>');
        expect(error).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
    });

    it('does not validate props on the server, so an error appears once, in the browser', () => {
        const invalid = createElement(Chart, { series: [], valueAxis: { unit: '%' } } as never);

        expect(renderToString(invalid)).toBe('<div></div>');
    });
});
