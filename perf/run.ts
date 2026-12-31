import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureSizes } from './size.ts';
import { judgeBudget, resultsFolder, sessionReport, type MemoryResult, type Session, type TimingResult } from './summarize.ts';

// Measures how fast the line chart is drawn and updated, whether memory keeps growing, and how large the packages are.
// Run it through `pnpm perf`, which builds first. `pnpm perf --full` is the longer measurement. See the `verify` skill for how to read it.

const root = fileURLToPath(new URL('..', import.meta.url));
const full = process.argv.includes('--full');
const mode = full ? 'full' : 'quick';

const output = (command: string, args: readonly string[]): string => {
    const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : 'unknown';
};

const sizes = await measureSizes();

const started = new Date();
const id = started.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
// The quick measurement uses Chromium only. The full one adds Firefox and WebKit, which report no memory or breakdown.
const playwrightArguments = full ? [] : ['--project', 'chromium'];
const run = spawnSync('sh', ['e2e/run.sh', ...playwrightArguments], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, E2E_CONFIG: 'playwright.perf.config.ts', PERF_MODE: mode },
});

const resultFolder = join(root, 'e2e/test-results/perf');
const read = (name: string): unknown => JSON.parse(readFileSync(join(resultFolder, name), 'utf8'));
const names = (() => {
    try {
        return readdirSync(resultFolder).filter((name) => name.endsWith('.json'));
    } catch {
        return [];
    }
})();

const session: Session = {
    id,
    mode,
    startedAt: started.toISOString(),
    exitCode: run.status ?? 1,
    commit: `${output('git', ['rev-parse', '--short', 'HEAD'])}${output('git', ['status', '--porcelain', '--', '.']) === '' ? '' : ' (with uncommitted changes)'}`,
    node: process.versions.node,
    image: (readFileSync(join(root, 'e2e/PLAYWRIGHT_IMAGE'), 'utf8').match(/:(v[^@\s]+)/)?.[1] ?? 'unknown'),
    sizes,
    environments: Object.fromEntries(
        names.filter((name) => name.startsWith('environment-')).map((name) => [name.slice('environment-'.length, -'.json'.length), read(name) as Record<string, unknown>]),
    ),
    timing: names.filter((name) => !name.startsWith('environment-') && !name.includes('-memory-')).map((name) => read(name) as TimingResult),
    memory: names.filter((name) => name.includes('-memory-')).map((name) => read(name) as MemoryResult),
};

mkdirSync(resultsFolder, { recursive: true });
const file = join(resultsFolder, `${id}.json`);
writeFileSync(file, `${JSON.stringify(session)}\n`);
console.log(`\n${sessionReport(session)}\n\nSaved to perf/results/${id}.json (not committed). Run the measurement again after some time, then \`node perf/summarize.ts\` shows the variation.`);
const over = judgeBudget(session).filter(({ ok }) => !ok);
if (over.length > 0) console.log(`\n${String(over.length)} item(s) are over the agreed limits. See "Agreed limits" above and the verify skill.`);
process.exitCode = (run.status ?? 1) || (over.length > 0 ? 1 : 0);
