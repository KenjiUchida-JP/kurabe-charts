/**
 * Damage that a package must not survive. Each entry changes the files of a package that passes the inspection, and names
 * the message that the inspection must give. The unit tests apply them to a small package, and `pnpm package-check` applies them
 * to the real tarballs, so the inspection is shown to find a fault every time it runs.
 */
export interface Mutation {
    readonly name: string;
    /** The package that the damage is meant for. Every package when omitted. */
    readonly only?: '@kurabe-charts/core' | '@kurabe-charts/react';
    readonly apply: (files: Map<string, Buffer>) => void;
    readonly detectedAs: RegExp;
}

const edit = (files: Map<string, Buffer>, path: string, change: (text: string) => string): void => {
    const current = files.get(path);
    if (current === undefined) throw new Error(`${path} is not in the package, so the damage cannot be applied.`);
    const changed = change(current.toString('utf8'));
    if (changed === current.toString('utf8')) throw new Error(`The damage did not change ${path}.`);
    files.set(path, Buffer.from(changed));
};

type Json = Record<string, unknown>;

const editManifest = (files: Map<string, Buffer>, change: (manifest: Json) => void): void => {
    edit(files, 'package.json', (text) => {
        const manifest = JSON.parse(text) as Json;
        change(manifest);
        return `${JSON.stringify(manifest, null, 4)}\n`;
    });
};

const rootEntry = (manifest: Json): Json => (manifest['exports'] as Json)['.'] as Json;

/** A file that the entry imports, so that dropping it breaks the entry. */
const importedByEntry = (files: Map<string, Buffer>): string => {
    const entry = files.get('dist/index.js')?.toString('utf8') ?? '';
    const imported = /from '\.\/([^']+\.js)'/.exec(entry)?.[1];
    if (imported === undefined) throw new Error('dist/index.js imports no file of the package.');
    return `dist/${imported}`;
};

export const mutations: readonly Mutation[] = [
    {
        name: 'the entry of exports points to a file that does not exist',
        apply: (files) => editManifest(files, (manifest) => {
                rootEntry(manifest)['default'] = './dist/main.js';
            }),
        detectedAs: /exports.*\.\/dist\/main\.js.*not in the package/s,
    },
    {
        name: 'the entry of exports lost the types condition',
        apply: (files) => editManifest(files, (manifest) => {
                delete rootEntry(manifest)['types'];
            }),
        detectedAs: /types condition/,
    },
    {
        name: 'the exports field is gone',
        apply: (files) => editManifest(files, (manifest) => {
                delete manifest['exports'];
            }),
        detectedAs: /no exports field/,
    },
    {
        name: 'the declaration file of the entry is missing',
        apply: (files) => files.delete('dist/index.d.ts'),
        detectedAs: /exports.*\.\/dist\/index\.d\.ts.*not in the package/s,
    },
    {
        name: 'a file that the entry imports is left out of files',
        apply: (files) => files.delete(importedByEntry(files)),
        detectedAs: /imports \.\/.*not in the package/s,
    },
    {
        name: 'the README is missing',
        apply: (files) => files.delete('README.md'),
        detectedAs: /no README\.md/,
    },
    {
        name: 'the README links to a file by a relative path',
        apply: (files) => edit(files, 'README.md', (text) => `${text}\n[日本語](../../README.ja.md)\n`),
        detectedAs: /does not open outside the repository/,
    },
    {
        name: 'the README says that the package is not on npm',
        apply: (files) => edit(files, 'README.md', (text) => `${text}\nThe packages are not published to npm yet.\n`),
        detectedAs: /not published/,
    },
    {
        name: 'the README explains how to build the package from the repository',
        apply: (files) => edit(files, 'README.md', (text) => `${text}\ngit clone https://github.com/KenjiUchida-JP/kurabe-charts.git\n`),
        detectedAs: /built from the repository/,
    },
    {
        name: 'the license file is missing',
        apply: (files) => files.delete('LICENSE'),
        detectedAs: /no LICENSE file/,
    },
    {
        name: 'the license file is not the one of the repository',
        apply: (files) => edit(files, 'LICENSE', (text) => text.replace(/Copyright \(c\) \d{4}/, 'Copyright (c) 1999')),
        detectedAs: /LICENSE differs/,
    },
    {
        name: 'the license field of the manifest is missing',
        apply: (files) => editManifest(files, (manifest) => {
                delete manifest['license'];
            }),
        detectedAs: /license field/,
    },
    {
        name: "'use client' is gone from the entry",
        only: '@kurabe-charts/react',
        apply: (files) => edit(files, 'dist/index.js', (text) => text.replace(/^'use client';\n/, '')),
        detectedAs: /'use client'/,
    },
    {
        name: 'a path of the machine that built it is in a file',
        apply: (files) => edit(files, 'dist/index.js', (text) => `${text}// Built in /home/someone/projects/kurabe-charts\n`),
        detectedAs: /path of the machine/,
    },
    {
        name: 'a test file is packed',
        apply: (files) => files.set('dist/line-chart.test.js', Buffer.from('export {};\n')),
        detectedAs: /test or demo file/,
    },
    {
        name: 'a demo is packed',
        apply: (files) => files.set('playground/main.js', Buffer.from('export {};\n')),
        detectedAs: /test or demo file/,
    },
    {
        name: 'the manifest depends on a workspace',
        apply: (files) =>
            editManifest(files, (manifest) => {
                manifest['dependencies'] = { ...(manifest['dependencies'] as Json), 'kurabe-sibling': 'workspace:*' };
            }),
        detectedAs: /only resolves inside this repository/,
    },
    {
        name: 'a file imports a package that is not declared as a dependency',
        apply: (files) => edit(files, 'dist/index.js', (text) => `${text}import 'vitest';\n`),
        detectedAs: /vitest.*not a dependency/s,
    },
    {
        name: 'a file imports a file outside the package',
        apply: (files) => edit(files, 'dist/index.js', (text) => `${text}export * from '../../core/src/index.js';\n`),
        detectedAs: /leaves the package/,
    },
    {
        name: 'code of another project is inlined with its banner',
        apply: (files) => edit(files, 'dist/index.js', (text) => `/*! d3-scale v4.0.2 Copyright 2010-2023 Mike Bostock */\n${text}`),
        detectedAs: /another project/,
    },
    {
        name: 'a source map is packed',
        apply: (files) => files.set('dist/index.js.map', Buffer.from('{}')),
        detectedAs: /unexpected file/,
    },
    {
        name: 'the package is not marked as ESM',
        apply: (files) => editManifest(files, (manifest) => {
                delete manifest['type'];
            }),
        detectedAs: /"type": "module"/,
    },
    {
        name: 'the package is marked as private',
        apply: (files) => editManifest(files, (manifest) => {
                manifest['private'] = true;
            }),
        detectedAs: /"private": true/,
    },
    {
        name: 'the manifest names another repository',
        apply: (files) => editManifest(files, (manifest) => {
                manifest['repository'] = { type: 'git', url: 'git+https://github.com/someone/kurabe-charts.git' };
            }),
        detectedAs: /repository\.url/,
    },
    {
        name: 'a script runs when the package is installed',
        apply: (files) => editManifest(files, (manifest) => {
                manifest['scripts'] = { postinstall: 'node dist/index.js' };
            }),
        detectedAs: /postinstall/,
    },
];

/** Damage that only shows when both packages are looked at together. */
export interface SetMutation {
    readonly name: string;
    readonly apply: (packages: { readonly core: Map<string, Buffer>; readonly react: Map<string, Buffer> }) => void;
    readonly detectedAs: RegExp;
}

export const setMutations: readonly SetMutation[] = [
    {
        name: 'the react package has another version than the core',
        apply: ({ react }) =>
            editManifest(react, (manifest) => {
                manifest['version'] = '999.0.0';
            }),
        detectedAs: /versions differ/,
    },
    {
        name: 'the react package accepts a range of core versions',
        apply: ({ react }) =>
            editManifest(react, (manifest) => {
                manifest['dependencies'] = { ...(manifest['dependencies'] as Json), '@kurabe-charts/core': `^${String(manifest['version'])}` };
            }),
        detectedAs: /depends on core/,
    },
];
