import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

// A registry for the rehearsal. It lives in memory, answers only on this machine, and knows just enough for the npm client to publish
// and for pnpm to install.

interface Published {
    readonly manifest: Record<string, unknown>;
    readonly tarball: Buffer;
}

export interface LocalRegistry {
    readonly url: string;
    /** What was published, in order, as `name@version`. */
    readonly log: readonly string[];
    readonly close: () => Promise<void>;
}

const readBody = async (request: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
};

export const startLocalRegistry = async (token: string): Promise<LocalRegistry> => {
    const packages = new Map<string, Map<string, Published>>();
    const times = new Map<string, string>();
    const log: string[] = [];
    let url = '';

    const answer = async (request: IncomingMessage): Promise<{ status: number; body: unknown }> => {
        const path = decodeURIComponent(new URL(request.url ?? '/', url).pathname).slice(1);
        const [, name = '', file] = /^(@[^/]+\/[^/]+)(?:\/-\/(.+))?$/.exec(path) ?? [];
        if (request.method === 'GET') {
            const versions = packages.get(name);
            if (versions === undefined) return { status: 404, body: { error: 'Not found' } };
            if (file !== undefined) {
                const tarball = versions.get(file.replace(/\.tgz$/, ''))?.tarball;
                return tarball === undefined ? { status: 404, body: { error: 'Not found' } } : { status: 200, body: tarball };
            }
            return {
                status: 200,
                body: {
                    name,
                    'dist-tags': { latest: [...versions.keys()].at(-1) },
                    versions: Object.fromEntries([...versions].map(([version, { manifest }]) => [version, manifest])),
                    time: Object.fromEntries([...versions.keys()].map((version) => [version, times.get(`${name}@${version}`)])),
                },
            };
        }
        if (request.method !== 'PUT' || name === '') return { status: 404, body: { error: 'Not found' } };
        if (request.headers.authorization !== `Bearer ${token}`) return { status: 401, body: { error: 'You must be logged in.' } };
        const document = JSON.parse((await readBody(request)).toString('utf8')) as {
            versions: Record<string, Record<string, unknown>>;
            _attachments: Record<string, { data: string }>;
        };
        const [version = '', manifest = {}] = Object.entries(document.versions)[0] ?? [];
        const versions = packages.get(name) ?? new Map<string, Published>();
        if (versions.has(version)) return { status: 403, body: { error: 'You cannot publish over the previously published versions.' } };
        const dist = { ...(manifest['dist'] as Record<string, unknown>), tarball: `${url}${name}/-/${version}.tgz` };
        const tarball = Buffer.from(Object.values(document._attachments)[0]?.data ?? '', 'base64');
        versions.set(version, { manifest: { ...manifest, dist }, tarball });
        packages.set(name, versions);
        times.set(`${name}@${version}`, new Date().toISOString());
        log.push(`${name}@${version}`);
        return { status: 201, body: { ok: true } };
    };

    const server = createServer((request, response) => {
        void answer(request)
            .catch((error: unknown) => ({ status: 500, body: { error: String(error) } }))
            .then(({ status, body }) => {
                const binary = Buffer.isBuffer(body);
                response.writeHead(status, { 'content-type': binary ? 'application/octet-stream' : 'application/json' });
                response.end(binary ? body : JSON.stringify(body));
            });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
    return {
        url,
        log,
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };
};
