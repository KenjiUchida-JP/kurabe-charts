import type { Page } from '@playwright/test';
import { expect, test } from './chart-page.ts';

const pages = [
    { name: 'core', path: '/sparklines.html' },
    { name: 'react', path: '/sparklines-react.html' },
] as const;

const layouts = ['table-auto', 'table-fixed', 'flex', 'grid'] as const;
const ROWS = 12;

/** Waits until the charts have followed a change. The size observer reports in the same frame as the layout. */
const settle = (page: Page) =>
    page.evaluate(
        () =>
            new Promise<void>((resolve) => {
                let frames = 4;
                const next = () => {
                    frames -= 1;
                    if (frames === 0) resolve();
                    else requestAnimationFrame(next);
                };
                requestAnimationFrame(next);
            }),
    );

const open = async (page: Page, path: string) => {
    await page.goto(path);
    await expect(page.locator('#rows [data-kurabe-sparkline]')).toHaveCount(ROWS);
    await settle(page);
};

const choose = async (page: Page, name: 'layout' | 'width', value: string) => {
    await page.locator(`select[name="${name}"]`).selectOption(value);
    await settle(page);
};

const measure = (page: Page) =>
    page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#rows .row')].map((row) => {
            const cell = row.querySelector('.cell') as HTMLElement;
            const root = cell.querySelector('[data-kurabe-sparkline]') as HTMLElement;
            const svg = root.querySelector('svg') as SVGSVGElement;
            const room = (svg.parentElement as HTMLElement).getBoundingClientRect();
            const latest = (root.querySelector('[data-latest]') as HTMLElement).getBoundingClientRect();
            const style = getComputedStyle(cell);
            const outer = cell.getBoundingClientRect();
            return {
                id: row.dataset.row ?? '',
                cellWidth: outer.width,
                /** How far the sparkline reaches past the content box of its cell. */
                overflow: Math.max(room.right, latest.right, svg.getBoundingClientRect().right) - (outer.right - parseFloat(style.paddingRight)),
                drawn: Number(svg.getAttribute('width')),
                room: room.width,
                latestBelow: latest.top >= room.bottom - 1,
            };
        }),
    );

for (const variant of pages) {
    test.describe(variant.name, () => {
        for (const layout of layouts) {
            test(`fits the cells of the ${layout} layout, and settles there at every width`, async ({ page }) => {
                await open(page, variant.path);
                await choose(page, 'layout', layout);
                const filled = await measure(page);

                for (const width of ['480', '320', '240', '']) {
                    await choose(page, 'width', width);
                    const rows = await measure(page);
                    await settle(page);
                    expect(await measure(page), `the layout does not keep changing at ${width || 'the full width'}`).toEqual(rows);
                    for (const row of rows) {
                        expect(Math.abs(row.drawn - row.room), `${row.id} is drawn at the width of its room`).toBeLessThan(0.1);
                        // 12 桁の値は、固定した狭い列には入らない。数字は切らず、折り返さない。
                        if (layout === 'table-fixed' && row.id === 'large' && (width === '320' || width === '240')) continue;
                        expect(row.overflow, `${row.id} at ${width || 'the full width'}`).toBeLessThan(0.5);
                    }
                }
                // 狭くした後に広げると、元の幅に戻る。列が広がったままにならない。
                expect(await measure(page)).toEqual(filled);
            });
        }

        test('draws lines of the same width in a column, and moves the value below when there is no room beside it', async ({ page }) => {
            await open(page, variant.path);
            const widths = async () => new Set((await measure(page)).map(({ drawn }) => Math.round(drawn)));
            expect(await widths()).toEqual(new Set([96]));

            for (const [layout, width] of [
                ['table-auto', '320'],
                ['table-fixed', '480'],
                ['table-fixed', '320'],
            ] as const) {
                await choose(page, 'layout', layout);
                await choose(page, 'width', width);
                const rows = await measure(page);
                expect(new Set(rows.map(({ drawn }) => Math.round(drawn))).size, `${layout} at ${width}`).toBe(1);
                expect(rows.some(({ latestBelow }) => latestBelow), `${layout} at ${width}`).toBe(true);
            }
        });

        test('shows gaps, lone values, a missing latest value and empty data', async ({ page }) => {
            await open(page, variant.path);
            const inspect = (id: string) =>
                page.locator(`[data-row="${id}"] [data-kurabe-sparkline]`).evaluate((root) => {
                    const line = root.querySelector('[data-line]')?.getAttribute('d') ?? '';
                    return {
                        stretches: line.split('M').length - 1,
                        dots: root.querySelectorAll('circle').length,
                        cutMarks: (root.querySelector('[data-cut-marks]')?.getAttribute('d') ?? '').split('M').length - 1,
                        latest: root.querySelector('[data-latest]')?.textContent,
                        label: root.getAttribute('aria-label'),
                    };
                });

            expect(await inspect('gaps')).toMatchObject({ stretches: 2, dots: 3, cutMarks: 0, latest: '57 units' });
            expect(await inspect('latest-missing')).toMatchObject({
                stretches: 1,
                latest: 'missing',
                label: 'Returns (units): latest value missing, 2025-12-01',
            });
            expect(await inspect('breaks')).toMatchObject({ stretches: 3, cutMarks: 0 });
            expect(await inspect('decade')).toMatchObject({ stretches: 5, cutMarks: 4 });
            expect(await inspect('level')).toMatchObject({ stretches: 1, latest: '500 yen' });
            expect(await inspect('one')).toMatchObject({ stretches: 0, dots: 1 });
            expect(await inspect('empty')).toMatchObject({ stretches: 0, dots: 0, latest: 'no data', label: 'Not started (%): no data' });
            expect(await inspect('all-missing')).toMatchObject({ stretches: 0, dots: 0, latest: 'no data' });
        });

        test('writes the unit smaller than the number, and leaves it out when asked', async ({ page }) => {
            await open(page, variant.path);
            const latest = page.locator('[data-row="sales"] [data-latest]');
            const sizes = await latest.evaluate((element) =>
                [...element.children].map((child) => parseFloat(getComputedStyle(child).fontSize)),
            );
            expect(sizes).toHaveLength(2);
            expect(sizes[1]).toBeLessThan(sizes[0] ?? 0);

            await page.locator('input[name="units"]').uncheck();
            await expect(latest).toHaveText('994');
        });

        test('adds no tab stop and no tooltip', async ({ page }) => {
            await open(page, variant.path);

            await expect(page.locator('#rows [tabindex], #rows a, #rows button')).toHaveCount(0);
            await page.locator('[data-row="sales"] svg').hover();
            await expect(page.locator('[data-kurabe-tooltip]')).toHaveCount(0);
        });

        test('keeps the sideways scroll position of a wide table while the charts follow it', async ({ page }) => {
            await open(page, variant.path);
            await choose(page, 'width', '240');
            // 表が常にコンテナより広いようにして、描き直しのほかに位置を動かす要因をなくす。
            const widen = async (width: number) => {
                await page.locator('#rows > table').evaluate((table, value) => {
                    table.style.width = `${String(value)}px`;
                }, width);
                await settle(page);
            };
            await widen(900);
            const scrolled = await page.locator('#rows').evaluate((rows) => {
                rows.scrollLeft = 300;
                return rows.scrollLeft;
            });
            expect(scrolled).toBe(300);

            await page.locator('input[name="units"]').uncheck();
            await settle(page);
            await page.locator('input[name="units"]').check();
            await settle(page);
            await widen(700);
            await widen(900);

            expect(await page.locator('#rows').evaluate((rows) => rows.scrollLeft)).toBe(scrolled);
        });

        test('removes everything, including the size observers, and can be shown again', async ({ page }) => {
            await page.addInitScript(() => {
                const observed = new Set<ResizeObserver>();
                const Native = window.ResizeObserver;
                window.ResizeObserver = class extends Native {
                    override observe(target: Element): void {
                        observed.add(this);
                        super.observe(target);
                    }
                    override disconnect(): void {
                        observed.delete(this);
                        super.disconnect();
                    }
                };
                Object.assign(window, { observing: () => observed.size });
            });
            await open(page, variant.path);
            const count = () =>
                page.evaluate(() => ({
                    observers: (window as unknown as { observing: () => number }).observing(),
                    nodes: document.querySelectorAll('#rows .cell *').length,
                }));
            const shown = await count();
            expect(shown.observers).toBe(ROWS);

            for (let cycle = 0; cycle < 3; cycle += 1) {
                await page.locator('#toggle').click();
                expect(await count()).toEqual({ observers: 0, nodes: 0 });
                await page.locator('#toggle').click();
                await settle(page);
                expect(await count()).toEqual(shown);
            }
        });

        for (const [image, width, scheme] of [
            ['sparklines', '', 'light'],
            ['sparklines-dark-320', '320', 'dark'],
        ] as const) {
            // core と React は同じ画像と比べる。
            test(`looks like ${image}`, async ({ page }) => {
                await page.emulateMedia({ colorScheme: scheme });
                await open(page, variant.path);
                await choose(page, 'width', width);
                // 見出しと操作を隠して、チャートが常に同じ位置にある状態で撮る。
                await page.addStyleTag({ content: 'h1, p, form { display: none !important; }' });
                await settle(page);
                await expect(page.locator('#rows')).toHaveScreenshot(`${image}.png`);
            });
        }
    });
}
