import type { LinePoint } from '@kurabe-charts/core';

const monthly = (startYear: number, values: readonly number[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(startYear, month, 1)), value }));

export const datasets = {
    revenue: {
        name: 'Revenue',
        unit: 'million yen',
        data: monthly(
            2024,
            Array.from({ length: 24 }, (_, month) => Math.round(1200 + month * 18 + 140 * Math.sin(month / 2))),
        ),
    },
    margin: {
        name: 'Margin',
        unit: '%',
        data: monthly(2025, [4.2, 3.1, 1.4, -0.8, -2.5, -1.2, 0.6, 2.9, 4.8, 5.3, 6.1, 5.7]),
    },
} as const;

export type DatasetKey = keyof typeof datasets;
