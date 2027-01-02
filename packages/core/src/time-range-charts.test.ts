// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBarChart, createComboChart, createLineChart, type LinePoint, type TimeRange } from './index.js';

const END = new Date('2025-12-01');
const YEARS_3: TimeRange = { end: END, years: 3 };
const YEARS_5: TimeRange = { end: END, years: 5 };

/** Months from 2016 to 2025. The older a value is, the further it is from the latest ones. */
const decade = (base: number, { missing = [] as string[], absent = [] as string[] } = {}): LinePoint[] =>
    Array.from({ length: 120 }, (_, month) => {
        const time = new Date(Date.UTC(2016, month, 1));
        return { time, value: missing.includes(time.toISOString().slice(0, 7)) ? null : base + (120 - month) ** 2 };
    }).filter(({ time }) => !absent.includes(time.toISOString().slice(0, 7)));

const first = decade(100, { missing: ['2024-03'], absent: ['2022-05', '2024-08'] });
const second = decade(300);
const breakBefore = [new Date('2025-02-01')];
const shared = { valueAxis: { unit: 'yen' }, observationInterval: 'month', width: 900 } as const;

const charts = {
    line: (container: Element, timeRange?: TimeRange, data = [first, second]) => {
        const options = (range?: TimeRange) => ({
            ...shared,
            series: [
                { id: 'a', name: 'A', data: data[0] ?? [], breakBefore },
                { id: 'b', name: 'B', data: data[1] ?? [] },
            ],
            ...(range && { timeRange: range }),
        });
        const chart = createLineChart(container, options(timeRange));
        return { ...chart, show: (range?: TimeRange) => { chart.update(options(range)); } };
    },
    bar: (container: Element, timeRange?: TimeRange, data = [first, second]) => {
        const options = (range?: TimeRange) => ({
            ...shared,
            series: [
                { id: 'a', name: 'A', data: data[0] ?? [] },
                { id: 'b', name: 'B', data: data[1] ?? [] },
            ],
            ...(range && { timeRange: range }),
        });
        const chart = createBarChart(container, options(timeRange));
        return { ...chart, show: (range?: TimeRange) => { chart.update(options(range)); } };
    },
    combo: (container: Element, timeRange?: TimeRange, data = [first, second]) => {
        const options = (range?: TimeRange) => ({
            ...shared,
            rightValueAxis: { unit: '%' },
            series: [
                { type: 'line', axis: 'right', id: 'a', name: 'A', data: data[0] ?? [], breakBefore },
                { type: 'bar', axis: 'left', id: 'b', name: 'B', data: data[1] ?? [] },
            ] as const,
            ...(range && { timeRange: range }),
        });
        const chart = createComboChart(container, options(timeRange));
        return { ...chart, show: (range?: TimeRange) => { chart.update(options(range)); } };
    },
};
const kinds = Object.keys(charts) as (keyof typeof charts)[];

describe.each(kinds)('a time range in a %s chart', (kind) => {
    const create = charts[kind];
    let container: HTMLElement;

    const svg = (root: Element = container) => root.querySelector(':scope > svg') as SVGSVGElement;
    const texts = () => [...svg().querySelectorAll('text')].map(({ textContent }) => textContent);
    const press = (key: string) => svg().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const place = () => container.querySelector('[data-place]')?.textContent;
    /** The drawing of a new chart that gets only these rows. */
    const drawingOf = (data: LinePoint[][]) => {
        const reference = document.createElement('div');
        document.body.append(reference);
        create(reference, undefined, data);
        const { innerHTML } = svg(reference);
        reference.remove();
        return innerHTML;
    };
    const since = (date: string) => [first, second].map((data) => data.filter(({ time }) => time >= new Date(date)));

    beforeEach(() => {
        Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
            configurable: true,
            value(this: SVGElement) {
                return (this.textContent ?? '').length * 7;
            },
        });
        container = document.createElement('div');
        document.body.append(container);
    });

    afterEach(() => {
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        container.remove();
        vi.restoreAllMocks();
    });

    it('draws what the rows in the range alone would draw, with their gaps and cuts', () => {
        const chart = create(container, YEARS_3);
        expect(svg().innerHTML).toBe(drawingOf(since('2023-01-01')));

        chart.show(YEARS_5);
        expect(svg().innerHTML).toBe(drawingOf(since('2021-01-01')));

        chart.show();
        expect(svg().innerHTML).toBe(drawingOf([first, second]));
    });

    it('widens both axes to five years and draws three years as before', () => {
        const chart = create(container, YEARS_3);
        const before = svg().innerHTML;
        expect(texts()).not.toContain('4,000');

        chart.show(YEARS_5);
        expect(svg().innerHTML).not.toBe(before);
        expect(texts()).toContain('4,000');
        expect(texts().some((text) => text.startsWith('2021'))).toBe(true);

        chart.show(YEARS_3);
        expect(svg().innerHTML).toBe(before);
    });

    it('selects only the times in the range', () => {
        const chart = create(container);

        for (const [range, start] of [[YEARS_3, '2023-01'], [YEARS_5, '2021-01'], [YEARS_3, '2023-01'], [undefined, '2016-01']] as const) {
            chart.show(range);
            press('ArrowRight');
            press('Home');
            expect(place()).toBe(start);
            press('ArrowLeft');
            expect(place()).toBe(start);
            press('End');
            expect(place()).toBe('2025-12');
            press('Escape');
        }
    });

    it('closes the tooltip when its time leaves the range, and keeps it open otherwise', () => {
        const chart = create(container, YEARS_5);
        press('ArrowRight');
        expect(place()).toBe('2025-12');
        chart.show(YEARS_3);
        expect(place()).toBe('2025-12');

        chart.show(YEARS_5);
        press('Home');
        expect(place()).toBe('2021-01');
        chart.show(YEARS_3);
        expect(place()).toBeUndefined();
    });

    it('shows the empty state when the range has no value', () => {
        const chart = create(container, YEARS_3);
        chart.show({ end: new Date('2015-12-01'), years: 3 });

        expect(texts()).toContain('No data to show');
        expect(svg().getAttribute('aria-label')).toMatch(/, no data$/);
        expect(svg().hasAttribute('tabindex')).toBe(false);

        chart.show({ end: new Date('2024-03-01'), months: 1 });
        // Only the second series has a value in March 2024.
        expect(texts().some((text) => /^A \(.*no data\)$/.test(text))).toBe(true);
        expect(texts()).not.toContain('No data to show');
    });

    it('keeps the drawing when the next range is invalid', () => {
        const chart = create(container, YEARS_3);
        const before = svg().innerHTML;

        expect(() => { chart.show({ end: END, years: 0 }); }).toThrow(/^timeRange\.years/);
        expect(svg().innerHTML).toBe(before);
    });
});
