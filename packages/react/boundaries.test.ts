import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const eslint = new ESLint({ cwd: repositoryRoot });

const lintReactSource = async (code: string) => {
    const [result] = await eslint.lintText(code, { filePath: 'packages/react/src/index.ts' });
    return result?.messages.map(({ ruleId }) => ruleId) ?? [];
};

describe('react import boundaries', () => {
    it.each([
        ['an internal file of core by its package name', `export * from '@kurabe-charts/core/dist/line-plan.js';`],
        ['the source of core by its package name', `export * from '@kurabe-charts/core/src/line-plan.js';`],
        ['the source of core by a relative path', `export * from '../../core/src/line-plan.js';`],
        ['the built files of core by a relative path', `export * from '../../core/dist/index.js';`],
        ['the calculation packages that only core may use', `export { scaleLinear } from 'd3-scale';`],
        ['react-dom', `export { createRoot } from 'react-dom/client';`],
        ['a subpath of react', `export { jsx } from 'react/jsx-runtime';`],
        ['a private package', `export * from '@example-private/app';`],
        ['a file outside src', `export * from '../../../playground/src/main.js';`],
        ['a file outside src through the current folder', `export * from './../package.json';`],
        ['the folder above src', `export * from './..';`],
        ['Node.js built-in modules', `export * from 'node:fs';`],
    ])('rejects %s', async (_, code) => {
        expect(await lintReactSource(code)).toContain('no-restricted-imports');
    });

    it.each([
        ['a dynamic import', `export const load = () => import('@kurabe-charts/core/dist/index.js');`],
        ['an inline import type', `export type Value = import('@kurabe-charts/core/dist/index.js').LineChart;`],
    ])('rejects %s', async (_, code) => {
        expect(await lintReactSource(code)).toContain('no-restricted-syntax');
    });

    it('rejects a type reference directive', async () => {
        const code = `/// <reference types="@kurabe-charts/core" />\nexport {};`;
        expect(await lintReactSource(code)).toContain('@typescript-eslint/triple-slash-reference');
    });

    it.each(['mts', 'cts', 'tsx'])('applies to .%s files', async (extension) => {
        const config = (await eslint.calculateConfigForFile(`packages/react/src/file.${extension}`)) as {
            rules?: Record<string, unknown>;
        };
        expect(Object.keys(config.rules ?? {})).toContain('no-restricted-imports');
    });

    it('allows its own files, react and the public entry of core', async () => {
        const code = `export * from './line-chart.js';\nexport { useRef } from 'react';\nexport { createLineChart } from '@kurabe-charts/core';`;
        expect(await lintReactSource(code)).toEqual([]);
    });
});
