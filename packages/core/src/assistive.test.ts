// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createBarChart,
    createComboChart,
    createLineChart,
    type ComboChartOptions,
    type LineChartOptions,
    type LinePoint,
} from './index.js';

const monthly = (values: readonly (number | null)[], year = 2024): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(year, month, 1)), value }));

const sales = (values: readonly (number | null)[] = [100, 120, 140]): LineChartOptions => ({
    series: [{ id: 'sales', name: 'Sales', data: monthly(values) }],
    valueAxis: { unit: 'million yen' },
    width: 600,
});

const combined = (sales: readonly (number | null)[], margins: readonly (number | null)[]): ComboChartOptions => ({
    series: [
        { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: monthly(sales) },
        { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: monthly(margins) },
    ],
    valueAxis: { unit: 'million yen', fractionDigits: 2 },
    rightValueAxis: { unit: '%', fractionDigits: 1 },
    observationInterval: 'month',
    width: 600,
});

describe('what assistive technology reads', () => {
    let container: HTMLElement;

    const svg = () => container.querySelector(':scope > svg') as SVGSVGElement;
    const summary = () => svg().getAttribute('aria-label');
    const selected = () => svg().getAttribute('aria-valuetext');
    const tooltip = () => container.querySelector('[data-kurabe-tooltip]');
    const focus = () => {
        svg().focus();
        svg().dispatchEvent(new FocusEvent('focus'));
    };
    const press = (key: string) => svg().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const mouse = (type: string, clientX: number, clientY: number, movementX = 1) =>
        svg().dispatchEvent(new PointerEvent(type, { clientX, clientY, movementX, pointerType: 'mouse' }));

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
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        container.remove();
        vi.restoreAllMocks();
    });

    describe('the summary', () => {
        it('names the kind of the chart, its series, the unit and the period', () => {
            createLineChart(container, {
                ...sales(),
                series: [
                    { id: 'a', name: 'East', data: monthly([1, 2]) },
                    { id: 'b', name: 'West', data: monthly([3, 4, null]) },
                    { id: 'c', name: 'North', data: [] },
                ],
            });
            expect(summary()).toBe('Line chart of East, West, North (no data) (million yen), 2024-01 to 2024-03');
        });

        it('names the axis and the unit of every series of a combined chart', () => {
            createComboChart(container, combined([1, 2], [3, 4]));
            expect(summary()).toBe('Combined chart of Sales (left axis, million yen), Margin (right axis, %), 2024-01 to 2024-02');
        });

        it('writes the period with bars as the years or months that have a place', () => {
            createBarChart(container, {
                series: [{ id: 'a', name: 'Orders', data: [2021, 2024].map((year) => ({ time: new Date(`${String(year)}-03-31`), value: 1 })) }],
                valueAxis: { unit: 'items' },
                observationInterval: 'year',
            });
            expect(summary()).toBe('Bar chart of Orders (items), 2021 to 2024');
        });

        it.each([
            ['months that start and end in January', ['2024-01-01', '2024-02-01', '2025-01-01'], '2024-01 to 2025-01'],
            ['years', ['2022-01-01', '2024-01-01'], '2022 to 2024'],
            ['days', ['2024-01-01', '2024-01-31', '2024-03-01'], '2024-01-01 to 2024-03-01'],
            ['minutes', ['2024-01-01T00:00Z', '2024-01-01T09:30Z'], '2024-01-01 00:00 to 2024-01-01 09:30'],
            ['seconds', ['2024-01-01T00:00:00Z', '2024-01-01T00:00:05Z'], '2024-01-01T00:00:00.000Z to 2024-01-01T00:00:05.000Z'],
            ['a single time', ['2024-01-01'], '2024-01-01'],
        ])('writes the ends of %s as the tooltip writes them', (_, times, period) => {
            createLineChart(container, {
                ...sales(),
                series: [{ id: 'a', name: 'A', data: times.map((time, value) => ({ time: new Date(time), value })) }],
            });
            expect(summary()).toBe(`Line chart of A (million yen), ${period}`);

            focus();
            press('Home');
            const first = tooltip()?.querySelector('[data-place]')?.textContent ?? '';
            press('End');
            const last = tooltip()?.querySelector('[data-place]')?.textContent ?? '';
            expect(period).toBe(first === last ? first : `${first} to ${last}`);
        });

        it('follows the time range, and says when nothing in it has a value', () => {
            const rows = [...monthly([1, 2, 3], 2023), ...monthly([4, 5, 6], 2024), ...monthly([null, null], 2025)];
            const options: LineChartOptions = { ...sales(), series: [{ id: 'sales', name: 'Sales', data: rows }] };
            const chart = createLineChart(container, options);
            expect(summary()).toBe('Line chart of Sales (million yen), 2023-01 to 2025-02');

            chart.update({ ...options, timeRange: { end: new Date('2024-12-01'), years: 1 } });
            expect(summary()).toBe('Line chart of Sales (million yen), 2024-01 to 2024-03');

            chart.update({ ...options, timeRange: { end: new Date('2025-12-01'), years: 1 } });
            expect(summary()).toBe('Line chart of Sales (million yen), no data');
            expect(svg().getAttribute('role')).toBe('img');
        });

        it('stays readable without the tooltip, on a chart that nothing can be selected in', () => {
            const chart = createLineChart(container, sales());
            focus();
            chart.update({ ...sales(), tooltip: false });

            expect(summary()).toBe('Line chart of Sales (million yen), 2024-01 to 2024-03');
            expect(svg().getAttribute('role')).toBe('img');
            for (const name of ['tabindex', 'aria-valuenow', 'aria-valuetext']) expect(svg().hasAttribute(name), name).toBe(false);
        });
    });

    describe('the selected time', () => {
        it('is the value of a slider, which the keys move', () => {
            createLineChart(container, sales([100, 120, 1400]));
            expect(svg().getAttribute('role')).toBe('slider');
            expect(selected()).toBe('No time selected');

            focus();
            expect(selected()).toBe('2024-03; Sales: 1,400 million yen');
            expect(svg().getAttribute('aria-valuenow')).toBe('100');

            press('ArrowLeft');
            expect(selected()).toBe('2024-02; Sales: 120 million yen');
            expect(svg().getAttribute('aria-valuenow')).toBe('50');
        });

        it('has a position also when it is the only one', () => {
            createLineChart(container, sales([1]));
            focus();
            expect(svg().getAttribute('aria-valuenow')).toBe('0');
        });

        it('has the name, the value and the unit of every series as in the tooltip', () => {
            createComboChart(container, combined([-12.345, 1, 0], [4.25, null, 0]));
            focus();
            const shown = () =>
                [...(tooltip()?.querySelectorAll('[data-name-of]') ?? [])].map(
                    (name) => `${name.textContent}: ${name.nextElementSibling?.textContent ?? ''}`,
                );

            expect(selected()).toBe('2024-03; Sales: 0.00 million yen; Margin: 0.0 %');
            press('ArrowLeft');
            expect(selected()).toBe('2024-02; Sales: 1.00 million yen; Margin: missing');
            press('ArrowLeft');
            expect(selected()).toBe('2024-01; Sales: −12.35 million yen; Margin: 4.3 %');
            expect(selected()).toBe(['2024-01', ...shown()].join('; '));
        });

        it('tells a series that was not observed from one whose value is missing', () => {
            createLineChart(container, {
                ...sales(),
                series: [
                    { id: 'a', name: 'A', data: monthly([1, null]) },
                    { id: 'b', name: 'B', data: monthly([5]) },
                ],
            });
            focus();
            expect(selected()).toBe('2024-02; A: missing; B: not observed');
        });

        it.each([
            ['Escape', () => press('Escape')],
            ['leaving the chart', () => svg().dispatchEvent(new FocusEvent('blur'))],
        ])('is gone after %s, like the tooltip', (_, leave) => {
            createLineChart(container, sales());
            focus();
            leave();
            expect(tooltip()).toBeNull();
            expect(selected()).toBe('No time selected');
        });

        it('has the new value after an update, and is gone when the update leaves it out', () => {
            const chart = createLineChart(container, sales());
            focus();

            chart.update(sales([7, 8, 9]));
            expect(selected()).toBe('2024-03; Sales: 9 million yen');

            chart.update({ ...sales(), timeRange: { end: new Date('2024-02-01'), months: 2 } });
            expect(selected()).toBe('No time selected');
            press('ArrowLeft');
            expect(selected()).toBe('2024-02; Sales: 120 million yen');
        });

        it('is read also where the keyboard selects a place that the page cuts off', () => {
            container.style.overflow = 'hidden';
            createLineChart(container, sales());
            vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 5000, 600, 320));
            focus();
            expect(tooltip()).toBeNull();
            expect(selected()).toBe('2024-03; Sales: 140 million yen');

            press('ArrowLeft');
            expect(selected()).toBe('2024-02; Sales: 120 million yen');
        });

        describe('with the keyboard, on a chart that the page cuts off', () => {
            const moveChartTo = (top: number) =>
                vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 600, 320));

            beforeEach(() => {
                // happy-dom では画面の大きさが 0 なので、どの場所も見えないことになる。
                vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1024);
                vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(768);
            });

            it('has the new value after an update, and the keys go on from it', () => {
                const chart = createLineChart(container, sales());
                moveChartTo(5000);
                focus();
                press('ArrowLeft');

                chart.update(sales([7, 8, 9]));
                expect(tooltip()).toBeNull();
                expect(selected()).toBe('2024-02; Sales: 8 million yen');
                press('Home');
                expect(selected()).toBe('2024-01; Sales: 7 million yen');

                chart.update({ ...sales(), timeRange: { end: new Date('2024-03-01'), months: 1 } });
                expect(selected()).toBe('No time selected');
            });

            /** Selects the second of three times with the keyboard, and then scrolls it out of view. */
            const scrollAway = () => {
                const frames: FrameRequestCallback[] = [];
                vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
                const chart = createLineChart(container, sales());
                focus();
                press('ArrowLeft');
                expect(tooltip()).not.toBeNull();

                moveChartTo(5000);
                window.dispatchEvent(new Event('scroll'));
                for (const callback of frames.splice(0)) callback(0);
                expect(tooltip()).toBeNull();
                expect(selected()).toBe('2024-02; Sales: 120 million yen');
                return chart;
            };

            it('stays when scrolling hides the tooltip, and the keys that scroll the page then belong to the page', () => {
                const chart = scrollAway();
                chart.update(sales([7, 8, 9]));
                expect(selected()).toBe('2024-02; Sales: 8 million yen');
                press('Home');
                expect(selected()).toBe('2024-02; Sales: 8 million yen');
            });

            it('has the new value after an update, which does not open the tooltip again when the chart is back in view', () => {
                const chart = scrollAway();
                moveChartTo(0);
                for (const value of [8, 9]) {
                    chart.update(sales([7, value, 10]));
                    expect(tooltip()).toBeNull();
                    expect(svg().querySelector('[data-selected-of]')).toBeNull();
                    expect(selected()).toBe(`2024-02; Sales: ${String(value)} million yen`);
                }

                chart.update({ ...sales(), timeRange: { end: new Date('2024-03-01'), months: 1 } });
                expect(selected()).toBe('No time selected');
            });

            it.each([
                ['ArrowLeft', '2024-01; Sales: 100 million yen'],
                ['ArrowRight', '2024-03; Sales: 140 million yen'],
            ])('moves with the first %s after scrolling hid the tooltip', (key, text) => {
                scrollAway();
                moveChartTo(0);
                press(key);
                expect(selected()).toBe(text);
                expect(tooltip()).not.toBeNull();
            });

            it('stays when the mouse leaves the chart, or moves over the part that can be seen', () => {
                scrollAway();
                // Another time than the selected one, and then the names above the plot.
                mouse('pointermove', 0, 5300);
                expect(selected()).toBe('2024-02; Sales: 120 million yen');
                mouse('pointermove', 0, 5001);
                expect(selected()).toBe('2024-02; Sales: 120 million yen');
                mouse('pointerleave', 0, 0);
                expect(selected()).toBe('2024-02; Sales: 120 million yen');
            });

            it('lets all keys move on after the mouse moved over a chart whose selected time was never seen', () => {
                createLineChart(container, sales());
                moveChartTo(5000);
                focus();
                mouse('pointermove', 599, 5300);
                mouse('pointerleave', 0, 0);
                expect(selected()).toBe('2024-03; Sales: 140 million yen');
                press('Home');
                expect(selected()).toBe('2024-01; Sales: 100 million yen');
            });

            it('is gone after Escape, which is left to the page', () => {
                createLineChart(container, sales());
                moveChartTo(5000);
                focus();
                const outside = vi.fn();
                container.addEventListener('keydown', outside);

                press('Escape');
                expect(selected()).toBe('No time selected');
                expect(outside).toHaveBeenCalledTimes(1);
            });
        });

        it('stays when the mouse leaves the time that the keyboard selected, and only the tooltip closes', () => {
            createLineChart(container, sales());
            focus();
            mouse('pointermove', 599, 150);
            mouse('pointerleave', 700, 150);
            expect(tooltip()).toBeNull();
            expect(selected()).toBe('2024-03; Sales: 140 million yen');

            mouse('pointermove', 599, 150);
            expect(tooltip()).not.toBeNull();
            mouse('pointerleave', 700, 150);
            expect(selected()).toBe('2024-03; Sales: 140 million yen');
        });

        it('stays when the page moves under a mouse that rests, which WebKit reports as a move', () => {
            createLineChart(container, sales());
            focus();
            for (const y of [150, 1]) {
                mouse('pointermove', 0, y, 0);
                expect(selected()).toBe('2024-03; Sales: 140 million yen');
                expect(tooltip()).not.toBeNull();
            }

            mouse('pointerdown', 0, 150, 0);
            expect(selected()).toBe('2024-01; Sales: 100 million yen');
        });

        it('gives way to the mouse in a browser that does not report how far it moved', () => {
            createLineChart(container, sales());
            focus();
            const move = new PointerEvent('pointermove', { clientX: 0, clientY: 150, pointerType: 'mouse' });
            for (const name of ['movementX', 'movementY']) Object.defineProperty(move, name, { value: undefined });
            svg().dispatchEvent(move);
            expect(selected()).toBe('2024-01; Sales: 100 million yen');
        });

        it('stays when a finger scrolls the page without selecting a time', () => {
            createLineChart(container, sales());
            focus();
            for (const type of ['pointerdown', 'pointercancel']) {
                svg().dispatchEvent(new PointerEvent(type, { clientX: 0, clientY: 1, pointerType: 'touch' }));
            }
            expect(tooltip()).toBeNull();
            expect(selected()).toBe('2024-03; Sales: 140 million yen');
        });

        it('is gone when the mouse leaves after it selected another time', () => {
            createLineChart(container, sales());
            focus();
            mouse('pointermove', 0, 150);
            expect(selected()).toBe('2024-01; Sales: 100 million yen');
            mouse('pointerleave', 0, 700);
            expect(selected()).toBe('No time selected');
        });

        it('is gone when scrolling hides the tooltip of the pointer', () => {
            const frames: FrameRequestCallback[] = [];
            vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
            createLineChart(container, sales());
            mouse('pointermove', 0, 150);
            expect(selected()).toBe('2024-01; Sales: 100 million yen');

            vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 5000, 600, 320));
            window.dispatchEvent(new Event('scroll'));
            for (const callback of frames.splice(0)) callback(0);
            expect(selected()).toBe('No time selected');
        });
    });
});
