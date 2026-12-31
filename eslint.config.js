import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// core は React や非公開のモジュールに依存させない。許可したものだけを参照できるようにする。
const CORE_IMPORT_MESSAGE =
    'core may only import its own files under src, d3-scale and d3-shape. See docs/ARCHITECTURE.md.';

export default defineConfig(
    globalIgnores(['**/dist/', '.claude/worktrees/', '.reports/']),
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
    {
        files: ['packages/core/src/**/*.{ts,tsx,mts,cts}'],
        ignores: ['**/*.test.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            regex: '^(?!(?:\\./(?!(?:.*/)?\\.\\.(?:/|$)).+|d3-scale|d3-shape)$)',
                            message: CORE_IMPORT_MESSAGE,
                        },
                    ],
                },
            ],
            '@typescript-eslint/triple-slash-reference': [
                'error',
                { lib: 'never', path: 'never', types: 'never' },
            ],
            'no-restricted-syntax': [
                'error',
                { selector: 'ImportExpression', message: CORE_IMPORT_MESSAGE },
                { selector: 'TSImportType', message: CORE_IMPORT_MESSAGE },
            ],
        },
    },
);
