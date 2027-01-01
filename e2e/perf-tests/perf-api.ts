/** What the performance pages of the playground expose. It repeats `playground/src/perf-harness.ts`, which the tests cannot import. */
export type PerfDatasetKey = 'months1200' | 'points100k' | 'lines5x1200' | 'bars7x10' | 'combo7x40' | 'sparklines200';
export type CycleMode = 'normal' | 'retain' | 'forget';

export interface PageSample {
    readonly call: number;
    readonly shown: number;
}

export interface Description {
    /** Charts or sparklines that one drawing makes. */
    readonly charts: number;
    readonly series: number;
    /** Rows of one series. */
    readonly rows: number;
    readonly containerWidth: number;
}

export interface Drawn {
    readonly charts: number;
    readonly segments: number;
    readonly width: number;
    readonly symbols: number;
}

export interface Sweep {
    readonly firstMove: PageSample;
    readonly moves: readonly PageSample[];
    readonly intervals: readonly number[];
    readonly places: number;
}

export interface PerfApi {
    readonly prepare: (key: PerfDatasetKey) => Description;
    readonly first: (warm: boolean) => Promise<PageSample>;
    readonly update: (warm: boolean) => Promise<PageSample>;
    /** A call that does nothing, which shows what the measurement itself costs. */
    readonly reference: (warm: boolean) => Promise<PageSample>;
    readonly unmount: () => Promise<void>;
    readonly cycles: (count: number, mode: CycleMode, frames: boolean, pointer: boolean) => Promise<void>;
    /** Moves the pointer over the chart once per frame. */
    readonly sweep: (moves: number) => Promise<Sweep>;
    readonly interaction: () => Promise<number | null>;
    readonly drawn: () => Drawn;
    readonly drawing: () => number;
}

declare global {
    interface Window {
        __perf: PerfApi;
    }
}
