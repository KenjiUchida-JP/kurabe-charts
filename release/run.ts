import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { integrityOf } from '../package-check/isolation.ts';
import { startLocalRegistry } from './local-registry.ts';
import { commandLine, judge, npmRegistry, publishArguments, readRegistry, type Verdict } from './registry.ts';
import { checkSource, repository } from './source.ts';

// Guards the release of both packages. It never publishes to npm: it says whether the maintainer may, and prints the command.
// docs/RELEASE.md describes the whole procedure. Every command ends with 0 only when the next step is allowed.

const root = fileURLToPath(new URL('..', import.meta.url));
const names = { core: '@kurabe-charts/core', react: '@kurabe-charts/react' } as const;
type Key = keyof typeof names;

const USAGE = `Usage:
  pnpm npm-release prepare <vX.Y.Z> --out <new folder>   check the tag and make the files to publish
  pnpm npm-release status <folder>                       ask npm what is published, and print the next step
  pnpm npm-release verify <folder> [options]             install from npm and draw the README examples
  pnpm npm-release rehearse [<folder> [options]]         run the publication against a registry on this machine
The options of verify and rehearse go to package-check, for example --no-browser.
Without a folder, rehearse makes the files itself, uses no browser and takes no options.`;

/** Written by `prepare`, and only when every check passed. */
interface Approval {
    readonly tag: string;
    readonly version: string;
    readonly commit: string;
    readonly pullRequest: number;
    readonly integrity: Record<Key, string>;
}

class Refusal extends Error {}

interface Output {
    readonly status: number;
    readonly stdout: string;
}

const run = (command: string, args: readonly string[], options: { env?: NodeJS.ProcessEnv; cwd?: string; quiet?: boolean } = {}): Promise<Output> =>
    new Promise((settle, reject) => {
        const child = spawn(command, args, {
            cwd: options.cwd ?? root,
            env: options.env ?? process.env,
            stdio: ['ignore', options.quiet === true ? 'pipe' : 'inherit', 'inherit'],
        });
        let stdout = '';
        child.stdout?.setEncoding('utf8').on('data', (text: string) => {
            stdout += text;
        });
        child.on('error', reject);
        child.on('close', (status) => settle({ status: status ?? 1, stdout }));
    });

const must = async (what: string, command: string, args: readonly string[]): Promise<void> => {
    console.log(`\n== ${what}`);
    const { status } = await run(command, args);
    if (status !== 0) throw new Refusal(`${what}: failed, or could not run (exit ${String(status)}).`);
};

const read = async (command: string, args: readonly string[]): Promise<string> => {
    const { status, stdout } = await run(command, args, { quiet: true });
    if (status !== 0) throw new Refusal(`${command} ${args.join(' ')} failed (exit ${String(status)}).`);
    return stdout.trim();
};

const versionOf = (key: Key): string =>
    (JSON.parse(readFileSync(join(root, 'packages', key, 'package.json'), 'utf8')) as { version: string }).version;

const checkTaggedCommit = async (tag: string): Promise<{ commit: string; pullRequest: number }> => {
    const commit = await read('git', ['rev-parse', 'HEAD']);
    const changes = await read('git', ['status', '--porcelain', '--untracked-files=all']);
    const { problems, pullRequest } = await checkSource(tag, commit, async (path) =>
        JSON.parse(await read('gh', ['api', `repos/${repository}/${path}`])) as unknown,
    );
    const all = [
        ...(changes === '' ? [] : ['The working tree has changes that are not in the commit.']),
        ...(Object.keys(names) as Key[]).flatMap((key) => (`v${versionOf(key)}` === tag ? [] : [`The version of ${key} is ${versionOf(key)}, not ${tag}.`])),
        ...problems,
    ];
    if (all.length > 0 || pullRequest === undefined) throw new Refusal(all.join('\n'));
    return { commit, pullRequest };
};

const integrityIn = (folder: string): Record<Key, string> => ({
    core: integrityOf(readFileSync(join(folder, 'core.tgz'))),
    react: integrityOf(readFileSync(join(folder, 'react.tgz'))),
});

const readApproval = (folder: string): Approval => {
    const path = join(folder, 'approval.json');
    if (!existsSync(path)) throw new Refusal(`${folder} was not made by "prepare".`);
    const approval = JSON.parse(readFileSync(path, 'utf8')) as Approval;
    const integrity = integrityIn(folder);
    if (integrity.core !== approval.integrity.core || integrity.react !== approval.integrity.react) {
        throw new Refusal(`The files in ${folder} are not the ones that were approved.`);
    }
    return approval;
};

const checkStillApproved = async ({ tag, commit }: Approval): Promise<void> => {
    const head = await read('git', ['rev-parse', 'HEAD']);
    if (head !== commit) throw new Refusal(`Another commit than the approved one is checked out. Run "git switch --detach ${commit}", and ask again.`);
    if ((await checkTaggedCommit(tag)).commit !== commit) throw new Refusal(`The tag ${tag} names another commit than when the files were approved.`);
};

const ask = async (registry: string, version: string, integrity: Record<Key, string>): Promise<Verdict> => {
    const [core, react] = await Promise.all((['core', 'react'] as const).map((key) => readRegistry(registry, names[key], version, integrity[key])));
    if (core === undefined || react === undefined) throw new Refusal('The registry was not asked about both packages.');
    console.log(`core ${version}: ${core.kind}. ${core.detail}\nreact ${version}: ${react.kind}. ${react.detail}`);
    return judge(core, react);
};

const prepare = async (tag: string, out: string): Promise<void> => {
    if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Refusal(`${tag} is not a version tag such as v0.1.0.`);
    if (existsSync(out) && readdirSync(out).length > 0) throw new Refusal(`${out} is not empty. Use a new folder.`);
    if (!`${resolve(out)}/`.startsWith(root)) mkdirSync(out, { recursive: true });
    else throw new Refusal('The folder must be outside the repository.');

    console.log(`== The tag ${tag}`);
    const { commit, pullRequest } = await checkTaggedCommit(tag);
    console.log(`ok: ${tag} is ${commit}, merged into main by pull request #${String(pullRequest)}, with its required checks passed.`);

    const node = `v${readFileSync(join(root, '.node-version'), 'utf8').trim()}`;
    const { packageManager } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { packageManager: string };
    const pnpm = `pnpm@${await read('pnpm', ['--version'])}`;
    if (process.version !== node || pnpm !== packageManager) {
        throw new Refusal(`Use Node.js ${node} and ${packageManager}, as CI does. These are Node.js ${process.version} and ${pnpm}.`);
    }

    await must('Dependencies from the lock file', 'pnpm', ['install', '--frozen-lockfile']);
    await must('Secrets', '.harness/scripts/security', ['secrets']);
    await must('Vulnerabilities of the dependencies', '.harness/scripts/security', ['lock', 'pnpm-lock.yaml']);
    await must('The packed files', 'node', ['package-check/run.ts', '--out', out]);
    await rehearse(out, ['--no-browser']);
    const after = await checkTaggedCommit(tag);
    if (after.commit !== commit) throw new Refusal('Another commit was checked out while the checks ran.');

    const approval: Approval = { tag, version: tag.slice(1), commit, pullRequest, integrity: integrityIn(out) };
    writeFileSync(join(out, 'approval.json'), `${JSON.stringify(approval, null, 4)}\n`);
    console.log(`\nEvery check passed. Nothing was published. Next: ${commandLine('pnpm', ['npm-release', 'status', out])}`);
};

const status = async (folder: string): Promise<void> => {
    const approval = readApproval(folder);
    const { step, reason } = await ask(npmRegistry, approval.version, approval.integrity);
    console.log(`\n${reason}`);
    if (step === 'stop') throw new Refusal('Do not publish. docs/RELEASE.md says what to do.');
    if (step === 'complete') {
        console.log(`Next: ${commandLine('pnpm', ['npm-release', 'verify', folder])}`);
        return;
    }
    await checkStillApproved(approval);
    const key = step === 'publish-core' ? 'core' : 'react';
    console.log(`Next, publish ${names[key]} with this command, and then ask for the status again:\n\n  ${commandLine('npm', publishArguments(join(folder, `${key}.tgz`), npmRegistry))}`);
};

const installFrom = (registry: string, folder: string, options: readonly string[]): Promise<Output> =>
    run('node', ['package-check/run.ts', '--registry', registry, '--tarballs', folder, ...options]);

const verify = async (folder: string, options: readonly string[]): Promise<void> => {
    const approval = readApproval(folder);
    // The examples come from the README of this checkout, so it must be the one of the release.
    await checkStillApproved(approval);
    const { step, reason } = await ask(npmRegistry, approval.version, approval.integrity);
    if (step !== 'complete') throw new Refusal(`The release is not complete. ${reason}`);
    if ((await installFrom(npmRegistry, folder, options)).status !== 0) throw new Refusal('The packages from npm failed the checks.');
};

/** Publishes with the real npm client to a registry that runs in this process, and installs from there. */
const rehearse = async (folder: string, options: readonly string[]): Promise<void> => {
    console.log('\n== Rehearse the publication on this machine. Nothing is sent to npm.');
    const work = mkdtempSync(join(tmpdir(), 'kurabe-rehearsal-'));
    const token = 'rehearsal';
    const registry = await startLocalRegistry(token);
    try {
        const { host, hostname } = new URL(registry.url);
        if (hostname !== '127.0.0.1') throw new Refusal('The rehearsal publishes only to this machine.');
        // The npm client gets no login of the maintainer, and no token that a CI service offers.
        const userconfig = join(work, 'npmrc');
        writeFileSync(userconfig, `//${host}/:_authToken=${token}\n`);
        const environment: NodeJS.ProcessEnv = { HOME: work, PATH: process.env['PATH'], npm_config_userconfig: userconfig, npm_config_cache: join(work, 'cache'), npm_config_loglevel: 'error' };
        const publish = (key: Key): Promise<Output> =>
            run('npm', publishArguments(join(folder, `${key}.tgz`), registry.url), { cwd: work, env: environment, quiet: true });
        const version = versionOf('core');
        const integrity = integrityIn(folder);
        const expectStep = async (step: Verdict['step']): Promise<void> => {
            const verdict = await ask(registry.url, version, integrity);
            if (verdict.step !== step) throw new Refusal(`The rehearsal expected the step ${step}, but got ${verdict.step}: ${verdict.reason}`);
            console.log(`ok: the next step is ${step}`);
        };

        await expectStep('publish-core');
        if ((await publish('core')).status !== 0) throw new Refusal('npm could not publish core in the rehearsal.');
        await expectStep('publish-react');
        console.log('npm must now refuse to publish core again:');
        if ((await publish('core')).status === 0) throw new Refusal('npm published core twice in the rehearsal.');
        await expectStep('publish-react');
        if ((await publish('react')).status !== 0) throw new Refusal('npm could not publish react in the rehearsal.');
        await expectStep('complete');
        const order = registry.log.join(', ');
        if (order !== `${names.core}@${version}, ${names.react}@${version}`) throw new Refusal(`The rehearsal published ${order}.`);
        if ((await installFrom(registry.url, folder, options)).status !== 0) throw new Refusal('The packages from the registry of the rehearsal failed the checks.');
        console.log('\nThe rehearsal passed. Nothing was sent to npm.');
    } finally {
        await registry.close();
        rmSync(work, { recursive: true, force: true });
    }
};

const main = async (): Promise<void> => {
    const [command, ...rest] = process.argv.slice(2);
    const [first, ...others] = rest;
    const given = first !== undefined && !first.startsWith('-') ? resolve(first) : undefined;
    if (command === 'prepare' && first !== undefined && others.length === 2 && others[0] === '--out' && others[1] !== undefined) {
        await prepare(first, resolve(others[1]));
    } else if (command === 'status' && given !== undefined && others.length === 0) await status(given);
    else if (command === 'verify' && given !== undefined) await verify(given, others);
    else if (command === 'rehearse' && given !== undefined) await rehearse(given, others);
    else if (command === 'rehearse' && rest.length === 0) {
        const folder = mkdtempSync(join(tmpdir(), 'kurabe-release-'));
        try {
            await must('The packed files', 'node', ['package-check/run.ts', '--no-browser', '--out', folder]);
            await rehearse(folder, ['--no-browser']);
        } finally {
            rmSync(folder, { recursive: true, force: true });
        }
    } else throw new Refusal(USAGE);
};

try {
    await main();
} catch (error) {
    console.error(`\nSTOP: ${error instanceof Refusal ? error.message : error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exitCode = 1;
}
