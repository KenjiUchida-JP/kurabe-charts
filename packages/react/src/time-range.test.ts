// @vitest-environment happy-dom
import type { TimeRange } from '@kurabe-charts/core';
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BarChart, ComboChart, LineChart } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = Array.from({ length: 120 }, (_, month) => ({ time: new Date(Date.UTC(2016, month, 1)), value: (120 - month) ** 2 }));
const shared = { valueAxis: { unit: 'yen' }, width: 600 };
const plain = [{ id: 'sales', name: 'Sales', data }];
const combined = [{ type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data }] as const;
const end = new Date('2025-12-01');

describe.each([
    ['LineChart', (timeRange?: TimeRange) => createElement(LineChart, { ...shared, series: plain, timeRange })],
    ['BarChart', (timeRange?: TimeRange) => createElement(BarChart, { ...shared, series: plain, timeRange })],
    ['ComboChart', (timeRange?: TimeRange) => createElement(ComboChart, { ...shared, series: combined, timeRange })],
])('the time range of %s', (_, chart) => {
    let host: HTMLElement;
    let root: Root;
    const show = (timeRange?: TimeRange) => {
        act(() => {
            root.render(createElement(StrictMode, null, chart(timeRange)));
        });
        return host.innerHTML;
    };
    const labels = () => [...host.querySelectorAll('text')].map(({ textContent }) => textContent);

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

    it('redraws in the same element when only the range changes, and goes back to the same drawing', () => {
        const all = show();
        const svg = host.querySelector('svg');
        const three = show({ end, years: 3 });
        expect(labels()).not.toContain('2021-01');
        const five = show({ end, years: 5 });
        expect(labels().some((label) => label.startsWith('2021'))).toBe(true);

        expect(new Set([all, three, five]).size).toBe(3);
        expect(show({ end, years: 3 })).toBe(three);
        expect(show()).toBe(all);
        expect(host.querySelector('svg')).toBe(svg);
    });
});
