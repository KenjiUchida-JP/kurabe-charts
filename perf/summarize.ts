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

export interface TimingResult {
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

export interface MemoryResult {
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
            ...(['bar', 'combo'] as const).flatMap((chart) =>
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
    readonly ok: boolean;
}

/**
 * Judges a session against the agreed limits in e2e/perf-budget.ts. Time is judged in Chromium, with the 95th percentile.
 * A short session has fewer than 20 values per series, so its 95th percentile is the largest value and is stricter.
 */
export const judgeBudget = (session: Session): Verdict[] => {
    const verdicts: Verdict[] = [];
    const chromium = session.timing.filter(({ browser }) => browser === 'chromium');
    /** A series that was not measured is `NaN`, and no limit is met by it. */
    const sizeOf = (samples: readonly TimedSample[]) => (samples.length === 0 ? Number.NaN : summarize(samples.map(({ shown }) => shown)).p95);
    for (const result of chromium) {
        const dataset = result.dataset as keyof typeof budget.frameMs;
        const frame: readonly (readonly [string, readonly TimedSample[]])[] =
            dataset === 'months1200'
                ? [['first display, processor idle before', result.firstIdle], ['data update, processor idle before', result.updateIdle], ['first display, 4 times slower main thread', result.slow.first], ['data update, 4 times slower main thread', result.slow.update]]
                : [['first display', result.first], ['data update', result.update], ['first display, processor idle before', result.firstIdle], ['data update, processor idle before', result.updateIdle]];
        for (const [label, samples] of frame) {
            const value = sizeOf(samples);
            verdicts.push({ item: `${result.variant}, ${result.dataset}: ${label}, frame p95`, value: Number.isNaN(value) ? 'not measured' : `${ms(value)} ms`, limit: `${String(budget.frameMs[dataset])} ms`, ok: value <= budget.frameMs[dataset] });
        }
        for (const key of ['first', 'update'] as const) {
            const value = summarize(result.presented[key].map((time) => time ?? UNREPORTED)).p95;
            verdicts.push({ item: `${result.variant}, ${result.dataset}: ${key === 'first' ? 'draw' : 'update'}, presented p95`, value: `${ms(value)} ms`, limit: `${String(budget.presentedMs[dataset])} ms`, ok: value <= budget.presentedMs[dataset] });
        }
    }
    for (const result of session.memory.filter(({ cycleMode }) => cycleMode === 'normal')) {
        const { heapBytesTotal, countsChanged } = result.growth;
        verdicts.push({
            item: `${result.variant}, ${result.dataset}: after ${String(result.checkpoints.at(-1)?.cycles)} cycles, heap growth, nodes and listeners`,
            value: `${kib(heapBytesTotal)}${countsChanged ? ', nodes or listeners changed' : ''}`,
            limit: `${kib(budget.heapGrowthBytes)}, no change`,
            ok: heapBytesTotal < budget.heapGrowthBytes && !countsChanged,
        });
    }
    const { core, react, bar, combo } = session.sizes;
    for (const verdict of judgeSizes({ line: { core: core.added, react: react.added }, ...(bar && { bar }), ...(combo && { combo }) })) {
        verdicts.push({ item: `${verdict.name}: added to an app, gzip`, value: kib(verdict.gzipBytes), limit: kib(verdict.limitBytes), ok: verdict.ok });
    }
    return verdicts;
};

export const budgetTable = (verdicts: readonly Verdict[]): string =>
    table(['item', 'measured', 'limit', 'result'], verdicts.map(({ item, value, limit, ok }) => [item, value, limit, ok ? 'ok' : 'OVER']));

export const environmentText = (session: Session): string =>
    Object.entries(session.environments)
        .map(([browser, environment]) => `- ${browser}: ${JSON.stringify(environment)}`)
        .join('\n');

export const sessionReport = (session: Session): string =>
    [
        `## Session ${session.id} (${session.mode}, commit ${session.commit}, Node.js ${session.node}, ${session.image})`,
        '### Environment',
        environmentText(session),
        '### Time in milliseconds',
        timingTable(session),
        '### Time until a click was presented, in milliseconds (Chromium)',
        presentedTable(session),
        '### Where the main thread spends the time of a call, median in milliseconds (Chromium)',
        breakdownTable(session),
        '### Work during a call, by kind, mean in milliseconds (Chromium)',
        profileTable(session),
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

export const variationTable = (sessions: readonly Session[]): string => {
    const rows: string[][] = [];
    // The 95th percentile of 12 values is the largest of them, and of 40 values it is not, so sessions of different length are not mixed.
    for (const mode of ['quick', 'full'] as const) {
        const same = sessions.filter((session) => session.mode === mode && session.exitCode === 0);
        const [reference] = same;
        if (!reference || same.length < 2) continue;
        for (const base of reference.timing) {
            const matches = same.flatMap((session) =>
                session.timing.filter(({ browser, variant, dataset }) => browser === base.browser && variant === base.variant && dataset === base.dataset),
            );
            for (const [label, samples] of operations) {
                if (label.startsWith('no-op') || samples(base).length === 0) continue;
                const perSession = matches.map((result) => cell(samples(result).map(({ shown }) => shown)));
                const medians = perSession.map(({ median: value }) => value);
                const p95s = perSession.map(({ p95 }) => p95);
                rows.push([
                    mode,
                    String(same.length),
                    base.browser,
                    base.variant,
                    base.dataset,
                    label,
                    medians.map(ms).join(' / '),
                    spread(medians),
                    p95s.map(ms).join(' / '),
                    spread(p95s),
                ]);
            }
        }
    }
    return rows.length === 0
        ? 'Not enough sessions: it needs two successful sessions of the same length (`pnpm perf` or `pnpm perf --full`).'
        : table(['run', 'sessions', 'browser', 'chart', 'data', 'operation', 'frame median per session', 'spread', 'frame p95 per session', 'spread'], rows);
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
