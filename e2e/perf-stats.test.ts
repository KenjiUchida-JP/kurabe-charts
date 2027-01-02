import { describe, expect, it } from 'vitest';
import { judgeGrowth, median, percentile, slope, summarize } from './perf-stats.ts';

describe('median', () => {
    it('takes the middle value of an odd count and the mean of the middle two of an even count', () => {
        expect(median([5, 1, 3])).toBe(3);
        expect(median([4, 1, 3, 2])).toBe(2.5);
    });

    it('does not change the input', () => {
        const values = [3, 1, 2];
        median(values);
        expect(values).toEqual([3, 1, 2]);
    });

    it('rejects an empty list', () => {
        expect(() => median([])).toThrow(RangeError);
    });
});

describe('percentile', () => {
    const values = Array.from({ length: 100 }, (_, index) => index + 1);

    it('uses the nearest rank', () => {
        expect(percentile(values, 0.95)).toBe(95);
        expect(percentile(values, 0.5)).toBe(50);
        expect(percentile(values, 1)).toBe(100);
        expect(percentile([10, 20, 30], 0.5)).toBe(20);
    });

    it('is the largest value when there are fewer than 20 values', () => {
        expect(percentile([1, 2, 3, 4, 100], 0.95)).toBe(100);
    });

    it('is not moved by values in the middle, and is moved by the largest ones', () => {
        const twenty = Array.from({ length: 20 }, (_, index) => index);
        expect(percentile(twenty, 0.95)).toBe(18);
        expect(percentile([...twenty.slice(0, 19), 1000], 0.95)).toBe(18);
        expect(percentile([...twenty.slice(0, 18), 500, 1000], 0.95)).toBe(500);
    });

    it('rejects a fraction outside the range', () => {
        expect(() => percentile([1], 0)).toThrow(RangeError);
        expect(() => percentile([1], 1.1)).toThrow(RangeError);
    });
});

describe('summarize', () => {
    it('reports the count, the range, the median and the 95th percentile', () => {
        expect(summarize([9, 1, 5, 3, 7])).toEqual({ count: 5, min: 1, median: 5, p95: 9, max: 9 });
    });
});

describe('slope', () => {
    it('finds the slope of a line', () => {
        expect(slope([{ x: 0, y: 1 }, { x: 10, y: 21 }, { x: 20, y: 41 }])).toBeCloseTo(2);
    });

    it('is not decided by one noisy point as much as by the trend', () => {
        const flat = [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 1000 }));
        expect(Math.abs(slope(flat.map((point, index) => (index === 3 ? { ...point, y: 1100 } : point))))).toBeLessThan(10);
    });

    it('rejects points that do not define a slope', () => {
        expect(() => slope([{ x: 1, y: 1 }])).toThrow(RangeError);
        expect(() => slope([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toThrow(RangeError);
    });
});

describe('judgeGrowth', () => {
    const at = (cycles: number, heap: number, nodes = 100, listeners = 10) => ({ cycles, heap, nodes, listeners });

    it('does not flag noise around a constant', () => {
        const checkpoints = [at(0, 1_000_000), at(50, 1_004_000), at(100, 998_000), at(150, 1_002_000), at(200, 1_001_000)];
        expect(judgeGrowth(checkpoints, 20_000).growing).toBe(false);
    });

    it('flags a heap that grows steadily', () => {
        const checkpoints = [0, 50, 100, 150, 200].map((cycles) => at(cycles, 1_000_000 + cycles * 500));
        const growth = judgeGrowth(checkpoints, 20_000);
        expect(growth.growing).toBe(true);
        expect(growth.heapBytesPerCycle).toBeCloseTo(500);
        expect(growth.heapBytesTotal).toBeCloseTo(100_000);
    });

    it('does not flag a heap that shrinks', () => {
        const checkpoints = [0, 50, 100, 150].map((cycles) => at(cycles, 1_000_000 - cycles * 500));
        expect(judgeGrowth(checkpoints, 20_000).growing).toBe(false);
    });

    it('flags a change in the number of nodes or listeners even when the heap is flat', () => {
        const checkpoints = [at(0, 1000), at(50, 1000), at(100, 1000, 101)];
        expect(judgeGrowth(checkpoints, 20_000)).toMatchObject({ countsChanged: true, growing: true });
        expect(judgeGrowth([at(0, 1000), at(50, 1000), at(100, 1000, 100, 11)], 20_000).countsChanged).toBe(true);
    });

    it('needs at least three checkpoints', () => {
        expect(() => judgeGrowth([at(0, 1), at(1, 2)], 1)).toThrow(RangeError);
    });
});
