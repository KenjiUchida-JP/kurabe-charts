import type { LineChartOptions } from '@kurabe-charts/core';
import { perfDatasets, type PerfDatasetKey } from './perf-data.js';

/** How a cycle of the memory test ends. `retain` and `forget` inject a leak on purpose. */
export type CycleMode = 'normal' | 'retain' | 'forget';

export interface Adapter {
    readonly mount: (options: LineChartOptions) => void;
    readonly update: (options: LineChartOptions) => void;
    readonly unmount: () => void;
    /** Draws, updates and releases a chart once. `nextFrame` lets the browser run what the chart scheduled. */
    readonly cycle: (first: LineChartOptions, second: LineChartOptions, mode: CycleMode, nextFrame: () => Promise<void>) => Promise<void>;
}

export interface Sample {
    /** Milliseconds the call took, until it returned. */
    readonly call: number;
    /** Milliseconds from the start of the call until the main thread had finished the style, layout and paint of the frame. */
    readonly shown: number;
}

interface Interaction {
    readonly name: string;
    readonly duration: number;
}

export interface PerfApi {
    readonly prepare: (key: PerfDatasetKey) => void;
    /** `warm` keeps the processor busy for a moment before the call, so that it runs at full speed instead of the speed it idled at. */
    readonly first: (warm: boolean) => Promise<Sample>;
    readonly update: (warm: boolean) => Promise<Sample>;
    readonly unmount: () => Promise<void>;
    /** A call that does nothing, which shows what the measurement itself costs. */
    readonly reference: (warm: boolean) => Promise<Sample>;
    /** `frames: false` runs the cycles without waiting for the browser, which warms up the code quickly. */
    readonly cycles: (count: number, mode: CycleMode, frames: boolean) => Promise<void>;
    /** Waits for the page to be idle, then returns how long the last click took until the next paint was presented, if Chromium reported it. */
    readonly interaction: () => Promise<number | null>;
    /** Number of path commands in the drawn line, or `null` when there is no line. */
    readonly drawnSegments: () => number | null;
    /** A number that identifies the drawn line, so that a test can tell that an update changed it. */
    readonly drawing: () => number | null;
}

declare global {
    interface Window {
        __perf: PerfApi;
    }
}

const nextFrame = (): Promise<void> =>
    new Promise((resolve) => {
        requestAnimationFrame(() => {
            resolve();
        });
    });

/**
 * Runs the operation at the start of a frame and resolves when the main thread has finished that frame.
 * The message is handled after the rendering of the frame, because the rendering is part of the same task as the callbacks.
 * Starting at the start of a frame leaves out the wait for the next frame, which varies from 0 to 16.7 ms at 60 Hz.
 * The time to rasterize and present the frame is not included.
 */
const measure = (operation: () => void, warm: boolean): Promise<Sample> =>
    new Promise((resolve) => {
        requestAnimationFrame(() => {
            if (warm) spin();
            const start = performance.now();
            operation();
            const call = performance.now() - start;
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
                resolve({ call, shown: performance.now() - start });
                channel.port1.close();
            };
            channel.port2.postMessage(null);
        });
    });

/**
 * A processor that has been idle runs at a low clock, and ramps up within milliseconds of load. A call that takes a few
 * milliseconds is then measured at an arbitrary speed, which made the same call take up to 4 times longer in some runs.
 */
const SPIN_MS = 20;
const spin = (): void => {
    const end = performance.now() + SPIN_MS;
    while (performance.now() < end);
};

const settle = async (): Promise<void> => {
    await nextFrame();
    await nextFrame();
};

export const installPerf = (adapter: Adapter): void => {
    let datasets: readonly [LineChartOptions, LineChartOptions] | undefined;
    let showing: 0 | 1 = 0;
    let mounted = false;
    const loaded = (): readonly [LineChartOptions, LineChartOptions] => {
        if (!datasets) throw new Error('Call prepare() first.');
        return datasets;
    };

    const mount = (): void => {
        showing = 0;
        adapter.mount(loaded()[0]);
        mounted = true;
    };
    const update = (): void => {
        showing = showing === 0 ? 1 : 0;
        adapter.update(loaded()[showing]);
    };
    const unmount = (): void => {
        adapter.unmount();
        mounted = false;
    };

    const interactions: Interaction[] = [];
    const record = (entries: PerformanceEntryList): void => {
        for (const entry of entries) {
            const { interactionId } = entry as PerformanceEntry & { interactionId?: number };
            if (interactionId) interactions.push({ name: entry.name, duration: entry.duration });
        }
    };
    let observer: PerformanceObserver | undefined;
    if (PerformanceObserver.supportedEntryTypes.includes('event')) {
        observer = new PerformanceObserver((list) => {
            record(list.getEntries());
        });
        // 16 ms is the smallest threshold that browsers accept. A shorter interaction is not reported.
        // The DOM types do not list `durationThreshold`.
        observer.observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
    }

    // A small change to the page that does not touch the chart. A click on it shows how long any click takes to be presented.
    const nudge = (): void => {
        const marker = document.querySelector('#marker');
        if (marker) marker.textContent = marker.textContent === '*' ? '' : '*';
    };
    for (const [id, action] of [['mount', mount], ['update', update], ['unmount', unmount], ['nudge', nudge]] as const) {
        document.querySelector(`#${id}`)?.addEventListener('click', action);
    }

    window.__perf = {
        prepare: (key) => {
            datasets = perfDatasets(key);
        },
        first: async (warm) => {
            if (mounted) {
                unmount();
                await settle();
            }
            return measure(mount, warm);
        },
        update: async (warm) => {
            if (!mounted) throw new Error('Call first() before update().');
            return measure(update, warm);
        },
        unmount: async () => {
            if (mounted) unmount();
            await settle();
        },
        reference: (warm) => measure(() => undefined, warm),
        cycles: async (count, mode, frames) => {
            if (mounted) unmount();
            const [first, second] = loaded();
            const wait = frames ? nextFrame : () => Promise.resolve();
            for (let cycle = 0; cycle < count; cycle += 1) await adapter.cycle(first, second, mode, wait);
            await settle();
        },
        interaction: async () => {
            // Chromium reports an interaction after the frame that follows it has been presented.
            for (let wait = 0; wait < 5 && interactions.length === 0; wait += 1) {
                await nextFrame();
                await new Promise((resolve) => setTimeout(resolve, 20));
                if (observer) record(observer.takeRecords());
            }
            const longest = interactions.reduce<number | null>((most, { duration }) => (most === null ? duration : Math.max(most, duration)), null);
            interactions.length = 0;
            return longest;
        },
        drawing: () => {
            const path = document.querySelector('#chart svg path')?.getAttribute('d');
            if (path === null || path === undefined) return null;
            let hash = 5381;
            for (let index = 0; index < path.length; index += 1) hash = (Math.imul(hash, 33) + path.charCodeAt(index)) | 0;
            return hash;
        },
        drawnSegments: () => {
            const path = document.querySelector('#chart svg path');
            return path ? (path.getAttribute('d') ?? '').split('M').length - 1 : null;
        },
    };
};
