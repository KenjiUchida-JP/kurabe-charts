import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const NOT_PARENT_PATH = '\\./(?!(?:.*/)?\\.\\.(?:/|$)).+';

// 許可したものだけを参照できるようにする。許可は、自身の src 内のファイルと、名前で指定した公開の入口に限る。
const restrictImports = (packageName, allowedPackages) => {
    const message = `${packageName} may only import its own files under src and ${allowedPackages.join(', ')}. See docs/ARCHITECTURE.md.`;
    const escaped = allowedPackages.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return {
        files: [`packages/${packageName}/src/**/*.{ts,tsx,mts,cts}`],
        ignores: ['**/*.test.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [{ regex: `^(?!(?:${[NOT_PARENT_PATH, ...escaped].join('|')})$)`, message }] },
            ],
            '@typescript-eslint/triple-slash-reference': [
                'error',
                { lib: 'never', path: 'never', types: 'never' },
            ],
            'no-restricted-syntax': [
                'error',
                { selector: 'ImportExpression', message },
                { selector: 'TSImportType', message },
            ],
        },
    };
};

export default defineConfig(
    globalIgnores(['**/dist/', '.claude/worktrees/', '.reports/', 'package-check/apps/', 'perf/entries/']),
    js.configs.recommended,
    {
        files: ['**/*.{ts,tsx,mts,cts}'],
        extends: [tseslint.configs.recommendedTypeChecked],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
    // core は React や非公開のモジュールに依存させない。
    restrictImports('core', ['d3-scale', 'd3-shape']),
    // 依存の向きは react → core に限り、core は公開された入口だけを使う。
    restrictImports('react', ['react', '@kurabe-charts/core']),
);
