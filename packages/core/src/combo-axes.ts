/** Lowest and highest value that an axis must include. */
export type Extent = readonly [lowest: number, highest: number];

const FACTORS = [1, 2, 5];
/** Steps that are tried above the smallest one. They are needed until both axes can have zero at the same height. */
const LARGER_STEPS = 8;
const EPSILON = 1e-9;

interface Step {
    readonly factor: number;
    readonly exponent: number;
}

/** A value of `units` steps, without the error that multiplying by a number such as 0.1 would add. */
const inSteps = (units: number, { factor, exponent }: Step): number =>
    exponent < 0 ? (units * factor) / 10 ** -exponent : units * factor * 10 ** exponent;

/** Steps of 1, 2 or 5 times a power of ten, from the smallest that is not below `minimum`. */
const roundSteps = (minimum: number): Step[] => {
    const exponent = Math.floor(Math.log10(minimum));
    return Array.from({ length: LARGER_STEPS + FACTORS.length }, (_, index) => ({
        factor: FACTORS[index % FACTORS.length] as number,
        exponent: exponent + Math.floor(index / FACTORS.length),
    }))
        .filter((step) => inSteps(1, step) >= minimum * (1 - EPSILON))
        .slice(0, LARGER_STEPS);
};

/** One way to give an axis `intervals` equal steps that cover its extent. */
interface Candidate {
    readonly step: Step;
    /** Number of steps from zero to the lowest tick. */
    readonly start: number;
    /** Share of the axis that the extent takes. */
    readonly fill: number;
    /** Ticks below zero on an axis of positive values, or above zero on one of negative values. */
    readonly foreign: number;
    /** How much more room is left on one side of the extent than on the other. */
    readonly offCenter: number;
}

/** Costs that add up over two axes. The first that differs decides. */
const costsOf = ({ fill, foreign, offCenter }: Candidate): number[] => [-fill, foreign, offCenter];
const compare = (first: readonly number[], second: readonly number[]): number => {
    const index = first.findIndex((cost, position) => Math.abs(cost - (second[position] ?? 0)) > EPSILON);
    return index === -1 ? 0 : (first[index] ?? 0) - (second[index] ?? 0);
};

/** The best way to scale an axis for every height that zero can have on it, with -1 for a zero that is not on the axis. */
const candidatesByZero = ([lowest, highest]: Extent, intervals: number): Map<number, Candidate> => {
    const best = new Map<number, Candidate>();
    for (const step of roundSteps((highest - lowest) / intervals)) {
        const size = inSteps(1, step);
        const [low, high] = [lowest / size, highest / size];
        const lowestStart = Math.ceil(high - EPSILON) - intervals;
        // 値が非常に大きいと 1 を足しても変わらないことがあるので、回数を決めて回す。
        for (let offset = 0; offset <= intervals; offset += 1) {
            const start = lowestStart + offset;
            if (start > Math.floor(low + EPSILON)) break;
            const candidate: Candidate = {
                step,
                start,
                fill: (high - low) / intervals,
                foreign: lowest >= 0 ? Math.max(0, -start) : highest <= 0 ? Math.max(0, start + intervals) : 0,
                offCenter: Math.abs(low - start - (start + intervals - high)),
            };
            const zero = start <= 0 && start + intervals >= 0 ? -start : -1;
            const known = best.get(zero);
            if (!known || compare(costsOf(candidate), costsOf(known)) < 0) best.set(zero, candidate);
        }
    }
    return best;
};

/**
 * Tick values of two axes on the same grid lines: both lists have the same length, and each rises by a round step.
 * Zero is never at two different heights. Each extent must be wider than zero, and `count` is the number of steps to aim at.
 */
export const shareTicks = (left: Extent, right: Extent, count: number): [number[], number[]] => {
    let chosen: { costs: number[]; intervals: number; sides: [Candidate, Candidate] } | undefined;
    for (let intervals = Math.max(2, count - 1); intervals <= count + 1; intervals += 1) {
        const rightCandidates = candidatesByZero(right, intervals);
        for (const [leftZero, first] of candidatesByZero(left, intervals)) {
            for (const [rightZero, second] of rightCandidates) {
                if (leftZero !== -1 && rightZero !== -1 && leftZero !== rightZero) continue;
                const [emptiness = 0, foreign = 0, offCenter = 0] = costsOf(first).map((cost, index) => cost + (costsOf(second)[index] ?? 0));
                const costs = [emptiness, foreign, Math.abs(intervals - count), offCenter];
                if (!chosen || compare(costs, chosen.costs) < 0) chosen = { costs, intervals, sides: [first, second] };
            }
        }
    }
    const { intervals, sides } = chosen as NonNullable<typeof chosen>;
    const ticksOf = ({ step, start }: Candidate) => Array.from({ length: intervals + 1 }, (_, index) => inSteps(start + index, step));
    return [ticksOf(sides[0]), ticksOf(sides[1])];
};
