export const repository = 'KenjiUchida-JP/kurabe-charts';

const REQUIRED_CHECKS = ['check', 'inspect'] as const;
const GITHUB_ACTIONS = 15368;

interface GitObject {
    readonly object: { readonly type: string; readonly sha: string };
}
interface Pull {
    readonly number: number;
    readonly merged_at: string | null;
    readonly merge_commit_sha: string | null;
    readonly base: { readonly ref: string };
    readonly head: { readonly ref: string; readonly sha: string; readonly repo: { readonly full_name: string } | null };
}
interface CheckRuns {
    readonly total_count: number;
    readonly check_runs: readonly {
        readonly id: number;
        readonly name: string;
        readonly conclusion: string | null;
        readonly app: { readonly id: number } | null;
        readonly check_suite: { readonly id: number };
    }[];
}
interface WorkflowRuns {
    readonly total_count: number;
    readonly workflow_runs: readonly { readonly check_suite_id: number }[];
}

export interface Source {
    readonly problems: readonly string[];
    readonly pullRequest: number | undefined;
}

/**
 * Checks that a tag on GitHub names the commit that is checked out, and that this commit is a release: the merge commit of a pull request
 * into main whose files are the ones that passed the required checks. `get` reads a path of the repository from the GitHub API.
 * Anything that cannot be read is a problem.
 */
export const checkSource = async (tag: string, commit: string, get: (path: string) => Promise<unknown>): Promise<Source> => {
    const problems: string[] = [];
    const attempt = async (what: string, action: () => Promise<void>): Promise<void> => {
        try {
            await action();
        } catch (error) {
            problems.push(`${what} could not be checked: ${error instanceof Error ? error.message : String(error)}`);
        }
    };

    await attempt(`The tag ${tag}`, async () => {
        let { object } = (await get(`git/ref/tags/${tag}`)) as GitObject;
        if (object.type === 'tag') ({ object } = (await get(`git/tags/${object.sha}`)) as GitObject);
        if (object.type !== 'commit' || object.sha !== commit) {
            problems.push(`The tag ${tag} on GitHub names ${object.sha}, but ${commit} is checked out.`);
        }
    });

    await attempt('Whether the commit is on main', async () => {
        const { status } = (await get(`compare/${commit}...main`)) as { status: string };
        if (status !== 'identical' && status !== 'ahead') problems.push(`${commit} is not on main.`);
    });

    let pull: Pull | undefined;
    await attempt('The release pull request', async () => {
        const pulls = (await get(`commits/${commit}/pulls`)) as readonly Pull[];
        pull = pulls.find(
            ({ merged_at, merge_commit_sha, base, head }) =>
                merged_at !== null && merge_commit_sha === commit && base.ref === 'main' && head.repo?.full_name === repository,
        );
        if (pull === undefined) problems.push(`${commit} is not the merge commit of a pull request of this repository into main.`);
    });
    if (pull === undefined) return { problems, pullRequest: undefined };
    const { number, head } = pull;

    await attempt('Whether the checks ran on the same files', async () => {
        const treeOf = async (sha: string): Promise<string> => ((await get(`git/commits/${sha}`)) as { tree: { sha: string } }).tree.sha;
        if ((await treeOf(commit)) !== (await treeOf(head.sha))) {
            problems.push(`The files of ${commit} differ from the last commit of pull request #${String(number)}, so its checks say nothing about them.`);
        }
    });

    await attempt('The required checks', async () => {
        // The same commit is the tip of develop, where the scheduled workflows run checks of the same names. Only the runs for a pull request count.
        const workflows = (await get(`actions/runs?head_sha=${head.sha}&event=pull_request&per_page=100`)) as WorkflowRuns;
        const suites = new Set(workflows.workflow_runs.map(({ check_suite_id: suite }) => suite));
        const { total_count: total, check_runs: runs } = (await get(`commits/${head.sha}/check-runs?per_page=100`)) as CheckRuns;
        if (total > runs.length || workflows.total_count > workflows.workflow_runs.length) {
            problems.push('Not every check of the release pull request was listed.');
        }
        for (const name of REQUIRED_CHECKS) {
            const [newest] = runs
                .filter((run) => run.name === name && run.app?.id === GITHUB_ACTIONS && suites.has(run.check_suite.id))
                .sort((a, b) => b.id - a.id);
            if (newest === undefined) problems.push(`The required check "${name}" did not run on ${head.sha}.`);
            else if (newest.conclusion !== 'success') problems.push(`The required check "${name}" did not succeed on ${head.sha}.`);
        }
    });
    return { problems, pullRequest: number };
};
