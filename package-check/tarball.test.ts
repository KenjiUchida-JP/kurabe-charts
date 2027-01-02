import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readPackedFiles } from './tarball.ts';

interface Entry {
    readonly name: string;
    readonly content?: string;
    readonly type?: string;
}

const field = (value: string, length: number): Buffer => {
    const buffer = Buffer.alloc(length);
    buffer.write(value, 'utf8');
    return buffer;
};

/** Writes the entries as a ustar archive, so that tests can make archives that `tar` would refuse to make. */
const archive = (entries: readonly Entry[]): Buffer => {
    const blocks: Buffer[] = [];
    for (const { name, content = '', type = '0' } of entries) {
        const data = Buffer.from(content);
        const header = Buffer.alloc(512);
        field(name, 100).copy(header, 0);
        field('0000644', 8).copy(header, 100);
        field(data.length.toString(8).padStart(11, '0'), 12).copy(header, 124);
        header.write(type, 156);
        header.write('        ', 148);
        header.write('ustar', 257);
        const sum = header.reduce((total, byte) => total + byte, 0);
        header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
        blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
    }
    blocks.push(Buffer.alloc(1024));
    return gzipSync(Buffer.concat(blocks));
};

describe('readPackedFiles', () => {
    it('reads the files of an archive under package/', () => {
        const { files, problems } = readPackedFiles(
            archive([
                { name: 'package/package.json', content: '{}' },
                { name: 'package/dist/', type: '5' },
                { name: 'package/dist/index.js', content: 'export {};\n' },
            ]),
        );

        expect(problems).toEqual([]);
        expect([...files.keys()]).toEqual(['package.json', 'dist/index.js']);
        expect(files.get('dist/index.js')?.toString()).toBe('export {};\n');
    });

    it('reads an archive made by tar, including a long path', () => {
        const folder = mkdtempSync(join(tmpdir(), 'tarball-test-'));
        try {
            const deep = join('package', 'dist', 'a'.repeat(90), 'b'.repeat(90));
            mkdirSync(join(folder, deep), { recursive: true });
            writeFileSync(join(folder, deep, 'index.js'), 'export {};\n');
            writeFileSync(join(folder, 'package', 'package.json'), '{}');
            execFileSync('tar', ['-czf', 'out.tgz', 'package'], { cwd: folder });

            const { files, problems } = readPackedFiles(readFileSync(join(folder, 'out.tgz')));

            expect(problems).toEqual([]);
            expect([...files.keys()].sort()).toEqual(
                ['package.json', `dist/${'a'.repeat(90)}/${'b'.repeat(90)}/index.js`].sort(),
            );
        } finally {
            rmSync(folder, { recursive: true, force: true });
        }
    });

    it.each([
        ['a symbolic link', { name: 'package/link', type: '2' }, /not a regular file/],
        ['a file outside package/', { name: 'other/file.js', content: 'x' }, /outside the package/],
        ['a path that climbs out of package/', { name: 'package/../escape.js', content: 'x' }, /outside the package/],
    ])('reports %s', (_, entry, message) => {
        const { problems } = readPackedFiles(archive([entry]));

        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatch(message);
    });
});
