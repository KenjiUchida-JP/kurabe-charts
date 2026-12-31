import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const eslint = new ESLint({ cwd: repositoryRoot });

const lintCoreSource = async (code: string) => {
    const [result] = await eslint.lintText(code, { filePath: 'packages/core/src/index.ts' });
    return result?.messages.map(({ ruleId }) => ruleId) ?? [];
};

describe('core import boundaries', () => {
    it.each([
        ['React', `import { useState } from 'react';\nexport const value = useState;`],
        ['a React subpath', `export { jsx } from 'react/jsx-runtime';`],
        ['React types', `import type { ReactNode } from 'react';\nexport type Value = ReactNode;`],
        ['the React package of this project', `export * from '@kurabe-charts/react';`],
        ['a private package', `export * from '@example-private/app';`],
        ['a file outside src', `export * from '../../../playground/src/main.js';`],
        ['a file outside src through the current folder', `export * from './../package.json';`],
        ['the folder above src', `export * from './..';`],
        ['internals of an allowed package', `export * from 'd3-scale/src/linear.js';`],
        ['Node.js built-in modules', `export * from 'node:fs';`],
    ])('rejects %s', async (_, code) => {
        expect(await lintCoreSource(code)).toContain('no-restricted-imports');
    });

    it.each([
        ['a dynamic import', `export const load = () => import('react');`],
        ['an inline import type', `export type Value = import('react').ReactNode;`],
    ])('rejects %s', async (_, code) => {
        expect(await lintCoreSource(code)).toContain('no-restricted-syntax');
    });

    it('rejects a type reference directive', async () => {
        const code = `/// <reference types="react" />\nexport {};`;
        expect(await lintCoreSource(code)).toContain('@typescript-eslint/triple-slash-reference');
    });

    it.each(['mts', 'cts', 'tsx'])('applies to .%s files', async (extension) => {
        const config = (await eslint.calculateConfigForFile(`packages/core/src/file.${extension}`)) as {
            rules?: Record<string, unknown>;
        };
        expect(Object.keys(config.rules ?? {})).toContain('no-restricted-imports');
    });

    it('allows core files and the approved calculation packages', async () => {
        const code = `export * from './line-plan.js';\nexport { scaleLinear } from 'd3-scale';\nexport { line } from 'd3-shape';`;
        expect(await lintCoreSource(code)).toEqual([]);
    });
});
