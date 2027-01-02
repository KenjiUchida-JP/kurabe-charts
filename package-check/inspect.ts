import { posix } from 'node:path';
import ts from 'typescript';
import { hasClientDirective } from '../packages/react/scripts/client-directive.ts';
import { linkTargets } from './readme.ts';

export interface PackageExpectation {
    readonly name: string;
    /** Whether the entry must start with `'use client'`, so that React Server Components can import the package. */
    readonly clientDirective: boolean;
}

export interface InspectContext {
    /** The text of the LICENSE file at the root of the repository, which every package must carry unchanged. */
    readonly license: string;
    /** Absolute paths of the machine that builds the package, which must not appear in it. */
    readonly machinePaths: readonly string[];
}

type Json = Record<string, unknown>;
type Files = ReadonlyMap<string, Uint8Array>;

const decode = (content: Uint8Array): string => Buffer.from(content).toString('utf8');

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

const parseManifest = (files: Files): Json | string => {
    const content = files.get('package.json');
    if (content === undefined) return 'There is no package.json.';
    try {
        const manifest: unknown = JSON.parse(decode(content));
        return isObject(manifest) ? manifest : 'package.json is not an object.';
    } catch {
        return 'package.json is not valid JSON.';
    }
};

const dependencyNames = (manifest: Json): ReadonlySet<string> =>
    new Set(
        ['dependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) => {
            const value = manifest[field];
            return isObject(value) ? Object.keys(value) : [];
        }),
    );

// A specifier that only a checkout of this repository or a machine with a local file can resolve.
const LOCAL_SPECIFIER = /^(?:workspace:|link:|file:|portal:|git[+:]|github:|gitlab:|bitbucket:|https?:|\.{0,2}\/|~\/)/;

// npm compares this with the repository that publishes, and shows it on the page of the package.
const REPOSITORY_URL = 'git+https://github.com/KenjiUchida-JP/kurabe-charts.git';

const checkManifest = (manifest: Json, files: Files, expectation: PackageExpectation): string[] => {
    const problems: string[] = [];
    if (manifest['name'] !== expectation.name) {
        problems.push(`The name is ${JSON.stringify(manifest['name'])}, not ${JSON.stringify(expectation.name)}.`);
    }
    if (typeof manifest['version'] !== 'string') problems.push('package.json has no version.');
    if (manifest['private'] !== undefined) problems.push(`package.json has "private": ${JSON.stringify(manifest['private'])}, so npm refuses to publish it.`);
    const repository = manifest['repository'];
    const url = isObject(repository) ? repository['url'] : undefined;
    if (url !== REPOSITORY_URL) problems.push(`repository.url is ${JSON.stringify(url)}, not ${JSON.stringify(REPOSITORY_URL)}.`);
    const scripts = isObject(manifest['scripts']) ? manifest['scripts'] : {};
    for (const name of ['preinstall', 'install', 'postinstall']) {
        if (name in scripts) problems.push(`package.json has a ${name} script, which would run on the machines of the users.`);
    }
    if (manifest['type'] !== 'module') problems.push('package.json must have "type": "module", because the package is ESM only.');

    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        const dependencies = manifest[field];
        if (!isObject(dependencies)) continue;
        for (const [name, specifier] of Object.entries(dependencies)) {
            if (typeof specifier !== 'string' || LOCAL_SPECIFIER.test(specifier)) {
                problems.push(
                    `${field} has ${name}: ${JSON.stringify(specifier)}, which only resolves inside this repository or on this machine.`,
                );
            }
        }
    }

    const exported = manifest['exports'];
    if (exported === undefined) {
        problems.push('There is no exports field, so the public entry is not defined.');
        return problems;
    }
    const targets: string[] = [];
    const collect = (value: unknown, where: string): void => {
        if (typeof value === 'string') {
            targets.push(value);
            if (!value.startsWith('./') || value.split('/').includes('..')) {
                problems.push(`${where} is ${JSON.stringify(value)}, which is not a path inside the package.`);
            } else if (!files.has(value.slice(2))) {
                problems.push(`${where} is ${JSON.stringify(value)}, which is not in the package.`);
            }
        } else if (isObject(value)) {
            for (const [key, inner] of Object.entries(value)) collect(inner, `${where}[${JSON.stringify(key)}]`);
        } else if (value !== null) {
            problems.push(`${where} is not a path or a set of conditions.`);
        }
    };
    collect(exported, 'exports');

    const entry = isObject(exported) ? exported['.'] : undefined;
    if (!isObject(entry)) {
        problems.push('exports must define "." with conditions.');
    } else {
        const types = entry['types'];
        const keys = Object.keys(entry);
        if (typeof types !== 'string' || !types.endsWith('.d.ts')) {
            problems.push('exports["."] has no types condition that points to a .d.ts file, so TypeScript finds no declarations.');
        } else if (keys.indexOf('types') > keys.indexOf('default') && keys.includes('default')) {
            problems.push('The types condition of exports["."] must come before default, or TypeScript does not reach it.');
        }
        const run = entry['default'];
        if (typeof run !== 'string' || !run.endsWith('.js')) problems.push('exports["."] has no default condition that points to a .js file.');
    }

    for (const field of ['main', 'module', 'types', 'typings']) {
        const value = manifest[field];
        if (typeof value === 'string' && !files.has(posix.normalize(value))) {
            problems.push(`${field} is ${JSON.stringify(value)}, which is not in the package.`);
        }
    }
    return problems;
};

const TEST_OR_DEMO = [
    /\.(?:test|spec)\./,
    /(?:^|\/)(?:__tests__|__mocks__|tests?|e2e|playground|demos?|examples?|fixtures?|src|scripts|stories)\//,
    // A demo or a fixture may also be a file in dist, such as dist/demo.js or dist/line-chart.demo.js.
    /(?:^|[/.\-_])(?:demos?|examples?|playground|fixtures?|mocks?|stories|storybook)(?:[/.\-_]|$)/,
];
const ALLOWED_FILE = /^(?:package\.json|LICENSE|README\.md|dist\/.+\.(?:js|d\.ts))$/;

const checkFileSet = (files: Files): string[] => {
    const problems: string[] = [];
    for (const path of [...files.keys()].sort()) {
        if (TEST_OR_DEMO.some((pattern) => pattern.test(path))) {
            problems.push(`${path} is a test or demo file, which users do not need.`);
        } else if (!ALLOWED_FILE.test(path)) {
            problems.push(`${path} is an unexpected file. Only package.json, LICENSE, README.md and the .js and .d.ts files in dist are packed.`);
        }
    }
    return problems;
};

const isScript = (path: string): boolean => path.endsWith('.js') || path.endsWith('.d.ts');

/** Every module specifier that a script or declaration file loads, including type references. */
const specifiersOf = (code: string): string[] => {
    const info = ts.preProcessFile(code, true, true);
    return [
        ...info.importedFiles.map(({ fileName }) => fileName),
        ...info.referencedFiles.map(({ fileName }) => fileName),
        ...info.typeReferenceDirectives.map(({ fileName }) => fileName),
    ];
};

const packageNameOf = (specifier: string): string => {
    const [first = '', second = ''] = specifier.split('/');
    return first.startsWith('@') ? `${first}/${second}` : first;
};

const checkImports = (files: Files, declared: ReadonlySet<string>): string[] => {
    const problems: string[] = [];
    for (const [path, content] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
        if (!isScript(path)) continue;
        for (const specifier of new Set(specifiersOf(decode(content)))) {
            if (specifier.startsWith('node:')) {
                problems.push(`${path} imports ${specifier}, a Node.js built-in module, but the package runs in the browser.`);
            } else if (specifier.startsWith('.')) {
                if (posix.extname(specifier) === '') {
                    problems.push(`${path} imports ${specifier} without a file extension, which Node.js cannot resolve in an ES module.`);
                    continue;
                }
                const target = posix.normalize(posix.join(posix.dirname(path), specifier));
                if (target.startsWith('..')) {
                    problems.push(`${path} imports ${specifier}, which leaves the package.`);
                    continue;
                }
                const file = path.endsWith('.d.ts') && target.endsWith('.js') ? `${target.slice(0, -3)}.d.ts` : target;
                if (!files.has(file)) problems.push(`${path} imports ${specifier}, which is not in the package (${file}).`);
            } else if (specifier.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(specifier)) {
                problems.push(`${path} imports ${specifier}, an absolute location that only works on one machine.`);
            } else if (!declared.has(packageNameOf(specifier))) {
                problems.push(`${path} imports ${specifier}, which is not a dependency or a peer dependency of the package.`);
            }
        }
    }
    return problems;
};

// Folders of a user, a temporary folder, a Windows drive, a file URL and a pnpm store path all reveal where the package was built.
const MACHINE_PATTERNS: readonly RegExp[] = [
    /(?<![\w.:/-])\/(?:home|Users|root|tmp|private\/var|var\/folders|mnt|workspace|workspaces|runner)\/[^\s'"`)]+/,
    /[A-Za-z]:\\{1,2}(?:Users|Documents and Settings|Windows|Program Files)/,
    /file:\/\/\//,
    /node_modules\/\.pnpm/,
];

const checkMachinePaths = (files: Files, machinePaths: readonly string[]): string[] => {
    const problems: string[] = [];
    for (const [path, content] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
        const text = decode(content);
        const literal = machinePaths.find((machinePath) => machinePath !== '' && text.includes(machinePath));
        const pattern = MACHINE_PATTERNS.find((candidate) => candidate.test(text));
        if (literal !== undefined || pattern !== undefined) {
            const found = literal ?? pattern?.exec(text)?.[0] ?? '';
            problems.push(`${path} contains a path of the machine that built the package (${JSON.stringify(found)}).`);
        }
    }
    return problems;
};

// Code that a bundler copied from another project carries its notice in a comment like these.
const FOREIGN_NOTICE = /\/\*!|@license|@preserve|\bcopyright\b|\(c\)\s*\d{4}/i;

const checkLicense = (manifest: Json, files: Files, context: InspectContext): string[] => {
    const problems: string[] = [];
    const license = [...files].find(([path]) => /^LICEN[CS]E(?:\.md|\.txt)?$/.test(path));
    if (license === undefined) {
        problems.push('There is no LICENSE file, so the license of the package is not shown to the users.');
    } else if (decode(license[1]) !== context.license) {
        problems.push(`${license[0]} differs from the LICENSE file of the repository.`);
    }
    if (!/Copyright \(c\) \d{4} \S/.test(context.license)) {
        problems.push('The LICENSE file of the repository has no copyright notice with a year and a holder.');
    }
    const declared = manifest['license'];
    if (typeof declared !== 'string' || declared === '') {
        problems.push('package.json has no license field.');
    } else if (!context.license.startsWith(`${declared} License`)) {
        problems.push(`The license field "${declared}" does not match the LICENSE file, which starts with "${context.license.split('\n')[0] ?? ''}".`);
    }

    // The dependencies are installed, not bundled, so their licenses travel with them. Inlined code would need its notice here.
    for (const [path, content] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
        if (isScript(path) && FOREIGN_NOTICE.test(decode(content))) {
            problems.push(`${path} has a license or copyright comment, which means that code of another project is inside the package. Include its license text, or stop bundling it.`);
        }
    }
    return problems;
};

const checkClientDirective = (manifest: Json, files: Files): string[] => {
    const exported = manifest['exports'];
    const entry = isObject(exported) ? exported['.'] : undefined;
    const run = isObject(entry) ? entry['default'] : undefined;
    if (typeof run !== 'string') return [];
    const code = files.get(run.replace(/^\.\//, ''));
    if (code === undefined || hasClientDirective(decode(code))) return [];
    return [`${run} does not start with 'use client', so React Server Components cannot import the package directly.`];
};

// The README of a published version cannot be changed, and readers open it on the page of the package on npm.
export const UNPUBLISHED_NOTICE = /\bunpublished\b|(?:\bnot|n['’]t)\s+(?:yet\s+)?(?:(?:been\s+)?published|(?:available\s+)?on\s+npm)\b|未公開|公開(?:し|され)ていません/i;
export const BUILD_FROM_REPOSITORY = /\bgit clone\b|\bbuild:packages\b|\bpnpm\b[^\n]*\bpack\b|\.tgz\b/;

const checkReadme = (files: Files): string[] => {
    const content = files.get('README.md');
    if (content === undefined) return ['There is no README.md, so the page of the package on npm does not say how to use it.'];
    const text = decode(content);
    const problems = linkTargets(text)
        .filter((target) => !target.startsWith('https://') && !target.startsWith('#'))
        .map((target) => `README.md links to ${target}, which does not open outside the repository. Use an https URL.`);
    const notice = UNPUBLISHED_NOTICE.exec(text)?.[0];
    if (notice !== undefined) {
        problems.push(`README.md says that the package is not published (${JSON.stringify(notice)}), and the published version would keep saying it.`);
    }
    const step = BUILD_FROM_REPOSITORY.exec(text)?.[0];
    if (step !== undefined) {
        problems.push(`README.md has ${JSON.stringify(step)}, a step for a package that is built from the repository and not installed from npm.`);
    }
    return problems;
};

/** Looks for what makes an installed package fail or misbehave, in the files that will be published. Returns what is wrong. */
export const inspectPackage = (files: Files, expectation: PackageExpectation, context: InspectContext): string[] => {
    const manifest = parseManifest(files);
    if (typeof manifest === 'string') return [manifest];
    return [
        ...checkManifest(manifest, files, expectation),
        ...checkFileSet(files),
        ...checkImports(files, dependencyNames(manifest)),
        ...checkMachinePaths(files, context.machinePaths),
        ...checkLicense(manifest, files, context),
        ...checkReadme(files),
        ...(expectation.clientDirective ? checkClientDirective(manifest, files) : []),
    ];
};

const versionOf = (manifest: Json): string => (typeof manifest['version'] === 'string' ? manifest['version'] : '');

/** Checks that both packages have one version, and that the react package depends on exactly the core that was packed with it. */
export const inspectSet = (packages: { readonly core: Files; readonly react: Files }): string[] => {
    const core = parseManifest(packages.core);
    const react = parseManifest(packages.react);
    if (typeof core === 'string' || typeof react === 'string') return [];
    const problems: string[] = [];
    // A workspace dependency becomes the version of core, so it stays correct while the versions of the two packages drift apart.
    if (versionOf(react) !== versionOf(core)) {
        problems.push(`The versions differ: react is ${versionOf(react)}, but core is ${versionOf(core)}. Both packages are released with one number.`);
    }
    const dependencies = react['dependencies'];
    const specifier = isObject(dependencies) ? dependencies['@kurabe-charts/core'] : undefined;
    if (specifier === undefined) {
        problems.push('@kurabe-charts/react does not depend on @kurabe-charts/core, so an install would not bring the core it needs.');
    } else if (specifier !== versionOf(core)) {
        problems.push(`@kurabe-charts/react depends on core ${JSON.stringify(specifier)}, but the core packed with it is ${versionOf(core)}.`);
    }
    return problems;
};
