import type { LineChartOptions, LinePoint, ObservationInterval, TimeAxisOptions } from '@kurabe-charts/core';

const monthly = (startYear: number, values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(startYear, month, 1)), value }));

interface Dataset {
    readonly name: string;
    readonly unit: string;
    readonly data: readonly LinePoint[];
    readonly observationInterval?: ObservationInterval;
}

export const datasets: Readonly<Record<'revenue' | 'margin' | 'gaps' | 'irregular' | 'large' | 'empty', Dataset>> = {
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

export type DatasetKey = keyof typeof datasets;

export type LabelOrientation = NonNullable<TimeAxisOptions['labelOrientation']>;

export const chartOptions = (
    key: DatasetKey,
    seriesName: string,
    labelOrientation: LabelOrientation,
): LineChartOptions => {
    const { name, unit, data, observationInterval } = datasets[key];
    return {
        series: [{ id: key, name: seriesName || name, data }],
        valueAxis: { unit },
        ...(labelOrientation === 'slanted' && { timeAxis: { labelOrientation } }),
        ...(observationInterval && { observationInterval }),
    };
};
