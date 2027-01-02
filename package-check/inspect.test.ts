import { describe, expect, it } from 'vitest';
import {
    coreExpectation,
    fixtureContext,
    fixtureLicense,
    reactExpectation,
    validCore,
    validReact,
} from './fixture.ts';
import { inspectPackage, inspectSet, type PackageExpectation } from './inspect.ts';
import { mutations, setMutations } from './mutations.ts';

const inspect = (files: Map<string, Buffer>, expectation: PackageExpectation) =>
    inspectPackage(files, expectation, fixtureContext);

const edit = (files: Map<string, Buffer>, path: string, change: (text: string) => string) => {
    files.set(path, Buffer.from(change(files.get(path)?.toString() ?? '')));
};

describe('inspectPackage', () => {
    it('accepts a package that has everything an installer needs', () => {
        expect(inspect(validCore(), coreExpectation)).toEqual([]);
        expect(inspect(validReact(), reactExpectation)).toEqual([]);
    });

    describe('what the package declares', () => {
        it('rejects an entry whose file is not in the package', () => {
            const files = validCore();
            files.delete('dist/index.js');

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/exports.*dist\/index\.js.*not in the package/s));
        });

        it('rejects an entry without declarations', () => {
            const files = validCore();
            edit(files, 'package.json', (text) => text.replace('"types": "./dist/index.d.ts",', ''));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/types condition/));
        });

        it('rejects a manifest that is not JSON', () => {
            const files = validCore();
            files.set('package.json', Buffer.from('{'));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/package\.json is not valid JSON/));
        });

        it('rejects a package that is not ESM', () => {
            const files = validCore();
            edit(files, 'package.json', (text) => text.replace('"type": "module",', ''));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/"type": "module"/));
        });

        it('rejects a name other than the expected one', () => {
            expect(inspect(validCore(), reactExpectation)).toContainEqual(expect.stringMatching(/name is "@kurabe-charts\/core"/));
        });

        it.each(['workspace:*', 'link:../core', 'file:../core.tgz', 'portal:../core', 'github:owner/core', '../core'])(
            'rejects a dependency on %s, which only works inside this repository',
            (specifier) => {
                const files = validReact();
                edit(files, 'package.json', (text) => text.replace('"0.0.0"\n    }', `"${specifier}"\n    }`));

                expect(inspect(files, reactExpectation)).toContainEqual(expect.stringMatching(/only resolves inside this repository/));
            },
        );
    });

    describe('what is packed', () => {
        it.each(['dist/line-chart.test.js', 'dist/line-chart.test.d.ts', 'dist/line-chart.spec.js', 'dist/__tests__/a.js'])(
            'rejects the test file %s',
            (path) => {
                const files = validCore();
                files.set(path, Buffer.from('export {};\n'));

                expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/test or demo file/));
            },
        );

        it.each([
            'playground/index.html',
            'e2e/tests/a.ts',
            'src/index.ts',
            'examples/a.js',
            'demo/main.js',
            'dist/demo.js',
            'dist/line-chart.demo.js',
            'dist/demo-data.d.ts',
            'dist/fixtures.js',
        ])(
            'rejects the source or demo file %s',
            (path) => {
                const files = validCore();
                files.set(path, Buffer.from('x'));

                expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/test or demo file/));
            },
        );

        it.each(['dist/index.js.map', 'tsconfig.json', '.npmrc', 'dist/data.json'])('rejects the unlisted file %s', (path) => {
            const files = validCore();
            files.set(path, Buffer.from('{}'));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/unexpected file/));
        });

        it('rejects a file that dist imports but the package does not contain', () => {
            const files = validCore();
            files.delete('dist/line-chart.js');

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/dist\/index\.js imports \.\/line-chart\.js.*not in the package/s));
        });

        it('rejects a declaration file that refers to a file the package does not contain', () => {
            const files = validCore();
            files.delete('dist/line-chart.d.ts');

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/dist\/index\.d\.ts imports \.\/line-chart\.js.*not in the package/s));
        });

        it('rejects an import that leaves the package', () => {
            const files = validCore();
            edit(files, 'dist/index.js', (text) => `${text}export * from '../../core/src/index.js';\n`);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/leaves the package/));
        });

        it('rejects an import without a file extension, which Node.js cannot resolve', () => {
            const files = validCore();
            edit(files, 'dist/index.js', (text) => text.replace('./line-chart.js', './line-chart'));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/without a file extension/));
        });

        it.each([
            ['a package that is not a dependency', `import 'vitest';\n`, /vitest.*not a dependency/s],
            ['a Node.js built-in module', `import { readFileSync } from 'node:fs';\n`, /Node\.js built-in/],
            ['a module that Node.js ships without a prefix', `import { join } from 'path';\n`, /path.*not a dependency/s],
            ['a file on this machine', `import '/opt/lib/a.js';\n`, /absolute/],
            ['a dynamic import of a source file', `export const load = () => import('../../src/a.js');\n`, /leaves the package/],
        ])('rejects %s', (_, code, message) => {
            const files = validCore();
            edit(files, 'dist/index.js', (text) => text + code);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(message));
        });

        it('rejects a type reference to a package that is not a dependency', () => {
            const files = validCore();
            edit(files, 'dist/index.d.ts', (text) => `/// <reference types="vitest" />\n${text}`);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/vitest.*not a dependency/s));
        });
    });

    describe('paths of the machine that built the package', () => {
        it.each([
            ['a home folder on Linux', '// built in /home/someone/project\n'],
            ['a home folder on macOS', "const root = '/Users/someone/project';\n"],
            ['a home folder on Windows', "const root = 'C:\\\\Users\\\\someone\\\\project';\n"],
            ['a temporary folder', '// from /tmp/build-1234/src/a.ts\n'],
            ['a pnpm store path', '// ../node_modules/.pnpm/d3-scale@4.0.2/node_modules/d3-scale\n'],
            ['a file URL', "export const url = 'file:///work/a.js';\n"],
            ['the folder of the repository', '// /home/maintainer/work/kurabe-charts/packages/core\n'],
        ])('rejects %s', (_, code) => {
            const files = validCore();
            edit(files, 'dist/index.js', (text) => text + code);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/path of the machine/));
        });

        it('finds a path in a declaration file and in the manifest', () => {
            const declarations = validCore();
            edit(declarations, 'dist/index.d.ts', (text) => `// /home/someone/a.ts\n${text}`);
            const manifest = validCore();
            edit(manifest, 'package.json', (text) => text.replace('"version"', '"description": "/Users/someone/x",\n    "version"'));

            expect(inspect(declarations, coreExpectation)).toContainEqual(expect.stringMatching(/dist\/index\.d\.ts.*path of the machine/s));
            expect(inspect(manifest, coreExpectation)).toContainEqual(expect.stringMatching(/package\.json.*path of the machine/s));
        });

        it('does not take ordinary words and URLs for paths', () => {
            const files = validCore();
            edit(files, 'dist/index.js', (text) => `${text}// See https://example.com/home/page and a/home/b for the ratio 1/2.\n`);

            expect(inspect(files, coreExpectation)).toEqual([]);
        });
    });

    describe('license', () => {
        it('rejects a package without a license file', () => {
            const files = validCore();
            files.delete('LICENSE');

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/no LICENSE file/));
        });

        it('rejects a license that differs from the one of the repository', () => {
            const files = validCore();
            files.set('LICENSE', Buffer.from(fixtureLicense.replace('2026', '2025')));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/LICENSE differs/));
        });

        it('rejects a manifest without the license field', () => {
            const files = validCore();
            edit(files, 'package.json', (text) => text.replace('"license": "MIT",', ''));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/license field/));
        });

        it('rejects a license field that the license file does not support', () => {
            const files = validCore();
            edit(files, 'package.json', (text) => text.replace('"MIT"', '"Apache-2.0"'));

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/license field "Apache-2\.0".*MIT/s));
        });

        it('rejects a license without a copyright line', () => {
            const files = validCore();
            const context = { ...fixtureContext, license: 'MIT License\n\nPermission is hereby granted.\n' };
            files.set('LICENSE', Buffer.from(context.license));

            expect(inspectPackage(files, coreExpectation, context)).toContainEqual(expect.stringMatching(/copyright notice/));
        });

        it.each([
            ['a bundler banner', '/*! d3-scale v4.0.2 | ISC */\n'],
            ['a license tag', '/** @license MIT */\n'],
            ['a preserved comment', '/* @preserve x */\n'],
            ['a copyright line', '// Copyright 2010-2023 Mike Bostock\n'],
        ])('rejects %s, which means code of another project is inside', (_, comment) => {
            const files = validCore();
            edit(files, 'dist/line-chart.js', (text) => comment + text);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/another project/));
        });
    });

    describe('the README', () => {
        const append = (files: Map<string, Buffer>, line: string) => edit(files, 'README.md', (text) => `${text}\n${line}\n`);

        it.each([
            [validCore, coreExpectation],
            [validReact, reactExpectation],
        ])('rejects a package without README.md', (valid, expectation) => {
            const files = valid();
            files.delete('README.md');

            expect(inspect(files, expectation)).toContainEqual(expect.stringMatching(/no README\.md/));
        });

        it.each([
            '[日本語](../../README.ja.md)',
            '[guide](README.ja.md "title")',
            '![chart](e2e/screenshots/packaged-line-chromium.png)',
            '<img src="chart.png" alt="chart">',
            '[guide]: ./docs/guide.md',
            '[root](/KenjiUchida-JP/kurabe-charts)',
        ])('rejects %s, which does not open outside the repository', (line) => {
            const files = validCore();
            append(files, line);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/does not open outside the repository/));
        });

        it('accepts absolute links, links inside the page and brackets in code', () => {
            const files = validCore();
            append(files, '[a](https://example.com/a) [b](#install) `handlers[name](value)`\n\n```ts\nhandlers[name](value);\n```');

            expect(inspect(files, coreExpectation)).toEqual([]);
        });

        it.each([
            'The packages are not published to npm yet.',
            'It is not on npm yet.',
            "The packages aren't published to npm yet.",
            'This package isn’t on npm yet.',
            'The packages are not\npublished yet.',
            'パッケージは npm で未公開です。',
            'npm にはまだ公開されていません。',
        ])(
            'rejects the notice "%s", which would stay on the published version',
            (line) => {
                const files = validCore();
                append(files, line);

                expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/not published/));
            },
        );

        it.each([
            'git clone https://github.com/KenjiUchida-JP/kurabe-charts.git',
            'pnpm build:packages',
            'pnpm --filter "./packages/*" pack --pack-destination ../out',
            'pnpm add ../kurabe-charts-tarballs/kurabe-charts-core-0.1.0.tgz',
        ])('rejects the step "%s", which builds the package from the repository', (line) => {
            const files = validCore();
            append(files, `\`\`\`sh\n${line}\n\`\`\``);

            expect(inspect(files, coreExpectation)).toContainEqual(expect.stringMatching(/built from the repository/));
        });
    });

    describe('use client', () => {
        it('rejects an entry of the react package that does not start with the directive', () => {
            const files = validReact();
            edit(files, 'dist/index.js', (text) => text.replace("'use client';\n", ''));

            expect(inspect(files, reactExpectation)).toContainEqual(expect.stringMatching(/'use client'/));
        });

        it('does not require the directive of a package that does not need it', () => {
            expect(inspect(validCore(), coreExpectation)).toEqual([]);
        });
    });
});

describe('inspectSet', () => {
    it('accepts a react package that depends on the version of core in the same set', () => {
        expect(inspectSet({ core: validCore(), react: validReact() })).toEqual([]);
    });

    it('rejects a react package that depends on another version of core', () => {
        const react = validReact();
        edit(react, 'package.json', (text) => text.replace('"@kurabe-charts/core": "0.0.0"', '"@kurabe-charts/core": "0.0.1"'));

        expect(inspectSet({ core: validCore(), react })).toContainEqual(expect.stringMatching(/core "0\.0\.1".*0\.0\.0/s));
    });

    it('rejects packages of different versions, even when react depends on the core of the set', () => {
        const react = validReact();
        edit(react, 'package.json', (text) => text.replace('"version": "0.0.0"', '"version": "0.0.1"'));

        expect(inspectSet({ core: validCore(), react })).toEqual([expect.stringMatching(/react is 0\.0\.1.*core is 0\.0\.0/s)]);
    });

    it('rejects a react package that does not depend on core', () => {
        const react = validReact();
        edit(react, 'package.json', (text) => text.replace('"@kurabe-charts/core": "0.0.0"', '"other": "0.0.0"'));

        expect(inspectSet({ core: validCore(), react })).toContainEqual(expect.stringMatching(/does not depend on @kurabe-charts\/core/));
    });
});

describe('the catalogue of damage', () => {
    const fixtures = { '@kurabe-charts/core': validCore, '@kurabe-charts/react': validReact } as const;
    const expectations = { '@kurabe-charts/core': coreExpectation, '@kurabe-charts/react': reactExpectation } as const;

    it('has damage for both packages', () => {
        expect(mutations.length).toBeGreaterThanOrEqual(12);
    });

    for (const { name, apply, detectedAs } of setMutations) {
        it(`is noticed in the set of packages: ${name}`, () => {
            const packages = { core: validCore(), react: validReact() };
            apply(packages);

            expect(inspectSet(packages)).toContainEqual(expect.stringMatching(detectedAs));
        });
    }

    for (const { name, only, apply, detectedAs } of mutations) {
        for (const packageName of Object.keys(fixtures) as (keyof typeof fixtures)[]) {
            if (only !== undefined && only !== packageName) continue;
            it(`is noticed in ${packageName}: ${name}`, () => {
                const files = fixtures[packageName]();
                apply(files);

                expect(inspect(files, expectations[packageName])).toContainEqual(expect.stringMatching(detectedAs));
            });
        }
    }
});
