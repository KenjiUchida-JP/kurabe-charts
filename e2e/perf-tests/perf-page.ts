import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import type { CDPSession, Page } from '@playwright/test';
import type { Description, PerfDatasetKey } from './perf-api.ts';

export const mode = process.env['PERF_MODE'] === 'full' ? 'full' : 'quick';

/** The charts whose measurements `pnpm perf --only` selects. */
export type ChartKind = 'line' | 'bar' | 'combo' | 'sparkline';

const only = process.env['PERF_ONLY'];

export interface Dataset {
    readonly key: PerfDatasetKey;
    readonly chart: ChartKind;
}

export const datasets: readonly Dataset[] = [
    { key: 'months1200', chart: 'line' },
    { key: 'points100k', chart: 'line' },
    { key: 'lines5x1200', chart: 'line' },
    { key: 'bars7x10', chart: 'bar' },
    { key: 'combo7x40', chart: 'combo' },
    { key: 'sparklines200', chart: 'sparkline' },
];

export const isSelected = ({ chart }: Dataset): boolean => !only || only.split(',').includes(chart);

export const variants = [
    { name: 'core', path: '/perf.html' },
    { name: 'react', path: '/perf-react.html' },
] as const;
export type Variant = (typeof variants)[number];

const outputFolder = join(import.meta.dirname, '..', 'test-results', 'perf');
export const save = (name: string, content: unknown): void => {
    mkdirSync(outputFolder, { recursive: true });
    writeFileSync(join(outputFolder, `${name}.json`), `${JSON.stringify(content)}\n`);
};

/** Load average of the last minute, to tell a measurement that other work disturbed. */
export const load = (): number => Math.round((loadavg()[0] ?? 0) * 100) / 100;

export const openCdp = async (page: Page): Promise<CDPSession> => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    return cdp;
};

export const open = async (page: Page, path: string, key: PerfDatasetKey): Promise<Description> => {
    await page.goto(path);
    return page.evaluate((name) => window.__perf.prepare(name), key);
};

/** How many times slower the main thread is made for the measurement of a slower device. */
export const SLOWDOWN = 4;
