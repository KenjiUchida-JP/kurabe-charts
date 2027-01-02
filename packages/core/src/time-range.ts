import type { TimeRange } from './chart-options.js';
import { periodNumber } from './observation-interval.js';

interface Ranged {
    readonly series: readonly { readonly data: readonly { readonly time: Date }[] }[];
    readonly observationInterval?: Parameters<typeof periodNumber>[1];
    readonly timeRange?: TimeRange;
}

const daysInMonth = (date: Date): number => {
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    return last.getUTCDate();
};

/** Goes back on the calendar in UTC. It is invalid when that is before the earliest possible date. */
const monthsBefore = (end: Date, months: number): Date => {
    const day = end.getUTCDate();
    const start = new Date(end);
    start.setUTCMonth(start.getUTCMonth() - months, 1);
    const days = daysInMonth(start);
    // 月末からは月末に戻る。2 月 28 日から 28 日に戻ると、うるう年の 2 月 29 日の行が余分に入る。
    start.setUTCDate(day === daysInMonth(end) ? days : Math.min(day, days));
    return start;
};

/** Leaves out the rows outside the time range of the options. Without a range, it returns the same options. */
export const withinTimeRange = <Options extends Ranged>(options: Options): Options => {
    const { series, timeRange, observationInterval: interval } = options;
    if (!timeRange) return options;
    const { end } = timeRange;
    const months = timeRange.months ?? timeRange.years * 12;
    // 行が月や年を表すときは、月初と月末のように日が違う系列でも同じ期間がそろうように、月や年の番号で比べる。
    const keyOf = (time: Date): number => (interval ? periodNumber(time, interval) : time.getTime());
    const last = keyOf(end);
    const before = interval ? last - (interval === 'month' ? months : months / 12) : monthsBefore(end, months).getTime();
    const isInside = ({ time }: { readonly time: Date }): boolean => {
        const key = keyOf(time);
        // 始まりが日付の範囲を超えると NaN になる。そのときは、終わりまでのすべての行を残す。
        return key <= last && !(key <= before);
    };
    return { ...options, series: series.map((item) => ({ ...item, data: item.data.filter(isInside) })) };
};
