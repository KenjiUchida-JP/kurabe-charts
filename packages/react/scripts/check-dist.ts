import { readFileSync } from 'node:fs';
import { hasClientDirective } from './client-directive.ts';

const entry = new URL('../dist/index.js', import.meta.url);

if (!hasClientDirective(readFileSync(entry, 'utf8'))) {
    throw new Error(
        "dist/index.js must start with 'use client', or React Server Components cannot import the package directly. Keep the directive at the top of src/index.ts.",
    );
}
