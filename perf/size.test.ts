import { describe, expect, it } from 'vitest';
import { budget } from '../e2e/perf-budget.ts';
import { checkSizes, judgeSizes, type ChartName } from './size.ts';

const pair = (core: number, react: number) => ({ core: { gzipBytes: core }, react: { gzipBytes: react } });
const limit = budget.sizeGzipBytes;
const comboLimit = budget.comboSizeGzipBytes;
const sparklineLimit = budget.sparklineSizeGzipBytes;
const all = (overrides: Partial<Record<ChartName, ReturnType<typeof pair>>> = {}) => ({
    line: pair(1, 1),
    bar: pair(1, 1),
    combo: pair(1, 1),
    sparkline: pair(1, 1),
    ...overrides,
});
const failed = (sizes: Parameters<typeof judgeSizes>[0]) => judgeSizes(sizes).filter(({ ok }) => !ok).map(({ name }) => name);

describe('judgeSizes', () => {
    it('passes a size below the limit and a size equal to it', () => {
        expect(failed(all({ line: pair(limit - 1, limit), bar: pair(limit, limit), combo: pair(comboLimit, comboLimit - 1) }))).toEqual([]);
    });

    it('fails a line or bar chart above 25 KiB', () => {
        expect(failed(all({ line: pair(limit, limit + 1), bar: pair(limit + 1, limit) }))).toEqual(['react (line)', 'core (bar)']);
    });

    it('fails a combined chart above 30 KiB, and not one between 25 and 30 KiB', () => {
        expect(failed(all({ combo: pair(comboLimit + 1, limit + 1) }))).toEqual(['core (combo)']);
        expect(judgeSizes(all({ combo: pair(1, comboLimit + 1) })).find(({ ok }) => !ok)?.message).toContain('over the limit');
    });

    it('fails a size that was not measured', () => {
        for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(failed(all({ combo: pair(bad, 1000) })), String(bad)).toEqual(['core (combo)']);
        }
        expect(judgeSizes(all({ line: pair(Number.NaN, 1000) }))[0]?.message).toContain('could not be measured');
    });

    it('uses limits that are given', () => {
        expect(judgeSizes({ line: pair(100, 101) }, { line: 100, bar: 100, combo: 100 }).map(({ ok }) => ok)).toEqual([true, false]);
    });

    it('fails a sparkline above 5 KiB, and passes one equal to it', () => {
        expect(failed(all({ sparkline: pair(sparklineLimit, sparklineLimit + 1) }))).toEqual(['react (sparkline)']);
    });

    it('fails a sparkline that was not measured', () => {
        expect(failed(all({ sparkline: pair(0, 1) }))).toEqual(['core (sparkline)']);
    });

    it('reports a chart that no limit is given for, without judging its size', () => {
        const verdicts = judgeSizes({ sparkline: pair(comboLimit * 10, 4096) }, {});
        expect(verdicts.map(({ ok, limitBytes }) => [ok, limitBytes])).toEqual([
            [true, undefined],
            [true, undefined],
        ]);
        expect(verdicts[1]?.message).toBe('react (sparkline): 4.00 KiB gzipped, no limit agreed');
    });

    it('limits what a package adds to the sizes that the maintainer agreed on', () => {
        expect(limit).toBe(25 * 1024);
        expect(comboLimit).toBe(30 * 1024);
        expect(sparklineLimit).toBe(5 * 1024);
    });
});

describe('checkSizes', () => {
    it('exits with 0 when every chart is within its limit', async () => {
        expect((await checkSizes(() => Promise.resolve(all({ line: pair(limit, 1), combo: pair(comboLimit, 1) })))).exitCode).toBe(0);
    });

    it.each<ChartName>(['line', 'bar', 'combo', 'sparkline'])('exits with 1 when the %s chart is over its limit', async (chart) => {
        const result = await checkSizes(() => Promise.resolve(all({ [chart]: pair(1, comboLimit + 1) })));
        expect(result.exitCode).toBe(1);
        expect(result.lines.join('\n')).toContain(`NG: react (${chart})`);
    });

    it('exits with 1 when a chart was not measured at all', async () => {
        const result = await checkSizes(() => Promise.resolve({ line: pair(1, 1), bar: pair(1, 1), sparkline: pair(1, 1) }));
        expect(result.exitCode).toBe(1);
        expect(result.lines.join('\n')).toContain('could not be measured');
        const without = await checkSizes(() => Promise.resolve({ line: pair(1, 1), bar: pair(1, 1), combo: pair(1, 1) }));
        expect(without.lines.join('\n')).toContain('NG: core (sparkline): the size could not be measured');
    });

    it('exits with 1 when the measurement throws', async () => {
        const result = await checkSizes(() => Promise.reject(new Error('the build is missing')));
        expect(result.exitCode).toBe(1);
        expect(result.lines.join('\n')).toContain('the build is missing');
    });
});
