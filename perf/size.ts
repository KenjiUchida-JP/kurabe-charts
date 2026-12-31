import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { build } from 'vite';
import { budget } from '../e2e/perf-budget.ts';

// Measures the two sizes that matter to the people who install a package: the files that are published, and what the
// package adds to an application once the application's bundler has taken what it uses and compressed the result.

const root = fileURLToPath(new URL('..', import.meta.url));

export interface PublishedSize {
    /** Bytes of the `.js` files in `dist`. */
    readonly javascriptBytes: number;
    /** Bytes of the `.d.ts` files in `dist`. */
    readonly declarationBytes: number;
    readonly files: number;
    /** Bytes of the tarball that `pnpm pack` makes, which is compressed. */
    readonly tarballBytes: number;
}

export interface AddedSize {
    /** Bytes of the application's bundle that this package, D3 and the rest of its dependencies add, after minifying. */
    readonly minifiedBytes: number;
    readonly gzipBytes: number;
    readonly brotliBytes: number;
}

export interface Sizes {
    readonly core: { readonly published: PublishedSize; readonly added: AddedSize };
    readonly react: { readonly published: PublishedSize; readonly added: AddedSize };
    /** The part of the added size that comes from the D3 functions that the chart uses. */
    readonly d3Only: AddedSize;
}

const filesIn = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? filesIn(join(folder, entry.name)) : [join(folder, entry.name)],
    );

const published = (packageFolder: string): PublishedSize => {
    const files = filesIn(join(root, packageFolder, 'dist'));
    const bytes = (suffix: string) => files.filter((file) => file.endsWith(suffix)).reduce((total, file) => total + statSync(file).size, 0);
    const destination = mkdtempSync(join(tmpdir(), 'kurabe-size-'));
    try {
        const packed = spawnSync('pnpm', ['pack', '--pack-destination', destination], { cwd: join(root, packageFolder), encoding: 'utf8' });
        if (packed.status !== 0) throw new Error(`pnpm pack failed in ${packageFolder}.\n${packed.stderr}`);
        const [tarball] = readdirSync(destination);
        if (!tarball) throw new Error(`pnpm pack made no file for ${packageFolder}.`);
        return {
            javascriptBytes: bytes('.js'),
            declarationBytes: bytes('.d.ts'),
            files: files.length,
            tarballBytes: statSync(join(destination, tarball)).size,
        };
    } finally {
        rmSync(destination, { recursive: true, force: true });
    }
};

const packageFile = (packageFolder: string, name: string): string =>
    createRequire(join(root, packageFolder, 'package.json')).resolve(name);

/** Bundles the entry as an application would. The React runtime is left out, because the application already has it. */
const added = async (entry: string, alias: Readonly<Record<string, string>> = {}): Promise<AddedSize> => {
    const result = await build({
        root,
        configFile: false,
        logLevel: 'silent',
        resolve: { alias },
        build: {
            write: false,
            minify: true,
            rolldownOptions: { input: join(root, 'perf/entries', entry), external: ['react', 'react/jsx-runtime'] },
        },
    });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap((one) => ('output' in one ? one.output : []));
    const code = outputs.flatMap((output) => (output.type === 'chunk' ? [output.code] : [])).join('\n');
    const bytes = Buffer.from(code);
    return {
        minifiedBytes: bytes.length,
        gzipBytes: gzipSync(bytes, { level: 9 }).length,
        brotliBytes: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    };
};

const d3Alias = () => ({
    'd3-scale': packageFile('packages/core', 'd3-scale'),
    'd3-shape': packageFile('packages/core', 'd3-shape'),
});

/** What the packages add to an application. It is all that the size check needs, so it does not pack the packages. */
export const measureAddedSizes = async (): Promise<{ readonly core: AddedSize; readonly react: AddedSize; readonly d3Only: AddedSize }> => ({
    core: await added('core.ts'),
    react: await added('react.ts'),
    d3Only: await added('d3.ts', d3Alias()),
});

export const measureSizes = async (): Promise<Sizes> => {
    const sizes = await measureAddedSizes();
    return {
        core: { published: published('packages/core'), added: sizes.core },
        react: { published: published('packages/react'), added: sizes.react },
        d3Only: sizes.d3Only,
    };
};

export interface SizeVerdict {
    readonly name: 'core' | 'react';
    readonly gzipBytes: number;
    readonly limitBytes: number;
    readonly ok: boolean;
    readonly message: string;
}

/** A size within the limit passes, and so does a size equal to it. A size that is not a positive number was not measured, and fails. */
export const judgeSizes = (
    sizes: Readonly<Record<'core' | 'react', { readonly gzipBytes: number }>>,
    limitBytes: number = budget.sizeGzipBytes,
): SizeVerdict[] =>
    (['core', 'react'] as const).map((name) => {
        const { gzipBytes } = sizes[name];
        const measured = Number.isFinite(gzipBytes) && gzipBytes > 0;
        const ok = measured && gzipBytes <= limitBytes;
        const kib = (bytes: number) => `${(bytes / 1024).toFixed(2)} KiB`;
        const message = !measured
            ? `${name}: the size could not be measured (${String(gzipBytes)} bytes)`
            : ok
              ? `${name}: ${kib(gzipBytes)} gzipped, within the limit of ${kib(limitBytes)}`
              : `${name}: ${kib(gzipBytes)} gzipped is over the limit of ${kib(limitBytes)} by ${kib(gzipBytes - limitBytes)}`;
        return { name, gzipBytes, limitBytes, ok, message };
    });

/** Measures and judges. It fails when a package is over the limit, and when the size cannot be measured. */
export const checkSizes = async (
    measure: () => Promise<Record<'core' | 'react', { readonly gzipBytes: number }>> = measureAddedSizes,
    limitBytes: number = budget.sizeGzipBytes,
): Promise<{ readonly exitCode: 0 | 1; readonly lines: string[] }> => {
    try {
        const verdicts = judgeSizes(await measure(), limitBytes);
        return { exitCode: verdicts.every(({ ok }) => ok) ? 0 : 1, lines: verdicts.map(({ ok, message }) => `${ok ? 'ok' : 'NG'}: ${message}`) };
    } catch (error) {
        return { exitCode: 1, lines: [`NG: the size could not be measured: ${(error instanceof Error ? error.message : String(error)).split('\n')[0] ?? ''}`] };
    }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await measureSizes(), null, 4));
