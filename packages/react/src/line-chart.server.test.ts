import { createElement, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LineChart } from './index.js';

const chart = createElement(LineChart, {
    series: [{ id: 'sales', name: 'Sales', data: [{ time: new Date(Date.UTC(2024, 0, 1)), value: 1 }] }],
    valueAxis: { unit: '%' },
});

describe('LineChart on the server', () => {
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
        const invalid = createElement(LineChart, { series: [], valueAxis: { unit: '%' } } as never);

        expect(renderToString(invalid)).toBe('<div></div>');
    });
});
