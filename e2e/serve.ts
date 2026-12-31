import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const root = join(import.meta.dirname, 'dist');
const port = Number(process.env['PORT'] ?? 4173);
const types: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
};

// Serves the built playground. It listens only inside the container, which has no network.
createServer((request, response) => {
    void (async () => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost');
        const file = normalize(join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname));
        const contentType = types[extname(file)];
        if (request.method !== 'GET' || !file.startsWith(root + sep) || contentType === undefined) {
            response.writeHead(404).end();
            return;
        }
        try {
            const body = await readFile(file);
            response.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-store' }).end(body);
        } catch {
            response.writeHead(404).end();
        }
    })();
}).listen(port, '127.0.0.1');
