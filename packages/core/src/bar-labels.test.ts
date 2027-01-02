import { describe, expect, it } from 'vitest';
import { planBarChart, type BarPlan } from './bar-plan.js';
import { planComboChart } from './combo-plan.js';

/** Turns a local date and time in the zone into an instant. */
const localTimeIn = (timeZone: string) => {
    const format = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
    });
    const offsetAt = (instant: number) => {
        const parts = new Map(format.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
        const part = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? NaN;
        return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute')) - instant;
    };
    return (year: number, month: number, day: number, minutes: number) => {
        const local = Date.UTC(year, month, day, 0, minutes);
        return new Date(local - offsetAt(local - offsetAt(local)));
    };
};

type LocalDate = readonly [year: number, month: number, day: number];
const lastDayOf = (month: number) => new Date(Date.UTC(2023, month + 1, 0)).getUTCDate();
const everyDays = (days: number) => (start: number, index: number): LocalDate => [2023, start, 31 + index * days];
const everyMonths = (months: number, dayOf: (month: number) => number) => (start: number, index: number): LocalDate => {
    const month = start + index * months;
    return [2023, month, dayOf(month)];
};

const INTERVALS: readonly (readonly [string, (start: number, index: number) => LocalDate])[] = [
    ['every day', everyDays(1)],
    ['every week', everyDays(7)],
    ['every 4 weeks', everyDays(28)],
    ['every 30 days', everyDays(30)],
    ['every 31 days', everyDays(31)],
    ['every 45 days', everyDays(45)],
    ['every 13 weeks', everyDays(91)],
    ['every 365 days', everyDays(365)],
    ['on the first day of every month', everyMonths(1, () => 1)],
    ['on the last day of every month', everyMonths(1, lastDayOf)],
    ['on the 30th of every month', everyMonths(1, (month) => Math.min(30, lastDayOf(month)))],
    ['on the first day of every quarter', everyMonths(3, () => 1)],
    ['on the last day of every quarter', everyMonths(3, lastDayOf)],
    ['on the first day of every year', everyMonths(12, () => 1)],
    ['on the last day of every year', everyMonths(12, lastDayOf)],
];

/**
 * Reads the time of every bar from the text and the place of the labels alone, as a person does who counts the bars
 * between two labels. The texts are as precise as the reading: a month, or a date with its time.
 */
const readBars = ({ timeTicks, periodTicks }: Pick<BarPlan, 'timeTicks' | 'periodTicks'>): { read: string; precision: number }[] => {
    const labels = timeTicks.map(({ position, label }) => {
        const [year = '', month = '01', day = '01', hour = '00', minute = '00'] = label.split(/[- :]/);
        return {
            index: periodTicks.findIndex((tick) => Math.abs(tick - position) < 1e-6),
            label,
            month: Number(year) * 12 + Number(month) - 1,
            day: Number(day),
            instant: Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)),
        };
    });
    return periodTicks.map((_, index) => {
        const own = labels.find((label) => label.index === index);
        if (own) return { read: own.label, precision: own.label.length };

        const next = labels.findIndex((label) => label.index > index);
        const after = Math.max(1, next === -1 ? labels.length - 1 : next);
        const [from, to] = [labels[after - 1], labels[after]];
        if (!from || !to) return { read: 'nothing to count from', precision: 0 };
        const steps = to.index - from.index;
        const share = (index - from.index) / steps;
        const months = to.month - from.month;
        // 月の長さの違いは 3 日までなので、日がそれ以上違う 2 つの日付は、月ごとには見えない。
        const looksMonthly = from.label.length <= 7 || (months > 0 && months % steps === 0 && Math.abs(to.day - from.day) <= 3);
        if (!looksMonthly) {
            const text = new Date(from.instant + (to.instant - from.instant) * share).toISOString().replace('T', ' ');
            return { read: text.slice(0, from.label.length), precision: from.label.length };
        }
        const month = from.month + months * share;
        const precision = Math.min(from.label.length, 7);
        if (!Number.isInteger(month)) return { read: `between months, ${String(month)}`, precision };
        const text = `${String(Math.floor(month / 12))}-${String((month % 12) + 1).padStart(2, '0')}`;
        return { read: text.slice(0, precision), precision };
    });
};

describe('time of a bar without a label', () => {
    describe.each(['UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York', 'Pacific/Auckland'])('for dates made in %s', (zone) => {
        const localTime = localTimeIn(zone);

        it.each(INTERVALS)('can be counted from the labels next to it for rows %s', (_, dateOf) => {
            for (const minutes of [0, 23 * 60 + 59]) {
                for (let start = 0; start < 12; start += 1) {
                    for (const count of [4, 6, 13, 30]) {
                        const times = Array.from({ length: count }, (_, index) => localTime(...dateOf(start, index), minutes));
                        const series = [{ id: 'a', name: 'A', data: times.map((time) => ({ time, value: 1 })) }];
                        for (const width of [160, 260, 400, 700]) {
                            const plan = planBarChart({ series, valueAxis: { unit: 'yen' } }, { width, height: 320, canWiden: true }, (text) => text.length * 7);
                            const bars = readBars(plan);
                            const actual = times.map((time, index) => time.toISOString().replace('T', ' ').slice(0, bars[index]?.precision));

                            expect(bars.map(({ read }) => read), `${String(count)} rows from ${String(times[0]?.toISOString())} at ${String(width)} px`).toEqual(actual);
                        }
                    }
                }
            }
        });
    });
});

describe('time of a point of a line over bars', () => {
    describe.each(['UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'])('for dates made in %s', (zone) => {
        const localTime = localTimeIn(zone);

        it.each(INTERVALS)('is the time of the bar below it, and can be counted from the labels, for rows %s', (_, dateOf) => {
            for (const start of [0, 2, 9]) {
                for (const count of [4, 13, 30]) {
                    const times = Array.from({ length: count }, (_, index) => localTime(...dateOf(start, index), 0));
                    const data = times.map((time, index) => ({ time, value: index }));
                    for (const width of [260, 700]) {
                        const plan = planComboChart(
                            {
                                series: [
                                    { type: 'bar', axis: 'left', id: 'a', name: 'A', data },
                                    { type: 'line', axis: 'right', id: 'b', name: 'B', data },
                                ],
                                valueAxis: { unit: 'yen' },
                                rightValueAxis: { unit: '%' },
                            },
                            { width, height: 320, canWiden: true },
                            (text) => text.length * 7,
                        );
                        const bars = readBars(plan);
                        const name = `${String(count)} rows from ${String(times[0]?.toISOString())} at ${String(width)} px`;
                        const line = plan.series[1];
                        const path = line?.type === 'line' ? line.path : '';
                        const points = [...path.matchAll(/[ML](-?[\d.]+),/g)].map(([, x]) => Number(x));

                        expect(points.map((x) => plan.periodTicks.findIndex((tick) => Math.abs(tick - x) < 0.01)), name).toEqual(times.map((_, index) => index));
                        expect(bars.map(({ read }) => read), name).toEqual(
                            times.map((time, index) => time.toISOString().replace('T', ' ').slice(0, bars[index]?.precision)),
                        );
                    }
                }
            }
        });
    });
});
