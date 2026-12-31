import type { LinePoint, ObservationInterval } from './line-options.js';

/** A row whose value is present. */
export interface PresentPoint {
    readonly time: Date;
    readonly value: number;
}

/** Counts calendar months in UTC, so that adjacent months differ by one whatever the time zone of the runtime. */
export const monthNumber = (time: Date): number => time.getUTCFullYear() * 12 + time.getUTCMonth();

/**
 * Splits the rows into unbroken stretches of the line.
 * A missing value ends a stretch. With a monthly interval, so does a month that has no row.
 */
export const splitIntoStretches = (
    data: readonly LinePoint[],
    interval: ObservationInterval | undefined,
): PresentPoint[][] => {
    const stretches: PresentPoint[][] = [];
    let current: PresentPoint[] = [];
    let previous: LinePoint | undefined;

    for (const point of data) {
        const skipsMonth = interval === 'month' && previous !== undefined && monthNumber(point.time) - monthNumber(previous.time) > 1;
        if (point.value === null || skipsMonth) {
            if (current.length > 0) stretches.push(current);
            current = [];
        }
        if (point.value !== null) current.push({ time: point.time, value: point.value });
        previous = point;
    }
    if (current.length > 0) stretches.push(current);
    return stretches;
};
