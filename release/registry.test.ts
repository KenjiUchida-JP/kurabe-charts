import { describe, expect, it } from 'vitest';
import { commandLine, judge, publishArguments, readRegistry, type VersionState } from './registry.ts';

const version = '0.1.0';
const ours = 'sha512-ours';

const respond = (status: number, body?: unknown) => (): Promise<Response> =>
    Promise.resolve(new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status }));

const read = (fetcher: () => Promise<Response>) => readRegistry('http://registry.example/', '@kurabe-charts/core', version, ours, fetcher);

describe('readRegistry', () => {
    it('says absent when the registry does not know the package', async () => {
        expect((await read(respond(404, { error: 'Not found' }))).kind).toBe('absent');
    });

    it('says absent when the package has only other versions', async () => {
        expect((await read(respond(200, { versions: { '0.0.9': { dist: { integrity: 'sha512-old' } } }, time: { '0.0.9': 'x' } }))).kind).toBe('absent');
    });

    it('says same when the version has the integrity of the approved file', async () => {
        expect((await read(respond(200, { versions: { [version]: { dist: { integrity: ours } } } }))).kind).toBe('same');
    });

    it('says different when the version has other contents', async () => {
        expect((await read(respond(200, { versions: { [version]: { dist: { integrity: 'sha512-other' } } } }))).kind).toBe('different');
    });

    it.each([
        ['one version was removed', { versions: {}, time: { [version]: '2027-01-01' } }],
        ['every version was removed', { time: { unpublished: { versions: [version] } } }],
        ['every version was removed and the versions are not listed', { time: { unpublished: {} } }],
    ])('says withdrawn when %s, because the number cannot be used again', async (_name, body) => {
        expect((await read(respond(200, body))).kind).toBe('withdrawn');
        if ('unpublished' in body.time) expect((await read(respond(404, body))).kind).toBe('withdrawn');
    });

    it.each([
        ['the registry fails', respond(503, 'unavailable')],
        ['the request is refused', respond(403, {})],
        ['the answer is not JSON', respond(200, '<html>')],
        ['the answer has no versions', respond(200, {})],
        ['the version has no integrity', respond(200, { versions: { [version]: {} } })],
        ['a 404 is not an answer of a registry', respond(404, '<html>')],
        ['there is no connection', () => Promise.reject(new Error('offline'))],
    ])('says unknown when %s', async (_name, fetcher) => {
        expect((await read(fetcher)).kind).toBe('unknown');
    });
});

describe('judge', () => {
    const state = (kind: VersionState['kind']): VersionState => ({ kind, detail: '' });

    it.each([
        ['absent', 'absent', 'publish-core'],
        ['same', 'absent', 'publish-react'],
        ['same', 'same', 'complete'],
    ] as const)('core %s and react %s: %s', (core, react, step) => {
        expect(judge(state(core), state(react)).step).toBe(step);
    });

    const kinds = ['absent', 'same', 'different', 'withdrawn', 'unknown'] as const;
    const goesOn = new Set(['absent/absent', 'same/absent', 'same/same']);
    it.each(kinds.flatMap((core) => kinds.map((react) => [core, react] as const)).filter((pair) => !goesOn.has(pair.join('/'))))(
        'core %s and react %s: stop, with a reason',
        (core, react) => {
            const verdict = judge(state(core), state(react));

            expect(verdict.step).toBe('stop');
            expect(verdict.reason).not.toBe('');
        },
    );
});

describe('publishArguments', () => {
    it('names the public access and the registry, also for the scope, so that no setting of the machine can redirect it', () => {
        expect(publishArguments('/out/core.tgz', 'https://registry.npmjs.org/')).toEqual([
            'publish',
            '/out/core.tgz',
            '--access',
            'public',
            '--tag',
            'latest',
            '--registry',
            'https://registry.npmjs.org/',
            '--@kurabe-charts:registry=https://registry.npmjs.org/',
        ]);
    });
});

describe('commandLine', () => {
    it('can be pasted into a shell as it is', () => {
        expect(commandLine('npm', ['publish', '/out/core.tgz', '--@kurabe-charts:registry=https://registry.npmjs.org/'])).toBe(
            'npm publish /out/core.tgz --@kurabe-charts:registry=https://registry.npmjs.org/',
        );
        expect(commandLine('npm', ['publish', "/my files/it's/$(x).tgz"])).toBe(String.raw`npm publish '/my files/it'\''s/$(x).tgz'`);
    });
});
