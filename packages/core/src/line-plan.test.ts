import { describe, expect, it } from 'vitest';
import type { LineChartOptions, LineSeries } from './line-options.js';
import { planLineChart } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const size = { width: 600, height: 320 };

const DAY = 24 * 60 * 60 * 1000;

const at = (times: readonly number[]): LineChartOptions => ({
    series: [{ id: 'sales', name: 'Sales', data: times.map((time, index) => ({ time: new Date(time), value: index })) }],
    valueAxis: { unit: 'million yen' },
});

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

const slanted = (options: LineChartOptions): LineChartOptions => ({ ...options, timeAxis: { labelOrientation: 'slanted' } });

/** Checks slanted labels as the glyphs of a 12 px font, turned around the end of each label. */
const expectSlantedLabelsReadable = (
    { timeTicks, timeLabel, plot, width }: ReturnType<typeof planLineChart>,
    height: number,
) => {
    const angle = (timeLabel.angle * Math.PI) / 180;
    let previous = -Infinity;
    for (const { position, label } of timeTicks) {
        const corners = [
            [-measureText(label), -0.72 * 12],
            [0, -0.72 * 12],
            [-measureText(label), 0.2 * 12],
            [0, 0.2 * 12],
        ].map(([x = 0, y = 0]) => ({
            x: position + x * Math.cos(angle) - y * Math.sin(angle),
            y: timeLabel.y + x * Math.sin(angle) + y * Math.cos(angle),
        }));
        for (const { x, y } of corners) {
            expect(x, `horizontal edge of ${label}`).toBeGreaterThanOrEqual(0);
            expect(x, `horizontal edge of ${label}`).toBeLessThanOrEqual(width + 1e-6);
            expect(y, `top of ${label} against the axis`).toBeGreaterThanOrEqual(plot.bottom + 5);
            expect(y, `bottom edge of ${label}`).toBeLessThanOrEqual(height);
        }
        // 平行な文字列どうしは、行の高さ以上離れていれば重ならない。
        expect((position - previous) * Math.abs(Math.sin(angle)), `room before ${label}`).toBeGreaterThanOrEqual(1.2 * 12 - 1e-6);
        previous = position;
    }
};

describe('planLineChart', () => {
    it('places each value where the value axis says it is', () => {
        const plan = planLineChart(monthly([100, 120, 140]), size, measureText);
        const [line] = plan.series;
        const positionOf = (label: string) => plan.valueTicks.find((tick) => tick.label === label)?.position;

        expect(labels(plan.valueTicks)).toEqual(['100', '110', '120', '130', '140']);
        expect(vertices(line?.path ?? '').map(({ y }) => y)).toEqual([positionOf('100'), positionOf('120'), positionOf('140')]);
        expect(positionOf('100')).toBe(plan.plot.bottom);
        expect(positionOf('140')).toBe(plan.plot.top);
    });

    it('places months by calendar time, not by index', () => {
        const plan = planLineChart(monthly([1, 2, 3]), size, measureText);
        const [january, february, march] = vertices(plan.series[0]?.path ?? '').map(({ x }) => x);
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
        expect(plan.series).toMatchObject([{ id: 'sales', name: 'Sales' }]);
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

    it('labels the first and last observation when no round date fits', () => {
        const times = [2, 4, 7, 10].map((month) => Date.UTC(2024, month, 1));
        const plan = planLineChart(at(times), { ...size, width: 160 }, measureText);

        expect(labels(plan.timeTicks)).toEqual(['2024-03', '2024-11']);
        expect(plan.timeTicks.map(({ position }) => position)).toEqual([plan.plot.left, plan.plot.right]);
    });

    it.each([2, 3, 5])('does not put ticks between %i daily observations', (days) => {
        const times = Array.from({ length: days }, (_, day) => Date.UTC(2024, 0, 1) + day * DAY);
        const { timeTicks } = planLineChart(at(times), size, measureText);

        expect(timeTicks.length).toBeGreaterThan(1);
        for (const { label } of timeTicks) expect(label).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('shortens timestamps to dates when the full form of both ends does not fit', () => {
        const start = Date.UTC(2024, 0, 1, 9, 30, 15, 123);
        const plan = planLineChart(at([start, start + DAY]), { ...size, width: 320 }, measureText);

        expect(labels(plan.timeTicks)).toEqual(['2024-01-01', '2024-01-02']);
    });

    it('widens an automatic width instead of failing when the labels need more room', () => {
        const options = monthly([1_000_000_000, 1_200_000_000]);

        expect(() => planLineChart(options, { width: 120, height: 320 }, measureText)).toThrow('width is too small');
        const plan = planLineChart(options, { width: 120, height: 320, canWiden: true }, measureText);
        expect(plan.width).toBeGreaterThan(120);
        expect(plan.plot.right - plan.plot.left).toBeGreaterThanOrEqual(40);
        expect(planLineChart(options, { ...size, canWiden: true }, measureText).width).toBe(600);
    });

    describe('at any width', () => {
        const SECOND = 1000;
        const every = (count: number, interval: number, start = Date.UTC(2024, 0, 1)) =>
            Array.from({ length: count }, (_, index) => start + index * interval);
        const months = (count: number) => Array.from({ length: count }, (_, month) => Date.UTC(2020, month, 1));
        const morning = Date.UTC(2024, 0, 1, 9, 30, 15);
        const cases: readonly (readonly [string, readonly number[]])[] = [
            ['60 months', months(60)],
            ['2 months', months(2)],
            ['months that start mid-year', months(60).slice(3)],
            ['mid-month dates over years', every(50, 31 * DAY, Date.UTC(2020, 2, 15))],
            ['5 days', every(5, DAY)],
            ['90 days', every(90, DAY)],
            ['minutes within a day', every(9, 37 * 60 * SECOND, Date.UTC(2024, 0, 1, 9, 30))],
            ['seconds within a minute', every(20, SECOND, morning)],
            ['seconds within a day', every(20, 1234 * SECOND, morning)],
            ['milliseconds within a second', every(5, 111, morning)],
            ['seconds across midnight', every(3, 40_000 * SECOND, morning)],
        ];
        const withValues = (times: readonly number[], base: number): LineChartOptions => ({
            series: [
                { id: 'sales', name: 'Sales', data: times.map((time, index) => ({ time: new Date(time), value: base + index })) },
            ],
            valueAxis: { unit: 'yen' },
        });

        const expectReadablePeriod = ({ timeTicks, width }: ReturnType<typeof planLineChart>) => {
            expect(timeTicks.length).toBeGreaterThan(1);
            expect(new Set(labels(timeTicks)).size).toBe(timeTicks.length);
            expect(timeTicks[0]?.label).toMatch(/^\d{4}/);
            let end = -Infinity;
            for (const { position, label } of timeTicks) {
                const half = measureText(label) / 2;
                expect(position - half).toBeGreaterThanOrEqual(Math.max(0, end) - 1e-6);
                end = position + half;
            }
            expect(end).toBeLessThanOrEqual(width + 1e-6);
        };

        it.each(cases)('shows where %s start and end, or explains that a given width is too small', (_, times) => {
            for (const base of [0, 1_200_000_000]) {
                const options = withValues(times, base);
                for (let width = 40; width <= 700; width += 3) {
                    const automatic = planLineChart(options, { width, height: 220, canWiden: true }, measureText);
                    expectReadablePeriod(automatic);

                    const fixed = () => planLineChart(options, { width, height: 220 }, measureText);
                    if (automatic.width > width) expect(fixed).toThrow('width is too small');
                    else expect(fixed()).toEqual(automatic);
                }
            }
        });

        it.each(cases)('shows where %s start and end with slanted labels, without overlap or cut', (_, times) => {
            for (const base of [0, 1_200_000_000]) {
                const options = slanted(withValues(times, base));
                for (let width = 40; width <= 1600; width += 7) {
                    const automatic = planLineChart(options, { width, height: 320, canWiden: true }, measureText);
                    expect(automatic.timeTicks.length).toBeGreaterThan(1);
                    expect(new Set(labels(automatic.timeTicks)).size).toBe(automatic.timeTicks.length);
                    expect(automatic.timeTicks[0]?.label).toMatch(/^\d{4}/);
                    expectSlantedLabelsReadable(automatic, 320);

                    const fixed = () => planLineChart(options, { width, height: 320 }, measureText);
                    if (automatic.width > width) expect(fixed).toThrow('width is too small');
                    else expect(fixed()).toEqual(automatic);
                }
            }
        });

        it.each(cases)('widens the chart for %s only as far as needed', (_, times) => {
            const options = withValues(times, 1_200_000_000);
            const { width } = planLineChart(options, { width: 40, height: 220, canWiden: true }, measureText);

            expect(() => planLineChart(options, { width: Math.ceil(width), height: 220 }, measureText)).not.toThrow();
            expect(() => planLineChart(options, { width: Math.ceil(width) - 1, height: 220 }, measureText)).toThrow(
                'Pass at least 1 more pixel',
            );
        });

        it.each([
            ['seconds', every(20, SECOND, morning), ['2024-01-01 09:30:15', '09:30:34']],
            ['milliseconds', every(5, 111, morning), ['2024-01-01 09:30:15.000', '09:30:15.444']],
        ])('fits %s within a day into a phone width', (_, times, expected) => {
            const plan = planLineChart(withValues(times, 1_200_000_000), { width: 320, height: 220 }, measureText);
            expect(labels(plan.timeTicks)).toEqual(expected);
        });
    });

    it('labels a single observation with its own date', () => {
        expect(labels(planLineChart(at([Date.UTC(2024, 4, 15)]), size, measureText).timeTicks)).toEqual(['2024-05-15']);
    });

    describe('with labels in either direction', () => {
        const twoYears = monthly(Array.from({ length: 24 }, (_, month) => 1200 + month));

        it('draws the time labels horizontally unless told otherwise', () => {
            const plan = planLineChart(twoYears, size, measureText);

            expect(plan.timeLabel.angle).toBe(0);
            expect(planLineChart({ ...twoYears, timeAxis: {} }, size, measureText)).toEqual(plan);
            expect(planLineChart({ ...twoYears, timeAxis: { labelOrientation: 'horizontal' } }, size, measureText)).toEqual(plan);
        });

        it('turns the labels by 45 degrees and leaves more room for them below the plot', () => {
            const horizontal = planLineChart(twoYears, size, measureText);
            const plan = planLineChart(slanted(twoYears), size, measureText);

            expect(plan.timeLabel.angle).toBe(-45);
            expect(plan.plot.bottom).toBeLessThan(horizontal.plot.bottom);
            expectSlantedLabelsReadable(plan, size.height);
        });

        it.each([320, 480, 600, 800])('shows more of 24 months with slanted labels at a width of %i', (width) => {
            const horizontal = planLineChart(twoYears, { ...size, width }, measureText);
            const plan = planLineChart(slanted(twoYears), { ...size, width }, measureText);

            expect(plan.timeTicks.length).toBeGreaterThan(horizontal.timeTicks.length);
        });

        it.each([
            ['horizontal', twoYears],
            ['slanted', slanted(twoYears)],
        ])('labels each of 24 months when there is room for %s labels', (_, options) => {
            const plan = planLineChart(options, { ...size, width: 1600 }, measureText);

            expect(plan.timeTicks).toHaveLength(24);
        });

        it.each([36, 60, 1200])('shows at most 24 labels for %i months however wide the chart is', (count) => {
            const options = monthly(Array.from({ length: count }, (_, month) => month));
            for (const direction of [options, slanted(options)]) {
                const { timeTicks } = planLineChart(direction, { ...size, width: 10_000 }, measureText);

                expect(timeTicks.length).toBeGreaterThan(10);
                expect(timeTicks.length).toBeLessThanOrEqual(24);
            }
        });

        it('puts no ticks closer than the observations, also where the calendar steps are uneven', () => {
            const times = Array.from({ length: 20 }, (_, index) => Date.UTC(2024, 0, 15) + index * 2 * DAY);
            for (const options of [at(times), slanted(at(times))]) {
                const { timeTicks } = planLineChart(options, { ...size, width: 4000 }, measureText);
                const ticks = labels(timeTicks).map((label) => Date.parse(label));

                expect(ticks.length).toBeGreaterThan(2);
                ticks.slice(1).forEach((time, index) => {
                    expect(time - (ticks[index] ?? 0)).toBeGreaterThanOrEqual(2 * DAY);
                });
            }
        });

        it('allows no shorter steps between observations that are closer than a month', () => {
            const times = Array.from({ length: 9 }, (_, index) => Date.UTC(2024, 0, 7) + index * 7.5 * DAY);
            const ticks = labels(planLineChart(at(times), { ...size, width: 4000 }, measureText).timeTicks).map((label) =>
                Date.parse(label),
            );

            expect(ticks.length).toBeGreaterThan(1);
            ticks.slice(1).forEach((time, index) => {
                expect(time - (ticks[index] ?? 0)).toBeGreaterThanOrEqual(7.5 * DAY);
            });
        });

        it('labels every month although months differ in length', () => {
            // 間隔が最も短くても 31 日の観測に、30 日しかない月の目盛りが並ぶ。
            const times = [2, 3, 6, 7].map((month) => Date.UTC(2025, month, 1));

            expect(labels(planLineChart(at(times), size, measureText).timeTicks)).toEqual([
                '2025-03', '2025-04', '2025-05', '2025-06', '2025-07', '2025-08',
            ]);
        });

        it('says how much taller the chart must be for slanted labels', () => {
            const options = monthly([1, 2, 3]);
            const height = 130;
            const plan = (extra: number) => () => planLineChart(slanted(options), { width: 600, height: height + extra }, measureText);

            expect(() => planLineChart(options, { width: 600, height }, measureText)).not.toThrow();
            expect(plan(0)).toThrow(/^height is too small.*Pass at least \d+ more pixels/);
            let message = '';
            try {
                plan(0)();
            } catch (error) {
                message = (error as Error).message;
            }
            const missing = Number(/at least (\d+)/.exec(message)?.[1]);
            expect(plan(missing)).not.toThrow();
            expect(plan(missing - 1)).toThrow('Pass at least 1 more pixel');
        });

        it('measures the unit in its own font before shortening it', () => {
            const measure = (text: string, font: string) => text.length * (font === 'unit' ? 5 : 10);

            expect(planLineChart(monthly([]), { ...size, width: 100 }, measure).unitLabel).toBe('(million yen)');
        });
    });

    it.each([
        ['height', { width: 600, height: 60 }],
        ['width', { width: 60, height: 320 }],
    ])('rejects a %s that would flatten the line', (setting, small) => {
        expect(() => planLineChart(monthly([1, 2]), small, measureText)).toThrow(`${setting} is too small`);
    });

    it('shortens a name that does not fit and keeps the full name', () => {
        const name = 'A very long series name that cannot fit in a narrow chart';
        const { series: [series], valueAxis } = monthly([1, 2]) as { series: [LineSeries]; valueAxis: LineChartOptions['valueAxis'] };
        const options: LineChartOptions = { series: [{ ...series, name }], valueAxis };
        const [line] = planLineChart(options, { ...size, width: 200 }, measureText).series;

        expect(line?.name).toBe(name);
        expect(line?.label).toMatch(/^A very long.*…$/);
        expect(measureText(line?.label ?? '')).toBeLessThanOrEqual(200);
        expect(planLineChart(monthly([1, 2]), size, measureText).series[0]?.label).toBe('Sales');
    });

    it('does not split a joined emoji when it shortens a name', () => {
        const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
        const { series: [series], valueAxis } = monthly([1, 2]) as { series: [LineSeries]; valueAxis: LineChartOptions['valueAxis'] };
        const options: LineChartOptions = { series: [{ ...series, name: family.repeat(20) }], valueAxis };
        const label = planLineChart(options, { ...size, width: 200 }, measureText).series[0]?.label ?? '';

        expect(label.length).toBeGreaterThan(1);
        expect(label.slice(0, -1).replaceAll(family, '')).toBe('');
    });

    it('shows a readable axis around a constant value', () => {
        const plan = planLineChart(monthly([50, 50]), size, measureText);
        const ys = vertices(plan.series[0]?.path ?? '').map(({ y }) => y);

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

describe('values that differ only by rounding', () => {
    it('are shown as one value, with a different label on every grid line', () => {
        const ticks = labels(planLineChart(monthly([0.3, 0.1 + 0.2, 0.3]), size, measureText).valueTicks);

        expect(new Set(ticks).size).toBe(ticks.length);
        expect(Math.max(...ticks.map((label) => label.length))).toBeLessThan(8);
    });
});

describe('large values with a small difference', () => {
    it('keeps a difference that the numbers can hold', () => {
        const plan = planLineChart(monthly([1e15, 1e15 + 50]), { ...size, canWiden: true }, measureText);
        const [first, second] = vertices(plan.series[0]?.path ?? '');

        expect((first?.y ?? 0) - (second?.y ?? 0)).toBeGreaterThan(100);
    });
});
