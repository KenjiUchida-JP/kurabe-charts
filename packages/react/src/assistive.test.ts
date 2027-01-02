// @vitest-environment happy-dom
import type { TimeRange } from '@kurabe-charts/core';
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BarChart, ComboChart, LineChart } from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = [2024, 2025].flatMap((year) => [0, 1].map((month) => ({ time: new Date(Date.UTC(year, month, 1)), value: year - 2000 + month / 4 })));
const plain = [{ id: 'sales', name: 'Sales', data }];
const combined = [
    { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data },
    { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data },
] as const;

interface Settings {
    readonly timeRange?: TimeRange;
    readonly tooltip?: boolean;
}
const shared = { valueAxis: { unit: '億円', fractionDigits: 1 }, width: 600 };

describe.each([
    ['LineChart', (settings: Settings) => createElement(LineChart, { ...shared, ...settings, series: plain }), 'Line chart of Sales (億円)', 'Sales: 25.3 億円'],
    ['BarChart', (settings: Settings) => createElement(BarChart, { ...shared, ...settings, series: plain }), 'Bar chart of Sales (億円)', 'Sales: 25.3 億円'],
    [
        'ComboChart',
        (settings: Settings) => createElement(ComboChart, { ...shared, ...settings, series: combined, rightValueAxis: { unit: '%' } }),
        'Combined chart of Sales (left axis, 億円), Margin (right axis, %)',
        'Sales: 25.3 億円; Margin: 25.25 %',
    ],
])('what assistive technology reads in %s', (_, chart, series, values) => {
    let host: HTMLElement;
    let root: Root;
    const show = (settings: Settings = {}) => {
        act(() => {
            root.render(createElement(StrictMode, null, chart(settings)));
        });
    };
    const read = (name: string) => host.querySelector('svg')?.getAttribute(name);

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

    it('follows the props: the series and the period, and the values of the selected time', () => {
        show();
        expect(read('aria-label')).toBe(`${series}, 2024-01 to 2025-02`);
        host.querySelector('svg')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        expect(read('aria-valuetext')).toBe(`2025-02; ${values}`);

        show({ timeRange: { end: new Date('2024-12-01'), years: 1 } });
        expect(read('aria-label')).toBe(`${series}, 2024-01 to 2024-02`);
        expect(read('aria-valuetext')).toBe('No time selected');

        show({ tooltip: false });
        expect(read('aria-label')).toBe(`${series}, 2024-01 to 2025-02`);
        expect(read('role')).toBe('img');
    });
});
