// @vitest-environment happy-dom
import { createComboChart } from '@kurabe-charts/core';
import { act, createElement, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ComboChart, type ComboChartProps } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rows = (values: readonly (number | null)[]) => values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value }));
const series: ComboChartProps['series'] = [
    { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: rows([100, 0, null, 300]) },
    { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: rows([4, 2, null, 5]), breakBefore: [new Date('2024-02-01')] },
];
const props = (rest: Partial<ComboChartProps> = {}): ComboChartProps => ({
    series,
    valueAxis: { unit: 'million yen' },
    rightValueAxis: { unit: '%' },
    width: 600,
    ...rest,
});

describe('ComboChart', () => {
    let host: HTMLElement;
    let root: Root;
    const render = (element: ReactNode) => {
        act(() => {
            root.render(element);
        });
    };

    beforeEach(() => {
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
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

    it.each([
        ['bars and a line', props()],
        ['marked points, a monthly interval and slanted labels', props({ showPoints: true, observationInterval: 'month', timeAxis: { labelOrientation: 'slanted' }, height: 240 })],
        ['lines only', props({ series: series.slice(1) })],
        ['a time range', props({ timeRange: { end: new Date('2024-03-01'), months: 2 } })],
    ])('draws exactly what core draws for %s', (_, chart) => {
        const reference = document.createElement('div');
        host.after(reference);
        createComboChart(reference, chart as Parameters<typeof createComboChart>[1]);

        render(createElement(StrictMode, null, createElement(ComboChart, chart)));

        expect(host.innerHTML).toBe(`<div>${reference.innerHTML}</div>`);
        reference.remove();
    });

    it('redraws when only the right axis changes, and removes the drawing with the component', () => {
        render(createElement(ComboChart, props()));
        const svg = host.querySelector('svg');

        render(createElement(ComboChart, props({ rightValueAxis: { unit: 'times' } })));
        expect(host.querySelector('svg')).toBe(svg);
        expect(svg?.getAttribute('aria-label')).toContain('Margin (right axis, times)');

        render(null);
        expect(host.innerHTML).toBe('');
    });
});
