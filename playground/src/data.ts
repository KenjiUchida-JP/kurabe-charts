import type {
    BarChartOptions,
    BarSeries,
    ComboChartOptions,
    ComboSeries,
    LineChartOptions,
    LinePoint,
    LineSeries,
    ObservationInterval,
    TimeAxisOptions,
} from '@kurabe-charts/core';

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

/** Two series of the same 12 months. Only the line of the first one is cut. */
const breaks: readonly LineSeries[] = [
    {
        id: 'redefined',
        name: 'Redefined',
        data: monthly(2025, [520, 545, 560, 410, 430, 425, 450, 470, 610, 630, null, 655]),
        // The first time has no observation. The last two leave August alone between them.
        breakBefore: [new Date('2025-03-15'), new Date('2025-08-01'), new Date('2025-09-01')],
    },
    { id: 'unchanged', name: 'Unchanged', data: monthly(2025, [300, 310, 305, 320, 335, 330, 345, 350, 360, 355, 370, 380]) },
];

/** Ten years of months of one synthetic series, so that the values stand about 2 px apart in a narrow chart. */
const decade = (base: number, swing: number, phase: number, cuts: { missing?: readonly number[]; absent?: readonly number[] }): LinePoint[] =>
    monthly(
        2016,
        Array.from({ length: 120 }, (_, month) =>
            cuts.missing?.includes(month) ? null : Math.round(base + month * 1.4 + swing * Math.sin(month / 9 + phase) + 5 * Math.sin(month * 1.7 + phase)),
        ),
    ).filter((_, month) => !cuts.absent?.includes(month));

/** One series of ten years. */
const longPeriod: readonly LineSeries[] = [
    {
        id: 'decade',
        name: 'Ten years',
        // Every other month of 2019 is missing, as well as October 2020. September 2023 has no row.
        data: decade(500, 60, 0, { missing: [36, 38, 40, 42, 44, 46, 57], absent: [92] }),
        breakBefore: [new Date('2018-04-01')],
    },
];

/** Three series of the same ten years. The line of the first one is not cut. */
const longPeriodRegions: readonly LineSeries[] = [
    { id: 'north', name: 'North', data: decade(640, 35, 2, {}) },
    { id: 'south', name: 'South', data: decade(500, 50, 0, { missing: [73] }), breakBefore: [new Date('2018-04-01')] },
    { id: 'east', name: 'East', data: decade(380, 40, 4, { absent: [54] }) },
];

interface LineDataset {
    readonly chart: 'line';
    readonly unit: string;
    readonly series: readonly LineSeries[];
    readonly observationInterval?: ObservationInterval;
}

interface BarDataset {
    readonly chart: 'bar';
    /** Name of the dataset in the list. */
    readonly title: string;
    readonly unit: string;
    readonly series: readonly BarSeries[];
    readonly observationInterval?: BarChartOptions['observationInterval'];
}

/** A value for each fiscal year that ends on March 31, from 2016. */
const fiscalYears = (values: readonly (number | null)[]): BarSeries['data'] =>
    values.map((value, index) => ({ time: new Date(Date.UTC(2016 + index, 2, 31)), value }));

type BarKey = 'bar-profit' | 'bar-orders' | 'bar-plan' | 'bar-segments' | 'bar-changed' | 'bar-empty';

const bars: Readonly<Record<BarKey, BarDataset>> = {
    'bar-profit': {
        chart: 'bar',
        title: 'Bars: profit with gaps, monthly',
        unit: 'million yen',
        observationInterval: 'month',
        // March is a missing value, April is zero, July is too small for the scale, and September has no row.
        series: [
            {
                id: 'profit',
                name: 'Profit',
                data: monthly(2025, [420, 310, null, 0, -250, -120, 1, 290, 0, 530, 610, 570]).filter(({ time }) => time.getUTCMonth() !== 8),
            },
        ],
    },
    'bar-orders': {
        chart: 'bar',
        title: 'Bars: orders, 24 months',
        unit: 'orders',
        series: [{ id: 'orders', name: 'Orders', data: monthly(2024, Array.from({ length: 24 }, (_, month) => Math.round(820 + month * 11 + 160 * Math.sin(month / 2)))) }],
    },
    'bar-plan': {
        chart: 'bar',
        title: 'Bars: plan and actual, quarterly',
        unit: '%',
        series: [
            { id: 'plan', name: 'Plan', data: [3, 4.5, 4, 5].map((value, quarter) => ({ time: new Date(Date.UTC(2025, quarter * 3, 1)), value })) },
            { id: 'actual', name: 'Actual', color: '#008080', data: [3.6, 2.8, -1.2, null].map((value, quarter) => ({ time: new Date(Date.UTC(2025, quarter * 3, 1)), value })) },
        ],
    },
    'bar-segments': {
        chart: 'bar',
        title: 'Bars: seven segments, 10 years',
        unit: 'million yen',
        observationInterval: 'year',
        // Every series has one year without a value and one year at zero. The last two series fall below zero.
        series: ['Retail', 'Foods', 'Energy', 'Logistics', 'Finance', 'Travel', 'Media'].map((name, index) => ({
            id: name.toLowerCase(),
            name,
            data: fiscalYears(
                Array.from({ length: 10 }, (_, year) => {
                    if (year === index + 1) return null;
                    if (year === (index + 5) % 10) return 0;
                    return Math.round(460 - index * 60 + year * 9 + 70 * Math.sin(year * 1.3 + index * 2)) * (index > 4 && year > 5 ? -1 : 1);
                }),
            ),
        })),
    },
    'bar-changed': {
        chart: 'bar',
        title: 'Bars: fiscal years with a changed closing date',
        unit: 'million yen',
        series: [
            {
                id: 'sales',
                name: 'Sales',
                data: ['2018-03-31', '2019-03-31', '2019-12-31', '2020-12-31', '2021-12-31'].map((date, index) => ({ time: new Date(date), value: [940, 1010, 780, 990, 1120][index] ?? null })),
            },
        ],
    },
    'bar-empty': {
        chart: 'bar',
        title: 'Bars: only missing values',
        unit: '%',
        series: [{ id: 'nothing', name: 'Nothing observed', data: monthly(2025, [null, null, null]) }],
    },
};

interface ComboDataset {
    readonly chart: 'combo';
    /** Name of the dataset in the list. */
    readonly title: string;
    readonly unit: string;
    readonly rightUnit: string;
    readonly series: readonly ComboSeries[];
    readonly observationInterval?: ComboChartOptions['observationInterval'];
}

const monthEnds = (values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(2025, month + 1, 0)), value }));

type ComboKey = 'combo-margin' | 'combo-profit' | 'combo-segments' | 'combo-dense' | 'combo-units' | 'combo-planned' | 'combo-decimals';

const combos: Readonly<Record<ComboKey, ComboDataset>> = {
    'combo-margin': {
        chart: 'combo',
        title: 'Combined: revenue and margin, monthly',
        unit: 'million yen',
        rightUnit: '%',
        observationInterval: 'month',
        // The amounts are dated at the start of each month and the ratios at its end. June has no ratio.
        series: [
            {
                type: 'bar',
                axis: 'left',
                id: 'revenue',
                name: 'Revenue',
                data: monthly(2025, [1200, 1260, 1180, 1340, 1290, 1420, 1380, 1460, 1510, 1470, 1580, 1660]),
            },
            {
                type: 'line',
                axis: 'right',
                id: 'margin',
                name: 'Margin',
                data: monthEnds([4.2, 3.1, 1.4, -0.8, -2.5, null, 0.6, 2.9, 4.8, 5.3, 6.1, 5.7]),
            },
        ],
    },
    'combo-profit': {
        chart: 'combo',
        title: 'Combined: profit and equity ratio',
        unit: 'million yen',
        rightUnit: '%',
        observationInterval: 'month',
        // March has no profit, April is zero, July is too small for the scale, and September has no row. The ratios stay far from zero.
        series: [
            {
                type: 'bar',
                axis: 'left',
                id: 'profit',
                name: 'Profit',
                data: monthly(2025, [420, 310, null, 0, -250, -120, 1, 290, 0, 530, 610, 570]).filter(({ time }) => time.getUTCMonth() !== 8),
            },
            {
                type: 'line',
                axis: 'right',
                id: 'equity',
                name: 'Equity ratio',
                data: monthly(2025, [41.2, 41.8, 42.5, 42.1, 40.3, 40.8, 41, 42.2, 43.1, 43.8, 44.6, 45]),
            },
        ],
    },
    'combo-segments': {
        chart: 'combo',
        title: 'Combined: two segments and two ratios, 10 years',
        unit: 'million yen',
        rightUnit: '%',
        observationInterval: 'year',
        series: [
            { type: 'bar', axis: 'left', id: 'retail', name: 'Retail', data: fiscalYears([520, 560, 540, 610, 480, 430, 590, 650, 700, 730]) },
            { type: 'bar', axis: 'left', id: 'foods', name: 'Foods', data: fiscalYears([310, 330, 360, null, 340, 380, 400, 420, 410, 450]) },
            {
                type: 'line',
                axis: 'right',
                id: 'operating',
                name: 'Operating margin',
                // The definition changed with the fiscal year that ends in 2021.
                data: fiscalYears([6.1, 6.4, 5.8, 6.9, 3.2, -1.4, 4.1, 5.5, 6, 6.6]),
                breakBefore: [new Date('2021-01-01')],
            },
            { type: 'line', axis: 'right', id: 'equity', name: 'Equity ratio', data: fiscalYears([38, 40, 41, null, 39, null, 42, 44, 45, 47]) },
        ],
    },
    'combo-dense': {
        chart: 'combo',
        title: 'Combined: ten years of months with cuts',
        unit: 'million yen',
        rightUnit: 'points',
        observationInterval: 'month',
        series: [
            { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: decade(640, 35, 2, {}) },
            {
                type: 'line',
                axis: 'right',
                id: 'index',
                name: 'Index',
                data: decade(500, 60, 0, { missing: [36, 38, 40, 42, 44, 46, 57], absent: [92] }),
                breakBefore: [new Date('2018-04-01')],
            },
        ],
    },
    'combo-units': {
        chart: 'combo',
        title: 'Combined: two lines of different units',
        unit: 'yen',
        rightUnit: 'times',
        series: [
            {
                type: 'line',
                axis: 'left',
                id: 'price',
                name: 'Share price',
                data: monthly(2025, [3120, 3240, 3180, 3350, 3410, 3290, 3380, 3520, 3610, 3480, 3700, 3820]),
            },
            {
                type: 'line',
                axis: 'right',
                id: 'multiple',
                name: 'Price to earnings',
                data: monthly(2025, [14.2, 14.8, 14.1, 15.6, 16.2, null, 15.1, 15.9, 16.4, 15.2, 16.8, 17.3]),
            },
        ],
    },
    'combo-planned': {
        chart: 'combo',
        title: 'Combined: amounts that are all missing',
        unit: 'million yen',
        rightUnit: '%',
        series: [
            { type: 'bar', axis: 'left', id: 'plan', name: 'Plan', data: monthly(2025, [null, null, null, null]) },
            { type: 'line', axis: 'right', id: 'rate', name: 'Rate', data: monthly(2025, [2.4, 3.1, 2.8, 3.6]) },
        ],
    },
    'combo-decimals': {
        chart: 'combo',
        title: 'Combined: sales in 億円 and margin',
        unit: '億円',
        rightUnit: '%',
        observationInterval: 'month',
        // The steps of both axes are smaller than one, so they need decimal places. March is missing, and April is zero.
        series: [
            { type: 'bar', axis: 'left', id: 'sales', name: 'Sales', data: monthly(2025, [1.005, 1.28, null, 0, -0.35, 1.94]) },
            { type: 'line', axis: 'right', id: 'margin', name: 'Margin', data: monthly(2025, [1.125, 0.75, 0.5, null, -0.25, 2.25]) },
        ],
    },
};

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

export type DatasetKey = SingleKey | 'regions' | 'mixed' | 'breaks' | 'decade' | 'decade-regions' | BarKey | ComboKey;

export const datasets = {
    ...Object.fromEntries(
        Object.entries(single).map(([id, { name, data, ...rest }]) => [id, { chart: 'line' as const, ...rest, series: [{ id, name, data }] }]),
    ),
    regions: { chart: 'line' as const, unit: 'million yen', series: regions },
    mixed: { chart: 'line' as const, unit: '%', series: mixed },
    breaks: { chart: 'line' as const, unit: 'million yen', series: breaks },
    decade: { chart: 'line' as const, unit: 'million yen', observationInterval: 'month', series: longPeriod },
    'decade-regions': { chart: 'line' as const, unit: 'million yen', observationInterval: 'month', series: longPeriodRegions },
    ...bars,
    ...combos,
} as Readonly<Record<DatasetKey, LineDataset | BarDataset | ComboDataset>>;

/** Name of a dataset in the list of the React page. */
export const titleOf = (key: DatasetKey): string => {
    const dataset = datasets[key];
    return dataset.chart === 'line' ? dataset.series.map(({ name }) => name).join(', ') : dataset.title;
};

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
    /** Whether a chart with lines marks every value of them. */
    readonly showPoints: boolean;
    /** Whether the values of a selected time can be read. */
    readonly tooltip: boolean;
    /** Calendar years to show up to the latest row. Without it, the chart shows all rows. */
    readonly years?: number;
    /** Decimal places of the values on the only or the left axis, and on the right one. */
    readonly digits?: number;
    readonly rightDigits?: number;
    /** A fixed width of the chart. Without one, the chart follows its container. */
    readonly chartWidth?: number;
}

/** The options of the chart to draw, with its kind. */
export type ChartChoice =
    | { readonly chart: 'line'; readonly options: LineChartOptions }
    | { readonly chart: 'bar'; readonly options: BarChartOptions }
    | { readonly chart: 'combo'; readonly options: ComboChartOptions };

export const chooseChart = ({ key, name, color, arrangement, labelOrientation, showPoints, tooltip, years, digits, rightDigits, chartWidth }: Settings): ChartChoice => {
    const dataset = datasets[key];
    const latest = Math.max(...dataset.series.flatMap(({ data }) => data.map(({ time }) => time.getTime())));
    const shared = {
        valueAxis: { unit: dataset.unit, ...(digits !== undefined && { fractionDigits: digits }) },
        ...(labelOrientation === 'slanted' && { timeAxis: { labelOrientation } }),
        ...(!tooltip && { tooltip }),
        ...(years !== undefined && { timeRange: { end: new Date(latest), years } }),
        ...(chartWidth !== undefined && { width: chartWidth }),
    };
    /** Applies the name, the color and the arrangement that were chosen to the series of any kind of chart. */
    const arrange = <Series extends { readonly name: string }>(series: readonly Series[]): readonly Series[] => {
        const all = series.map((item, index) => (index === 0 ? { ...item, name: name || item.name, ...(color && { color }) } : item));
        return { all, reversed: [...all].reverse(), 'without-first': all.length > 1 ? all.slice(1) : all }[arrangement];
    };
    if (dataset.chart === 'combo') {
        const { rightUnit, observationInterval } = dataset;
        return {
            chart: 'combo',
            options: {
                ...shared,
                series: arrange(dataset.series),
                rightValueAxis: { unit: rightUnit, ...(rightDigits !== undefined && { fractionDigits: rightDigits }) },
                ...(showPoints && { showPoints }),
                ...(observationInterval && { observationInterval }),
            },
        };
    }
    return dataset.chart === 'line'
        ? {
              chart: 'line',
              options: {
                  ...shared,
                  series: arrange(dataset.series),
                  ...(showPoints && { showPoints }),
                  ...(dataset.observationInterval && { observationInterval: dataset.observationInterval }),
              },
          }
        : {
              chart: 'bar',
              options: {
                  ...shared,
                  series: arrange(dataset.series),
                  ...(dataset.observationInterval && { observationInterval: dataset.observationInterval }),
              },
          };
};
