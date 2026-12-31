import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
    build: {
        rolldownOptions: {
            input: {
                core: resolve(import.meta.dirname, 'index.html'),
                react: resolve(import.meta.dirname, 'react.html'),
                perf: resolve(import.meta.dirname, 'perf.html'),
                'perf-react': resolve(import.meta.dirname, 'perf-react.html'),
            },
        },
    },
});
