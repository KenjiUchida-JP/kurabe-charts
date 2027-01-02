import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const isInside = (path: string, folder: string): boolean => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);

/**
 * The app that installs the packed files must not be able to find anything of this repository by walking up the folders:
 * Node.js, TypeScript and Vite look for `node_modules` in every parent, and pnpm looks for a workspace file.
 * The folders from the parent of `folder` up to the root of the file system are checked, or up to `ceiling` (not included) when it is given.
 */
export const checkOutsideRepository = (folder: string, repository: string, ceiling?: string): string[] => {
    const problems: string[] = [];
    if (isInside(folder, repository)) problems.push(`${folder} is inside the repository ${repository}, so installs could resolve its files.`);
    for (let parent = dirname(folder); parent !== ceiling; parent = dirname(parent)) {
        for (const name of ['node_modules', 'package.json', 'pnpm-workspace.yaml']) {
            if (existsSync(join(parent, name))) {
                problems.push(`${parent} has ${name}, which Node.js, TypeScript, Vite or pnpm may pick up during resolution of the app.`);
            }
        }
        if (parent === dirname(parent)) break;
    }
    return problems;
};

const sha256 = (content: Uint8Array): string => createHash('sha256').update(content).digest('hex');

export const hashFiles = (files: ReadonlyMap<string, Uint8Array>): Map<string, string> =>
    new Map([...files].map(([path, content]) => [path, sha256(content)]));

/** Hashes every regular file under a folder by relative path. Links are skipped, so that nothing outside the folder is read. */
export const hashTree = (folder: string): Map<string, string> => {
    const hashes = new Map<string, string>();
    const walk = (current: string): void => {
        for (const entry of readdirSync(current, { withFileTypes: true })) {
            const path = join(current, entry.name);
            if (lstatSync(path).isSymbolicLink()) continue;
            if (entry.isDirectory()) walk(path);
            else if (entry.isFile()) hashes.set(relative(folder, path).split(sep).join('/'), sha256(readFileSync(path)));
        }
    };
    walk(folder);
    return hashes;
};

/** Compares two sets of files by content. `names` says what each side is, for the messages. */
export const compareTrees = (
    label: string,
    expected: ReadonlyMap<string, string>,
    actual: ReadonlyMap<string, string>,
    names: { readonly expected: string; readonly actual: string } = { expected: 'the packed file', actual: 'the installed files' },
): string[] => {
    const problems: string[] = [];
    for (const [path, hash] of expected) {
        const found = actual.get(path);
        if (found === undefined) problems.push(`${label}: ${path} is missing from ${names.actual}.`);
        else if (found !== hash) problems.push(`${label}: ${path} in ${names.actual} differs from ${names.expected}.`);
    }
    for (const path of actual.keys()) {
        if (!expected.has(path)) problems.push(`${label}: ${path} is in ${names.actual} but not in ${names.expected}.`);
    }
    return problems;
};

export interface PackedTarball {
    readonly path: string;
    /** The `sha512-...` value that pnpm writes in the lock file. */
    readonly integrity: string;
}

export const integrityOf = (tarball: Uint8Array): string => `sha512-${createHash('sha512').update(tarball).digest('base64')}`;

/**
 * Checks the lock file that pnpm wrote when the app installed the packed files: the project packages must come from
 * those files, with the integrity of those files, and nothing may point to a workspace, a link or this repository.
 */
export const checkLockfile = (lock: string, appFolder: string, tarballs: readonly PackedTarball[], repository: string): string[] => {
    const problems: string[] = [];
    for (const forbidden of ['workspace:', 'link:', 'portal:']) {
        if (lock.includes(forbidden)) problems.push(`The lock file of the app contains ${forbidden}, which refers to something outside the packed files.`);
    }
    if (lock.includes(repository)) problems.push(`The lock file of the app contains the path of the repository ${repository}.`);

    const allowed = new Set(tarballs.map(({ path }) => path));
    for (const [, location] of lock.matchAll(/file:([^\s,}'"()]+)/g)) {
        if (location === undefined) continue;
        const path = resolve(appFolder, location);
        if (!allowed.has(path)) problems.push(`The lock file of the app refers to ${location}, which is not one of the packed files.`);
    }
    for (const [, key] of lock.matchAll(/^ {2}'?(@kurabe-charts\/.+?)'?:\s*$/gm)) {
        if (key !== undefined && !/@file:/.test(key)) problems.push(`${key} is not from a packed file in the lock file of the app.`);
    }
    for (const { path, integrity } of tarballs) {
        if (!lock.includes(integrity)) problems.push(`The lock file of the app does not contain the integrity of ${path}, so the installed package is not that file.`);
    }
    return problems;
};

/**
 * Checks the lock file of an app that installed the packages by version: both must come from the registry with the contents of
 * the approved files, in one version, and nothing may replace them with a local file.
 */
export const checkRegistryLockfile = (
    lock: string,
    version: string,
    packages: readonly { readonly name: string; readonly integrity: string }[],
): string[] => {
    const problems: string[] = [];
    for (const forbidden of ['overrides:', 'file:', 'workspace:', 'link:', 'portal:']) {
        if (new RegExp(`\\b${forbidden}`).test(lock)) problems.push(`The lock file of the app contains ${forbidden}, so a local replacement may hide a fault of the published packages.`);
    }
    const installed = [...lock.matchAll(/^ {2}'?(@kurabe-charts\/[^@'\s]+)@([^('\s:]+).*:\s*$(?:\n {4}resolution: \{integrity: ([^,}\s]+))?/gm)];
    for (const [, name, found] of installed) {
        if (found !== version) problems.push(`The app installs ${name ?? ''}@${found ?? ''}, not ${version}.`);
    }
    for (const { name, integrity } of packages) {
        const resolved = installed.flatMap(([, found, , value]) => (found === name && value !== undefined ? [value] : []));
        if (resolved.length === 0) problems.push(`The app does not install ${name} from a registry.`);
        else if (resolved.some((value) => value !== integrity)) problems.push(`The registry gave ${name} with other contents than the approved file.`);
    }
    return problems;
};

/** Checks that the lock file of an app installs none of the packages, also not as a peer that pnpm adds on its own. */
export const checkAbsentPackages = (lock: string, names: readonly string[]): string[] =>
    names
        .filter((name) => new RegExp(`^ {2}'?${name}@`, 'm').test(lock))
        .map((name) => `The lock file of the app installs ${name}, which the app must work without.`);

/** Checks the list that `tsc --listFiles` printed: TypeScript must have read only files inside the app. */
export const checkListedFiles = (listing: string, appFolder: string, repository: string): string[] => {
    const files = listing.split('\n').filter((line) => line.startsWith('/') || /^[A-Za-z]:[\\/]/.test(line));
    if (files.length === 0) return ['TypeScript listed no files, so what it read could not be checked.'];
    const problems: string[] = [];
    for (const file of files) {
        if (isInside(file, repository)) problems.push(`TypeScript read ${file} of the repository.`);
        else if (!isInside(file, appFolder)) problems.push(`TypeScript read ${file}, which is outside the app.`);
    }
    return problems;
};

export interface SourceMap {
    /** Where the map file is, so that its relative sources can be resolved. */
    readonly file: string;
    readonly sources: readonly string[];
    readonly sourcesContent: readonly (string | null)[];
}

const PROJECT_FILE = /\/node_modules\/(@kurabe-charts\/(?:core|react))\/(.+)$/;

/**
 * Checks the source maps of the built app, which list every module that the browser runs: all of them must be inside the app,
 * and the files of the project's packages must have the content of the packed files.
 */
export const checkSourceMaps = (
    maps: readonly SourceMap[],
    appFolder: string,
    repository: string,
    packed: ReadonlyMap<string, ReadonlyMap<string, Uint8Array>>,
    expected: readonly string[],
): string[] => {
    if (maps.length === 0) return ['The build made no source map, so the modules in the bundle could not be checked.'];
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const map of maps) {
        map.sources.forEach((source, index) => {
            const path = resolve(dirname(map.file), source);
            if (isInside(path, repository)) {
                problems.push(`The bundle contains ${path} of the repository.`);
                return;
            }
            if (!isInside(path, appFolder)) {
                problems.push(`The bundle contains ${path}, which is outside the app.`);
                return;
            }
            const match = PROJECT_FILE.exec(path.split(sep).join('/'));
            if (match === null) return;
            const [, name = '', file = ''] = match;
            seen.add(name);
            const content = packed.get(name)?.get(file);
            if (content === undefined) problems.push(`The bundle contains ${name}/${file}, which is not in the packed file.`);
            else if (Buffer.from(content).toString('utf8') !== map.sourcesContent[index]) {
                problems.push(`The bundle contains ${name}/${file}, which differs from the packed file.`);
            }
        });
    }
    for (const name of expected) {
        if (!seen.has(name)) problems.push(`${name} is not in the bundle, so the app does not use the packed file.`);
    }
    return problems;
};

/** Finds the folder of an installed package from a real file of it, for hashing. */
export const packageRootOf = (file: string, name: string): string => {
    let current = dirname(realpathSync(file));
    while (current !== dirname(current)) {
        const manifest = join(current, 'package.json');
        if (existsSync(manifest) && (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string }).name === name) return current;
        current = dirname(current);
    }
    throw new Error(`No package.json of ${name} was found above ${file}.`);
};
