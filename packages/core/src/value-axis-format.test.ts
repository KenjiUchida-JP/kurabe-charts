// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planBarChart } from './bar-plan.js';
import type { AxisTick } from './chart-plan.js';
import { planComboChart } from './combo-plan.js';
import { createBarChart, createComboChart, createLineChart, type ComboChartOptions, type LinePoint, type ValueAxisOptions } from './index.js';
import { planLineChart } from './line-plan.js';

const monthly = (values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(2025, month, 1)), value }));
const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };
const numberOf = (label: string) => Number(label.replace('\u2212', '-').replaceAll(',', ''));
const labelsOf = (ticks: readonly AxisTick[]) => ticks.map(({ label }) => label);
const positionsOf = (ticks: readonly AxisTick[]) => ticks.map(({ position }) => position);

const plain = (values: readonly (number | null)[]) => [{ id: 'sales', name: 'Sales', data: monthly(values) }];
const both = (amounts: readonly (number | null)[], ratios: readonly (number | null)[]): ComboChartOptions['series'] => [
    { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: monthly(amounts) },
    { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: monthly(ratios) },
];
const axis = (fractionDigits?: number, unit = '億円'): ValueAxisOptions => ({ unit, ...(fractionDigits !== undefined && { fractionDigits }) });

const planLine = (values: readonly number[], digits?: number) => planLineChart({ series: plain(values), valueAxis: axis(digits) }, size, measureText);
const planBar = (values: readonly number[], digits?: number) => planBarChart({ series: plain(values), valueAxis: axis(digits) }, size, measureText);
const planCombo = (amounts: readonly (number | null)[], ratios: readonly (number | null)[], left?: number, right?: number, width = 600) =>
    planComboChart({ series: both(amounts, ratios), valueAxis: axis(left), rightValueAxis: axis(right, '%') }, { width, height: 320, canWiden: true }, measureText);

describe('value ticks with a number of decimal places', () => {
    it('have that many in line and bar charts', () => {
        expect(labelsOf(planLine([100, 140], 2).valueTicks)).toEqual(['100.00', '110.00', '120.00', '130.00', '140.00']);
        expect(labelsOf(planBar([-2000, 1000], 1).valueTicks)).toEqual(['−2,000.0', '−1,500.0', '−1,000.0', '−500.0', '0.0', '500.0', '1,000.0']);
    });

    it('have their own number on each axis of a combined chart', () => {
        const plan = planCombo([1200, 1260], [4.2, -0.8], 0, 2);
        for (const label of labelsOf(plan.valueTicks)) expect(label).toMatch(/^−?[\d,]+$/);
        for (const label of labelsOf(plan.rightTicks)) expect(label).toMatch(/^−?\d+\.\d\d$/);
        expect([plan.unit, plan.rightUnit]).toEqual(['億円', '%']);
    });

    it('use the number of the only axis that has a value', () => {
        expect(labelsOf(planCombo([null, null], [1, 5], 0, 3).rightTicks)).toContain('5.000');
        expect(labelsOf(planCombo([1, 5], [null, null], 3, 0).valueTicks)).toContain('5.000');
    });

    const extents = [[0.1, 0.3], [0, 1], [-0.4, 1.2], [0, 2.4], [1e6, 1e6 + 1], [-3e-7, 1e-7], [1e-30, 5e-30], [1e-200, 5e-200], [0, 94_500_000_000], [1e22, 9e22]] as const;
    it.each(extents)('tell every tick from %d to %d apart, and name the value of its place', (low, high) => {
        for (const digits of [0, 1, 2, 8, 20]) {
            const combined = planCombo([low, high], [low, high], digits, digits);
            const other = planCombo([low, high], [3, 7], digits, digits);
            for (const ticks of [planLine([low, high], digits).valueTicks, planBar([low, high], digits).valueTicks, combined.valueTicks, combined.rightTicks, other.valueTicks]) {
                const values = labelsOf(ticks).map(numberOf);
                expect(new Set(values).size).toBe(ticks.length);
                const [first, last] = [ticks[0], ticks.at(-1)];
                const [start = NaN, end = NaN] = [values[0], values.at(-1)];
                for (const [index, { position }] of ticks.entries()) {
                    const share = (position - (first?.position ?? NaN)) / ((last?.position ?? NaN) - (first?.position ?? NaN));
                    expect(((values[index] ?? NaN) - start) / (end - start)).toBeCloseTo(share, 6);
                }
            }
        }
    });

    it('leave the places of the values and the lengths of the bars as they are', () => {
        const values = [1.26, 0.4, -0.35];
        const bars = (digits?: number) => planBar(values, digits).series.flatMap((series) => series.bars.map(({ y, height }) => ({ y, height })));
        const line = (digits?: number) => planLineChart({ series: plain(values), valueAxis: axis(digits), showPoints: true }, size, measureText).series[0]?.points.map(({ y }) => y);
        for (const digits of [0, 1, 6]) {
            expect(bars(digits)).toEqual(bars());
            expect(line(digits)).toEqual(line());
            expect(positionsOf(planLine(values, digits).valueTicks)).toEqual(positionsOf(planLine(values).valueTicks));
            const [combined, before] = [planCombo(values, [3, 7, 5], digits, digits), planCombo(values, [3, 7, 5])];
            expect(positionsOf(combined.rightTicks)).toEqual(positionsOf(before.rightTicks));
            expect(combined.zeroY).toBe(before.zeroY);
        }
    });

    it.each([160, 320])('have room on both sides of a chart that is %i px wide', (width) => {
        const plan = planCombo([1234.5, 980], [4.25, -0.8], 3, 4, width);
        const widest = (ticks: readonly AxisTick[]) => Math.max(...labelsOf(ticks).map(measureText));
        expect(plan.plot.left).toBeGreaterThanOrEqual(widest(plan.valueTicks) + 16);
        expect(plan.width - plan.plot.right).toBeGreaterThanOrEqual(widest(plan.rightTicks) + 16);
        expect(plan.plot.right - plan.plot.left).toBeGreaterThanOrEqual(40);
    });
});

describe('a tooltip with a number of decimal places', () => {
    let container: HTMLElement;
    const svg = () => container.querySelector(':scope > svg') as SVGSVGElement;
    const valueOf = (id: string) => container.querySelector(`[data-value-of="${id}"]`);
    const press = (key: string) => svg().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    /** Reads the series at every month, from the last to the first. */
    const readAll = (id: string, count: number) => {
        press('ArrowLeft');
        return Array.from({ length: count }, () => {
            const text = valueOf(id)?.textContent;
            press('ArrowLeft');
            return text;
        });
    };

    beforeEach(() => {
        container = document.createElement('div');
        document.body.append(container);
    });
    afterEach(() => {
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        container.remove();
    });

    const values = [0.1 + 0.2, null, 0, 1234.567];
    it.each([
        ['a line chart', createLineChart],
        ['a bar chart', createBarChart],
    ])('shows the rounded value of the data in %s, and a missing value apart from zero', (_, create) => {
        const chart = create(container, { series: plain(values), valueAxis: axis(1), width: 600 });
        expect(readAll('sales', 4)).toEqual(['1,234.6 億円', '0.0 億円', 'missing', '0.3 億円']);

        // The tooltip stays open at the first month, and follows a change of the format.
        chart.update({ series: plain(values), valueAxis: axis(3), width: 600 });
        expect(valueOf('sales')?.textContent).toBe('0.300 億円');
        chart.update({ series: plain(values), valueAxis: axis(), width: 600 });
        expect(valueOf('sales')?.textContent).toBe('0.30000000000000004 億円');
    });

    it('uses the format and the unit of the axis of each series, as plain text', () => {
        const unit = '<b>%</b>';
        createComboChart(container, { series: both([12.345, 8], [3.14159, null]), valueAxis: axis(0), rightValueAxis: axis(2, unit), width: 600 });
        press('ArrowLeft');
        expect([valueOf('sales')?.textContent, valueOf('margin')?.textContent]).toEqual(['8 億円', 'missing']);
        press('ArrowLeft');
        expect([valueOf('sales')?.textContent, valueOf('margin')?.textContent]).toEqual(['12 億円', `3.14 ${unit}`]);
        expect(valueOf('margin')?.querySelectorAll('b')).toHaveLength(1);
        expect(svg().querySelector('b')).toBeNull();
    });
});

describe('invalid decimal places', () => {
    const create = (fractionDigits: unknown) => () =>
        createLineChart(document.createElement('div'), { series: plain([1, 2]), valueAxis: { unit: '%', fractionDigits: fractionDigits as number } });

    it.each([-1, 1.5, 21, NaN, Infinity, '2', null])('throw an error for %s that names the setting', (digits) => {
        expect(create(digits)).toThrow(/^valueAxis\.fractionDigits must be a whole number from 0 to 20/);
    });

    it('throw an error for the right axis', () => {
        const options: ComboChartOptions = { series: both([1], [2]), valueAxis: axis(0), rightValueAxis: axis(0.5, '%') };
        expect(() => createComboChart(document.createElement('div'), options)).toThrow(/^rightValueAxis\.fractionDigits must be/);
    });

    it.each([0, 20, undefined])('do not include %s', (digits) => {
        expect(create(digits)).not.toThrow();
    });
});
