import type { LinePoint, SparklineOptions } from '@kurabe-charts/core';

const monthly = (startYear: number, values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(startYear, month, 1)), value }));

const months = (count: number, value: (month: number) => number | null): LinePoint[] =>
    monthly(2016, Array.from({ length: count }, (_, month) => value(month)));

export interface SparklineRow extends Pick<SparklineOptions, 'name' | 'unit' | 'data' | 'breakBefore' | 'observationInterval'> {
    readonly id: string;
    /** What the row is there to show. */
    readonly note: string;
}

export const rows: readonly SparklineRow[] = [
    {
        id: 'sales',
        name: 'Sales',
        note: '24 months',
        unit: 'million yen',
        data: months(24, (month) => Math.round(820 + month * 11 + 90 * Math.sin(month / 2))),
    },
    { id: 'margin', name: 'Margin', note: 'Below zero', unit: '%', data: monthly(2025, [4.2, 3.1, 1.4, -0.8, -2.5, -1.2, 0.6, 2.9, 4.8, 5.3, 6.1, 5.7]) },
    {
        id: 'gaps',
        name: 'Orders',
        note: 'Missing values, values alone',
        unit: 'units',
        data: monthly(2025, [42, 31, null, 28, null, 12, 16, 29, null, 53, null, 57]),
    },
    { id: 'latest-missing', name: 'Returns', note: 'Latest value missing', unit: 'units', data: monthly(2025, [12, 14, 13, 17, 16, 19, 22, 21, 24, 26, null, null]) },
    {
        id: 'breaks',
        name: 'Segment',
        note: 'Categories redefined twice',
        unit: 'million yen',
        data: monthly(2025, [520, 545, 560, 410, 430, 425, 450, 470, 610, 630, 640, 655]),
        breakBefore: [new Date('2025-04-01'), new Date('2025-09-01')],
    },
    {
        id: 'decade',
        name: 'Ten years',
        note: 'Narrow cuts in dense data',
        unit: 'million yen',
        observationInterval: 'month',
        // Two single months and a run of three are missing, and September 2023 has no row.
        data: months(120, (month) => ([30, 57, 70, 71, 72].includes(month) ? null : Math.round(500 + month * 1.4 + 40 * Math.sin(month / 9)))).filter(
            (_, month) => month !== 92,
        ),
    },
    {
        id: 'alternate',
        name: 'Surveys',
        note: 'Every other month missing',
        unit: 'points',
        data: months(48, (month) => (month >= 12 && month < 36 && month % 2 === 1 ? null : Math.round(60 + 8 * Math.sin(month / 5)))),
    },
    { id: 'level', name: 'Fee', note: 'Every value the same', unit: 'yen', data: monthly(2025, [500, 500, 500, 500, 500, 500]) },
    { id: 'one', name: 'New item', note: 'One value', unit: 'units', data: monthly(2025, [7]) },
    { id: 'large', name: 'Assets', note: 'Large values', unit: 'yen', data: monthly(2025, [123456789012, 125000000000, 124200000000, 131415926535]) },
    { id: 'empty', name: 'Not started', note: 'No rows', unit: '%', data: [] },
    { id: 'all-missing', name: 'Planned', note: 'Every value missing', unit: '%', data: monthly(2025, [null, null, null]) },
];

export const layouts = {
    'table-auto': 'Table, automatic layout',
    'table-fixed': 'Table, fixed layout',
    flex: 'Flex rows',
    grid: 'Grid',
} as const;

export type Layout = keyof typeof layouts;
