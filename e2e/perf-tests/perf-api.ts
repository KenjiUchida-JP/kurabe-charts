/** What the performance pages of the playground expose. It repeats `playground/src/perf-harness.ts`, which the tests cannot import. */
export type PerfDatasetKey = 'months1200' | 'points100k';
export type CycleMode = 'normal' | 'retain' | 'forget';

export interface PageSample {
    readonly call: number;
    readonly shown: number;
}

export interface PerfApi {
    readonly prepare: (key: PerfDatasetKey) => void;
    readonly first: (warm: boolean) => Promise<PageSample>;
    readonly update: (warm: boolean) => Promise<PageSample>;
    /** A call that does nothing, which shows what the measurement itself costs. */
    readonly reference: (warm: boolean) => Promise<PageSample>;
    readonly unmount: () => Promise<void>;
    readonly cycles: (count: number, mode: CycleMode, frames: boolean) => Promise<void>;
    readonly interaction: () => Promise<number | null>;
    readonly drawnSegments: () => number | null;
    readonly drawing: () => number | null;
}

declare global {
    interface Window {
        __perf: PerfApi;
    }
}
