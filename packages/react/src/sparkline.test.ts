// @vitest-environment happy-dom
import { Component, createElement, StrictMode, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sparkline, type SparklineProps } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = (values: readonly (number | null)[]) =>
    values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value }));

const props = (values: readonly (number | null)[], overrides: Partial<SparklineProps> = {}): SparklineProps => ({
    name: 'Sales',
    unit: 'million yen',
    data: data(values),
    ...overrides,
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

describe('Sparkline', () => {
    let host: HTMLElement;
    let root: Root;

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
        vi.restoreAllMocks();
    });

    const render = (node: ReactNode) =>
        act(() => {
            root.render(createElement(StrictMode, null, node));
        });
    const charts = () => host.querySelectorAll('[data-kurabe-sparkline]');
    const latest = () => host.querySelector('[data-latest]')?.textContent;

    it('draws one sparkline, also in Strict Mode', () => {
        render(createElement(Sparkline, props([1, 2])));

        expect(charts()).toHaveLength(1);
        expect(latest()).toBe('2 million yen');
    });

    it('takes every setting of createSparkline', () => {
        render(
            createElement(
                Sparkline,
                props([1, 2, 3], {
                    breakBefore: [new Date('2024-02-01')],
                    observationInterval: 'month',
                    color: '#008080',
                    showUnit: false,
                    width: 120,
                    height: 30,
                }),
            ),
        );

        const svg = host.querySelector('svg');
        expect(svg?.getAttribute('width')).toBe('120');
        expect(svg?.getAttribute('height')).toBe('30');
        expect(svg?.querySelector('circle')?.getAttribute('color')).toBe('#008080');
        expect(svg?.querySelector('[data-line]')?.getAttribute('d')?.split('M')).toHaveLength(2);
        expect(latest()).toBe('3');
    });

    it('redraws the same sparkline when the props change, and removes a setting that is left out', () => {
        render(createElement(Sparkline, props([1, 2], { width: 120 })));
        const drawn = charts()[0];

        render(createElement(Sparkline, props([1, null])));

        expect(charts()[0]).toBe(drawn);
        expect(latest()).toBe('missing');
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('96');
    });

    it('removes the sparkline with the component', () => {
        render(createElement(Sparkline, props([1, 2])));

        render(null);

        expect(host.innerHTML).toBe('');
    });

    it('throws for an invalid value, so an error boundary can show it', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});

        render(createElement(Boundary, null, createElement(Sparkline, props([Number.NaN]))));

        expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/^data\[0\]\.value must be a finite number or null/);
    });
});
