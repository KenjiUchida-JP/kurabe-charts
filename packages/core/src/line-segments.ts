import type { LinePoint, ObservationInterval } from './line-options.js';
import { monthNumber } from './observation-interval.js';

/** A row whose value is present. */
export interface PresentPoint {
    readonly time: Date;
    readonly value: number;
}

/**
 * Splits the rows into unbroken stretches of the line.
 * A missing value ends a stretch. With a monthly interval, so does a month that has no row.
 * A new stretch also starts with the first row at or after each time of `breakBefore`.
 */
export const splitIntoStretches = (
    data: readonly LinePoint[],
    interval: ObservationInterval | undefined,
    breakBefore: readonly Date[] = [],
): PresentPoint[][] => {
    const breaks = breakBefore.map((time) => time.getTime()).sort((a, b) => a - b);
    let nextBreak = 0;
    const stretches: PresentPoint[][] = [];
    let current: PresentPoint[] = [];
    let previous: LinePoint | undefined;

    for (const point of data) {
        const skipsMonth = interval === 'month' && previous !== undefined && monthNumber(point.time) - monthNumber(previous.time) > 1;
        let passesBreak = false;
        for (; (breaks[nextBreak] ?? Infinity) <= point.time.getTime(); nextBreak += 1) passesBreak = true;
        if (point.value === null || skipsMonth || passesBreak) {
            if (current.length > 0) stretches.push(current);
            current = [];
        }
        if (point.value !== null) current.push({ time: point.time, value: point.value });
        previous = point;
    }
    if (current.length > 0) stretches.push(current);
    return stretches;
};
