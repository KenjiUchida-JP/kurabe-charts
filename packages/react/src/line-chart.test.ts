// @vitest-environment happy-dom
import { createLineChart, type LineChartOptions } from '@kurabe-charts/core';
import { Activity, Component, createElement, StrictMode, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LineChart, type LineChartProps } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const props = (values: readonly (number | null)[], overrides: Partial<LineChartProps> = {}): LineChartProps => ({
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value })),
        },
    ],
    valueAxis: { unit: 'million yen' },
    ...overrides,
});

const seriesOf = (id: string, values: readonly (number | null)[] = [1, 2, 3]) => ({
    id,
    name: id,
    data: values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value })),
});

class FakeResizeObserver {
    static instances: FakeResizeObserver[] = [];
    disconnected = false;
    constructor(readonly callback: () => void) {
        FakeResizeObserver.instances.push(this);
    }
    observe() {}
    disconnect() {
        this.disconnected = true;
    }
    notify() {
        if (!this.disconnected) this.callback();
    }
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(error: Error) {
        return { error };
    }
    render() {
        return this.state.error ? createElement('p', { role: 'alert' }, this.state.error.message) : this.props.children;
    }
}

describe('LineChart', () => {
    let host: HTMLElement;
    let root: Root;
    let frames: Map<number, () => void>;
    let nextFrame: number;
    let available: number;
    const original = {} as Record<string, unknown>;
    const view = () => document.defaultView as unknown as Record<string, unknown>;

    const render = (element: ReactNode) => {
        act(() => {
            root.render(element);
        });
    };
    const svgs = () => host.querySelectorAll('svg');
    const path = () => host.querySelector('[data-series-id="sales"]')?.getAttribute('d');
    const texts = () => [...host.querySelectorAll('text')].map(({ textContent }) => textContent);
    const runFrames = () => {
        const pending = [...frames.values()];
        frames.clear();
        act(() => {
            for (const callback of pending) callback();
        });
    };
    const resizeTo = (width: number) => {
        available = width;
        for (const observer of FakeResizeObserver.instances) observer.notify();
        runFrames();
    };
    const liveObservers = () => FakeResizeObserver.instances.filter(({ disconnected }) => !disconnected);

    beforeEach(() => {
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        FakeResizeObserver.instances = [];
        frames = new Map();
        nextFrame = 1;
        available = 600;
        for (const key of ['ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame']) original[key] = view()[key];
        view().ResizeObserver = FakeResizeObserver;
        view().requestAnimationFrame = (callback: () => void) => {
            frames.set(nextFrame, callback);
            return nextFrame++;
        };
        view().cancelAnimationFrame = (id: number) => frames.delete(id);
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return Math.max(available, Number(this.querySelector('svg')?.getAttribute('width') ?? 0));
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
        Object.assign(view(), original);
        vi.restoreAllMocks();
    });

    it('draws the same line chart as core', () => {
        render(createElement(LineChart, props([100, 120, 140])));

        expect(path()).toMatch(/^M[\d.,]+L[\d.,]+L[\d.,]+$/);
        expect(texts()).toEqual(expect.arrayContaining(['Sales', '(million yen)', '2024-01', '2024-03', '100', '140']));
        expect(svgs()).toHaveLength(1);
    });

    it.each([
        ['values', props([100, 120, 140])],
        ['a cut and a lone value, monthly', props([1, null, 3, null, null, 6, 7], { observationInterval: 'month' })],
        ['a fixed size', props([-3, 2, 5, 4], { width: 420, height: 240 })],
        ['slanted time labels', props([1, 2, 3], { timeAxis: { labelOrientation: 'slanted' } })],
        ['marks on every point', props([1, 2, null, 4], { showPoints: true })],
        ['only missing values', props([null, null])],
        [
            'a break in one of two series',
            props([], { series: [{ ...seriesOf('sales', [1, 2, 3, 4]), breakBefore: [new Date(Date.UTC(2024, 2, 1))] }, seriesOf('costs', [4, 3, 2, 1])] }),
        ],
        [
            'several series, one with a color and one without a value',
            props([], {
                series: [
                    ...props([1, null, 3, 4]).series,
                    { ...seriesOf('costs', [2, 5, null, 1]), color: 'teal' },
                    seriesOf('profit', [null]),
                ],
            }),
        ],
    ])('draws exactly what core draws for %s', (_, chart) => {
        const reference = document.createElement('div');
        host.after(reference);
        createLineChart(reference, chart as LineChartOptions);

        render(createElement(LineChart, chart));

        expect(host.innerHTML).toBe(`<div>${reference.innerHTML}</div>`);
        reference.remove();
    });

    it('keeps the colors of the remaining series when the props change and when the chart is hidden and shown again', () => {
        const [a, b, c] = [seriesOf('a'), seriesOf('b'), seriesOf('c')] as const;
        const colorsOf = (ids: string) =>
            Array.from(ids, (id) => host.querySelector(`[data-series-id="${id}"]`)?.getAttribute('color') ?? null);
        const show = (series: LineChartProps['series'], mode: 'visible' | 'hidden' = 'visible') => {
            render(createElement(StrictMode, null, createElement(Activity, { mode, children: createElement(LineChart, props([], { series })) })));
        };
        show([a, b, c]);
        const [, colorB, colorC] = colorsOf('abc');
        expect(new Set(colorsOf('abc')).size).toBe(3);

        show([c, b]);
        expect(colorsOf('bc')).toEqual([colorB, colorC]);
        show([c, b], 'hidden');
        expect(svgs()).toHaveLength(0);
        show([c, b]);
        expect(colorsOf('bc')).toEqual([colorB, colorC]);
    });

    it('redraws when only the breaks change', () => {
        const withBreaks = (breakBefore: readonly Date[]) => props([], { series: [{ ...seriesOf('sales', [1, 2, 3, 4]), breakBefore }] });
        const strokes = () => path()?.split('M').length;
        render(createElement(LineChart, withBreaks([])));
        expect(strokes()).toBe(2);

        render(createElement(LineChart, withBreaks([new Date(Date.UTC(2024, 2, 1))])));
        expect(strokes()).toBe(3);
    });

    it('passes the interval, width and height to core', () => {
        render(
            createElement(
                LineChart,
                props([1, null, 3], { observationInterval: 'month', width: 500, height: 200 }),
            ),
        );

        const svg = host.querySelector('svg');
        expect(svg?.getAttribute('width')).toBe('500');
        expect(svg?.getAttribute('height')).toBe('200');
        expect(host.querySelectorAll('circle[data-isolated-of="sales"]')).toHaveLength(2);
    });

    it('updates the drawing in place when props change', () => {
        render(createElement(LineChart, props([100, 120, 140])));
        const svg = host.querySelector('svg');
        const before = path();

        render(createElement(LineChart, props([5, 9, 6, 7])));

        expect(host.querySelector('svg')).toBe(svg);
        expect(path()).not.toBe(before);
        expect(texts()).toContain('2024-04');
        expect(texts()).not.toContain('140');
        expect(svgs()).toHaveLength(1);
    });

    it('turns the time labels when the time axis changes', () => {
        const same = props([1, 2, 3]);
        const turned = () => host.querySelectorAll('text[transform]').length;
        render(createElement(LineChart, same));
        expect(turned()).toBe(0);

        render(createElement(LineChart, { ...same, timeAxis: { labelOrientation: 'slanted' } }));
        expect(turned()).toBe(3);

        render(createElement(LineChart, same));
        expect(turned()).toBe(0);
    });

    it('settles on the last props after a series of changes', () => {
        render(createElement(LineChart, props([1, 2, 3])));

        for (const values of [[4, 5], [null, 2, 9], [7, 8, 9, 10], [3, 1]]) render(createElement(LineChart, props(values)));
        act(() => {
            root.render(createElement(LineChart, props([50, 60], { observationInterval: 'month' })));
            root.render(createElement(LineChart, props([70, 80, 90], { width: 420 })));
        });

        expect(svgs()).toHaveLength(1);
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('420');
        expect(texts()).toContain('90');
        expect(texts()).not.toContain('60');
    });

    it('does not redraw when it renders again with the same props', () => {
        const same = props([1, 2, 3]);
        render(createElement(LineChart, same));
        const drawn = vi.spyOn(host.querySelector('svg') as SVGElement, 'replaceChildren');

        render(createElement(LineChart, { ...same }));

        expect(drawn).not.toHaveBeenCalled();
    });

    it('draws once, with one observer, under Strict Mode', () => {
        render(createElement(StrictMode, null, createElement(LineChart, props([1, 2, 3]))));

        expect(svgs()).toHaveLength(1);
        expect(host.querySelectorAll('[data-series-id="sales"]')).toHaveLength(1);
        expect(liveObservers()).toHaveLength(1);
        expect(FakeResizeObserver.instances).toHaveLength(2);
    });

    it('keeps one drawing, one observer and no frame under Strict Mode through changes, resizes and removal', () => {
        render(createElement(StrictMode, null, createElement(LineChart, props([1, 2, 3]))));
        render(createElement(StrictMode, null, createElement(LineChart, props([4, 5, 6, 7]))));
        resizeTo(900);
        render(createElement(StrictMode, null, createElement(LineChart, props([4, 5, 6, 7], { width: 300 }))));
        resizeTo(1200);
        render(createElement(StrictMode, null, createElement(LineChart, props([8, 9]))));
        resizeTo(1000);

        expect(svgs()).toHaveLength(1);
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('1000');
        expect(liveObservers()).toHaveLength(1);

        render(null);

        expect(host.innerHTML).toBe('');
        expect(liveObservers()).toHaveLength(0);
        expect(frames.size).toBe(0);
    });

    it('follows the width of the parent, from a narrow width to a wide one', () => {
        render(createElement(LineChart, props([1, 2, 3])));
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('600');

        resizeTo(160);
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('160');
        expect(path()).toMatch(/^M/);

        resizeTo(1400);
        expect(host.querySelector('svg')?.getAttribute('width')).toBe('1400');
    });

    it('marks the points when the setting is on and the width leaves room between them', () => {
        const values = Array.from({ length: 24 }, (_, month) => month);
        const marks = () => host.querySelectorAll('[data-point-of="sales"]').length;
        render(createElement(LineChart, props(values)));
        expect(marks()).toBe(0);

        render(createElement(LineChart, props(values, { showPoints: true })));
        expect(marks()).toBe(24);

        resizeTo(320);
        expect(marks()).toBe(0);
        resizeTo(600);
        expect(marks()).toBe(24);

        render(createElement(LineChart, props(values)));
        expect(marks()).toBe(0);
    });

    it('keeps a width that is given and ignores resizes', () => {
        render(createElement(LineChart, props([1, 2, 3], { width: 480 })));

        resizeTo(1000);

        expect(host.querySelector('svg')?.getAttribute('width')).toBe('480');
        expect(frames.size).toBe(0);
    });

    it('removes the drawing, the observer and the scheduled frame when it is removed', () => {
        render(createElement('section', null, createElement(LineChart, props([1, 2, 3]))));
        available = 900;
        FakeResizeObserver.instances[0]?.notify();
        expect(frames.size).toBe(1);

        render(createElement('section', null));

        expect(host.innerHTML).toBe('<section></section>');
        expect(liveObservers()).toHaveLength(0);
        expect(frames.size).toBe(0);
    });

    it('draws a new chart when it is shown again after being removed', () => {
        render(createElement(LineChart, props([1, 2, 3])));
        render(null);
        render(createElement(LineChart, props([4, 5, 6])));

        expect(svgs()).toHaveLength(1);
        expect(texts()).toContain('6.0');
        expect(liveObservers()).toHaveLength(1);
    });

    describe('invalid props', () => {
        beforeEach(() => {
            act(() => {
                root.unmount();
            });
            root = createRoot(host, { onCaughtError: () => undefined });
        });

        const invalid = () => props([1, Number.NaN]);

        it('reaches an error boundary with a message that says what to fix', () => {
            render(createElement(Boundary, null, createElement(LineChart, invalid())));

            const message = host.querySelector('[role="alert"]')?.textContent;
            expect(message).toContain('series[0].data[1].value');
            expect(message).toContain('Pass null for a missing value');
            expect(svgs()).toHaveLength(0);
            expect(liveObservers()).toHaveLength(0);
        });

        it('recovers when the boundary is reset with valid props', () => {
            const boundary = (key: string, chart: LineChartProps) =>
                createElement(Boundary, { key, children: createElement(LineChart, chart) });
            render(boundary('a', invalid()));
            expect(host.querySelector('[role="alert"]')).not.toBeNull();

            render(boundary('b', props([1, 2, 3])));

            expect(host.querySelector('[role="alert"]')).toBeNull();
            expect(svgs()).toHaveLength(1);
            expect(path()).toMatch(/^M/);
            expect(liveObservers()).toHaveLength(1);
        });

        it('reaches the boundary when a later update is invalid, and cleans up the chart', () => {
            render(createElement(Boundary, null, createElement(LineChart, props([1, 2, 3]))));
            expect(svgs()).toHaveLength(1);

            render(createElement(Boundary, null, createElement(LineChart, invalid())));

            expect(host.querySelector('[role="alert"]')).not.toBeNull();
            expect(svgs()).toHaveLength(0);
            expect(liveObservers()).toHaveLength(0);
        });

        it('throws out of the render and removes the tree when there is no boundary', () => {
            expect(() => { render(createElement(LineChart, invalid())); }).toThrow('series[0].data[1].value');

            expect(host.innerHTML).toBe('');
            expect(liveObservers()).toHaveLength(0);
        });

        it('rejects a bad width in the same way', () => {
            render(createElement(Boundary, null, createElement(LineChart, props([1, 2], { width: -5 }))));
            expect(host.querySelector('[role="alert"]')?.textContent).toContain('width must be a positive finite number');
        });
    });

    it('accepts the options type of core', () => {
        const options: LineChartOptions = props([1, 2]) as LineChartOptions;
        render(createElement(LineChart, options));

        expect(svgs()).toHaveLength(1);
    });
});
