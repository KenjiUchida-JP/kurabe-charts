import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { hasClientDirective } from '../scripts/client-directive.ts';

const entry = fileURLToPath(new URL('./index.ts', import.meta.url));
const buildConfig = fileURLToPath(new URL('../tsconfig.build.json', import.meta.url));

/** Compiles the entry as `pnpm build` does, in memory, so that the test does not need a build. */
const readFile = (path: string) => ts.sys.readFile(path);

const compileEntry = (source: string): string => {
    const { config } = ts.readConfigFile(buildConfig, readFile) as { config: { extends: string; compilerOptions: object } };
    const base = ts.readConfigFile(fileURLToPath(new URL('../../../tsconfig.base.json', import.meta.url)), readFile)
        .config as { compilerOptions: object };
    const { options } = ts.convertCompilerOptionsFromJson({ ...base.compilerOptions, ...config.compilerOptions }, '.');
    return ts.transpileModule(source, { compilerOptions: options, fileName: entry }).outputText;
};

describe('the public entry of the react package', () => {
    it('is compiled with "use client" as its first statement, so that bundlers treat it as a client boundary', () => {
        const output = compileEntry(readFileSync(entry, 'utf8'));

        expect(hasClientDirective(output)).toBe(true);
    });

    it('is detected as missing when the directive is removed', () => {
        const source = readFileSync(entry, 'utf8').replace(/^['"]use client['"];\n/, '');

        expect(hasClientDirective(compileEntry(source))).toBe(false);
    });
});

describe('hasClientDirective', () => {
    it.each([
        [`'use client';\nexport {};`, true],
        [`"use client"\nexport {};`, true],
        [`// licence\n/* note */\n'use client';\nexport {};`, true],
        [`'use strict';\n'use client';\nexport {};`, true],
        [`export {};\n'use client';`, false],
        [`import { a } from './a.js';\n'use client';`, false],
        [`const text = 'use client';`, false],
        [`\`use client\`;\nexport {};`, false],
        [`'use clients';\nexport {};`, false],
        [`// 'use client';\nexport {};`, false],
        [``, false],
    ])('judges %j as %s', (code, expected) => {
        expect(hasClientDirective(code)).toBe(expected);
    });
});
