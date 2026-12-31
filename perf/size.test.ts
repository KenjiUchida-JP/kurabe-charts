import { describe, expect, it } from 'vitest';
import { budget } from '../e2e/perf-budget.ts';
import { checkSizes, judgeSizes } from './size.ts';

const sizes = (core: number, react: number) => ({ core: { gzipBytes: core }, react: { gzipBytes: react } });
const limit = budget.sizeGzipBytes;

describe('judgeSizes', () => {
    it('passes a size below the limit and a size equal to it', () => {
        expect(judgeSizes(sizes(limit - 1, limit)).map(({ ok }) => ok)).toEqual([true, true]);
    });

    it('fails a size above the limit, for the package that is over', () => {
        const [core, react] = judgeSizes(sizes(limit, limit + 1));
        expect([core?.ok, react?.ok]).toEqual([true, false]);
        expect(react?.message).toContain('over the limit');
    });

    it('fails a size that was not measured', () => {
        for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(judgeSizes(sizes(bad, 1000))[0]?.ok, String(bad)).toBe(false);
        }
        expect(judgeSizes(sizes(Number.NaN, 1000))[0]?.message).toContain('could not be measured');
    });

    it('uses a limit that is given', () => {
        expect(judgeSizes(sizes(100, 101), 100).map(({ ok }) => ok)).toEqual([true, false]);
    });

    it('limits what a package adds to 25 KiB, which the maintainer agreed on', () => {
        expect(limit).toBe(25 * 1024);
    });
});

describe('checkSizes', () => {
    it('exits with 0 when both are within the limit', async () => {
        expect((await checkSizes(() => Promise.resolve(sizes(limit, 1)))).exitCode).toBe(0);
    });

    it('exits with 1 when one is over the limit', async () => {
        const result = await checkSizes(() => Promise.resolve(sizes(1, limit + 1)));
        expect(result.exitCode).toBe(1);
        expect(result.lines.join('\n')).toContain('NG: react');
    });

    it('exits with 1 when the measurement throws', async () => {
        const result = await checkSizes(() => Promise.reject(new Error('the build is missing')));
        expect(result.exitCode).toBe(1);
        expect(result.lines.join('\n')).toContain('the build is missing');
    });
});
