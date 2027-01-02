import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
    type SourceMap,
} from './isolation.ts';

let folder: string;

beforeEach(() => {
    folder = realpathSync(mkdtempSync(join(tmpdir(), 'isolation-test-')));
});

afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
});

const write = (path: string, content: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
};

describe('checkOutsideRepository', () => {
    it('accepts a folder whose parents have nothing that Node.js, TypeScript or pnpm would pick up', () => {
        mkdirSync(join(folder, 'work', 'app'), { recursive: true });

        expect(checkOutsideRepository(join(folder, 'work', 'app'), '/repository/elsewhere', folder)).toEqual([]);
    });

    it('rejects a folder inside the repository', () => {
        mkdirSync(join(folder, 'repo', 'tmp'), { recursive: true });

        expect(checkOutsideRepository(join(folder, 'repo', 'tmp'), join(folder, 'repo'), folder)).toContainEqual(
            expect.stringMatching(/inside the repository/),
        );
    });

    it.each(['node_modules', 'package.json', 'pnpm-workspace.yaml'])('rejects a parent folder that has %s', (name) => {
        mkdirSync(join(folder, 'parent', 'work'), { recursive: true });
        if (name === 'node_modules') mkdirSync(join(folder, 'parent', name));
        else writeFileSync(join(folder, 'parent', name), '{}');

        expect(checkOutsideRepository(join(folder, 'parent', 'work'), '/repository/elsewhere', folder)).toContainEqual(
            expect.stringMatching(new RegExp(`${name}.*resolution`)),
        );
    });

    it('does not look at the ceiling or above it', () => {
        mkdirSync(join(folder, 'work', 'app'), { recursive: true });
        writeFileSync(join(folder, 'work', 'package.json'), '{}');

        expect(checkOutsideRepository(join(folder, 'work', 'app'), '/repository/elsewhere', join(folder, 'work'))).toEqual([]);
    });
});

describe('hashTree and compareTrees', () => {
    it('lists every file by relative path, without following links out of the folder', () => {
        write(join(folder, 'a', 'dist', 'index.js'), 'one');
        write(join(folder, 'a', 'package.json'), '{}');
        mkdirSync(join(folder, 'outside'));
        write(join(folder, 'outside', 'secret.js'), 'x');
        symlinkSync(join(folder, 'outside'), join(folder, 'a', 'linked'));

        const tree = hashTree(join(folder, 'a'));

        expect([...tree.keys()].sort()).toEqual(['dist/index.js', 'package.json']);
        expect(tree.get('dist/index.js')).toBe(createHash('sha256').update('one').digest('hex'));
    });

    it('reports nothing for equal trees', () => {
        const tree = hashFiles(new Map([['dist/index.js', Buffer.from('one')]]));

        expect(compareTrees('core', tree, new Map(tree))).toEqual([]);
    });

    it('reports a file with other content, a missing file and an extra file', () => {
        const expected = hashFiles(
            new Map([
                ['dist/index.js', Buffer.from('one')],
                ['dist/gone.js', Buffer.from('two')],
            ]),
        );
        const actual = hashFiles(
            new Map([
                ['dist/index.js', Buffer.from('changed')],
                ['dist/extra.js', Buffer.from('three')],
            ]),
        );

        const problems = compareTrees('core', expected, actual);

        expect(problems).toContainEqual(expect.stringMatching(/dist\/index\.js.*differs from the packed file/));
        expect(problems).toContainEqual(expect.stringMatching(/dist\/gone\.js is missing from the installed files/));
        expect(problems).toContainEqual(expect.stringMatching(/dist\/extra\.js is in the installed files but not in the packed file/));
    });

    it('names the two sides as asked', () => {
        const problems = compareTrees('core', new Map([['a.js', '1']]), new Map([['a.js', '2']]), { expected: 'the build', actual: 'the tarball' });

        expect(problems).toEqual(['core: a.js in the tarball differs from the build.']);
    });
});

describe('checkLockfile', () => {
    const app = '/work/app';
    const tarball = { path: '/work/tarballs/kurabe-charts-core-0.0.0.tgz', integrity: 'sha512-AAAA' };
    const lock = (extra = '') => `lockfileVersion: '9.0'

packages:

  '@kurabe-charts/core@file:../tarballs/kurabe-charts-core-0.0.0.tgz':
    resolution: {integrity: sha512-AAAA, tarball: file:../tarballs/kurabe-charts-core-0.0.0.tgz}
    version: 0.0.0
${extra}`;

    it('accepts a lock file that installs the packed file', () => {
        expect(checkLockfile(lock(), app, [tarball], '/repo')).toEqual([]);
    });

    it.each([
        ['a workspace specifier', "  'x@workspace:*':\n    version: workspace:*\n", /workspace:/],
        ['a link to a folder', "  'x@link:../core':\n    version: link:../core\n", /link:/],
        ['a file other than the packed ones', "  'x@file:../other.tgz':\n    version: file:../other.tgz\n", /other\.tgz/],
        ['the path of the repository', '  # /repo/packages/core\n', /\/repo/],
    ])('rejects %s', (_, extra, message) => {
        expect(checkLockfile(lock(extra), app, [tarball], '/repo')).toContainEqual(expect.stringMatching(message));
    });

    it('accepts the keys and versions that pnpm writes for a package with peer dependencies', () => {
        const peers = `lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      '@kurabe-charts/core':
        specifier: file:/work/tarballs/kurabe-charts-core-0.0.0.tgz
        version: file:../tarballs/kurabe-charts-core-0.0.0.tgz(react@19.3.1)

snapshots:

  '@kurabe-charts/core@file:../tarballs/kurabe-charts-core-0.0.0.tgz(react@19.3.1)':
    dependencies:
      react: 19.3.1

  # integrity: ${tarball.integrity}
`;

        expect(checkLockfile(peers, app, [tarball], '/repo')).toEqual([]);
    });

    it('rejects a project package that comes from the registry', () => {
        const registry = lock().replace('@file:../tarballs/kurabe-charts-core-0.0.0.tgz', '@0.0.0');

        expect(checkLockfile(registry, app, [tarball], '/repo')).toContainEqual(expect.stringMatching(/not from a packed file/));
    });

    it('rejects a lock file that does not contain the integrity of the packed file', () => {
        expect(checkLockfile(lock(), app, [{ ...tarball, integrity: 'sha512-BBBB' }], '/repo')).toContainEqual(
            expect.stringMatching(/integrity/),
        );
    });
});

describe('checkAbsentPackages', () => {
    const lockOf = (...keys: string[]) => ['packages:', '', ...keys.flatMap((key) => [`  ${key}:`, '    resolution: {}', ''])].join('\n');
    const react = ['react', 'react-dom'];

    it('accepts a lock file without the packages', () => {
        const lock = lockOf("'@kurabe-charts/core@file:../core.tgz'", 'd3-scale@4.0.2', 'react-is@19.0.0', "'@types/react@19.0.0'");

        expect(checkAbsentPackages(lock, react)).toEqual([]);
    });

    it.each(['react', 'react-dom'])('rejects a lock file that installs %s', (name) => {
        expect(checkAbsentPackages(lockOf('d3-scale@4.0.2', `${name}@19.0.0`), react)).toEqual([expect.stringContaining(`installs ${name},`)]);
    });
});

describe('checkListedFiles', () => {
    it('accepts files inside the app', () => {
        expect(checkListedFiles('/work/app/src/main.ts\n/work/app/node_modules/x/index.d.ts\n', '/work/app', '/repo')).toEqual([]);
    });

    it.each([
        ['a file of the repository', '/repo/packages/core/src/index.ts', /\/repo\/packages/],
        ['a file outside the app', '/usr/lib/node_modules/typescript/lib/lib.d.ts', /outside the app/],
        ['a file in a folder that only starts like the app', '/work/app-other/a.d.ts', /outside the app/],
    ])('rejects %s', (_, line, message) => {
        expect(checkListedFiles(`/work/app/src/main.ts\n${line}\n`, '/work/app', '/repo')).toContainEqual(expect.stringMatching(message));
    });

    it('rejects an empty list, which means that nothing was checked', () => {
        expect(checkListedFiles('', '/work/app', '/repo')).toContainEqual(expect.stringMatching(/no files/));
    });
});

describe('checkSourceMaps', () => {
    const packed = new Map([
        ['@kurabe-charts/core', new Map([['dist/line-plan.js', Buffer.from('export const plan = 1;\n')]])],
        ['@kurabe-charts/react', new Map([['dist/line-chart.js', Buffer.from('export const chart = 2;\n')]])],
    ]);
    const coreSource = '../../../app/node_modules/.pnpm/core@x/node_modules/@kurabe-charts/core/dist/line-plan.js';
    const reactSource = '../../../app/node_modules/.pnpm/react@x/node_modules/@kurabe-charts/react/dist/line-chart.js';
    const map = (sources: string[], contents: string[]): SourceMap => ({
        file: '/work/site/react/assets/index.js.map',
        sources,
        sourcesContent: contents,
    });

    it('accepts a bundle whose project code comes from the packed files', () => {
        const maps = [
            map([coreSource, reactSource, '../../../app/src/main.tsx'], ['export const plan = 1;\n', 'export const chart = 2;\n', 'x']),
        ];

        expect(checkSourceMaps(maps, '/work/app', '/repo', packed, ['@kurabe-charts/core', '@kurabe-charts/react'])).toEqual([]);
    });

    it('rejects a source of the repository', () => {
        const maps = [map([coreSource, '../../../../repo/packages/core/src/line-plan.ts'], ['export const plan = 1;\n', 'x'])];

        expect(checkSourceMaps(maps, '/work/app', '/repo', packed, ['@kurabe-charts/core'])).toContainEqual(
            expect.stringMatching(/\/repo\/packages\/core\/src/),
        );
    });

    it('rejects project code whose content differs from the packed file', () => {
        const maps = [map([coreSource], ['export const plan = 99;\n'])];

        expect(checkSourceMaps(maps, '/work/app', '/repo', packed, ['@kurabe-charts/core'])).toContainEqual(
            expect.stringMatching(/line-plan\.js.*differs from the packed file/),
        );
    });

    it('rejects project code that the packed files do not have', () => {
        const maps = [map([coreSource.replace('line-plan', 'invented')], ['x'])];

        expect(checkSourceMaps(maps, '/work/app', '/repo', packed, ['@kurabe-charts/core'])).toContainEqual(
            expect.stringMatching(/invented\.js.*not in the packed/),
        );
    });

    it('rejects a bundle without the package that the app is meant to use', () => {
        const maps = [map([coreSource], ['export const plan = 1;\n'])];

        expect(checkSourceMaps(maps, '/work/app', '/repo', packed, ['@kurabe-charts/core', '@kurabe-charts/react'])).toContainEqual(
            expect.stringMatching(/@kurabe-charts\/react is not in the bundle/),
        );
    });

    it('rejects when there is no source map to check', () => {
        expect(checkSourceMaps([], '/work/app', '/repo', packed, ['@kurabe-charts/core'])).toContainEqual(expect.stringMatching(/no source map/));
    });
});

describe('checkRegistryLockfile', () => {
    const packages = [
        { name: '@kurabe-charts/react', integrity: 'sha512-react' },
        { name: '@kurabe-charts/core', integrity: 'sha512-core' },
    ];
    const lock = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

packages:

  '@kurabe-charts/core@0.1.0':
    resolution: {integrity: sha512-core}

  '@kurabe-charts/react@0.1.0':
    resolution: {integrity: sha512-react}
    peerDependencies:
      react: ^19.0.0

snapshots:

  '@kurabe-charts/core@0.1.0':
    dependencies:
      d3-scale: 4.0.3

  '@kurabe-charts/react@0.1.0(react@19.3.1)':
    dependencies:
      '@kurabe-charts/core': 0.1.0
      react: 19.3.1
`;

    it('accepts packages that came from a registry with the approved contents', () => {
        expect(checkRegistryLockfile(lock, '0.1.0', packages)).toEqual([]);
    });

    it('accepts a registry that is named with the address of the file', () => {
        const named = lock.replace('{integrity: sha512-core}', '{integrity: sha512-core, tarball: http://127.0.0.1:1/core.tgz}');

        expect(checkRegistryLockfile(named, '0.1.0', packages)).toEqual([]);
    });

    it.each([
        ['an override replaces the core', lock.replace('packages:', "overrides:\n  '@kurabe-charts/core': 0.1.0\n\npackages:"), /overrides/],
        ['a package comes from a local file', lock.replaceAll('core@0.1.0', 'core@file:../core.tgz'), /file:/],
        ['a package is linked', `${lock}\n# link:../core\n`, /link:/],
        ['the core has other contents', lock.replace('sha512-core', 'sha512-other'), /core.*approved/],
        ['a second version of the core is installed', lock.replace('snapshots:', "  '@kurabe-charts/core@0.0.9':\n    resolution: {integrity: sha512-old}\n\nsnapshots:"), /0\.0\.9/],
        ['the core is missing', lock.replaceAll('@kurabe-charts/core@', '@someone/core@'), /does not install @kurabe-charts\/core/],
    ])('rejects a lock file where %s', (_name, changed, message) => {
        expect(checkRegistryLockfile(changed, '0.1.0', packages).join('\n')).toMatch(message);
    });
});
