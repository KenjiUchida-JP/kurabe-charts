// @vitest-environment happy-dom
import { createBarChart, type BarChartOptions } from '@kurabe-charts/core';
import { act, Component, createElement, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BarChart, type BarChartProps } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const seriesOf = (id: string, values: readonly (number | null)[]) => ({
    id,
    name: id,
    data: values.map((value, year) => ({ time: new Date(Date.UTC(2016 + year, 2, 31)), value })),
});
const props = (series: BarChartProps['series'], rest: Partial<BarChartProps> = {}): BarChartProps => ({
    series,
    valueAxis: { unit: 'million yen' },
    width: 600,
    ...rest,
});

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(error: Error) {
        return { error };
    }
    render() {
        return this.state.error ? createElement('p', { role: 'alert' }, this.state.error.message) : this.props.children;
    }
}

describe('BarChart', () => {
    let host: HTMLElement;
    let root: Root;
    const render = (element: ReactNode) => {
        act(() => {
            root.render(element);
        });
    };
    const bars = () => host.querySelector('[data-series-id="sales"]')?.getAttribute('d');

    beforeEach(() => {
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host, { onCaughtError: () => undefined });
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        host.remove();
    });

    it.each([
        ['one series', props([seriesOf('sales', [100, 0, null, -40])])],
        ['a yearly interval', props([seriesOf('sales', [100, 120])], { observationInterval: 'year', height: 240 })],
        ['several series with slanted labels', props([seriesOf('sales', [1, 2]), { ...seriesOf('costs', [2, 1]), color: 'teal' }], { timeAxis: { labelOrientation: 'slanted' } })],
        ['only missing values', props([seriesOf('sales', [null])])],
    ])('draws exactly what core draws for %s', (_, chart) => {
        const reference = document.createElement('div');
        host.after(reference);
        createBarChart(reference, chart as BarChartOptions);

        render(createElement(StrictMode, null, createElement(BarChart, chart)));

        expect(host.innerHTML).toBe(`<div>${reference.innerHTML}</div>`);
        reference.remove();
    });

    it('updates the drawing in place when the props change, and removes it with the component', () => {
        render(createElement(BarChart, props([seriesOf('sales', [1, 2])])));
        const [svg, before] = [host.querySelector('svg'), bars()];

        render(createElement(BarChart, props([seriesOf('sales', [5, 1, 3])])));
        expect(host.querySelector('svg')).toBe(svg);
        expect(bars()).not.toBe(before);

        render(null);
        expect(host.innerHTML).toBe('');
    });

    it('reaches an error boundary with a message that says what to fix', () => {
        render(createElement(Boundary, null, createElement(BarChart, props([seriesOf('sales', [1, NaN])]))));

        expect(host.querySelector('[role="alert"]')?.textContent).toContain('series[0].data[1].value must be a finite number or null');
        expect(host.querySelector('svg')).toBeNull();
    });
});
