import type { LineChartOptions, LinePoint } from '@kurabe-charts/core';

export type PerfDatasetKey = 'months1200' | 'points100k';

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
const walk = (seed: number, length: number, gapEvery: number, timeOf: (index: number) => Date, step: number): LinePoint[] => {
    const next = random(seed);
    let value = 100;
    return Array.from({ length }, (_, index) => {
        value += (next() - 0.5) * step;
        return { time: timeOf(index), value: index % gapEvery === gapEvery - 1 ? null : Math.round(value * 100) / 100 };
    });
};

const definitions: Readonly<Record<PerfDatasetKey, (seed: number) => LineChartOptions>> = {
    // 100 years of monthly values, with the monthly interval that cuts the line at a missing month.
    months1200: (seed) => ({
        series: [{ id: 'synthetic', name: 'Synthetic series', data: walk(seed, 1200, 100, (index) => new Date(Date.UTC(1926, index, 1)), 8) }],
        valueAxis: { unit: 'index' },
        observationInterval: 'month',
    }),
    // About a year of values every 5 minutes.
    points100k: (seed) => ({
        series: [
            {
                id: 'synthetic',
                name: 'Synthetic series',
                data: walk(seed, 100_000, 5000, (index) => new Date(Date.UTC(2025, 0, 1) + index * 300_000), 2),
            },
        ],
        valueAxis: { unit: 'index' },
    }),
};

/** Two datasets of the same size with different values, so that an update always changes what is drawn. */
export const perfDatasets = (key: PerfDatasetKey): readonly [LineChartOptions, LineChartOptions] => [
    definitions[key](1),
    definitions[key](2),
];
