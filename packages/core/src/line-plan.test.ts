import { describe, expect, it } from 'vitest';
import type { LineChartOptions } from './line-options.js';
import { planLineChart } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };

const monthly = (values: readonly number[], startYear = 2024): LineChartOptions => ({
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: values.map((value, month) => ({ time: new Date(Date.UTC(startYear, month, 1)), value })),
        },
    ],
    valueAxis: { unit: 'million yen' },
});

const vertices = (path: string) =>
    [...path.matchAll(/[ML]([-\d.]+),([-\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));

const labels = (ticks: readonly { label: string }[]) => ticks.map(({ label }) => label);

describe('planLineChart', () => {
    it('places each value where the value axis says it is', () => {
        const plan = planLineChart(monthly([100, 120, 140]), size, measureText);
        const [line] = plan.lines;
        const positionOf = (label: string) => plan.valueTicks.find((tick) => tick.label === label)?.position;

        expect(labels(plan.valueTicks)).toEqual(['100', '110', '120', '130', '140']);
        expect(vertices(line?.path ?? '').map(({ y }) => y)).toEqual([positionOf('100'), positionOf('120'), positionOf('140')]);
        expect(positionOf('100')).toBe(plan.plot.bottom);
        expect(positionOf('140')).toBe(plan.plot.top);
    });

    it('places months by calendar time, not by index', () => {
        const plan = planLineChart(monthly([1, 2, 3]), size, measureText);
        const [january, february, march] = vertices(plan.lines[0]?.path ?? '').map(({ x }) => x);
        const plotWidth = plan.plot.right - plan.plot.left;

        expect(january).toBeCloseTo(plan.plot.left, 2);
        expect(february).toBeCloseTo(plan.plot.left + (plotWidth * 31) / 60, 2);
        expect(march).toBeCloseTo(plan.plot.right, 2);
        expect(labels(plan.timeTicks)).toEqual(['2024-01', '2024-02', '2024-03']);
        expect(plan.timeTicks[1]?.position).toBeCloseTo(february ?? NaN, 2);
    });

    it('keeps the series id, name and unit', () => {
        const plan = planLineChart(monthly([1, 2]), size, measureText);
        expect(plan.unit).toBe('million yen');
        expect(plan.lines).toMatchObject([{ id: 'sales', name: 'Sales' }]);
    });

    it.each([320, 600, 1200])('keeps labels apart and inside a width of %i', (width) => {
        const values = Array.from({ length: 60 }, (_, index) => 1_000_000 + index * 50_000);
        const { timeTicks, valueTicks, plot } = planLineChart(monthly(values), { ...size, width }, measureText);

        expect(timeTicks.length).toBeGreaterThan(1);
        for (const [index, tick] of timeTicks.entries()) {
            const half = measureText(tick.label) / 2;
            const previous = timeTicks[index - 1];
            expect(tick.position - half).toBeGreaterThanOrEqual(previous ? previous.position + measureText(previous.label) / 2 : 0);
            expect(tick.position + half).toBeLessThanOrEqual(width);
        }
        expect(plot.left).toBeGreaterThan(Math.max(...valueTicks.map(({ label }) => measureText(label))));
    });

    it('shows a readable axis around a constant value', () => {
        const plan = planLineChart(monthly([50, 50]), size, measureText);
        const ys = vertices(plan.lines[0]?.path ?? '').map(({ y }) => y);

        expect(plan.valueTicks.length).toBeGreaterThan(1);
        expect(labels(plan.valueTicks)).toContain('50');
        expect(ys[0]).toBe(ys[1]);
        expect(ys[0]).toBe(plan.valueTicks.find(({ label }) => label === '50')?.position);
    });

    it('returns the same plan for the same input', () => {
        const options = monthly([3, 1, 2]);
        expect(planLineChart(options, size, measureText)).toEqual(planLineChart(options, size, measureText));
    });
});
