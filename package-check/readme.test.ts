import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUILD_FROM_REPOSITORY, UNPUBLISHED_NOTICE } from './inspect.ts';
import { checkSameExamples, checkStatedReactRange, codeWithoutComments, extractExample, linkTargets } from './readme.ts';

const read = (name: string): string => readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), 'utf8');

const sample = [
    '# Title',
    '',
    '<!-- example: core -->',
    '',
    '```ts',
    "import { a } from 'a';",
    '',
    '// Note.',
    'a();',
    '```',
    '',
    'Text.',
    '',
    '<!-- example: react -->',
    '```tsx',
    'export const B = () => <b />;',
    '```',
].join('\n');

describe('extractExample', () => {
    it('returns the code block that follows the marker, as written', () => {
        expect(extractExample(sample, 'core')).toBe("import { a } from 'a';\n\n// Note.\na();\n");
        expect(extractExample(sample, 'react')).toBe('export const B = () => <b />;\n');
    });

    it('fails when the marker is missing', () => {
        expect(() => extractExample('# Title\n', 'core')).toThrow(/example: core/);
    });

    it('fails when the marker is not followed by a code block', () => {
        expect(() => extractExample('<!-- example: core -->\n\nText.\n\n```ts\nx\n```\n', 'core')).toThrow(/followed by a code block/);
    });

    it('fails when the marker appears twice, because the example would be ambiguous', () => {
        expect(() => extractExample(`${sample}\n${sample}`, 'core')).toThrow(/more than once/);
    });

    it('fails when the code block is not closed', () => {
        expect(() => extractExample('<!-- example: core -->\n```ts\nx\n', 'core')).toThrow(/not closed/);
    });
});

describe('codeWithoutComments', () => {
    it('drops the lines that only hold a comment, and the blank lines around them', () => {
        expect(codeWithoutComments("a();\n\n// Note.\n// More.\nb();\n")).toBe('a();\nb();\n');
    });

    it('keeps a comment that follows code, because it is part of the line', () => {
        expect(codeWithoutComments('a(); // keep\n')).toBe('a(); // keep\n');
    });
});

describe('the examples in the READMEs', () => {
    it.each(['core', 'react', 'several-series', 'breaks', 'time-range', 'bars', 'combo', 'decimals'])('are the same code in English and Japanese for %s', (kind) => {
        const english = extractExample(read('README.md'), kind);
        const japanese = extractExample(read('README.ja.md'), kind);

        expect(codeWithoutComments(japanese)).toBe(codeWithoutComments(english));
    });

    it('import only the packages of this project and React', () => {
        for (const file of ['README.md', 'README.ja.md']) {
            for (const kind of ['core', 'react', 'several-series', 'breaks', 'time-range', 'bars', 'combo', 'decimals']) {
                const specifiers = [...extractExample(read(file), kind).matchAll(/from '([^']+)'/g)].map(([, name]) => name);
                expect(specifiers.length).toBeGreaterThan(0);
                for (const name of specifiers) expect(['@kurabe-charts/core', '@kurabe-charts/react']).toContain(name);
            }
        }
    });
});

describe('installing the packages from npm', () => {
    const readmes = [
        { name: 'README.md', development: '## Development' },
        { name: 'README.ja.md', development: '## 開発' },
    ];

    it.each(readmes)('is not described in $name as something that cannot be done yet', ({ name }) => {
        expect(read(name)).not.toMatch(UNPUBLISHED_NOTICE);
    });

    it.each(readmes)('adds each package by its name in $name', ({ name }) => {
        const markdown = read(name);

        expect(extractExample(markdown, 'add-react')).toBe('pnpm add @kurabe-charts/react\n');
        expect(extractExample(markdown, 'add-core')).toBe('pnpm add @kurabe-charts/core\n');
    });

    it.each(readmes)('needs no build from this repository and no override in $name', ({ name, development }) => {
        // Contributors clone and build the repository, so only what comes before their section is for users.
        const [guide, rest] = read(name).split(`\n${development}\n`);

        expect(rest).toBeDefined();
        expect(guide).not.toMatch(BUILD_FROM_REPOSITORY);
        expect(guide).not.toMatch(/\boverrides\b/);
    });

    it.each(['add-react', 'add-core', 'render', 'core-html'])('is written the same way in English and Japanese for %s', (kind) => {
        expect(codeWithoutComments(extractExample(read('README.ja.md'), kind))).toBe(codeWithoutComments(extractExample(read('README.md'), kind)));
    });
});

describe('checkStatedReactRange', () => {
    it('accepts a README that writes the range of the package', () => {
        expect(checkStatedReactRange('Needs React 19 (`react@^19.0.0`).', '^19.0.0')).toEqual([]);
    });

    it('rejects a README that writes another range', () => {
        expect(checkStatedReactRange('Needs `react@^19.0.0`.', '^18.0.0 || ^19.0.0')).toEqual([
            expect.stringContaining('`react@^18.0.0 || ^19.0.0`'),
        ]);
    });
});

describe('linkTargets', () => {
    it('returns the targets of links, images, reference definitions and HTML', () => {
        const markdown = '[a](https://a.example) [![b](b.png "B")](c.md)\n\n[d]: ./d.md\n<img src="e.png"> <a href=\'f.md\'>f</a>';

        expect(linkTargets(markdown)).toEqual(['https://a.example', 'b.png', 'c.md', './d.md', 'e.png', 'f.md']);
    });

    it('ignores what is written in code', () => {
        expect(linkTargets('`a[b](c)`\n\n```ts\nd[e](f);\n```\n')).toEqual([]);
    });
});

describe('checkSameExamples', () => {
    const example = (code: string) => `<!-- example: core -->\n\n\`\`\`ts\n${code}\n\`\`\`\n`;

    it('accepts an example that is written the same way', () => {
        expect(checkSameExamples(example('a();'), `# Title\n\n${example('a();')}`, ['core'])).toEqual([]);
    });

    it('rejects an example that differs, even only in a comment', () => {
        expect(checkSameExamples(example('a();'), example('// Note.\na();'), ['core'])).toEqual([
            expect.stringContaining('The core example'),
        ]);
    });

    it('reports a missing example instead of throwing', () => {
        expect(checkSameExamples('# Title\n', example('a();'), ['core'])).toEqual([expect.stringContaining('example: core')]);
    });
});

describe('the README of each package', () => {
    const packageReadmes = [
        { name: 'core', examples: ['core-html', 'core'] },
        { name: 'react', examples: ['react'] },
    ];
    const repositoryFile = /^https:\/\/github\.com\/KenjiUchida-JP\/kurabe-charts\/blob\/HEAD\/([^#?]+)(?:[#?].*)?$/;

    it.each(packageReadmes)('of $name shows how to install it from npm and where it runs', ({ name }) => {
        const markdown = read(`packages/${name}/README.md`);

        expect(markdown).toContain(`pnpm add @kurabe-charts/${name}\n`);
        expect(markdown).toMatch(/^## Supported environments$/m);
    });

    it.each(packageReadmes)('of $name has the examples of README.md, as written there', ({ name, examples }) => {
        expect(checkSameExamples(read(`packages/${name}/README.md`), read('README.md'), examples)).toEqual([]);
    });

    it.each(packageReadmes)('of $name leads to the Japanese guide, and only to files that exist', ({ name }) => {
        const targets = linkTargets(read(`packages/${name}/README.md`));

        expect(targets).toContain('https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md');
        const files = targets.flatMap((target) => {
            const path = repositoryFile.exec(target)?.[1];
            return path === undefined ? [] : [path];
        });
        for (const path of files) expect(existsSync(fileURLToPath(new URL(`../${path}`, import.meta.url))), path).toBe(true);
    });
});
