export interface Summary {
    readonly count: number;
    readonly min: number;
    readonly median: number;
    readonly p95: number;
    readonly max: number;
}

const sorted = (values: readonly number[]): number[] => {
    if (values.length === 0) throw new RangeError('At least one value is needed.');
    return [...values].sort((a, b) => a - b);
};

/** The middle value, or the mean of the two middle values when the count is even. */
export const median = (values: readonly number[]): number => {
    const ordered = sorted(values);
    const middle = Math.floor(ordered.length / 2);
    return ordered.length % 2 === 1 ? (ordered[middle] as number) : ((ordered[middle - 1] as number) + (ordered[middle] as number)) / 2;
};

/**
 * The smallest value that is at least as large as `fraction` of the values (the nearest-rank method).
 * It is always one of the measured values, and with fewer than 20 values it is the largest.
 */
export const percentile = (values: readonly number[], fraction: number): number => {
    if (!(fraction > 0 && fraction <= 1)) throw new RangeError('fraction must be above 0 and at most 1.');
    const ordered = sorted(values);
    return ordered[Math.max(0, Math.ceil(fraction * ordered.length) - 1)] as number;
};

export const summarize = (values: readonly number[]): Summary => {
    const ordered = sorted(values);
    return {
        count: ordered.length,
        min: ordered[0] as number,
        median: median(ordered),
        p95: percentile(ordered, 0.95),
        max: ordered.at(-1) as number,
    };
};

/** The slope of the least-squares line through the points. */
export const slope = (points: readonly { readonly x: number; readonly y: number }[]): number => {
    if (points.length < 2) throw new RangeError('At least two points are needed.');
    const meanX = points.reduce((total, { x }) => total + x, 0) / points.length;
    const meanY = points.reduce((total, { y }) => total + y, 0) / points.length;
    let covariance = 0;
    let variance = 0;
    for (const { x, y } of points) {
        covariance += (x - meanX) * (y - meanY);
        variance += (x - meanX) ** 2;
    }
    if (variance === 0) throw new RangeError('The x values must not all be equal.');
    return covariance / variance;
};

export interface Checkpoint {
    /** Cycles of drawing and releasing that have run since the first checkpoint. */
    readonly cycles: number;
    /** Bytes of the JavaScript heap in use after garbage collection. */
    readonly heap: number;
    readonly nodes: number;
    readonly listeners: number;
}

export interface Growth {
    readonly heapBytesPerCycle: number;
    /** The growth of the trend line from the first checkpoint to the last, which is less sensitive to one noisy checkpoint than their difference. */
    readonly heapBytesTotal: number;
    /** True if the node or the listener count differs between checkpoints. Both must be the same when everything is released. */
    readonly countsChanged: boolean;
    readonly growing: boolean;
}

/**
 * Decides whether memory keeps growing over repeated cycles.
 * The heap grows if its trend over the checkpoints adds at least `thresholdBytes` from the first checkpoint to the last.
 * The threshold has to be larger than the noise of the heap measured after garbage collection, which does not depend on the
 * number of cycles, so more cycles make a smaller leak per cycle visible. Nodes and listeners are exact, and any change is growth.
 */
export const judgeGrowth = (checkpoints: readonly Checkpoint[], thresholdBytes: number): Growth => {
    const [first] = checkpoints;
    const last = checkpoints.at(-1);
    if (!first || !last || checkpoints.length < 3) throw new RangeError('At least three checkpoints are needed.');
    const heapBytesPerCycle = slope(checkpoints.map(({ cycles, heap }) => ({ x: cycles, y: heap })));
    const heapBytesTotal = heapBytesPerCycle * (last.cycles - first.cycles);
    const countsChanged = checkpoints.some(({ nodes, listeners }) => nodes !== first.nodes || listeners !== first.listeners);
    return { heapBytesPerCycle, heapBytesTotal, countsChanged, growing: heapBytesTotal >= thresholdBytes || countsChanged };
};
