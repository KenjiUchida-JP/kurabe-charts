import { describe, expect, it } from 'vitest';
import { budget } from '../e2e/perf-budget.ts';
import { judgeBudget, memoryTable, sessionReport, timingTable, variationTable, type Session, type TimedSample, type TimingResult } from './summarize.ts';

const samples = (values: readonly number[]): TimedSample[] => values.map((value) => ({ call: value / 2, shown: value }));

const timing = (scale: number): TimingResult => ({
    browser: 'chromium',
    variant: 'core',
    dataset: 'months1200',
    mode: 'quick',
    warmup: 2,
    first: samples([1, 2, 3, 4, 100].map((value) => value * scale)),
    firstIdle: samples([5, 6, 7, 8, 9].map((value) => value * scale)),
    update: samples([1, 1, 1, 1, 1].map((value) => value * scale)),
    updateIdle: samples([2, 2, 2, 2, 2].map((value) => value * scale)),
    slow: { first: samples([4, 5, 6, 7, 8]), update: samples([4, 5, 6, 7, 8]) },
    slowdown: 4,
    cold: samples([10, 11, 12]),
    reference: samples([0.1, 0.1, 0.1]),
    presented: { first: [16, null, 24], update: [16, 16, 24], nudge: [null, null, 16] },
});

const session = (id: string, scale: number): Session => ({
    id,
    mode: 'quick',
    startedAt: '2026-01-01T00:00:00.000Z',
    exitCode: 0,
    commit: 'abc1234',
    node: '26.0.0',
    image: 'v1.0.0-noble',
    sizes: {
        core: { published: { javascriptBytes: 2048, declarationBytes: 1024, files: 3, tarballBytes: 1536 }, added: { minifiedBytes: 4096, gzipBytes: 2048, brotliBytes: 1024 } },
        react: { published: { javascriptBytes: 2048, declarationBytes: 1024, files: 3, tarballBytes: 1536 }, added: { minifiedBytes: 4096, gzipBytes: 2048, brotliBytes: 1024 } },
        d3Only: { minifiedBytes: 2048, gzipBytes: 1024, brotliBytes: 512 },
    },
    environments: { chromium: { cpuModel: 'Example CPU' } },
    timing: [timing(scale)],
    memory: [
        {
            variant: 'core',
            dataset: 'months1200',
            cycleMode: 'retain',
            thresholdBytes: 1024,
            checkpoints: [
                { cycles: 0, heap: 2048, nodes: 50, listeners: 4 },
                { cycles: 10, heap: 4096, nodes: 600, listeners: 4 },
            ],
            growth: { heapBytesPerCycle: 204.8, heapBytesTotal: 2048, countsChanged: true, growing: true },
        },
    ],
});

describe('timingTable', () => {
    it('reports the median and the 95th percentile of the time until the frame', () => {
        const table = timingTable(session('a', 1));
        expect(table).toContain('| chromium | core | months1200 | first display | 1.50 | 50.0 | 3.00 | 100 | 5 |');
        expect(table).toContain('first display, 4 times slower main thread');
        expect(table).toContain('data update, 4 times slower main thread');
    });
});

describe('memoryTable', () => {
    it('shows the change in nodes and says whether memory is growing', () => {
        const table = memoryTable(session('a', 1));
        expect(table).toContain('50 -> 600');
        expect(table).toContain('| growing |');
    });
});

describe('variationTable', () => {
    it('shows the median and the 95th percentile of each session, and how far apart they are', () => {
        const table = variationTable([session('a', 1), session('b', 2)]);
        expect(table).toContain('| 3.00 / 6.00 | 67% |');
    });

    it('does not compare a failed session or a session of another length', () => {
        const failed = { ...session('b', 2), exitCode: 1 };
        const full = { ...session('c', 2), mode: 'full' as const };
        expect(variationTable([session('a', 1), failed, full])).toContain('Not enough sessions');
    });
});

describe('sessionReport', () => {
    it('has every section', () => {
        const report = sessionReport(session('a', 1));
        for (const heading of ['### Environment', '### Time in milliseconds', '### Memory', '### Size']) expect(report).toContain(heading);
        expect(report).toContain('Example CPU');
    });
});

describe('judgeBudget', () => {
    const over = (session: Session) => judgeBudget(session).filter(({ ok }) => !ok).map(({ item }) => item);

    it('passes a session within the limits, and judges every series that the limits name', () => {
        const verdicts = judgeBudget(session('a', 1));
        expect(verdicts.filter(({ ok }) => !ok)).toEqual([]);
        expect(verdicts.some(({ item }) => item.includes('4 times slower main thread'))).toBe(true);
        expect(verdicts.some(({ item }) => item.includes('presented p95'))).toBe(true);
        expect(verdicts.some(({ item }) => item.includes('added to an app'))).toBe(true);
    });

    it('fails a series that was not measured', () => {
        const base = session('a', 1);
        const [result] = base.timing;
        if (!result) throw new Error('the fixture has a result');
        const missing = { ...base, timing: [{ ...result, slow: { first: result.slow.first, update: [] } }] };
        expect(over(missing)).toEqual(['core, months1200: data update, 4 times slower main thread, frame p95']);
    });

    it('fails a frame time over the limit in the series with the idle processor', () => {
        expect(over(session('a', 2)).join('\n')).toContain('processor idle before, frame p95');
    });

    it('fails a size over the limit', () => {
        const small = session('a', 1);
        const added = { minifiedBytes: 1, gzipBytes: budget.sizeGzipBytes + 1, brotliBytes: 1 };
        expect(over({ ...small, sizes: { ...small.sizes, react: { ...small.sizes.react, added } } })).toEqual(['react (line): added to an app, gzip']);
        const within = { minifiedBytes: 1, gzipBytes: budget.comboSizeGzipBytes, brotliBytes: 1 };
        const over30 = { ...within, gzipBytes: budget.comboSizeGzipBytes + 1 };
        const charts = { bar: { core: added, react: within }, combo: { core: within, react: over30 } };
        expect(over({ ...small, sizes: { ...small.sizes, ...charts } })).toEqual([
            'core (bar): added to an app, gzip',
            'react (bar): added to an app, gzip',
            'react (combo): added to an app, gzip',
        ]);
    });

    it('fails memory that grew, and does not judge the run that keeps the chart on purpose', () => {
        const [kept] = session('a', 1).memory;
        if (!kept) throw new Error('the fixture has a memory result');
        expect(judgeBudget(session('a', 1)).some(({ item }) => item.includes('heap growth'))).toBe(false);
        const grown = { ...kept, cycleMode: 'normal' as const, growth: { ...kept.growth, heapBytesTotal: budget.heapGrowthBytes, countsChanged: false } };
        expect(over({ ...session('a', 1), memory: [grown] }).join('\n')).toContain('heap growth');
    });
});
