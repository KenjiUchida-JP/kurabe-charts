import type {
    BarChartOptions,
    BarPoint,
    ComboChartOptions,
    LineChartOptions,
    LinePoint,
    SparklineOptions,
} from '@kurabe-charts/core';

export type PerfDatasetKey = 'months1200' | 'points100k' | 'lines5x1200' | 'bars7x10' | 'combo7x40' | 'sparklines200';

/** What one measurement draws: a chart, or the sparklines of every row of a table. */
export type Scene =
    | { readonly kind: 'line'; readonly options: LineChartOptions }
    | { readonly kind: 'bar'; readonly options: BarChartOptions }
    | { readonly kind: 'combo'; readonly options: ComboChartOptions }
    | { readonly kind: 'sparklines'; readonly rows: readonly SparklineOptions[] };

/** A small deterministic generator, so that every run draws the same synthetic data. */
const random = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), state | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
};

/** A random walk with one missing value every `gapEvery` rows. */
const walk = (seed: number, length: number, gapEvery: number, timeOf: (index: number) => Date, step: number, base = 100): LinePoint[] => {
    const next = random(seed);
    let value = base;
    return Array.from({ length }, (_, index) => {
        value += (next() - 0.5) * step;
        return { time: timeOf(index), value: index % gapEvery === gapEvery - 1 ? null : Math.round(value * 100) / 100 };
    });
};

const monthOf = (startYear: number) => (index: number) => new Date(Date.UTC(startYear, index, 1));
/** The last day of a fiscal year that ends on March 31. */
const yearEndOf = (index: number) => new Date(Date.UTC(2016 + index, 2, 31));
const quarterEndOf = (index: number) => new Date(Date.UTC(2016, index * 3 + 3, 0));

const numbered = <Item>(count: number, item: (index: number) => Item): Item[] => Array.from({ length: count }, (_, index) => item(index));

/** Amounts of both signs, so that bars stand above and below zero, with one missing value every `gapEvery` periods. */
const amounts = (seed: number, length: number, gapEvery: number, timeOf: (index: number) => Date): BarPoint[] => {
    const next = random(seed);
    return numbered(length, (index) => ({
        time: timeOf(index),
        value: index % gapEvery === gapEvery - 1 ? null : Math.round((next() - 0.2) * 1000),
    }));
};

const definitions: Readonly<Record<PerfDatasetKey, (seed: number) => Scene>> = {
    // 100 years of monthly values, with the monthly interval that cuts the line at a missing month.
    months1200: (seed) => ({
        kind: 'line',
        options: {
            series: [{ id: 'synthetic', name: 'Synthetic series', data: walk(seed, 1200, 100, monthOf(1926), 8) }],
            valueAxis: { unit: 'index' },
            observationInterval: 'month',
        },
    }),
    // About a year of values every 5 minutes.
    points100k: (seed) => ({
        kind: 'line',
        options: {
            series: [
                {
                    id: 'synthetic',
                    name: 'Synthetic series',
                    data: walk(seed, 100_000, 5000, (index) => new Date(Date.UTC(2025, 0, 1) + index * 300_000), 2),
                },
            ],
            valueAxis: { unit: 'index' },
        },
    }),
    // The same months as `months1200`, for five series that cross each other.
    lines5x1200: (seed) => ({
        kind: 'line',
        options: {
            series: numbered(5, (series) => ({
                id: `series-${String(series)}`,
                name: `Synthetic ${String(series + 1)}`,
                data: walk(seed * 10 + series, 1200, 100 + series * 7, monthOf(1926), 8, 80 + series * 10),
            })),
            valueAxis: { unit: 'index' },
            observationInterval: 'month',
        },
    }),
    // Ten fiscal years for seven segments, the most series that a chart accepts.
    bars7x10: (seed) => ({
        kind: 'bar',
        options: {
            series: numbered(7, (series) => ({
                id: `segment-${String(series)}`,
                name: `Segment ${String(series + 1)}`,
                data: amounts(seed * 10 + series, 10, 9 + series, yearEndOf),
            })),
            valueAxis: { unit: 'million yen' },
            observationInterval: 'year',
        },
    }),
    // Ten years of quarters: four amounts as bars on the left and three ratios as lines on the right. The quarters stand far
    // enough apart for `showPoints` to mark every value, and the bars fit into the width of the measurement.
    combo7x40: (seed) => ({
        kind: 'combo',
        options: {
            series: [
                ...numbered(4, (series) => ({
                    type: 'bar' as const,
                    axis: 'left' as const,
                    id: `amount-${String(series)}`,
                    name: `Amount ${String(series + 1)}`,
                    data: amounts(seed * 10 + series, 40, 17 + series, quarterEndOf),
                })),
                ...numbered(3, (series) => ({
                    type: 'line' as const,
                    axis: 'right' as const,
                    id: `ratio-${String(series)}`,
                    name: `Ratio ${String(series + 1)}`,
                    data: walk(seed * 10 + 4 + series, 40, 19 + series, quarterEndOf, 4, 20 + series * 8),
                })),
            ],
            valueAxis: { unit: 'million yen' },
            rightValueAxis: { unit: '%' },
            showPoints: true,
        },
    }),
    // The rows of a long comparison table, each with ten years of months. Every row has its own values and gaps.
    sparklines200: (seed) => ({
        kind: 'sparklines',
        rows: numbered(200, (row) => ({
            name: `Row ${String(row + 1)}`,
            unit: 'million yen',
            data: walk(seed * 1000 + row, 120, 24 + (row % 12), monthOf(2016), 8),
            observationInterval: 'month',
        })),
    }),
};

/** Two datasets of the same size with different values, so that an update always changes what is drawn. */
export const perfDatasets = (key: PerfDatasetKey): readonly [Scene, Scene] => [definitions[key](1), definitions[key](2)];
