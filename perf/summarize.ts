import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median, summarize } from '../e2e/perf-stats.ts';
import { budget } from '../e2e/perf-budget.ts';
import { judgeSizes, type Sizes } from './size.ts';

// Turns the sessions that `pnpm perf` saved into tables. Run `node perf/summarize.ts [files]` to read them again.
// With more than one session, it also shows how much the results differ between sessions.

export interface TimedSample {
    readonly call: number;
    readonly shown: number;
    readonly task?: number;
    readonly script?: number;
    readonly layout?: number;
    readonly style?: number;
}

/** What was drawn, so that a result is read together with the size of its data. */
export interface Shape {
    readonly charts: number;
    readonly series: number;
    /** Rows of one series. */
    readonly rows: number;
    readonly containerWidth: number;
    /** Width of the first drawing, which is wider than the container when bars or labels need more room. */
    readonly drawnWidth: number;
    /** Symbols drawn on the points of lines. */
    readonly symbols: number;
}

export interface TimingResult {
    readonly shape?: Shape;
    /** Load average of the last minute when the measurement of this result started. */
    readonly load?: number;
    readonly browser: string;
    readonly variant: 'core' | 'react';
    readonly dataset: string;
    readonly mode: 'quick' | 'full';
    readonly warmup: number;
    readonly first: readonly TimedSample[];
    readonly firstIdle: readonly TimedSample[];
    readonly update: readonly TimedSample[];
    readonly updateIdle: readonly TimedSample[];
    readonly slow: { readonly first: readonly TimedSample[]; readonly update: readonly TimedSample[] };
    readonly slowdown: number;
    readonly cold: readonly TimedSample[];
    readonly reference: readonly TimedSample[];
    /** Chromium only: milliseconds per call that the main thread spent on each kind of work. */
    readonly profiles?: Readonly<Record<'first' | 'update', { javascript: number; dom: number; garbage: number; other: number }>>;
    readonly presented: Readonly<Record<'first' | 'update' | 'nudge', readonly (number | null)[]>>;
}

export interface TooltipCondition {
    /** How many times slower the main thread was made. 1 is the machine as it is. */
    readonly rate: number;
    /** The first move over a new drawing, which also finds the places that can be selected. */
    readonly firstMove: TimedSample;
    /** The work of the later moves, one per frame. */
    readonly moves: readonly TimedSample[];
    /** Milliseconds between the starts of the frames during the moves. */
    readonly intervals: readonly number[];
    /** How many different places the tooltip showed. */
    readonly places: number;
}

export interface TooltipResult {
    readonly browser: string;
    readonly variant: 'core' | 'react';
    readonly dataset: string;
    readonly mode: 'quick' | 'full';
    readonly load?: number;
    readonly conditions: readonly TooltipCondition[];
}

export interface MemoryResult {
    readonly load?: number;
    readonly variant: 'core' | 'react';
    readonly dataset: string;
    readonly cycleMode: 'normal' | 'retain' | 'forget';
    readonly thresholdBytes: number;
    readonly checkpoints: readonly { readonly cycles: number; readonly heap: number; readonly nodes: number; readonly listeners: number }[];
    readonly growth: { readonly heapBytesPerCycle: number; readonly heapBytesTotal: number; readonly countsChanged: boolean; readonly growing: boolean };
}

export interface Session {
    readonly id: string;
    readonly mode: 'quick' | 'full';
    readonly startedAt: string;
    /** 0 when every test passed. A session of a failed run is kept, but it is not compared with the others. */
    readonly exitCode: number;
    readonly commit: string;
    readonly node: string;
    readonly image: string;
    readonly sizes: Sizes;
    readonly environments: Readonly<Record<string, Record<string, unknown>>>;
    readonly timing: readonly TimingResult[];
    readonly memory: readonly MemoryResult[];
    /** Sessions saved before the tooltip was measured have none. */
    readonly tooltip?: readonly TooltipResult[];
    /** The charts that were measured, when not all of them were. */
    readonly only?: string;
    /** How long the measurement in the container took, with preparing it. */
    readonly seconds?: number;
}

const ms = (value: number): string => (value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2));
const kib = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KiB`;
const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
const table = (header: readonly string[], rows: readonly (readonly string[])[]): string =>
    [row(header), row(header.map(() => '---')), ...rows.map(row)].join('\n');

const operations: readonly (readonly [string, (result: TimingResult) => readonly TimedSample[]])[] = [
    ['first display', (result) => result.first],
    ['first display, processor idle before', (result) => result.firstIdle],
    ['first display, page just loaded', (result) => result.cold],
    ['first display, 4 times slower main thread', (result) => result.slow.first],
    ['data update', (result) => result.update],
    ['data update, processor idle before', (result) => result.updateIdle],
    ['data update, 4 times slower main thread', (result) => result.slow.update],
    ['no-op (floor)', (result) => result.reference],
];

const cell = (values: readonly number[]): { median: number; p95: number; count: number } => {
    const { median: middle, p95, count } = summarize(values);
    return { median: middle, p95, count };
};

export const timingTable = (session: Session): string =>
    table(
        ['browser', 'chart', 'data', 'operation', 'call median', 'call p95', 'frame median', 'frame p95', 'n'],
        session.timing.flatMap((result) =>
            operations.flatMap(([label, samples]) => {
                if (samples(result).length === 0) return [];
                const call = cell(samples(result).map(({ call: value }) => value));
                const frame = cell(samples(result).map(({ shown }) => shown));
                return [[result.browser, result.variant, result.dataset, label, ms(call.median), ms(call.p95), ms(frame.median), ms(frame.p95), String(frame.count)]];
            }),
        ),
    );

/** A frame that started more than one and a half frames of 60 Hz after the one before it came late. */
const LATE_FRAME_MS = 25;

const conditionName = (rate: number): string => (rate === 1 ? 'as it is' : `${String(rate)} times slower main thread`);

export const tooltipTable = (session: Session): string =>
    table(
        ['browser', 'chart', 'data', 'condition', 'first move', 'move median', 'move p95', 'interval median', 'interval p95', 'interval max', 'late frames', 'n'],
        (session.tooltip ?? []).flatMap((result) =>
            result.conditions.map(({ rate, firstMove, moves, intervals }) => {
                const work = cell(moves.map(({ shown }) => shown));
                const between = summarize(intervals);
                return [
                    result.browser,
                    result.variant,
                    result.dataset,
                    conditionName(rate),
                    ms(firstMove.shown),
                    ms(work.median),
                    ms(work.p95),
                    ms(between.median),
                    ms(between.p95),
                    ms(between.max),
                    String(intervals.filter((value) => value > LATE_FRAME_MS).length),
                    String(between.count),
                ];
            }),
        ),
    );

export const shapeTable = (session: Session): string =>
    table(
        ['browser', 'chart', 'data', 'charts', 'series', 'rows', 'container width', 'drawn width', 'symbols'],
        session.timing.flatMap(({ browser, variant, dataset, shape }) =>
            shape
                ? [[browser, variant, dataset, ...[shape.charts, shape.series, shape.rows, shape.containerWidth, shape.drawnWidth, shape.symbols].map(String)]]
                : [],
        ),
    );

/** A click that Chromium did not report took less than 16 ms. It is counted as 16 ms, which is the upper bound. */
const UNREPORTED = 16;

export const presentedTable = (session: Session): string =>
    table(
        ['chart', 'data', 'click', 'median', 'p95', 'max', 'under 16 ms', 'n'],
        session.timing
            .filter(({ browser }) => browser === 'chromium')
            .flatMap((result) =>
                (['nudge', 'first', 'update'] as const).map((key) => {
                    const values = result.presented[key];
                    const { median: middle, p95, max } = summarize(values.map((value) => value ?? UNREPORTED));
                    const label = key === 'nudge' ? 'one character (floor)' : key === 'first' ? 'draw' : 'update';
                    return [result.variant, result.dataset, label, ms(middle), ms(p95), ms(max), String(values.filter((value) => value === null).length), String(values.length)];
                }),
            ),
    );

/**
 * The time of the main thread in a call, from the counters of the browser. The call includes a short busy moment that warms up the
 * processor, so what a call that does nothing took is taken off. Layout and style are separate counters, and `other` is the rest.
 */
export const breakdownTable = (session: Session): string =>
    table(
        ['chart', 'data', 'operation', 'main thread', 'script', 'layout', 'style', 'other (paint, ...)'],
        session.timing
            .filter(({ browser }) => browser === 'chromium')
            .flatMap((result) => {
                const typical = (samples: readonly TimedSample[], name: 'task' | 'script' | 'layout' | 'style') => median(samples.map((sample) => sample[name] ?? 0));
                return (['first', 'update'] as const).map((key) => {
                    const [task, script, layout, style] = (['task', 'script', 'layout', 'style'] as const).map((name) =>
                        Math.max(0, typical(result[key], name) - typical(result.reference, name)),
                    ) as [number, number, number, number];
                    return [result.variant, result.dataset, key === 'first' ? 'draw' : 'update', ms(task), ms(script), ms(layout), ms(style), ms(Math.max(0, task - script - layout - style))];
                });
            }),
    );

/**
 * What the main thread runs during a call, from a profile of the same calls with the processor not warmed up.
 * DOM calls are the functions that the browser provides for working with the page, and JavaScript is every other function.
 * The profile also holds time that is not part of the call, such as waiting for the frame, so only these three are shown.
 */
export const profileTable = (session: Session): string =>
    table(
        ['chart', 'data', 'operation', 'JavaScript', 'DOM calls', 'garbage collection'],
        session.timing
            .filter(({ browser, profiles }) => browser === 'chromium' && profiles !== undefined)
            .flatMap((result) =>
                (['first', 'update'] as const).map((key) => {
                    const { javascript, dom, garbage } = result.profiles?.[key] ?? { javascript: 0, dom: 0, garbage: 0 };
                    return [result.variant, result.dataset, key === 'first' ? 'draw' : 'update', ms(javascript), ms(dom), ms(garbage)];
                }),
            ),
    );

export const memoryTable = (session: Session): string =>
    table(
        ['chart', 'data', 'cycles', 'kept after removal', 'heap first', 'heap last', 'trend over the run', 'nodes', 'listeners', 'judged'],
        session.memory.map((result) => {
            const [first] = result.checkpoints;
            const last = result.checkpoints.at(-1);
            if (!first || !last) throw new Error('A memory result has no checkpoints.');
            const range = (from: number, to: number) => (from === to ? String(from) : `${String(from)} -> ${String(to)}`);
            return [
                result.variant,
                result.dataset,
                String(last.cycles),
                { normal: 'no', retain: 'yes, on purpose', forget: 'container dropped without destroy' }[result.cycleMode],
                kib(first.heap),
                kib(last.heap),
                `${result.growth.heapBytesTotal >= 0 ? '+' : ''}${kib(result.growth.heapBytesTotal)}`,
                range(first.nodes, last.nodes),
                range(first.listeners, last.listeners),
                result.growth.growing ? 'growing' : 'not growing',
            ];
        }),
    );

export const sizeTable = (sizes: Sizes): string =>
    table(
        ['package', 'dist .js', 'dist .d.ts', 'files', 'tarball', 'added to an app: minified', 'gzip', 'brotli'],
        [
            ...(['core', 'react'] as const).map((name) => {
                const { published, added } = sizes[name];
                return [
                    name,
                    kib(published.javascriptBytes),
                    kib(published.declarationBytes),
                    String(published.files),
                    kib(published.tarballBytes),
                    kib(added.minifiedBytes),
                    kib(added.gzipBytes),
                    kib(added.brotliBytes),
                ];
            }),
            // The packages are the same, so only what each chart adds to an application differs.
            ...(['bar', 'combo', 'sparkline'] as const).flatMap((chart) =>
                (['core', 'react'] as const).flatMap((name) => {
                    const added = sizes[chart]?.[name];
                    return added ? [[`${name} (${chart} chart)`, '', '', '', '', kib(added.minifiedBytes), kib(added.gzipBytes), kib(added.brotliBytes)]] : [];
                }),
            ),
            ['(D3 functions only)', '', '', '', '', kib(sizes.d3Only.minifiedBytes), kib(sizes.d3Only.gzipBytes), kib(sizes.d3Only.brotliBytes)],
        ],
    );

export interface Verdict {
    readonly item: string;
    readonly value: string;
    readonly limit: string;
    /** `undefined` when no limit has been agreed on, so that the measured value is only reported. */
    readonly ok: boolean | undefined;
}

const NOT_AGREED = 'not agreed';

/** The limit of a dataset, or `undefined` for a dataset that no limit has been agreed on for. See e2e/perf-budget.ts. */
const limitOf = (limits: Readonly<Record<string, number>>, dataset: string): number | undefined => (Object.hasOwn(limits, dataset) ? limits[dataset] : undefined);

interface Sweep {
    readonly name: string;
    readonly dataset: string;
    readonly conditions: readonly { readonly rate: number; readonly intervals: readonly number[] }[];
}

/**
 * The tooltip measurements to judge in Chromium: the ones that the session has, and the ones that it should have, with no
 * intervals where they are missing. The tooltip belongs to core, so a quick session moves the pointer with core only.
 */
const sweeps = (session: Session): Sweep[] => {
    const name = ({ variant, dataset }: { readonly variant: string; readonly dataset: string }): string => `${variant}, ${dataset}`;
    const moved = (session.tooltip ?? []).filter(({ browser }) => browser === 'chromium');
    const due = session.timing.filter(
        ({ browser, variant, dataset }) =>
            browser === 'chromium' && (session.mode === 'full' || variant === 'core') && limitOf(budget.tooltipIntervalMs, dataset) !== undefined,
    );
    const all = new Map([...moved, ...due].map((result) => [name(result), result.dataset]));
    return [...all].map(([key, dataset]) => {
        const conditions = moved.find((result) => name(result) === key)?.conditions ?? [];
        const slowdown = due.find((result) => name(result) === key)?.slowdown;
        const rates = new Set([...(slowdown === undefined ? [] : [1, slowdown]), ...conditions.map(({ rate }) => rate)]);
        return { name: key, dataset, conditions: [...rates].map((rate) => ({ rate, intervals: conditions.find((found) => found.rate === rate)?.intervals ?? [] })) };
    });
};

type Series = readonly (readonly [string, (result: TimingResult) => readonly TimedSample[]])[];

/** What the limit on the frame time judges: a processor that has rested, and a slower device. */
const slowerSeries: Series = [
    ['first display, processor idle before', (result) => result.firstIdle],
    ['data update, processor idle before', (result) => result.updateIdle],
    ['first display, 4 times slower main thread', (result) => result.slow.first],
    ['data update, 4 times slower main thread', (result) => result.slow.update],
];
/** 100,000 points are meant for a PC, so the slower main thread is not judged. */
const pcSeries: Series = [
    ['first display', (result) => result.first],
    ['data update', (result) => result.update],
    ['first display, processor idle before', (result) => result.firstIdle],
    ['data update, processor idle before', (result) => result.updateIdle],
];

/**
 * Judges a session against the agreed limits in e2e/perf-budget.ts. Time is judged in Chromium, with the 95th percentile.
 * What has no agreed limit is listed with what was measured, so that a limit can be chosen.
 * A short session has fewer than 20 values per series of 100,000 points, so its 95th percentile is the largest value and is stricter.
 */
export const judgeBudget = (session: Session): Verdict[] => {
    const verdicts: Verdict[] = [];
    /** A value that was not measured is `NaN`, and no limit is met by it. */
    const judge = (item: string, value: number, limit: number | undefined): void => {
        verdicts.push({
            item,
            value: Number.isNaN(value) ? 'not measured' : `${ms(value)} ms`,
            limit: limit === undefined ? NOT_AGREED : `${String(limit)} ms`,
            ok: limit === undefined ? undefined : value <= limit,
        });
    };
    const p95 = (values: readonly number[]) => (values.length === 0 ? Number.NaN : summarize(values).p95);
    for (const result of session.timing.filter(({ browser }) => browser === 'chromium')) {
        const { dataset, variant } = result;
        for (const [label, samples] of dataset === 'points100k' ? pcSeries : slowerSeries) {
            judge(`${variant}, ${dataset}: ${label}, frame p95`, p95(samples(result).map(({ shown }) => shown)), limitOf(budget.frameMs, dataset));
        }
        for (const key of ['first', 'update'] as const) {
            const value = p95(result.presented[key].map((time) => time ?? UNREPORTED));
            judge(`${variant}, ${dataset}: ${key === 'first' ? 'draw' : 'update'}, presented p95`, value, limitOf(budget.presentedMs, dataset));
        }
    }
    for (const { name, dataset, conditions } of sweeps(session)) {
        for (const { rate, intervals } of conditions) {
            judge(`${name}: tooltip, ${conditionName(rate)}, frame interval p95`, p95(intervals), limitOf(budget.tooltipIntervalMs, dataset));
        }
    }
    const heapJudged = (dataset: string): boolean => (budget.heapDatasets as readonly string[]).includes(dataset);
    const heapLimit = `${kib(budget.heapGrowthBytes)}, no change`;
    const removed = session.memory.filter(({ cycleMode }) => cycleMode === 'normal');
    for (const result of removed) {
        const { heapBytesTotal, countsChanged } = result.growth;
        const agreed = heapJudged(result.dataset);
        verdicts.push({
            item: `${result.variant}, ${result.dataset}: after ${String(result.checkpoints.at(-1)?.cycles)} cycles, heap growth, nodes and listeners`,
            value: `${kib(heapBytesTotal)}${countsChanged ? ', nodes or listeners changed' : ''}`,
            limit: agreed ? heapLimit : NOT_AGREED,
            // Nodes and listeners that are left behind are a defect, with or without a limit on the heap.
            ok: countsChanged ? false : agreed ? heapBytesTotal < budget.heapGrowthBytes : undefined,
        });
    }
    // The memory is measured in Chromium only, for every chart and variant whose time is measured there.
    for (const { browser, variant, dataset } of session.timing) {
        if (browser !== 'chromium' || !heapJudged(dataset) || removed.some((result) => result.variant === variant && result.dataset === dataset)) continue;
        verdicts.push({ item: `${variant}, ${dataset}: heap growth, nodes and listeners`, value: 'not measured', limit: heapLimit, ok: false });
    }
    const { core, react, bar, combo, sparkline } = session.sizes;
    const sizes = { line: { core: core.added, react: react.added }, ...(bar && { bar }), ...(combo && { combo }), ...(sparkline && { sparkline }) };
    for (const verdict of judgeSizes(sizes)) {
        const { name, gzipBytes, limitBytes, ok } = verdict;
        verdicts.push({
            item: `${name}: added to an app, gzip`,
            value: kib(gzipBytes),
            limit: limitBytes === undefined ? NOT_AGREED : kib(limitBytes),
            // A size that was not measured fails also without a limit.
            ok: limitBytes === undefined && ok ? undefined : ok,
        });
    }
    return verdicts;
};

const resultText = (ok: boolean | undefined): string => (ok === undefined ? 'not judged' : ok ? 'ok' : 'OVER');

export const budgetTable = (verdicts: readonly Verdict[]): string =>
    table(['item', 'measured', 'limit', 'result'], verdicts.map(({ item, value, limit, ok }) => [item, value, limit, resultText(ok)]));

const loadText = (session: Session): string => {
    const loads = [...session.timing, ...session.memory, ...(session.tooltip ?? [])].flatMap(({ load }) => (load === undefined ? [] : [load]));
    return loads.length === 0 ? '' : `\n- load average of the last minute at the start of each measurement: ${String(Math.min(...loads))} to ${String(Math.max(...loads))}`;
};

export const environmentText = (session: Session): string =>
    Object.entries(session.environments)
        .map(([browser, environment]) => `- ${browser}: ${JSON.stringify(environment)}`)
        .join('\n');

export const sessionReport = (session: Session): string =>
    [
        `## Session ${session.id} (${session.mode}${session.only ? `, only ${session.only}` : ''}, commit ${session.commit}, Node.js ${session.node}, ${session.image}${session.seconds === undefined ? '' : `, measured in ${String(session.seconds)} s`})`,
        '### Environment',
        `${environmentText(session)}${loadText(session)}`,
        '### What was drawn',
        shapeTable(session),
        '### Time in milliseconds',
        timingTable(session),
        '### Time until a click was presented, in milliseconds (Chromium)',
        presentedTable(session),
        '### Where the main thread spends the time of a call, median in milliseconds (Chromium)',
        breakdownTable(session),
        '### Work during a call, by kind, mean in milliseconds (Chromium)',
        profileTable(session),
        '### Moving the pointer over a chart with a tooltip, in milliseconds',
        tooltipTable(session),
        '### Memory',
        memoryTable(session),
        '### Size',
        sizeTable(session.sizes),
        '### Agreed limits',
        budgetTable(judgeBudget(session)),
    ].join('\n\n');

/** The range of a value across sessions, relative to its mean. */
const spread = (values: readonly number[]): string => {
    const mean = values.reduce((total, value) => total + value, 0) / values.length;
    const range = Math.max(...values) - Math.min(...values);
    return mean === 0 ? '0%' : `${((range / mean) * 100).toFixed(0)}%`;
};

interface Row {
    readonly cells: readonly string[];
    readonly medians: readonly number[];
    readonly p95s: readonly number[];
}

/** The measurements of one session, under a name that is the same in every session that measured them. */
const timesOf = (session: Session): Map<string, { readonly cells: readonly string[]; readonly values: readonly number[] }> => {
    const times = new Map<string, { cells: readonly string[]; values: readonly number[] }>();
    const add = (cells: readonly string[], values: readonly number[]) => {
        if (values.length > 0) times.set(cells.join('|'), { cells, values });
    };
    for (const result of session.timing) {
        for (const [label, samples] of operations) {
            if (!label.startsWith('no-op')) add([result.browser, result.variant, result.dataset, label], samples(result).map(({ shown }) => shown));
        }
    }
    for (const result of session.tooltip ?? []) {
        for (const { rate, moves, intervals } of result.conditions) {
            const name = [result.browser, result.variant, result.dataset];
            add([...name, `tooltip move, ${conditionName(rate)}`], moves.map(({ shown }) => shown));
            add([...name, `tooltip frame interval, ${conditionName(rate)}`], intervals);
        }
    }
    return times;
};

const timeRows = (sessions: readonly Session[]): Row[] => {
    const all = sessions.map(timesOf);
    const names = new Map(all.flatMap((times) => [...times].map(([name, { cells }]) => [name, cells] as const)));
    return [...names].flatMap(([name, cells]) => {
        const matches = all.flatMap((times) => {
            const found = times.get(name);
            return found ? [cell(found.values)] : [];
        });
        return matches.length < 2
            ? []
            : [{ cells: [String(matches.length), ...cells], medians: matches.map(({ median: value }) => value), p95s: matches.map(({ p95 }) => p95) }];
    });
};

const memoryRows = (mode: string, sessions: readonly Session[]): string[][] => {
    const runs = new Map<string, { cells: readonly string[]; growth: MemoryResult['growth'][] }>();
    for (const { variant, dataset, cycleMode, growth } of sessions.flatMap(({ memory }) => memory)) {
        const cells = [variant, dataset, cycleMode === 'normal' ? 'no' : cycleMode];
        const run = runs.get(cells.join('|')) ?? { cells, growth: [] };
        run.growth.push(growth);
        runs.set(cells.join('|'), run);
    }
    return [...runs.values()]
        .filter(({ growth }) => growth.length >= 2)
        .map(({ cells, growth }) => [
            mode,
            String(growth.length),
            ...cells,
            growth.map(({ heapBytesTotal }) => kib(heapBytesTotal)).join(' / '),
            growth.some(({ countsChanged }) => countsChanged) ? 'changed' : 'unchanged',
        ]);
};

export const variationTable = (sessions: readonly Session[]): string => {
    const times: string[][] = [];
    const memory: string[][] = [];
    // The 95th percentile of 12 values is the largest of them, and of 40 values it is not, so sessions of different length are not mixed.
    for (const mode of ['quick', 'full'] as const) {
        const same = sessions.filter((session) => session.mode === mode && session.exitCode === 0);
        for (const { cells, medians, p95s } of timeRows(same)) {
            times.push([mode, ...cells, medians.map(ms).join(' / '), spread(medians), p95s.map(ms).join(' / '), spread(p95s)]);
        }
        memory.push(...memoryRows(mode, same));
    }
    if (times.length === 0) return 'Not enough sessions: it needs two successful sessions of the same length (`pnpm perf` or `pnpm perf --full`).';
    return [
        table(['run', 'sessions', 'browser', 'chart', 'data', 'operation', 'frame median per session', 'spread', 'frame p95 per session', 'spread'], times),
        ...(memory.length === 0
            ? []
            : [table(['run', 'sessions', 'chart', 'data', 'kept after removal', 'heap growth per session', 'nodes and listeners'], memory)]),
    ].join('\n\n');
};

export const readSessions = (files: readonly string[]): Session[] =>
    files.map((file) => {
        const saved = JSON.parse(readFileSync(file, 'utf8')) as Omit<Session, 'exitCode'> & { exitCode?: number };
        return { ...saved, exitCode: saved.exitCode ?? 0 };
    }).sort((a, b) => a.id.localeCompare(b.id));

export const resultsFolder = resolve(fileURLToPath(new URL('.', import.meta.url)), 'results');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const arguments_ = process.argv.slice(2);
    const saved = existsSync(resultsFolder) ? readdirSync(resultsFolder).filter((name) => name.endsWith('.json')) : [];
    const files = arguments_.length > 0 ? arguments_ : saved.map((name) => join(resultsFolder, name));
    const sessions = readSessions(files);
    if (sessions.length === 0) {
        console.error('No sessions found in perf/results. Run `pnpm perf` first.');
        process.exit(1);
    }
    for (const session of sessions) console.log(`${sessionReport(session)}\n`);
    if (sessions.length > 1) console.log(`## Variation between sessions\n\n${variationTable(sessions)}`);
}
