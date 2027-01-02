import { describe, expect, it } from 'vitest';
import { shareTicks, type Extent } from './combo-axes.js';

const stepsOf = (ticks: readonly number[]) => ticks.slice(1).map((value, index) => value - (ticks[index] ?? 0));
const isRoundStep = (step: number) => /^[125]$/.test(step.toExponential(6).replace(/\.?0*e.*$/, ''));

const EXTENTS: readonly Extent[] = [
    [0, 1200],
    [0, 1],
    [-300, 600],
    [-1000, 0],
    [-1, 100],
    [-100, 1],
    [40, 45],
    [0.4, 3],
    [-8, -2],
    [2, 8],
    [-0.00012, 0.0004],
    [999_000, 1_001_000],
    [0, 94_500_000_000],
];

describe('tick values of two value axes that share their grid lines', () => {
    const pairs = EXTENTS.flatMap((left) => EXTENTS.map((right) => [left, right] as const));

    it.each([2, 5, 12, 40])('covers both ranges with the same number of round steps for about %i lines', (count) => {
        for (const [left, right] of pairs) {
            const [leftTicks, rightTicks] = shareTicks(left, right, count);
            const name = `${String(left)} and ${String(right)}`;

            expect(leftTicks.length, name).toBe(rightTicks.length);
            expect(leftTicks.length - 1, name).toBeGreaterThanOrEqual(2);
            expect(leftTicks.length - 1, name).toBeLessThanOrEqual(count + 1);
            for (const [[lowest, highest], ticks] of [[left, leftTicks], [right, rightTicks]] as const) {
                const [step = NaN] = stepsOf(ticks);
                const tolerance = step * 1e-6;
                expect(ticks[0], name).toBeLessThanOrEqual(lowest + tolerance);
                expect(ticks.at(-1), name).toBeGreaterThanOrEqual(highest - tolerance);
                expect(isRoundStep(step), `step ${String(step)} of ${name}`).toBe(true);
                for (const other of stepsOf(ticks)) expect(other / step, name).toBeCloseTo(1, 6);
            }
        }
    });

    it.each([2, 5, 12])('never puts the two zeros at different heights for about %i lines', (count) => {
        for (const [left, right] of pairs) {
            const [leftZero, rightZero] = shareTicks(left, right, count).map((ticks) => ticks.indexOf(0));
            const name = `${String(left)} and ${String(right)}`;
            if (leftZero !== -1 && rightZero !== -1) expect(leftZero, name).toBe(rightZero);
            const hasZero = ([lowest, highest]: Extent) => lowest <= 0 && highest >= 0;
            if (hasZero(left) && hasZero(right)) {
                expect(leftZero, name).toBeGreaterThanOrEqual(0);
                expect(rightZero, name).toBeGreaterThanOrEqual(0);
            }
        }
    });

    it.each([
        ['values that differ in their last digits', [1e20, 1e20 + 16_384]],
        ['huge values', [1e300, 1.7e300]],
        ['values close to zero', [1e-300, 2e-300]],
    ] as const)('ends with ticks for %s', (_, extent) => {
        const [left, right] = shareTicks(extent, [0, 1], 5);

        expect(left.length).toBe(right.length);
        expect(left.every(Number.isFinite)).toBe(true);
    });

    it('does not add zero to an axis whose values are far from it', () => {
        const [, right] = shareTicks([0, 1200], [40, 45], 5);
        expect(right[0]).toBeGreaterThanOrEqual(35);
    });

    it('does not extend an axis of positive values below zero unless the zeros need it', () => {
        expect(shareTicks([0, 1200], [40, 45], 5)[0][0]).toBe(0);
        expect(shareTicks([0, 1200], [2, 8], 5)[0][0]).toBe(0);
        expect(shareTicks([0, 1200], [-2, 8], 5)[0][0]).toBeLessThan(0);
    });
});
