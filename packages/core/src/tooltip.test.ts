// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBarChart, createComboChart, createLineChart, type LineChartOptions, type LinePoint } from './index.js';

const monthly = (values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value }));

const sales = (values: readonly (number | null)[] = [100, 120, 140], name = 'Sales'): LineChartOptions => ({
    series: [{ id: 'sales', name, data: monthly(values) }],
    valueAxis: { unit: 'million yen' },
    width: 600,
});

describe('tooltip', () => {
    let container: HTMLElement;

    const svg = () => container.querySelector(':scope > svg') as SVGSVGElement;
    const tooltips = () => document.querySelectorAll('[data-kurabe-tooltip]');
    const tooltip = () => container.querySelector<HTMLElement>('[data-kurabe-tooltip]');
    const place = () => tooltip()?.querySelector('[data-place]')?.textContent;
    const valueOf = (id: string) => tooltip()?.querySelector(`[data-value-of="${id}"]`)?.textContent;
    const selection = () => svg().querySelectorAll('[data-selected-of], [data-selected-band]');

    const focus = () => {
        svg().focus();
        svg().dispatchEvent(new FocusEvent('focus'));
    };
    const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = svg()) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
        target.dispatchEvent(event);
        return event;
    };
    const point = (type: string, x = 0, { pointerType = 'mouse', y = 150 } = {}) => {
        svg().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType, bubbles: type !== 'pointerleave' }));
    };

    beforeEach(() => {
        // happy-dom は文字幅を測れず、`:focus-visible` も判定しない。
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        // eslint-disable-next-line @typescript-eslint/unbound-method
        const matches = Element.prototype.matches;
        vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
            return selector === ':focus-visible' ? document.activeElement === this : matches.call(this, selector);
        });
        container = document.createElement('div');
        document.body.append(container);
    });

    afterEach(() => {
        // Closes what a test left open, together with the listeners on the window.
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        container.remove();
        vi.restoreAllMocks();
    });

    describe('with the keyboard', () => {
        it('shows the latest place on focus, with the name, the value and a smaller unit', () => {
            createLineChart(container, sales());
            expect(svg().getAttribute('tabindex')).toBe('0');
            expect(tooltips()).toHaveLength(0);

            focus();

            expect(place()).toBe('2024-03');
            expect(tooltip()?.querySelector('[data-name-of="sales"]')?.textContent).toBe('Sales');
            expect(valueOf('sales')).toBe('140 million yen');
            const unit = [...(tooltip()?.querySelectorAll('span') ?? [])].find(({ textContent }) => textContent === 'million yen');
            expect(parseFloat(unit?.style.fontSize ?? '')).toBeLessThan(parseFloat(tooltip()?.style.fontSize ?? ''));
            expect(selection()).toHaveLength(1);
        });

        it('keeps the size of the samples, whatever the page styles drawings with', () => {
            createLineChart(container, sales());
            focus();
            const sample = tooltip()?.querySelector('svg');

            expect([sample?.style.width, sample?.style.height]).toEqual(['54px', '12px']);
        });

        it('moves with the arrows, Home, End and the page keys, and stops at both ends', () => {
            createLineChart(container, sales(Array.from({ length: 40 }, (_, index) => index)));
            focus();

            expect(press('ArrowLeft').defaultPrevented).toBe(true);
            expect(valueOf('sales')).toBe('38 million yen');
            press('Home');
            expect(valueOf('sales')).toBe('0 million yen');
            press('ArrowLeft');
            expect(valueOf('sales')).toBe('0 million yen');
            press('PageDown');
            expect(valueOf('sales')).toBe('4 million yen');
            press('ArrowRight');
            press('PageUp');
            expect(valueOf('sales')).toBe('1 million yen');
            press('End');
            press('ArrowRight');
            expect(valueOf('sales')).toBe('39 million yen');
            expect(tooltips()).toHaveLength(1);
        });

        it('leaves keys with a modifier and other keys to the browser', () => {
            createLineChart(container, sales());
            focus();

            for (const event of [press('ArrowLeft', { altKey: true }), press('ArrowLeft', { shiftKey: true }), press('ArrowUp'), press('a')]) {
                expect(event.defaultPrevented).toBe(false);
            }
            expect(place()).toBe('2024-03');
        });

        it('closes with Escape without passing it on, and opens again at the same place', () => {
            createLineChart(container, sales());
            const outside = vi.fn();
            container.addEventListener('keydown', outside);
            focus();
            press('ArrowLeft');
            outside.mockClear();

            expect(press('Escape').defaultPrevented).toBe(true);
            expect(tooltips()).toHaveLength(0);
            expect(selection()).toHaveLength(0);
            expect(outside).not.toHaveBeenCalled();
            // Without a tooltip, Escape belongs to the page, such as to a dialog around the chart.
            expect(press('Escape').defaultPrevented).toBe(false);

            press('ArrowLeft');
            expect(place()).toBe('2024-02');
        });

        it('leaves the keys that scroll the page to the browser while it is closed', () => {
            createLineChart(container, sales());
            focus();
            press('Escape');

            for (const key of ['PageUp', 'PageDown', 'Home', 'End']) expect(press(key).defaultPrevented, key).toBe(false);
            expect(tooltips()).toHaveLength(0);
        });

        it('closes when the focus leaves', () => {
            createLineChart(container, sales());
            focus();
            svg().dispatchEvent(new FocusEvent('blur'));
            expect(tooltips()).toHaveLength(0);
        });
    });

    describe('with a pointer', () => {
        it('shows the nearest place, and closes when the mouse leaves', () => {
            createLineChart(container, sales());

            point('pointermove', 0);
            expect(place()).toBe('2024-01');
            point('pointermove', 320);
            expect(place()).toBe('2024-02');
            point('pointermove', 599);
            expect(place()).toBe('2024-03');
            expect(tooltips()).toHaveLength(1);

            point('pointerleave', 700);
            expect(tooltips()).toHaveLength(0);
            expect(selection()).toHaveLength(0);
        });

        it('stays closed above the plot, where the names stand', () => {
            createLineChart(container, sales());
            point('pointermove', 300, { y: 10 });
            expect(tooltips()).toHaveLength(0);
        });

        it('keeps the tooltip after a touch ends, until a tap elsewhere', () => {
            createLineChart(container, sales());

            point('pointerdown', 0, { pointerType: 'touch' });
            point('pointerleave', 0, { pointerType: 'touch' });
            expect(place()).toBe('2024-01');

            document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            expect(tooltips()).toHaveLength(0);
        });

        it('closes when the browser takes the touch to scroll the page', () => {
            createLineChart(container, sales());
            point('pointerdown', 0, { pointerType: 'touch' });
            point('pointercancel', 0, { pointerType: 'touch' });
            expect(tooltips()).toHaveLength(0);
        });

        it('leaves vertical scrolling and zooming to the browser', () => {
            createLineChart(container, sales());
            expect(svg().style.touchAction).toBe('pan-y pinch-zoom');
        });

        it('gives sideways swipes back to the page when the room of a fixed width shrinks below it', () => {
            let room = 800;
            let report = (): void => {};
            vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room);
            vi.stubGlobal(
                'ResizeObserver',
                class {
                    constructor(callback: () => void) {
                        report = callback;
                    }
                    observe() {}
                    disconnect() {}
                },
            );
            const frames: FrameRequestCallback[] = [];
            vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
            const resizeTo = (width: number) => {
                room = width;
                report();
                for (const callback of frames.splice(0)) callback(0);
            };
            createLineChart(container, sales());
            expect(svg().style.touchAction).toBe('pan-y pinch-zoom');

            resizeTo(360);
            expect(svg().style.touchAction).toBe('');

            resizeTo(800);
            expect(svg().style.touchAction).toBe('pan-y pinch-zoom');
            vi.unstubAllGlobals();
        });

        it('closes with Escape while the focus is elsewhere', () => {
            createLineChart(container, sales());
            point('pointermove', 0);
            expect(press('Escape', {}, document.body).defaultPrevented).toBe(false);
            expect(tooltips()).toHaveLength(0);
        });
    });

    describe('values', () => {
        it.each([
            [0.1 + 0.2, '0.30000000000000004'],
            [1234567.891, '1,234,567.891'],
            [-9876543210, '−9,876,543,210'],
            [123456789012345, '123,456,789,012,345'],
            [1e21, '1e+21'],
            [1.5e-7, '1.5e-7'],
            [0, '0'],
            [-0, '0'],
        ])('writes %s as %s, without rounding', (value, expected) => {
            createLineChart(container, sales([1, value]));
            focus();
            expect(valueOf('sales')).toBe(`${expected} million yen`);
        });

        it('says that a value is missing, and that a series was not observed', () => {
            createLineChart(container, {
                series: [
                    { id: 'a', name: 'A', data: monthly([1, null]) },
                    { id: 'b', name: 'B', data: monthly([5]) },
                ],
                valueAxis: { unit: 'items' },
            });
            focus();

            expect(valueOf('a')).toBe('missing');
            expect(valueOf('b')).toBe('not observed');
            expect(selection()).toHaveLength(0);
            // A chart without bars marks the time with a line.
            expect(svg().querySelector('path[stroke-opacity="0.4"]')).not.toBeNull();
        });

        it('gives every series of a combined chart the unit of its own axis', () => {
            createComboChart(container, {
                series: [
                    { type: 'bar', axis: 'left', id: 'revenue', name: 'Revenue', data: monthly([1200]) },
                    { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: monthly([4.5]) },
                ],
                valueAxis: { unit: 'million yen' },
                rightValueAxis: { unit: '%' },
            });
            focus();

            expect(valueOf('revenue')).toBe('1,200 million yen');
            expect(valueOf('margin')).toBe('4.5 %');
            // The band of the period shows the bars, and a ring the point of the line.
            expect([...selection()].map((mark) => mark.tagName)).toEqual(['rect', 'circle']);
        });

        it('shows the period of a bar chart without a row as missing', () => {
            createBarChart(container, {
                series: [{ id: 'a', name: 'A', data: [...monthly([1]), { time: new Date('2024-03-01'), value: 3 }] }],
                valueAxis: { unit: 'items' },
                observationInterval: 'month',
            });
            focus();
            press('ArrowLeft');

            expect(place()).toBe('2024-02');
            expect(valueOf('a')).toBe('missing');
        });

        it('shows names and units as text', () => {
            const markup = '<img src=x onerror=alert(1)>';
            createLineChart(container, { ...sales([1], markup), valueAxis: { unit: '<b>yen</b>' } });
            focus();

            expect(tooltip()?.querySelector('[data-name-of="sales"]')?.textContent).toBe(markup);
            expect(valueOf('sales')).toBe('1 <b>yen</b>');
            expect(tooltip()?.querySelector('img')).toBeNull();
        });
    });

    describe('setting', () => {
        it('turns the tooltip off and on again, and off adds nothing to the chart', () => {
            const chart = createLineChart(container, { ...sales(), tooltip: false });
            expect(svg().hasAttribute('tabindex')).toBe(false);
            expect(svg().style.touchAction).toBe('');
            point('pointermove', 0);
            focus();
            expect(tooltips()).toHaveLength(0);

            chart.update(sales());
            point('pointermove', 0);
            expect(tooltips()).toHaveLength(1);

            chart.update({ ...sales(), tooltip: false });
            expect(tooltips()).toHaveLength(0);
            expect(svg().hasAttribute('tabindex')).toBe(false);
        });

        it('has nothing to select in an empty chart', () => {
            createLineChart(container, sales([null, null]));
            expect(svg().hasAttribute('tabindex')).toBe(false);
            point('pointermove', 0);
            expect(tooltips()).toHaveLength(0);
        });

        it('rejects a value that is not a boolean', () => {
            expect(() => createLineChart(container, { ...sales(), tooltip: 'no' as unknown as boolean })).toThrow(
                'tooltip must be a boolean, but received a string.',
            );
            expect(container.childNodes).toHaveLength(0);
        });
    });

    describe('when the chart changes', () => {
        it('shows the new value at the selected time', () => {
            const chart = createLineChart(container, sales());
            focus();
            press('ArrowLeft');

            chart.update(sales([7, 8, 9]));

            expect(place()).toBe('2024-02');
            expect(valueOf('sales')).toBe('8 million yen');
            expect(tooltips()).toHaveLength(1);
        });

        it('closes when the selected time is no longer there', () => {
            const chart = createLineChart(container, sales());
            focus();

            chart.update(sales([1, 2]));

            expect(tooltips()).toHaveLength(0);
            expect(selection()).toHaveLength(0);
            press('ArrowLeft');
            expect(place()).toBe('2024-02');
        });

        it('keeps the current tooltip when an update is invalid', () => {
            const chart = createLineChart(container, sales());
            focus();

            expect(() => {
                chart.update(sales([Number.NaN]));
            }).toThrow();
            expect(valueOf('sales')).toBe('140 million yen');
        });

        it('cancels a move that waits for the next frame', () => {
            const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7);
            const cancel = vi.spyOn(window, 'cancelAnimationFrame');
            const chart = createLineChart(container, sales());
            focus();

            window.dispatchEvent(new Event('scroll'));
            window.dispatchEvent(new Event('scroll'));
            expect(request).toHaveBeenCalledTimes(1);

            chart.destroy();
            expect(cancel).toHaveBeenCalledWith(7);
        });

        it('stops listening to the shadow tree of the chart, where scrolling inside it is reported', () => {
            const host = document.createElement('div');
            container.append(host);
            const root = host.attachShadow({ mode: 'open' });
            const inside = document.createElement('div');
            root.append(inside);
            const added = vi.spyOn(root, 'addEventListener');
            const removed = vi.spyOn(root, 'removeEventListener');
            const chart = createLineChart(inside, sales());
            inside.querySelector('svg')?.dispatchEvent(new PointerEvent('pointermove', { clientY: 150, pointerType: 'mouse' }));
            const listened = added.mock.calls.filter(([type]) => type === 'scroll');
            expect(listened).toHaveLength(1);

            chart.destroy();

            expect(removed.mock.calls.filter(([type]) => type === 'scroll')).toEqual(listened);
        });

        it('removes everything that it added, when the chart is destroyed', () => {
            const listeners = new Set<string>();
            const targets: EventTarget[] = [window, document];
            const track = (target: EventTarget, name: string) => {
                const add = target.addEventListener.bind(target);
                const remove = target.removeEventListener.bind(target);
                vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
                    listeners.add(`${name} ${type}`);
                    add(type, listener, options);
                });
                vi.spyOn(target, 'removeEventListener').mockImplementation((type, listener, options) => {
                    listeners.delete(`${name} ${type}`);
                    remove(type, listener, options);
                });
            };
            track(window, 'window');
            track(document, 'document');
            const create = document.createElementNS.bind(document);
            vi.spyOn(document, 'createElementNS').mockImplementation(((namespace: string, name: string) => {
                const element = create(namespace, name);
                if (name === 'svg' && targets.length === 2) {
                    targets.push(element);
                    track(element, 'chart');
                }
                return element;
            }) as typeof document.createElementNS);

            const chart = createLineChart(container, sales());
            point('pointermove', 0);
            expect(listeners.size).toBeGreaterThan(0);

            chart.destroy();

            expect(tooltips()).toHaveLength(0);
            expect(container.childNodes).toHaveLength(0);
            expect([...listeners]).toEqual([]);
        });
    });
});
