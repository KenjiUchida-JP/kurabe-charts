import { describe, expect, it } from 'vitest';
import { checkSource } from './source.ts';

const commit = 'c'.repeat(40);
const head = 'd'.repeat(40);

const PULL_REQUEST_SUITE = 50;
const SCHEDULE_SUITE = 60;
let lastId = 0;
const run = (name: string, conclusion: string | null = 'success', app = 15368, suite = PULL_REQUEST_SUITE) => ({
    id: (lastId += 1),
    name,
    conclusion,
    app: { id: app },
    check_suite: { id: suite },
});

const pull = (change: Record<string, unknown> = {}) => ({
    number: 7,
    merged_at: '2027-01-01T00:00:00Z',
    merge_commit_sha: commit,
    base: { ref: 'main' },
    head: { ref: 'develop', sha: head, repo: { full_name: 'KenjiUchida-JP/kurabe-charts' } },
    ...change,
});

/** The answers of GitHub for a tag on a release that was merged into main and passed the checks. */
const answers = (): Record<string, unknown> => ({
    'git/ref/tags/v0.1.0': { object: { type: 'commit', sha: commit } },
    [`compare/${commit}...main`]: { status: 'identical' },
    [`commits/${commit}/pulls`]: [pull()],
    [`git/commits/${commit}`]: { tree: { sha: 'tree' } },
    [`git/commits/${head}`]: { tree: { sha: 'tree' } },
    [`actions/runs?head_sha=${head}&event=pull_request&per_page=100`]: { total_count: 1, workflow_runs: [{ check_suite_id: PULL_REQUEST_SUITE }] },
    [`commits/${head}/check-runs?per_page=100`]: { total_count: 2, check_runs: [run('check'), run('inspect')] },
});

const check = (changes: Record<string, unknown> = {}, local = commit) => {
    const known = { ...answers(), ...changes };
    return checkSource('v0.1.0', local, (path) => (path in known ? Promise.resolve(known[path]) : Promise.reject(new Error(`404 ${path}`))));
};

describe('checkSource', () => {
    it('accepts the merge commit of a release into main', async () => {
        expect(await check()).toEqual({ problems: [], pullRequest: 7 });
    });

    it('accepts an annotated tag, and a tag that main has moved past', async () => {
        const result = await check({
            'git/ref/tags/v0.1.0': { object: { type: 'tag', sha: 'a' } },
            'git/tags/a': { object: { type: 'commit', sha: commit } },
            [`compare/${commit}...main`]: { status: 'ahead' },
        });

        expect(result.problems).toEqual([]);
    });

    it.each([
        ['a scheduled run of the same name failed', [run('inspect', 'failure', 15368, SCHEDULE_SUITE), run('check'), run('inspect')]],
        ['an older run of the pull request was cancelled', [run('check', 'cancelled'), run('check'), run('inspect')]],
    ])('accepts the release when %s', async (_name, runs) => {
        const result = await check({ [`commits/${head}/check-runs?per_page=100`]: { total_count: runs.length, check_runs: [...runs].reverse() } });

        expect(result.problems).toEqual([]);
    });

    it.each([
        [
            'only a scheduled run succeeded',
            { [`commits/${head}/check-runs?per_page=100`]: { total_count: 2, check_runs: [run('check'), run('inspect', 'success', 15368, SCHEDULE_SUITE)] } },
            /inspect/,
        ],
        [
            'the newest run of a required check failed',
            { [`commits/${head}/check-runs?per_page=100`]: { total_count: 3, check_runs: [run('check'), run('inspect'), run('inspect', 'failure')] } },
            /inspect/,
        ],
        ['not every workflow run was listed', { [`actions/runs?head_sha=${head}&event=pull_request&per_page=100`]: { total_count: 2, workflow_runs: [{ check_suite_id: PULL_REQUEST_SUITE }] } }, /listed/],
        ['GitHub has no such tag', { 'git/ref/tags/v0.1.0': undefined }, /tag/],
        ['the commit is not on main', { [`compare/${commit}...main`]: { status: 'diverged' } }, /not on main/],
        ['the commit is newer than main', { [`compare/${commit}...main`]: { status: 'behind' } }, /not on main/],
        ['no pull request made the commit', { [`commits/${commit}/pulls`]: [] }, /pull request/],
        ['the pull request was merged into develop', { [`commits/${commit}/pulls`]: [pull({ base: { ref: 'develop' } })] }, /pull request/],
        ['the commit is only a part of the pull request', { [`commits/${commit}/pulls`]: [pull({ merge_commit_sha: head })] }, /pull request/],
        ['the pull request is not merged', { [`commits/${commit}/pulls`]: [pull({ merged_at: null })] }, /pull request/],
        [
            'the pull request came from a fork',
            { [`commits/${commit}/pulls`]: [pull({ head: { ref: 'develop', sha: head, repo: { full_name: 'someone/kurabe-charts' } } })] },
            /pull request/,
        ],
        ['the merged files are not the ones that CI checked', { [`git/commits/${head}`]: { tree: { sha: 'other' } } }, /differ/],
        ['a required check is missing', { [`commits/${head}/check-runs?per_page=100`]: { total_count: 1, check_runs: [run('check')] } }, /inspect/],
        ['a required check failed', { [`commits/${head}/check-runs?per_page=100`]: { total_count: 2, check_runs: [run('check', 'failure'), run('inspect')] } }, /check/],
        ['a required check is still running', { [`commits/${head}/check-runs?per_page=100`]: { total_count: 2, check_runs: [run('check', null), run('inspect')] } }, /check/],
        ['another app reported the check', { [`commits/${head}/check-runs?per_page=100`]: { total_count: 2, check_runs: [run('check', 'success', 1), run('inspect')] } }, /check/],
        ['not every check was listed', { [`commits/${head}/check-runs?per_page=100`]: { total_count: 101, check_runs: [run('check'), run('inspect')] } }, /listed/],
    ])('refuses when %s', async (_name, changes, message) => {
        expect((await check(changes)).problems.join('\n')).toMatch(message);
    });

    it('refuses when another commit is checked out', async () => {
        expect((await check({}, head)).problems.join('\n')).toMatch(/checked out/);
    });

    it.each(Object.keys(answers()))('refuses when GitHub cannot answer %s', async (path) => {
        const known = answers();
        const result = await checkSource('v0.1.0', commit, (asked) => (asked === path ? Promise.reject(new Error('offline')) : Promise.resolve(known[asked])));

        expect(result.problems).not.toEqual([]);
    });
});
