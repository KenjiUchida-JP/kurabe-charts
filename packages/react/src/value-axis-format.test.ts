// @vitest-environment happy-dom
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BarChart, ComboChart, LineChart } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = [12.345, 8.1].map((value, month) => ({ time: new Date(Date.UTC(2025, month, 1)), value }));
const plain = [{ id: 'sales', name: 'Sales', data }];
const combined = [
    { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data },
    { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data },
] as const;
const axis = (digits?: number, unit = '億円') => ({ unit, ...(digits !== undefined && { fractionDigits: digits }) });

describe.each([
    ['LineChart', (digits?: number) => createElement(LineChart, { series: plain, valueAxis: axis(digits), width: 600 })],
    ['BarChart', (digits?: number) => createElement(BarChart, { series: plain, valueAxis: axis(digits), width: 600 })],
    ['ComboChart', (digits?: number) => createElement(ComboChart, { series: combined, valueAxis: axis(digits), rightValueAxis: axis(0, '%'), width: 600 })],
])('the decimal places of %s', (name, chart) => {
    let host: HTMLElement;
    let root: Root;
    const show = (digits?: number) => {
        act(() => {
            root.render(createElement(StrictMode, null, chart(digits)));
        });
    };
    const valueLabels = () => [...host.querySelectorAll('text[text-anchor="end"][dominant-baseline]')].map(({ textContent }) => textContent);
    const valueOf = (id: string) => host.querySelector(`[data-value-of="${id}"]`)?.textContent;

    beforeEach(() => {
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => {
            root.unmount();
        });
        host.remove();
    });

    it('are those of the axis and of the open tooltip, and change with the props', () => {
        show(2);
        host.querySelector('svg')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        expect(valueOf('sales')).toBe('8.10 億円');
        expect(valueLabels().length).toBeGreaterThan(1);
        for (const label of valueLabels()) expect(label).toMatch(/^\d+\.\d\d$/);

        show(1);
        expect(valueOf('sales')).toBe('8.1 億円');
        for (const label of valueLabels()) expect(label).toMatch(/^\d+\.\d$/);
        if (name === 'ComboChart') expect(valueOf('margin')).toBe('8 %');
    });
});
