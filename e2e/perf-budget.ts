const KIBIBYTE = 1024;

/**
 * The limits that the maintainer agreed on (see "性能の扱い" in docs/ARCHITECTURE.md).
 * Every check reads them from here: the size check in CI, the memory test, and the judgment that `pnpm perf` prints.
 */
export const budget = {
    /** What a package adds to an application that draws lines only or bars only, gzipped, with D3 and without React. Equal to the limit passes. */
    sizeGzipBytes: 25 * KIBIBYTE,
    /** The same for an application that draws combined charts of bars and lines. */
    comboSizeGzipBytes: 30 * KIBIBYTE,
    /** Growth of the JavaScript heap over a run of drawing and removing. Node and listener counts must not change at all. */
    heapGrowthBytes: 256 * KIBIBYTE,
    /** The datasets of the performance measurement whose heap growth `heapGrowthBytes` limits. */
    heapDatasets: ['months1200', 'points100k'],
    /** 95th percentile of the time until the main thread has finished the frame, in milliseconds. */
    frameMs: { months1200: 16.7, points100k: 100 },
    /** 95th percentile of the time from a click until the result is presented, in milliseconds. */
    presentedMs: { months1200: 100, points100k: 200 },
} as const;
