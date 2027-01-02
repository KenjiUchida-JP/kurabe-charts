import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inspectPackage, inspectSet, type InspectContext, type PackageExpectation } from './inspect.ts';
import {
    checkAbsentPackages,
    checkListedFiles,
    checkLockfile,
    checkOutsideRepository,
    checkRegistryLockfile,
    checkSourceMaps,
    compareTrees,
    hashFiles,
    hashTree,
    integrityOf,
    packageRootOf,
    type PackedTarball,
    type SourceMap,
} from './isolation.ts';
import { mutations, setMutations } from './mutations.ts';
import { checkSameExamples, checkStatedReactRange, codeWithoutComments, extractExample } from './readme.ts';
import { readPackedFiles } from './tarball.ts';

// Checks what users install, not what the repository builds: it packs both packages, inspects the tarballs, installs only
// those tarballs into apps outside the repository, type-checks and builds the apps with the README examples as written,
// and draws them in the browsers of the pinned Playwright image. See the `verify` skill for how to read a failure.
// With `--registry`, it builds nothing: it installs the packages from that registry by version, as users do after the release, and
// compares them with the files in `--tarballs`.

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));

const packages = [
    { key: 'core', directory: 'packages/core', expectation: { name: '@kurabe-charts/core', clientDirective: false } },
    { key: 'react', directory: 'packages/react', expectation: { name: '@kurabe-charts/react', clientDirective: true } },
] as const satisfies readonly { key: string; directory: string; expectation: PackageExpectation }[];

type Key = (typeof packages)[number]['key'];

interface Options {
    readonly keepGoing: boolean;
    readonly keepFolder: boolean;
    readonly browser: boolean;
    readonly otherCore: string | undefined;
    /** Where to copy the packed files when every check passed. */
    readonly out: string | undefined;
    /** The registry to install the published packages from, and the folder with the files that were approved for it. */
    readonly published: { readonly registry: string; readonly tarballs: string } | undefined;
    readonly playwrightArguments: readonly string[];
}

const parseArguments = (argv: readonly string[]): Options => {
    let keepGoing = false;
    let keepFolder = false;
    let browser = true;
    let otherCore: string | undefined;
    let out: string | undefined;
    let registry: string | undefined;
    let tarballs: string | undefined;
    const playwrightArguments: string[] = [];
    for (let index = 0; index < argv.length; index += 1) {
        const argument = argv[index] ?? '';
        if (argument === '--keep-going') keepGoing = true;
        else if (argument === '--keep') keepFolder = true;
        else if (argument === '--no-browser') browser = false;
        else if (argument === '--other-core') otherCore = argv[(index += 1)];
        else if (argument === '--out') out = argv[(index += 1)];
        else if (argument === '--registry') registry = argv[(index += 1)];
        else if (argument === '--tarballs') tarballs = argv[(index += 1)];
        else playwrightArguments.push(argument);
    }
    if ((registry === undefined) !== (tarballs === undefined)) throw new Error('--registry and --tarballs are used together.');
    const published = registry === undefined || tarballs === undefined ? undefined : { registry, tarballs };
    return { keepGoing, keepFolder, browser, otherCore, out, published, playwrightArguments };
};

/** The environment for the tools that run in the app: nothing that points back to this repository or to the pnpm run that started it. */
const cleanEnvironment = (): NodeJS.ProcessEnv => {
    const environment: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(process.env)) {
        if (name.startsWith('npm_') || ['NODE_PATH', 'NODE_OPTIONS', 'INIT_CWD', 'PNPM_SCRIPT_SRC_DIR'].includes(name)) continue;
        environment[name] = value;
    }
    return environment;
};

interface Result {
    readonly status: number;
    readonly stdout: string;
    readonly stderr: string;
}

const run = (command: string, args: readonly string[], options: { cwd: string; env?: NodeJS.ProcessEnv; inherit?: boolean }): Result => {
    const result = spawnSync(command, args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: options.inherit === true ? ['ignore', 'inherit', 'inherit'] : 'pipe',
    });
    if (result.error !== undefined) throw result.error;
    return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
};

const tail = (text: string, lines = 40): string => text.trim().split('\n').slice(-lines).join('\n');

const failures: string[] = [];
const options = parseArguments(process.argv.slice(2));
const workFolder = realpathSync(mkdtempSync(join(tmpdir(), 'kurabe-package-check-')));

const stage = (title: string): void => {
    console.log(`\n== ${title}`);
};

/** Records problems of a stage. Ends the run unless it was asked to keep going. */
const report = (title: string, problems: readonly string[]): boolean => {
    if (problems.length === 0) {
        console.log(`ok: ${title}`);
        return true;
    }
    for (const problem of problems) {
        console.log(`NG: ${title}: ${problem}`);
        failures.push(`${title}: ${problem}`);
    }
    if (!options.keepGoing) finish();
    return false;
};

function finish(): never {
    if (failures.length === 0) {
        console.log(
            options.published === undefined
                ? '\nThe packed files of both packages work in apps outside the repository.'
                : `\nBoth packages work in apps that installed them from ${options.published.registry}`,
        );
    } else {
        console.log(`\n${String(failures.length)} problem(s) found:`);
        for (const failure of failures) console.log(`  - ${failure}`);
    }
    if (options.keepFolder) console.log(`The work folder was kept: ${workFolder}`);
    else rmSync(workFolder, { recursive: true, force: true });
    process.exit(failures.length === 0 ? 0 : 1);
}

const installedVersion = (name: string, from: string): string => {
    const manifest = createRequire(join(root, from, 'package.json')).resolve(`${name}/package.json`);
    return (JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }).version;
};

/** The versions that this repository uses, so that the apps run the same React, Vite and TypeScript as the playground. */
const toolVersions = () => ({
    react: installedVersion('react', 'playground'),
    'react-dom': installedVersion('react-dom', 'playground'),
    '@types/react': installedVersion('@types/react', 'playground'),
    '@types/react-dom': installedVersion('@types/react-dom', 'playground'),
    vite: installedVersion('vite', 'playground'),
    typescript: installedVersion('typescript', '.'),
});

const writeJson = (path: string, value: unknown): void => {
    writeFileSync(path, `${JSON.stringify(value, null, 4)}\n`);
};

process.on('SIGINT', () => {
    rmSync(workFolder, { recursive: true, force: true });
    process.exit(130);
});
console.log(`Work folder: ${workFolder}`);
try {
    execute();
} catch (error) {
    // A failure that no check expected must still end the run as a failure, and must not leave the work folder behind.
    failures.push(`unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    finish();
}

function pack(environment: NodeJS.ProcessEnv, tarballs: Record<Key, { path: string; bytes: Buffer }>): void {
    // A file that is left in dist from an older build, such as the output of a source that was deleted, would be packed
    // too, so the build starts from nothing.
    stage('Build both packages from a clean state');
    for (const { directory } of packages) rmSync(join(root, directory, 'dist'), { recursive: true, force: true });
    const build = run('pnpm', ['build:packages'], { cwd: root, env: environment });
    if (!report('build', build.status === 0 ? [] : [tail(build.stdout + build.stderr)])) finish();

    // ---- pack
    stage('Pack both packages');
    const tarballFolder = join(workFolder, 'tarballs');
    mkdirSync(tarballFolder);
    for (const { key, directory } of packages) {
        const result = run('pnpm', ['pack', '--pack-destination', tarballFolder, '--json'], { cwd: join(root, directory), env: environment });
        if (result.status !== 0) {
            report(`pack ${key}`, [`pnpm pack failed.\n${tail(result.stderr || result.stdout)}`]);
            continue;
        }
        const { filename } = JSON.parse(result.stdout.slice(result.stdout.indexOf('{'))) as { filename: string };
        tarballs[key] = { path: filename, bytes: readFileSync(filename) };
        console.log(`packed ${key}: ${basename(filename)} (${String(tarballs[key].bytes.length)} bytes)`);
    }
    if (Object.keys(tarballs).length !== packages.length) finish();
}

function execute(): void {

    stage('The work folder is outside the repository');
    report('work folder', checkOutsideRepository(workFolder, root));

    const environment = cleanEnvironment();
    const tarballs = {} as Record<Key, { path: string; bytes: Buffer }>;
    if (options.published === undefined) pack(environment, tarballs);
    else {
        for (const { key } of packages) {
            const path = join(options.published.tarballs, `${key}.tgz`);
            tarballs[key] = { path, bytes: readFileSync(path) };
        }
    }

    // ---- inspect
    stage('Inspect the packed files');
    const license = existsSync(join(root, 'LICENSE')) ? readFileSync(join(root, 'LICENSE'), 'utf8') : '';
    report('license of the repository', license === '' ? ['The repository has no LICENSE file to compare the packed ones with.'] : []);
    const context: InspectContext = {
        license,
        machinePaths: [root, workFolder, homedir()].filter((path) => path.length > 3),
    };
    const files = {} as Record<Key, Map<string, Buffer>>;
    for (const { key, directory, expectation } of packages) {
        const packed = readPackedFiles(tarballs[key].bytes);
        files[key] = packed.files;
        const problems = [...packed.problems, ...inspectPackage(packed.files, expectation, context)];
        report(`inspect ${expectation.name}`, problems);
        console.log(`  ${expectation.name}: ${[...packed.files.keys()].sort().join(', ')}`);

        if (options.published !== undefined) continue;
        // The tarball must be what `pnpm build` just made, so that a stale or hand-edited archive is not what gets checked.
        const built = new Map([...hashTree(join(root, directory, 'dist'))].map(([path, hash]) => [`dist/${path}`, hash]));
        const packedDistribution = hashFiles(new Map([...packed.files].filter(([path]) => path.startsWith('dist/'))));
        report(`${expectation.name} matches ${directory}/dist`, compareTrees(expectation.name, built, packedDistribution, { expected: `${directory}/dist`, actual: 'the packed file' }));
    }
    report('both packages together', inspectSet({ core: files.core, react: files.react }));

    stage('Show that the inspection finds damage');
    const missed: string[] = [];
    let applied = 0;
    for (const { key, expectation } of packages) {
        for (const { name, only, apply, detectedAs } of mutations) {
            if (only !== undefined && only !== expectation.name) continue;
            const damaged = new Map(files[key]);
            apply(damaged);
            applied += 1;
            const found = inspectPackage(damaged, expectation, context);
            if (!found.some((message) => detectedAs.test(message))) missed.push(`${expectation.name}: "${name}" was not noticed`);
        }
    }
    for (const { name, apply, detectedAs } of setMutations) {
        const damaged = { core: new Map(files.core), react: new Map(files.react) };
        apply(damaged);
        applied += 1;
        if (!inspectSet(damaged).some((message) => detectedAs.test(message))) missed.push(`both packages: "${name}" was not noticed`);
    }
    console.log(`applied ${String(applied)} kinds of damage to the real packages`);
    report('inspection finds damage', missed);

    stage('Run publint on the packed files');
    for (const { key, expectation } of packages) {
        const result = run('pnpm', ['exec', 'publint', tarballs[key].path, '--strict', '--level', 'suggestion'], {
            cwd: join(root, 'package-check'),
            env: environment,
        });
        report(`publint ${expectation.name}`, result.status === 0 ? [] : [tail(result.stdout + result.stderr)]);
    }

    // ---- apps
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    const japanese = readFileSync(join(root, 'README.ja.md'), 'utf8');
    const examples = {
        core: extractExample(readme, 'core'),
        react: extractExample(readme, 'react'),
        'several-series': extractExample(readme, 'several-series'),
        breaks: extractExample(readme, 'breaks'),
        'time-range': extractExample(readme, 'time-range'),
        'period-buttons': extractExample(readme, 'period-buttons'),
        'period-buttons-react': extractExample(readme, 'period-buttons-react'),
        bars: extractExample(readme, 'bars'),
        combo: extractExample(readme, 'combo'),
        decimals: extractExample(readme, 'decimals'),
        sparkline: extractExample(readme, 'sparkline'),
        'sparkline-react': extractExample(readme, 'sparkline-react'),
        'react-types': extractExample(readme, 'react-types'),
    };
    stage('The examples of both READMEs are the same code');
    report('README examples', [
        ...(Object.keys(examples) as (keyof typeof examples)[]).flatMap((key) =>
            codeWithoutComments(extractExample(japanese, key)) === codeWithoutComments(examples[key])
                ? []
                : [`The ${key} example of README.ja.md differs from README.md.`],
        ),
    ]);

    // The apps run the examples of README.md, so the packed READMEs are shown to work when they have the same code.
    stage('The READMEs of the packages have the same examples');
    const packagedReadmes = { core: files.core.get('README.md')?.toString('utf8') ?? '', react: files.react.get('README.md')?.toString('utf8') ?? '' };
    report('package README examples', [
        ...checkSameExamples(packagedReadmes.core, readme, ['core-html', 'core']).map((problem) => `@kurabe-charts/core: ${problem}`),
        ...checkSameExamples(packagedReadmes.react, readme, ['react', 'react-types']).map((problem) => `@kurabe-charts/react: ${problem}`),
    ]);

    stage('The READMEs state the React versions of the package');
    const reactRange = (JSON.parse(files.react.get('package.json')?.toString('utf8') ?? '{}') as { peerDependencies?: { react?: string } })
        .peerDependencies?.react;
    report(
        'React versions in the READMEs',
        reactRange === undefined
            ? ['The React package has no peer dependency on react.']
            : [
                  ...checkStatedReactRange(readme, reactRange).map((problem) => `README.md: ${problem}`),
                  ...checkStatedReactRange(japanese, reactRange).map((problem) => `README.ja.md: ${problem}`),
                  ...checkStatedReactRange(packagedReadmes.react, reactRange).map((problem) => `@kurabe-charts/react README.md: ${problem}`),
              ],
    );

    const versions = toolVersions();
    const packedTarballs = new Map<string, PackedTarball>(
        packages.map(({ key, expectation }) => [expectation.name, { path: tarballs[key].path, integrity: integrityOf(tarballs[key].bytes) }]),
    );
    const packedFiles = new Map(packages.map(({ key, expectation }) => [expectation.name, files[key]]));
    const version = (JSON.parse(files.core.get('package.json')?.toString('utf8') ?? '{}') as { version?: string }).version ?? '';
    const specifierOf = (key: Key): string => (options.published === undefined ? `file:${tarballs[key].path}` : version);
    const site = join(workFolder, 'site');
    const apps = {
        core: {
            template: 'core',
            example: 'src/main.ts',
            dependencies: { '@kurabe-charts/core': specifierOf('core') },
            devDependencies: { typescript: versions.typescript, vite: versions.vite },
            overrides: undefined,
            uses: ['@kurabe-charts/core'],
        },
        react: {
            template: 'react',
            example: 'src/revenue.tsx',
            dependencies: {
                '@kurabe-charts/react': specifierOf('react'),
                react: versions.react,
                'react-dom': versions['react-dom'],
            },
            devDependencies: {
                '@types/react': versions['@types/react'],
                '@types/react-dom': versions['@types/react-dom'],
                typescript: versions.typescript,
                vite: versions.vite,
            },
            // React depends on core by version, and a package that is not on npm must not be looked up there. This makes the install take the core
            // that was packed with it, which is the same change.
            overrides: options.published === undefined ? { '@kurabe-charts/core': `file:${options.otherCore ?? tarballs.core.path}` } : undefined,
            uses: ['@kurabe-charts/react', '@kurabe-charts/core'],
        },
    } as const;

    for (const key of ['core', 'react'] as const) {
        const app = apps[key];
        const folder = join(workFolder, 'apps', `${key}-app`);
        stage(`The ${key} app: install ${options.published === undefined ? 'only the packed files' : `${version} from ${options.published.registry}`}`);
        cpSync(join(root, 'package-check', 'apps', app.template), folder, { recursive: true });
        writeFileSync(join(folder, app.example), examples[key]);
        // These examples are only type-checked. Nothing in the app imports them.
        if (key === 'core') for (const name of ['several-series', 'breaks', 'time-range', 'period-buttons', 'bars', 'combo', 'decimals', 'sparkline'] as const) writeFileSync(join(folder, `src/${name}.ts`), examples[name]);
        else for (const name of ['period-buttons-react', 'sparkline-react', 'react-types'] as const) writeFileSync(join(folder, `src/${name}.tsx`), examples[name]);
        writeJson(join(folder, 'package.json'), {
            name: `kurabe-charts-package-check-${key}`,
            private: true,
            type: 'module',
            dependencies: app.dependencies,
            devDependencies: app.devDependencies,
        });
        if (app.overrides !== undefined) {
            writeFileSync(join(folder, 'pnpm-workspace.yaml'), `overrides:\n${Object.entries(app.overrides).map(([name, target]) => `    '${name}': ${target}\n`).join('')}`);
        }
        const installArguments = ['install', '--no-frozen-lockfile', '--ignore-scripts'];
        if (options.published !== undefined) {
            writeFileSync(join(folder, '.npmrc'), `@kurabe-charts:registry=${options.published.registry}\n`);
            // pnpm waits for a while before it installs a new version. These packages are the ones to check, so they do not wait.
            writeFileSync(join(folder, 'pnpm-workspace.yaml'), "minimumReleaseAgeExclude:\n    - '@kurabe-charts/*'\n");
            // With the shared store, pnpm could take the files from an earlier install of the packed ones instead of the registry.
            installArguments.push('--store-dir', join(workFolder, 'store'), `--config.cache-dir=${join(workFolder, 'cache')}`);
        }
        const install = run('pnpm', installArguments, { cwd: folder, env: environment });
        if (!report(`install the ${key} app`, install.status === 0 ? [] : [tail(install.stderr || install.stdout)])) continue;

        const lock = readFileSync(join(folder, 'pnpm-lock.yaml'), 'utf8');
        const expected = app.uses.flatMap((name) => {
            const tarball = packedTarballs.get(name);
            return tarball === undefined ? [] : [{ name, ...tarball }];
        });
        report(
            `${key} app lock file`,
            options.published === undefined ? checkLockfile(lock, folder, expected, root) : checkRegistryLockfile(lock, version, expected),
        );
        if (key === 'core') report('the core app installs no React', checkAbsentPackages(lock, ['react', 'react-dom']));

        // What was installed is the content of the packed files, and not a link to a folder of the repository.
        // The core that the React package loads is looked up from the folder of the React package, as Node.js and bundlers do.
        const installed: string[] = [];
        let from = folder;
        for (const name of app.uses) {
            let location: string;
            try {
                location = packageRootOf(createRequire(join(from, 'package.json')).resolve(name), name);
            } catch (error) {
                installed.push(`${name} cannot be resolved from ${from}: ${error instanceof Error ? error.message : String(error)}`);
                break;
            }
            if (!location.startsWith(`${folder}/`)) installed.push(`${name} was installed at ${location}, outside the app.`);
            installed.push(...compareTrees(`${name} used by the ${key} app`, hashFiles(packedFiles.get(name) ?? new Map()), hashTree(location)));
            from = location;
        }
        report(`${key} app installed files`, installed);

        stage(`The ${key} app: type check`);
        const check = run('pnpm', ['exec', 'tsc', '--noEmit', '--listFiles'], { cwd: folder, env: environment });
        // `--listFiles` prints the files after the errors, so the errors are the lines that are not paths.
        const errors = check.stdout.split('\n').filter((line) => !line.startsWith('/'));
        report(`${key} app type check`, check.status === 0 ? [] : [tail([...errors, check.stderr].join('\n'))]);
        if (check.status === 0) report(`${key} app type check reads only the app`, checkListedFiles(check.stdout, folder, root));

        stage(`The ${key} app: build`);
        const outDir = join(site, key);
        const bundle = run('pnpm', ['exec', 'vite', 'build', '--outDir', outDir, '--emptyOutDir', '--base', './', '--sourcemap'], {
            cwd: folder,
            env: environment,
        });
        if (!report(`${key} app build`, bundle.status === 0 ? [] : [tail(bundle.stdout + bundle.stderr)])) continue;
        const assets = join(outDir, 'assets');
        const maps = readdirSync(assets)
            .filter((name) => name.endsWith('.map'))
            .map((name): SourceMap => {
                const path = join(assets, name);
                return { ...(JSON.parse(readFileSync(path, 'utf8')) as Omit<SourceMap, 'file'>), file: path };
            });
        report(`${key} app bundle`, checkSourceMaps(maps, folder, root, packedFiles, app.uses));
        for (const name of readdirSync(assets).filter((entry) => entry.endsWith('.map'))) rmSync(join(assets, name));
    }

    // ---- browser
    mkdirSync(site, { recursive: true });
    // The test server waits until its address answers, so the folder has a page of its own.
    writeFileSync(
        join(site, 'index.html'),
        '<!doctype html><title>Packed packages</title><ul><li><a href="core/">core</a></li><li><a href="react/">react</a></li></ul>\n',
    );
    if (options.browser) {
        stage('Draw both apps in Chromium, Firefox and WebKit');
        const result = run('sh', ['e2e/run.sh', ...options.playwrightArguments], {
            cwd: root,
            env: { ...process.env, E2E_SITE: site, E2E_CONFIG: 'playwright.package.config.ts' },
            inherit: true,
        });
        report('browser tests', result.status === 0 ? [] : [`The browser tests failed (exit ${String(result.status)}).`]);
    } else {
        console.log('\nThe browser tests were skipped (--no-browser).');
    }
    if (options.out !== undefined && failures.length === 0) {
        mkdirSync(options.out, { recursive: true });
        for (const { key } of packages) copyFileSync(tarballs[key].path, join(options.out, `${key}.tgz`));
    }
    finish();
}
