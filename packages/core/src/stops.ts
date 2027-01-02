import { formatTimes } from './chart-plan.js';

/** Where a value of a line is drawn. */
export interface Mark {
    readonly x: number;
    readonly y: number;
}

export interface Reading {
    /** `null` when the value is missing, and `undefined` when the series was not observed at the place. */
    readonly value: number | null | undefined;
    /** Only a value of a line that is present has one. Bars are shown by the band of their period. */
    readonly mark?: Mark;
}

/** The places along the time axis that can be selected, from left to right. */
export interface Stops {
    readonly count: number;
    /** Identifies a place also in another drawing of the chart. Keys ascend from left to right. */
    readonly keyAt: (index: number) => number;
    readonly x: (index: number) => number;
    readonly label: (index: number) => string;
    /** Width of the place of a period, in a chart with bars. */
    readonly width?: number;
    readonly read: (series: number, index: number) => Reading;
}

interface Rows {
    readonly data: readonly { readonly time: Date; readonly value: number | null }[];
}

interface Places {
    readonly keys: readonly number[];
    /** The key of the place that a row belongs to. Later rows never have lower keys. */
    readonly keyOf: (time: Date) => number;
    readonly x: (index: number) => number;
    readonly labels: readonly string[];
    /** What a series without a row at a place has there. */
    readonly absent: null | undefined;
    readonly width?: number;
    readonly mark: (series: number, index: number, value: number) => Mark | undefined;
}

// 操作のたびに呼ぶので、行は二分探索で調べる。
const rowOf = ({ data }: Rows, keyOf: Places['keyOf'], key: number) => {
    let low = 0;
    let high = data.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const row = data[middle] as Rows['data'][number];
        const found = keyOf(row.time);
        if (found === key) return row;
        if (found < key) low = middle + 1;
        else high = middle - 1;
    }
    return undefined;
};

export const createStops = (series: readonly Rows[], { keys, keyOf, x, labels, absent, mark, width }: Places): Stops => ({
    ...(width !== undefined && { width }),
    count: keys.length,
    keyAt: (index) => keys[index] as number,
    x,
    label: (index) => labels[index] as string,
    read: (item, index) => {
        const row = rowOf(series[item] as Rows, keyOf, keys[index] as number);
        const value = row ? row.value : absent;
        const at = typeof value === 'number' ? mark(item, index, value) : undefined;
        return at ? { value, mark: at } : { value };
    },
});

/**
 * Writes times as the time axis does when it shows all of `among`. A single time keeps its whole date, which a year or a
 * month alone would hide.
 */
export const exactLabels = (times: readonly Date[], among = times): string[] => {
    const labels = formatTimes(times, among);
    const [only] = times;
    if (times.length === 1 && only && (labels[0]?.length ?? 0) < 10) labels[0] = only.toISOString().slice(0, 10);
    return labels;
};

/** One place for every time of any series, for a chart that places values by their times. */
export const timeStops = (
    series: readonly Rows[],
    x: (time: number) => number,
    y: (series: number, value: number) => number,
): Stops => {
    const times = [...new Set(series.flatMap(({ data }) => data.map(({ time }) => time.getTime())))].sort((a, b) => a - b);
    const at = (index: number) => x(times[index] as number);
    return createStops(series, {
        keys: times,
        keyOf: (time) => time.getTime(),
        x: at,
        labels: exactLabels(times.map((time) => new Date(time))),
        // 別の時刻の値を、この時刻の値として示さない。
        absent: undefined,
        mark: (item, index, value) => ({ x: at(index), y: y(item, value) }),
    });
};
