export const npmRegistry = 'https://registry.npmjs.org/';

/** What a registry has under one version number, compared with the file that was approved for it. */
export interface VersionState {
    readonly kind: 'absent' | 'same' | 'different' | 'withdrawn' | 'unknown';
    readonly detail: string;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Asks a registry about a version. Every answer that does not settle the question is `unknown`, never `absent`. */
export const readRegistry = async (
    registry: string,
    name: string,
    version: string,
    integrity: string,
    fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<VersionState> => {
    const unknown = (detail: string): VersionState => ({ kind: 'unknown', detail });
    let status: number;
    let body: unknown;
    try {
        const response = await fetcher(`${registry}${name.replace('/', '%2f')}`, {
            headers: { accept: 'application/json', 'cache-control': 'no-cache' },
            signal: AbortSignal.timeout(30_000),
        });
        status = response.status;
        body = await response.json();
    } catch (error) {
        return unknown(`The registry gave no usable answer: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (status !== 200 && status !== 404) return unknown(`The registry answered with the status ${String(status)}.`);
    if (!isObject(body)) return unknown('The registry gave an answer that is not a package.');

    const time = isObject(body['time']) ? body['time'] : {};
    const unpublished = time['unpublished'];
    if (unpublished !== undefined) {
        const versions = isObject(unpublished) ? unpublished['versions'] : undefined;
        if (!Array.isArray(versions) || versions.includes(version)) return { kind: 'withdrawn', detail: 'The package was unpublished.' };
    }
    if (status === 404) return { kind: 'absent', detail: 'The registry does not have the package.' };

    const versions = body['versions'];
    if (!isObject(versions)) return unknown('The registry gave an answer without versions.');
    const published = versions[version];
    if (published === undefined) {
        return version in time
            ? { kind: 'withdrawn', detail: `${version} was unpublished.` }
            : { kind: 'absent', detail: `The registry has the package, but not ${version}.` };
    }
    const dist = isObject(published) ? published['dist'] : undefined;
    const found = isObject(dist) ? dist['integrity'] : undefined;
    if (typeof found !== 'string') return unknown(`The registry shows no integrity for ${version}.`);
    return found === integrity
        ? { kind: 'same', detail: 'The registry has the approved file.' }
        : { kind: 'different', detail: `The registry has ${found}, but the approved file is ${integrity}.` };
};

export interface Verdict {
    readonly step: 'publish-core' | 'publish-react' | 'complete' | 'stop';
    readonly reason: string;
}

/** Decides what may be done next. Core always goes first, because the React package cannot be installed without it. */
export const judge = (core: VersionState, react: VersionState): Verdict => {
    const states = [core, react];
    if (states.some(({ kind }) => kind === 'unknown')) {
        return { step: 'stop', reason: 'The state of the registry is not known. Publish nothing, and ask again when it answers.' };
    }
    if (states.some(({ kind }) => kind === 'different')) {
        return { step: 'stop', reason: 'The version exists with other contents than the approved file. Publish nothing more of this version. Find out who published it.' };
    }
    if (states.some(({ kind }) => kind === 'withdrawn')) {
        return { step: 'stop', reason: 'The version was unpublished, and its number can never be used again. Prepare a new version of both packages.' };
    }
    if (core.kind === 'absent' && react.kind === 'absent') return { step: 'publish-core', reason: 'Neither package has this version yet.' };
    if (core.kind === 'same' && react.kind === 'absent') return { step: 'publish-react', reason: 'The approved core is published, and the React package is not.' };
    if (core.kind === 'same') return { step: 'complete', reason: 'Both approved files are published.' };
    return { step: 'stop', reason: 'The React package is published without its core, so nobody can install it. This order should not happen. Find the cause first.' };
};

/** The arguments for `npm` that publish one approved file. The rehearsal uses the same ones with another registry. */
export const publishArguments = (file: string, registry: string): string[] => [
    'publish',
    file,
    '--access',
    'public',
    '--tag',
    'latest',
    '--registry',
    registry,
    // A registry that is set for the scope in an .npmrc wins over --registry.
    `--@kurabe-charts:registry=${registry}`,
];

/** Writes a command so that a shell reads the same arguments when it is pasted. */
export const commandLine = (command: string, args: readonly string[]): string =>
    [command, ...args].map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : `'${part.replaceAll("'", String.raw`'\''`)}'`)).join(' ');
