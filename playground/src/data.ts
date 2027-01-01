import type { LineChartOptions, LinePoint, LineSeries, ObservationInterval, TimeAxisOptions } from '@kurabe-charts/core';

const monthly = (startYear: number, values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(startYear, month, 1)), value }));

/** Seven series of 24 months. Each has one value that stands alone, in a different month. */
const regions: readonly LineSeries[] = ['North', 'East', 'South', 'West', 'Central', 'Islands', 'Overseas'].map((name, index) => ({
    id: name.toLowerCase(),
    name,
    data: monthly(
        2024,
        Array.from({ length: 24 }, (_, month) =>
            month === 3 + index * 2 || month === 5 + index * 2
                ? null
                : Math.round(820 - index * 90 + 70 * Math.sin(month / 3 + index * 1.7) + month * (index - 3)),
        ),
    ),
}));

/** Series that differ in when they are observed and in what is missing. */
const mixed: readonly LineSeries[] = [
    { id: 'monthly', name: 'Monthly', data: monthly(2025, [4.2, 3.1, null, 2.8, null, 1.2, 0.6, 2.9, 3.4, null, 5.3, 5.7]) },
    {
        id: 'quarterly',
        name: 'Quarterly',
        data: [1.5, 2.4, -1.1, 0.4].map((value, quarter) => ({ time: new Date(Date.UTC(2025, quarter * 3 + 1, 15)), value })),
    },
    {
        id: 'since-june',
        name: 'Since June',
        color: '#008080',
        data: monthly(2025, [-2.2, -1.4, -2.6, null, -0.5, null, 0.3]).map(({ time, value }) => ({
            time: new Date(Date.UTC(2025, time.getUTCMonth() + 5, 1)),
            value,
        })),
    },
    { id: 'planned', name: 'Planned', data: monthly(2025, [null, null, null]) },
];

interface Dataset {
    readonly unit: string;
    readonly series: readonly LineSeries[];
    readonly observationInterval?: ObservationInterval;
}

type SingleKey = 'revenue' | 'margin' | 'gaps' | 'irregular' | 'large' | 'empty';

interface SingleDataset {
    readonly name: string;
    readonly unit: string;
    readonly data: readonly LinePoint[];
    readonly observationInterval?: ObservationInterval;
}

const single: Readonly<Record<SingleKey, SingleDataset>> = {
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
    gaps: {
        name: 'Margin with gaps',
        unit: '%',
        observationInterval: 'month',
        // March, September and November are missing values, and May has no row. April, October and December stand alone.
        data: monthly(2025, [4.2, 3.1, null, -0.8, null, -1.2, 0.6, 2.9, null, 5.3, null, 5.7]).filter(
            ({ time }) => time.getUTCMonth() !== 4,
        ),
    },
    irregular: {
        name: 'Irregular observations',
        unit: 'million yen',
        data: [
            { time: new Date(Date.UTC(2025, 0, 1)), value: 1200 },
            { time: new Date(Date.UTC(2025, 1, 15)), value: 1260 },
            { time: new Date(Date.UTC(2025, 5, 1)), value: 1190 },
            { time: new Date(Date.UTC(2025, 5, 20)), value: 1310 },
            { time: new Date(Date.UTC(2025, 11, 1)), value: 1280 },
        ],
    },
    large: {
        name: 'Large values',
        unit: 'yen',
        data: monthly(2025, [
            48_210_000_000, 52_900_000_000, 61_350_000_000, 58_040_000_000, 73_660_000_000, 69_120_000_000,
            81_470_000_000, 94_500_000_000, 88_230_000_000, 102_780_000_000, 97_310_000_000, 115_960_000_000,
        ]),
    },
    empty: {
        name: 'Nothing observed',
        unit: '%',
        data: monthly(2025, [null, null, null]),
    },
};

export type DatasetKey = SingleKey | 'regions' | 'mixed';

export const datasets = {
    ...Object.fromEntries(
        Object.entries(single).map(([id, { name, data, ...rest }]) => [id, { ...rest, series: [{ id, name, data }] }]),
    ),
    regions: { unit: 'million yen', series: regions },
    mixed: { unit: '%', series: mixed },
} as Readonly<Record<DatasetKey, Dataset>>;

/** Name and color of the first series of a dataset, which the page lets readers change. */
export const firstSeries = (key: DatasetKey) => {
    const { name = '', color = '' } = datasets[key].series[0] ?? {};
    return { name, color };
};

export type LabelOrientation = NonNullable<TimeAxisOptions['labelOrientation']>;

/** Which series are shown, and in which order. */
export type Arrangement = 'all' | 'reversed' | 'without-first';

export interface Settings {
    readonly key: DatasetKey;
    /** Name of the first series. */
    readonly name: string;
    /** Color of the first series. The chart picks one when it is empty. */
    readonly color: string;
    readonly arrangement: Arrangement;
    readonly labelOrientation: LabelOrientation;
}

export const chartOptions = ({ key, name, color, arrangement, labelOrientation }: Settings): LineChartOptions => {
    const { unit, series, observationInterval } = datasets[key];
    const all = series.map((item, index) =>
        index === 0 ? { ...item, name: name || item.name, ...(color && { color }) } : item,
    );
    const arranged = { all, reversed: [...all].reverse(), 'without-first': all.length > 1 ? all.slice(1) : all };
    return {
        series: arranged[arrangement],
        valueAxis: { unit },
        ...(labelOrientation === 'slanted' && { timeAxis: { labelOrientation } }),
        ...(observationInterval && { observationInterval }),
    };
};
