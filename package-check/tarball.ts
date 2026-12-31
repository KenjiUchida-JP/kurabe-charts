import { gunzipSync } from 'node:zlib';

const BLOCK = 512;

/** The files of a package tarball, by path relative to the package root, and what is wrong with the archive itself. */
export interface PackedFiles {
    readonly files: Map<string, Buffer>;
    readonly problems: string[];
}

const text = (block: Buffer, start: number, length: number): string => {
    const field = block.subarray(start, start + length);
    const end = field.indexOf(0);
    return field.subarray(0, end === -1 ? length : end).toString('utf8');
};

/** Reads the `path` record of a pax header, which carries paths longer than a ustar header can hold. */
const paxPath = (data: Buffer): string | undefined => {
    let offset = 0;
    while (offset < data.length) {
        const space = data.indexOf(0x20, offset);
        if (space === -1) return undefined;
        const length = Number(data.subarray(offset, space).toString('utf8'));
        if (!Number.isInteger(length) || length <= 0) return undefined;
        const record = data.subarray(space + 1, offset + length - 1).toString('utf8');
        if (record.startsWith('path=')) return record.slice('path='.length);
        offset += length;
    }
    return undefined;
};

/**
 * Reads a gzipped tar archive made by `pnpm pack`. Only regular files are accepted: links, devices and entries outside
 * the `package/` folder are reported, because a package that unpacks them can write outside its folder.
 */
export const readPackedFiles = (tarball: Uint8Array): PackedFiles => {
    const archive = gunzipSync(tarball);
    const files = new Map<string, Buffer>();
    const problems: string[] = [];
    let longName: string | undefined;
    let offset = 0;
    while (offset + BLOCK <= archive.length) {
        const header = archive.subarray(offset, offset + BLOCK);
        if (header.every((byte) => byte === 0)) break;
        const type = String.fromCharCode(header[156] ?? 0);
        const size = parseInt(text(header, 124, 12).trim() || '0', 8);
        if (!Number.isInteger(size)) throw new Error('The tar header has an invalid size.');
        const data = archive.subarray(offset + BLOCK, offset + BLOCK + size);
        offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;

        if (type === 'x') {
            longName = paxPath(data) ?? longName;
            continue;
        }
        if (type === 'g') continue;
        if (type === 'L') {
            longName = text(data, 0, data.length);
            continue;
        }
        const prefix = text(header, 345, 155);
        const name = longName ?? (prefix === '' ? text(header, 0, 100) : `${prefix}/${text(header, 0, 100)}`);
        longName = undefined;

        if (type === '5') continue;
        if (type !== '0' && type !== '\0') {
            problems.push(`The archive has an entry that is not a regular file: ${name} (type ${JSON.stringify(type)}).`);
            continue;
        }
        if (!name.startsWith('package/') || name.split('/').includes('..')) {
            problems.push(`The archive has a file outside the package/ folder: ${name}`);
            continue;
        }
        files.set(name.slice('package/'.length), Buffer.from(data));
    }
    return { files, problems };
};
