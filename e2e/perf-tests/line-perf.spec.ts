import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CDPSession, Page } from '@playwright/test';
import { judgeGrowth, summarize, type Checkpoint } from '../perf-stats.ts';
import { expect, test } from '../tests/chart-page.ts';
import { budget } from '../perf-budget.ts';
import { machineDescription } from './environment.ts';
import type { CycleMode, PageSample, PerfDatasetKey } from './perf-api.ts';

// Measures how long the line chart takes to draw and update, and whether memory keeps growing after it is removed.
// It writes the raw samples to test-results/perf. `pnpm perf` summarizes them, and the `verify` skill explains how to read them.
// It sets no limit on the times, because the limits have not been decided.

const mode = process.env['PERF_MODE'] === 'full' ? 'full' : 'quick';

interface Plan {
    /** Calls that are measured but dropped, so that the JavaScript engine has compiled the code and the caches are filled. */
    readonly warmup: number;
    readonly trials: number;
    /** Pages that are opened from nothing, each for one drawing, to measure the first drawing after a page has loaded. */
    readonly cold: number;
    /** Clicks whose time until the frame was presented is read (Chromium only). */
    readonly presented: number;
    readonly memory: {
        /** Cycles that run without waiting for the browser, so that the code is compiled before the heap is compared. */
        readonly warmupCycles: number;
        readonly checkpoints: number;
        readonly cyclesPerCheckpoint: number;
        /** A chart kept after its removal is injected on purpose, to check that the measurement finds it. */
        readonly modes: readonly CycleMode[];
    };
}

const plans: Readonly<Record<'quick' | 'full', Readonly<Record<PerfDatasetKey, Plan>>>> = {
    quick: {
        months1200: {
            warmup: 5,
            trials: 30,
            cold: 10,
            presented: 10,
            memory: { warmupCycles: 500, checkpoints: 6, cyclesPerCheckpoint: 30, modes: ['normal', 'retain'] },
        },
        points100k: {
            warmup: 2,
            trials: 12,
            cold: 5,
            presented: 6,
            memory: { warmupCycles: 10, checkpoints: 6, cyclesPerCheckpoint: 3, modes: ['normal'] },
        },
    },
    full: {
        months1200: {
            warmup: 10,
            trials: 100,
            cold: 30,
            presented: 40,
            memory: { warmupCycles: 1000, checkpoints: 10, cyclesPerCheckpoint: 100, modes: ['normal', 'retain', 'forget'] },
        },
        points100k: {
            warmup: 3,
            trials: 40,
            cold: 15,
            presented: 20,
            memory: { warmupCycles: 20, checkpoints: 8, cyclesPerCheckpoint: 10, modes: ['normal', 'retain', 'forget'] },
        },
    },
};

/** How many times slower the main thread is made for the measurement of a slower device. */
const SLOWDOWN = 4;

/** Growth of the heap over a run, in bytes, that counts as growing. See the `verify` skill for how it was chosen. */
const GROWTH_THRESHOLD = budget.heapGrowthBytes;

const variants = [
    { name: 'core', path: '/perf.html' },
    { name: 'react', path: '/perf-react.html' },
] as const;
const datasetKeys = ['months1200', 'points100k'] as const;

const outputFolder = join(import.meta.dirname, '..', 'test-results', 'perf');
const save = (name: string, content: unknown): void => {
    mkdirSync(outputFolder, { recursive: true });
    writeFileSync(join(outputFolder, `${name}.json`), `${JSON.stringify(content)}\n`);
};

const settings = { mode };

interface Timings {
    /** Milliseconds the main thread spent in each kind of work during the call and the frame after it (Chromium only). */
    readonly task?: number;
    readonly script?: number;
    readonly layout?: number;
    readonly style?: number;
}

type Sample = PageSample & Timings;

const openCdp = async (page: Page): Promise<CDPSession> => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    return cdp;
};

/** Runs garbage collection several times, because a collection can free objects that only the previous one released. */
const collectGarbage = async (cdp: CDPSession): Promise<void> => {
    for (let round = 0; round < 3; round += 1) await cdp.send('HeapProfiler.collectGarbage');
};

const metricsOf = async (cdp: CDPSession): Promise<Readonly<Record<string, number>>> => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
};

const milliseconds = (after: Readonly<Record<string, number>>, before: Readonly<Record<string, number>>, name: string): number =>
    ((after[name] ?? 0) - (before[name] ?? 0)) * 1000;

/** Functions that the browser provides for working with the page. Their time is counted as DOM work, and the time of every other function as JavaScript. */
const DOM_FUNCTIONS = new Set([
    'setAttribute', 'setAttributeNS', 'getAttribute', 'removeAttribute', 'createElementNS', 'createElement', 'createTextNode', 'append',
    'appendChild', 'insertBefore', 'replaceChildren', 'remove', 'removeChild', 'getComputedTextLength', 'getComputedStyle', 'getBBox',
    'observe', 'unobserve', 'disconnect', 'requestAnimationFrame', 'cancelAnimationFrame',
]);
const DOM_ACCESSORS = /^(get|set) (clientWidth|clientHeight|textContent|display|width|height|innerHTML)$/;

interface ProfileNode {
    readonly id: number;
    readonly callFrame: { readonly functionName: string; readonly url: string };
}

interface WorkProfile {
    /** Milliseconds per call. */
    readonly javascript: number;
    readonly dom: number;
    readonly garbage: number;
    readonly other: number;
}

/**
 * Samples where the main thread spends its time during one call, and sorts the time into JavaScript, DOM calls and garbage collection.
 * The rest of the time, such as the browser's own layout and paint, is reported as `other`.
 */
const profileCall = async (cdp: CDPSession, call: () => Promise<unknown>): Promise<WorkProfile> => {
    await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
    await cdp.send('Profiler.start');
    await call();
    const { profile } = await cdp.send('Profiler.stop');
    const nodes = new Map<number, ProfileNode>(profile.nodes.map((node) => [node.id, node]));
    const microseconds = { javascript: 0, dom: 0, garbage: 0, other: 0 };
    profile.samples?.forEach((id, index) => {
        const delta = profile.timeDeltas?.[index] ?? 0;
        const frame = nodes.get(id)?.callFrame;
        const name = frame?.functionName ?? '';
        if (name === '(idle)' || name === '(root)') return;
        if (name === '(garbage collector)') microseconds.garbage += delta;
        else if (name === '(program)') microseconds.other += delta;
        else if (frame?.url === '' && (DOM_FUNCTIONS.has(name) || DOM_ACCESSORS.test(name))) microseconds.dom += delta;
        else microseconds.javascript += delta;
    });
    return {
        javascript: microseconds.javascript / 1000,
        dom: microseconds.dom / 1000,
        garbage: microseconds.garbage / 1000,
        other: microseconds.other / 1000,
    };
};

const meanProfile = (profiles: readonly WorkProfile[]): WorkProfile => {
    const mean = (pick: (profile: WorkProfile) => number) => profiles.reduce((total, one) => total + pick(one), 0) / profiles.length;
    return { javascript: mean((one) => one.javascript), dom: mean((one) => one.dom), garbage: mean((one) => one.garbage), other: mean((one) => one.other) };
};

const open = async (page: Page, path: string, key: PerfDatasetKey): Promise<void> => {
    await page.goto(path);
    await page.evaluate((name) => {
        window.__perf.prepare(name);
    }, key);
};

test.setTimeout(240_000);

test('environment', async ({ page, browser, browserName }) => {
    await page.goto('/perf.html');
    const display = await page.evaluate(() => ({
        viewport: { width: window.innerWidth, height: window.innerHeight },
        screen: { width: window.screen.width, height: window.screen.height },
        devicePixelRatio: window.devicePixelRatio,
        reportedCores: navigator.hardwareConcurrency,
    }));
    save(`environment-${browserName}`, { browser: browserName, browserVersion: browser.version(), mode, ...display, ...machineDescription() });
});

for (const variant of variants) {
    for (const key of datasetKeys) {
        test(`${variant.name}, ${key}: draw and update`, async ({ page, browserName }) => {
            const plan = plans[mode][key];
            const cdp = browserName === 'chromium' ? await openCdp(page) : undefined;
            await open(page, variant.path, key);

            // Garbage collection is left to the browser, as it is in an application. Forcing one before every call doubles the times.
            const trial = async (operation: 'first' | 'update' | 'reference', warm: boolean): Promise<Sample> => {
                const before = cdp ? await metricsOf(cdp) : undefined;
                const sample = await page.evaluate(([name, hot]) => window.__perf[name](hot), [operation, warm] as const);
                if (!cdp || !before) return sample;
                const after = await metricsOf(cdp);
                return {
                    ...sample,
                    task: milliseconds(after, before, 'TaskDuration'),
                    script: milliseconds(after, before, 'ScriptDuration'),
                    layout: milliseconds(after, before, 'LayoutDuration'),
                    style: milliseconds(after, before, 'RecalcStyleDuration'),
                };
            };

            // `warm` runs the processor at full speed for a moment first. Without it, a call is measured at whatever speed the processor idled at.
            const series = async (operation: 'first' | 'update', warm: boolean): Promise<Sample[]> => {
                const samples: Sample[] = [];
                let drawing = await page.evaluate(() => window.__perf.drawing());
                for (let run = 0; run < plan.warmup + plan.trials; run += 1) {
                    // The chart is drawn from nothing every time, after the one that was drawn before has been removed.
                    if (operation === 'first') await page.evaluate(() => window.__perf.unmount());
                    const sample = await trial(operation, warm);
                    if (operation === 'first') expect(await page.evaluate(() => window.__perf.drawnSegments()), 'the line is drawn').toBeGreaterThan(0);
                    else {
                        const changed = await page.evaluate(() => window.__perf.drawing());
                        expect(changed, 'an update changes the line that is drawn').not.toBe(drawing);
                        drawing = changed;
                    }
                    if (run >= plan.warmup) samples.push(sample);
                }
                return samples;
            };
            const first = await series('first', true);
            const firstIdle = await series('first', false);
            // Every update changes all the values, and the chart alternates between two datasets of the same size.
            const update = await series('update', true);
            const updateIdle = await series('update', false);
            expect(await page.evaluate(() => window.__perf.drawnSegments()), 'the line is still drawn').toBeGreaterThan(0);

            // A device that is slower than this one. Chromium slows the main thread down by the rate, as Lighthouse does with 4 for a mid-range phone.
            const slow: { first: Sample[]; update: Sample[] } = { first: [], update: [] };
            if (cdp) {
                await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
                slow.first = await series('first', true);
                slow.update = await series('update', true);
                await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
            }

            // A call that does nothing, after the same busy moment. It is what the times above include besides the chart.
            const reference: Sample[] = [];
            for (let run = 0; run < plan.trials; run += 1) reference.push(await trial('reference', true));

            // Chromium also shows which kind of work the main thread did, with a profile of the same calls.
            let profiles: { first: WorkProfile; update: WorkProfile } | undefined;
            if (cdp) {
                await cdp.send('Profiler.enable');
                const calls = Math.min(plan.trials, 10);
                const firsts: WorkProfile[] = [];
                const updates: WorkProfile[] = [];
                for (let run = 0; run < calls; run += 1) {
                    await page.evaluate(() => window.__perf.unmount());
                    firsts.push(await profileCall(cdp, () => page.evaluate(() => window.__perf.first(false))));
                }
                for (let run = 0; run < calls; run += 1) updates.push(await profileCall(cdp, () => page.evaluate(() => window.__perf.update(false))));
                await cdp.send('Profiler.disable');
                profiles = { first: meanProfile(firsts), update: meanProfile(updates) };
            }

            // Chromium also reports how long a click took until the frame after it was presented, which includes the rasterizing.
            // `null` means that the click was reported as shorter than 16 ms. The nudge is a click that changes one character of the page.
            const presented: { first: (number | null)[]; update: (number | null)[]; nudge: (number | null)[] } = { first: [], update: [], nudge: [] };
            if (cdp) {
                const wait = async (): Promise<number | null> => page.evaluate(() => window.__perf.interaction());
                const clickAndWait = async (selector: string): Promise<number | null> => {
                    await page.click(selector);
                    return wait();
                };
                for (let run = 0; run < plan.presented; run += 1) presented.nudge.push(await clickAndWait('#nudge'));
                for (let run = 0; run < plan.presented; run += 1) {
                    await page.evaluate(() => window.__perf.unmount());
                    presented.first.push(await clickAndWait('#mount'));
                }
                for (let run = 0; run < plan.presented; run += 1) presented.update.push(await clickAndWait('#update'));
            }

            // Every page starts without compiled code, as a visitor's first drawing does.
            const cold: PageSample[] = [];
            for (let run = 0; run < plan.cold; run += 1) {
                const fresh = await page.context().newPage();
                await open(fresh, variant.path, key);
                cold.push(await fresh.evaluate(() => window.__perf.first(true)));
                await fresh.close();
            }

            const all = [...first, ...update, ...firstIdle, ...updateIdle];
            expect(summarize(all.map(({ shown }) => shown)).max, 'times are positive').toBeGreaterThan(0);
            save(`${browserName}-${variant.name}-${key}`, {
                browser: browserName,
                variant: variant.name,
                dataset: key,
                ...settings,
                warmup: plan.warmup,
                first,
                firstIdle,
                update,
                updateIdle,
                slow,
                slowdown: SLOWDOWN,
                cold,
                reference,
                profiles,
                presented,
            });
        });
    }
}

test.describe('memory', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'The heap can be read and collected only in Chromium.');

    for (const variant of variants) {
        for (const key of datasetKeys) {
            for (const cycleMode of plans[mode][key].memory.modes) {
                test(`${variant.name}, ${key}: memory, ${cycleMode}`, async ({ page, browserName }) => {
                    const plan = plans[mode][key].memory;
                    const cdp = await openCdp(page);
                    await open(page, variant.path, key);
                    const run = (count: number, how: CycleMode, frames: boolean) =>
                        page.evaluate(([n, m, f]) => window.__perf.cycles(n, m, f), [count, how, frames] as const);

                    const checkpoint = async (cycles: number): Promise<Checkpoint> => {
                        await collectGarbage(cdp);
                        const metrics = await metricsOf(cdp);
                        return {
                            cycles,
                            heap: metrics['JSHeapUsedSize'] ?? 0,
                            nodes: metrics['Nodes'] ?? 0,
                            listeners: metrics['JSEventListeners'] ?? 0,
                        };
                    };

                    await run(plan.warmupCycles, 'normal', false);
                    await run(1, 'normal', true);
                    const checkpoints = [await checkpoint(0)];
                    for (let index = 1; index <= plan.checkpoints; index += 1) {
                        await run(plan.cyclesPerCheckpoint, cycleMode, true);
                        checkpoints.push(await checkpoint(index * plan.cyclesPerCheckpoint));
                    }
                    const growth = judgeGrowth(checkpoints, GROWTH_THRESHOLD);
                    save(`${browserName}-${variant.name}-${key}-memory-${cycleMode}`, {
                        browser: browserName,
                        variant: variant.name,
                        dataset: key,
                        cycleMode,
                        ...settings,
                        thresholdBytes: GROWTH_THRESHOLD,
                        checkpoints,
                        growth,
                    });

                    // A chart that is released leaves nothing behind, and one that is kept after its removal is found.
                    // Dropping the page's container without calling `destroy` is reported but not judged, because it is not a defect of the library.
                    if (cycleMode === 'normal') expect(growth.growing, 'memory after repeated drawing and removal').toBe(false);
                    if (cycleMode === 'retain') expect(growth.growing, 'a chart kept after its removal must be found').toBe(true);
                });
            }
        }
    }
});
