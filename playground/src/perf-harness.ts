import { perfDatasets, type PerfDatasetKey, type Scene } from './perf-data.js';

/** How a cycle of the memory test ends. `retain` and `forget` inject a leak on purpose. */
export type CycleMode = 'normal' | 'retain' | 'forget';

/** What a cycle does to the chart after drawing it, such as opening its tooltip. */
export type Interaction = (root: Element) => void;

export interface Adapter {
    /** Prepares what an application has before it draws, such as the empty rows of a table. It draws nothing of the library. */
    readonly host: (scene: Scene) => void;
    readonly mount: (scene: Scene) => void;
    readonly update: (scene: Scene) => void;
    readonly unmount: () => void;
    /** Draws, updates and releases a chart once. `nextFrame` lets the browser run what the chart scheduled. */
    readonly cycle: (first: Scene, second: Scene, mode: CycleMode, nextFrame: () => Promise<void>, interact: Interaction) => Promise<void>;
}

export interface Sample {
    /** Milliseconds the call took, until it returned. */
    readonly call: number;
    /** Milliseconds from the start of the call until the main thread had finished the style, layout and paint of the frame. */
    readonly shown: number;
}

interface EventDuration {
    readonly name: string;
    readonly duration: number;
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
    /** Drawings with a line or bars, one for each chart or sparkline. */
    readonly charts: number;
    /** Subpaths of all paths, so that it is 0 when nothing was drawn. */
    readonly segments: number;
    /** Width of the first drawing. */
    readonly width: number;
    /** Symbols drawn on the points of lines. */
    readonly symbols: number;
}

export interface Sweep {
    /** The first move over the drawing, which also finds the places that can be selected. */
    readonly firstMove: Sample;
    readonly moves: readonly Sample[];
    /** Milliseconds between the starts of the frames, one pointer move per frame. */
    readonly intervals: readonly number[];
    /** How many different places the tooltip named. */
    readonly places: number;
}

export interface PerfApi {
    readonly prepare: (key: PerfDatasetKey) => Description;
    /** `warm` keeps the processor busy for a moment before the call, so that it runs at full speed instead of the speed it idled at. */
    readonly first: (warm: boolean) => Promise<Sample>;
    readonly update: (warm: boolean) => Promise<Sample>;
    readonly unmount: () => Promise<void>;
    /** A call that does nothing, which shows what the measurement itself costs. */
    readonly reference: (warm: boolean) => Promise<Sample>;
    /**
     * `frames: false` runs the cycles without waiting for the browser, which warms up the code quickly.
     * With `pointer`, the tooltip is opened in every cycle, so that it is released together with the chart.
     */
    readonly cycles: (count: number, mode: CycleMode, frames: boolean, pointer: boolean) => Promise<void>;
    /** Moves the pointer over the chart once per frame, for `moves` frames. The chart has to be drawn anew before. */
    readonly sweep: (moves: number) => Promise<Sweep>;
    /** Waits for the page to be idle, then returns how long the last click took until the next paint was presented, if Chromium reported it. */
    readonly interaction: () => Promise<number | null>;
    readonly drawn: () => Drawn;
    /** A number that identifies the drawn lines and bars, so that a test can tell that an update changed them. */
    readonly drawing: () => number;
}

declare global {
    interface Window {
        __perf: PerfApi;
    }
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * Runs the operation and resolves when the main thread has finished the frame that it was called in.
 * The message is handled after the rendering of the frame, because the rendering is part of the same task as the callbacks.
 */
const untilRendered = (operation: () => void): Promise<Sample> =>
    new Promise((resolve) => {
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

/**
 * Runs the operation at the start of a frame and resolves when the main thread has finished that frame.
 * Starting at the start of a frame leaves out the wait for the next frame, which varies from 0 to 16.7 ms at 60 Hz.
 * The time to rasterize and present the frame is not included.
 */
const measure = (operation: () => void, warm: boolean): Promise<Sample> =>
    new Promise((resolve) => {
        requestAnimationFrame(() => {
            if (warm) spin();
            void untilRendered(operation).then(resolve);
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

/** Golden ratio. Steps of it never repeat, and each one lands far from the one before. */
const STRIDE = 0.618_034;

/**
 * Sends the event that a mouse sends, at a share of the width of the drawing. It skips the hit test of the browser,
 * and everything that the chart does with the event runs as for a real pointer.
 */
const movePointer = (svg: Element, share: number): void => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    const position = { clientX: left + width * (0.1 + 0.8 * share), clientY: top + height * 0.6 };
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerType: 'mouse', ...position }));
};

const sizeOfScene = (scene: Scene): Omit<Description, 'containerWidth'> => {
    if (scene.kind === 'sparklines') return { charts: scene.rows.length, series: 1, rows: scene.rows[0]?.data.length ?? 0 };
    const { series } = scene.options;
    return { charts: 1, series: series.length, rows: series[0]?.data.length ?? 0 };
};

const drawingIn = (root: ParentNode): Element => {
    const svg = root.querySelector('svg[tabindex]');
    if (!svg) throw new Error('There is no chart with a tooltip.');
    return svg;
};

export const installPerf = (adapter: Adapter): void => {
    let datasets: readonly [Scene, Scene] | undefined;
    let showing: 0 | 1 = 0;
    let mounted = false;
    const loaded = (): readonly [Scene, Scene] => {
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

    const interactions: EventDuration[] = [];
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

    const paths = (): SVGPathElement[] => [...document.querySelectorAll<SVGPathElement>('#chart svg path')];

    window.__perf = {
        prepare: (key) => {
            datasets = perfDatasets(key);
            adapter.host(datasets[0]);
            return { ...sizeOfScene(datasets[0]), containerWidth: document.querySelector('#chart')?.clientWidth ?? 0 };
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
        cycles: async (count, mode, frames, pointer) => {
            if (mounted) unmount();
            const [first, second] = loaded();
            const wait = async (): Promise<void> => {
                if (frames) await nextFrame();
            };
            const interact: Interaction = pointer
                ? (root) => {
                      movePointer(drawingIn(root), 0.5);
                      if (!root.querySelector('[data-kurabe-tooltip]')) throw new Error('The tooltip did not open.');
                  }
                : () => undefined;
            for (let cycle = 0; cycle < count; cycle += 1) await adapter.cycle(first, second, mode, wait, interact);
            await settle();
        },
        sweep: async (count) => {
            const svg = drawingIn(document.querySelector('#chart') ?? document);
            await settle();
            const move = (step: number) => () => {
                movePointer(svg, (step * STRIDE) % 1);
            };
            const place = (): string => document.querySelector('[data-kurabe-tooltip] [data-place]')?.textContent ?? '';
            await nextFrame();
            const firstMove = await untilRendered(move(1));
            const moves: Sample[] = [];
            const intervals: number[] = [];
            const places = new Set<string>();
            let previous = await nextFrame();
            for (let step = 0; step < count; step += 1) {
                // The processor is not warmed up: between the moves of a real pointer it rests for the rest of the frame.
                moves.push(await untilRendered(move(step + 2)));
                places.add(place());
                const started = await nextFrame();
                intervals.push(started - previous);
                previous = started;
            }
            places.delete('');
            return { firstMove, moves, intervals, places: places.size };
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
            let hash = 5381;
            for (const path of paths()) {
                const data = path.getAttribute('d') ?? '';
                for (let index = 0; index < data.length; index += 1) hash = (Math.imul(hash, 33) + data.charCodeAt(index)) | 0;
            }
            return hash;
        },
        drawn: () => ({
            charts: new Set(paths().map((path) => path.ownerSVGElement)).size,
            segments: paths().reduce((total, path) => total + (path.getAttribute('d') ?? '').split('M').length - 1, 0),
            width: Number(document.querySelector('#chart svg')?.getAttribute('width') ?? 0),
            symbols: document.querySelectorAll('#chart [data-point-of]').length,
        }),
    };
};
