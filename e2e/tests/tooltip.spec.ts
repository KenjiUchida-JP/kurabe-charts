import type { Locator, Page } from '@playwright/test';
import { ChartPage, expect, test, variants, type Inspection } from './chart-page.ts';

const tooltipOf = (page: Page): Locator => page.locator('[data-kurabe-tooltip]');
const drawingOf = (page: Page): Locator => new ChartPage(page).svg;
const placeOf = (page: Page): Locator => tooltipOf(page).locator('[data-place]');
const valueOf = (page: Page, id: string): Locator => tooltipOf(page).locator(`[data-value-of="${id}"]`);

/** Screen coordinates of a position in the drawing. */
const onScreen = async (page: Page, x: number, y: number) => {
    const box = await drawingOf(page).boundingBox();
    if (!box) throw new Error('The chart is not on the screen.');
    return { x: box.x + x, y: box.y + y };
};

/** Positions of the labels of the time axis, by their text. */
const timeLabels = ({ texts }: Inspection) => texts.filter(({ kind }) => kind === 'time').map(({ text, x }) => ({ text, x }));

const hover = async (page: Page, x: number, y: number) => {
    const point = await onScreen(page, x, y);
    await page.mouse.move(point.x, point.y);
};

/** The marks of the selected place, in the coordinates of the drawing: the band of a period, and the rings on lines. */
const selectionOf = (page: Page) =>
    drawingOf(page).evaluate((svg) =>
        [...svg.querySelectorAll('[data-selected-of], [data-selected-band]')].map((mark) => ({
            id: mark.getAttribute('data-selected-of'),
            width: Number(mark.getAttribute('width') ?? 0),
            tag: mark.tagName,
            x: Number(mark.getAttribute('cx') ?? Number(mark.getAttribute('x')) + Number(mark.getAttribute('width')) / 2),
            y: Number(mark.getAttribute('cy') ?? mark.getAttribute('y')),
        })),
    );

/** Moves the focus to the chart with the Tab key from the control before it. */
const tabToChart = async (page: Page) => {
    await page.locator('#toggle').focus();
    await page.keyboard.press('Tab');
    await expect(drawingOf(page)).toBeFocused();
};

/**
 * Whether the whole box is inside the window and nothing cuts it off. The box lets the pointer through,
 * so it takes the pointer while the corners are looked up.
 */
const isWhole = (page: Page) =>
    tooltipOf(page).evaluate((box) => {
        const { left, right, top, bottom } = box.getBoundingClientRect();
        box.style.pointerEvents = 'auto';
        const corners = [
            [left + 2, top + 2],
            [right - 3, top + 2],
            [left + 2, bottom - 3],
            [right - 3, bottom - 3],
        ] as const;
        const seen = corners.every(([x, y]) => box.contains(document.elementFromPoint(x, y)));
        box.style.pointerEvents = 'none';
        const inside = left >= 0 && top >= 0 && right <= document.documentElement.clientWidth && bottom <= document.documentElement.clientHeight;
        return { seen, inside };
    });

for (const variant of variants) {
    test.describe(variant.name, () => {
        let chart: ChartPage;

        test.beforeEach(async ({ page }) => {
            chart = new ChartPage(page);
            await chart.open(variant);
        });

        test('the mouse reads each time of a line chart, at the place where the line has it', async ({ page }) => {
            await chart.chooseData('margin');
            const { plot, series, drawing } = await chart.inspect();
            const vertices = series[0]?.stretches.flat() ?? [];
            expect(vertices).toHaveLength(12);

            for (const [index, vertex] of vertices.entries()) {
                await hover(page, vertex.x + 2, (plot?.top ?? 0) + 20);
                await expect(placeOf(page)).toHaveText(`2025-${String(index + 1).padStart(2, '0')}`);
                const [mark] = await selectionOf(page);
                expect(mark?.x).toBeCloseTo(vertex.x, 2);
                expect(mark?.y).toBeCloseTo(vertex.y, 2);
            }
            await expect(tooltipOf(page)).toHaveCount(1);

            await hover(page, 10, drawing.height + 40);
            await expect(tooltipOf(page)).toHaveCount(0);
            expect(await selectionOf(page)).toEqual([]);
        });

        test('bars, points and the period in the tooltip belong to the same place', async ({ page }) => {
            await chart.chooseData('combo-margin');
            const inspected = await chart.inspect();
            const labels = timeLabels(inspected);
            expect(labels.length).toBeGreaterThan(3);

            for (const { text, x } of labels) {
                await hover(page, x, (inspected.plot?.top ?? 0) + 20);
                await expect(placeOf(page)).toHaveText(text);
                const marks = await selectionOf(page);
                for (const mark of marks) expect(mark.x, `${text} ${mark.id ?? ''}`).toBeCloseTo(x, 1);
                // June has no ratio, so it has only the band of the bar.
                expect(marks.map(({ tag }) => tag)).toEqual(text === '2025-06' ? ['rect'] : ['rect', 'circle']);
                // The bar of the period stands inside the band.
                const [band] = marks;
                const bar = await drawingOf(page).evaluate(
                    (svg, at) =>
                        [...(svg.querySelector('path[data-series-id="revenue"]')?.getAttribute('d') ?? '').matchAll(/M([\d.]+),[\d.]+h([\d.]+)/g)]
                            .map(([, left, width]) => ({ left: Number(left), right: Number(left) + Number(width) }))
                            .find(({ left, right }) => left <= at && at <= right),
                    x,
                );
                expect(bar?.left).toBeGreaterThanOrEqual(x - (band?.width ?? 0) / 2);
                expect(bar?.right).toBeLessThanOrEqual(x + (band?.width ?? 0) / 2);
            }
        });

        test('a combined chart shows the names, the values and the units of both axes', async ({ page }) => {
            await chart.chooseData('combo-margin');
            await tabToChart(page);

            await expect(placeOf(page)).toHaveText('2025-12');
            await expect(tooltipOf(page).locator('[data-name-of="revenue"]')).toHaveText('Revenue');
            await expect(valueOf(page, 'revenue')).toHaveText('1,660 million yen');
            await expect(valueOf(page, 'margin')).toHaveText(/^−?[\d.]+ %$/);
            const sizes = await valueOf(page, 'revenue').evaluate((cell) =>
                [cell.querySelector('b'), cell.querySelector('span')].map((part) => parseFloat(getComputedStyle(part as Element).fontSize)),
            );
            expect(sizes[1]).toBeLessThan(sizes[0] ?? 0);
        });

        test('the keyboard shows, moves and closes the tooltip', async ({ page }) => {
            await chart.chooseData('gaps');
            await tabToChart(page);
            await expect(tooltipOf(page)).toHaveCount(1);
            const latest = await placeOf(page).textContent();

            const before = await page.evaluate(() => [window.scrollX, window.scrollY]);
            await page.keyboard.press('Home');
            await expect(placeOf(page)).not.toHaveText(latest ?? '');
            await page.keyboard.press('End');
            await expect(placeOf(page)).toHaveText(latest ?? '');
            await page.keyboard.press('ArrowLeft');
            await expect(placeOf(page)).not.toHaveText(latest ?? '');
            await page.keyboard.press('PageUp');
            expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual(before);

            await page.keyboard.press('Escape');
            await expect(tooltipOf(page)).toHaveCount(0);
            await page.keyboard.press('ArrowRight');
            await expect(tooltipOf(page)).toHaveCount(1);
            await page.keyboard.press('Shift+Tab');
            await expect(tooltipOf(page)).toHaveCount(0);
        });

        test('Escape stays with a chart inside a shadow tree, and a press there keeps the tooltip', async ({ page }) => {
            // The page sees only the host of the tree as the target of an event that comes from inside.
            await page.evaluate(() => {
                const container = document.querySelector('#chart');
                if (!container) return;
                const host = document.createElement('div');
                container.before(host);
                host.attachShadow({ mode: 'open' }).append(container);
            });
            await drawingOf(page).focus();
            await page.keyboard.press('ArrowLeft');
            await expect(tooltipOf(page)).toHaveCount(1);
            await page.evaluate(() => {
                window.addEventListener('keydown', () => (document.body.dataset['heard'] = 'yes'));
            });

            await page.keyboard.press('Escape');

            await expect(tooltipOf(page)).toHaveCount(0);
            expect(await page.evaluate(() => document.body.dataset['heard'])).toBeUndefined();
        });

        test('a series name with markup is shown as text', async ({ page }) => {
            const markup = '<img src=x onerror="document.body.dataset.run=1">';
            await chart.renameFirst(markup);
            await tabToChart(page);

            await expect(tooltipOf(page).locator('[data-name-of]').first()).toHaveText(markup);
            await expect(tooltipOf(page).locator('img')).toHaveCount(0);
            expect(await page.evaluate(() => document.body.dataset['run'])).toBeUndefined();
        });

        test('the setting turns the tooltip off and on', async ({ page }) => {
            await page.locator('input[name="tooltip"]').uncheck();
            await chart.settle();
            await expect(drawingOf(page)).not.toHaveAttribute('tabindex');
            const { plot } = await chart.inspect();
            await hover(page, (plot?.left ?? 0) + 20, (plot?.top ?? 0) + 20);
            await expect(tooltipOf(page)).toHaveCount(0);

            await page.locator('input[name="tooltip"]').check();
            await chart.settle();
            await hover(page, (plot?.left ?? 0) + 20, (plot?.top ?? 0) + 20);
            await expect(tooltipOf(page)).toHaveCount(1);
        });

        test('a change of width or data leaves one tooltip with the new values', async ({ page }) => {
            await tabToChart(page);
            const first = await placeOf(page).textContent();

            // The controls would take the focus, so the width is set directly.
            await page.evaluate(() => document.querySelector<HTMLElement>('#chart')?.style.setProperty('width', '320px'));
            await chart.settle();
            await expect(tooltipOf(page)).toHaveCount(1);
            await expect(placeOf(page)).toHaveText(first ?? '');
            expect(await isWhole(page)).toEqual({ seen: true, inside: true });
            const [mark] = await selectionOf(page);
            expect(mark?.x).toBeLessThanOrEqual(320);

            // The other data has the same month, so the tooltip shows it with the new values.
            await chart.chooseData('margin');
            await expect(tooltipOf(page)).toHaveCount(1);
            await expect(placeOf(page)).toHaveText(first ?? '');
            await expect(tooltipOf(page).locator('[data-value-of]')).toHaveText(/ %$/);
            expect(await selectionOf(page)).toHaveLength(1);

            // No month of these years is among the quarters, so the tooltip closes.
            await chart.chooseData('bar-changed');
            await expect(tooltipOf(page)).toHaveCount(0);
            expect(await selectionOf(page)).toEqual([]);
        });

        test('removing the chart removes the open tooltip', async ({ page }) => {
            await tabToChart(page);
            await expect(tooltipOf(page)).toHaveCount(1);

            await page.evaluate(() => document.querySelector<HTMLElement>('#toggle')?.click());
            await expect(drawingOf(page)).toHaveCount(0);
            await expect(tooltipOf(page)).toHaveCount(0);
        });

        for (const [name, styles] of [
            ['a parent that hides its overflow', 'overflow: hidden;'],
            // A transform makes the parent the base of fixed positions, so that it also cuts off the tooltip.
            ['a moved parent that hides its overflow', 'overflow: hidden; transform: translateZ(0);'],
            ['a parent that will be moved and hides its overflow', 'overflow: hidden; will-change: translate;'],
        ] as const) {
            test(`the tooltip stays whole at the edges of the chart, the window and ${name}`, async ({ page }) => {
                await chart.chooseData('regions');
                await page.setViewportSize({ width: 360, height: 640 });
                await chart.settle();
                await page.addStyleTag({ content: `main { margin: 900px auto; } #chart { ${styles} }` });
                await chart.settle();
                for (const align of ['start', 'end'] as const) {
                    await drawingOf(page).evaluate((svg, block) => {
                        svg.scrollIntoView({ block });
                    }, align);
                    const { plot } = await chart.inspect();
                    for (const x of [plot?.left ?? 0, ((plot?.left ?? 0) + (plot?.right ?? 0)) / 2, plot?.right ?? 0]) {
                        for (const y of [(plot?.top ?? 0) + 2, (plot?.bottom ?? 0) - 2]) {
                            await page.mouse.move(0, 0);
                            await hover(page, x, y);
                            await expect(tooltipOf(page)).toHaveCount(1);
                            expect(await isWhole(page), `${align} ${String(x)},${String(y)}`).toEqual({ seen: true, inside: true });
                        }
                    }
                }
            });
        }

        for (const [name, styles] of [
            ['a plain page', 'main {}'],
            ['a parent that is shrunk', '#chart { transform: scale(0.8); transform-origin: top left; overflow: hidden; }'],
            ['a parent that is enlarged', '#chart { transform: scale(1.1); transform-origin: top left; }'],
        ] as const) {
            test(`the tooltip stands beside the selected place in ${name}`, async ({ page }) => {
                await chart.setContainerWidth(480);
                await page.addStyleTag({ content: styles });
                await chart.settle();
                await tabToChart(page);
                for (const key of ['Home', 'End']) {
                    await page.keyboard.press(key);
                    // Browsers give the line different boxes, so its place on the screen is calculated.
                    const at = await drawingOf(page).evaluate((svg) => {
                        const x = /^M([\d.]+),/.exec(svg.querySelector('path[stroke-opacity="0.4"]')?.getAttribute('d') ?? '')?.[1];
                        const { left, width } = svg.getBoundingClientRect();
                        return left + (Number(x) * width) / Number(svg.getAttribute('width'));
                    });
                    const box = await tooltipOf(page).boundingBox();
                    // It stands on the right of the place, and on the left when the right has no room.
                    const left = box?.x ?? 0;
                    const gap = left > at ? left - at : at - (left + (box?.width ?? 0));
                    expect(gap, key).toBeCloseTo(12, 0);
                }
            });
        }

        test('the tooltip follows the chart when the page scrolls, and closes when the chart leaves the window', async ({ page }) => {
            await page.addStyleTag({ content: 'main { margin: 900px auto; }' });
            await tabToChart(page);
            await drawingOf(page).evaluate((svg) => {
                svg.scrollIntoView({ block: 'center' });
            });
            await chart.settle();
            const offset = async () => {
                const [box, drawing] = await Promise.all([tooltipOf(page).boundingBox(), drawingOf(page).boundingBox()]);
                return (box?.y ?? 0) - (drawing?.y ?? 0);
            };
            const before = await offset();

            await page.evaluate(() => {
                window.scrollBy(0, 60);
            });
            await chart.settle();
            expect(await offset()).toBeCloseTo(before, 0);

            await page.evaluate(() => {
                window.scrollTo(0, 0);
            });
            await expect(tooltipOf(page)).toHaveCount(0);
        });

        test('the tooltip closes when a scrolling panel hides the chart', async ({ page }) => {
            // The chart stays within the window, but the panel around it no longer shows it.
            await page.addStyleTag({
                content: 'main { padding-top: 120px; } #chart { height: 360px; overflow: auto; } #chart::after { content: ""; display: block; height: 900px; }',
            });
            // A scrolling panel can take a Tab stop of its own, so the chart is focused directly.
            await drawingOf(page).focus();
            await expect(tooltipOf(page)).toHaveCount(1);

            await page.locator('#chart').evaluate((panel) => {
                panel.scrollTop = 600;
            });

            await expect(tooltipOf(page)).toHaveCount(0);
        });

        test('the keyboard scrolls a wide chart to the selected period', async ({ page }) => {
            // Seven series over ten years do not fit into 160 px, so the chart is wider than its container.
            await chart.chooseData('bar-segments');
            await chart.setContainerWidth(160);
            await page.addStyleTag({ content: '#chart { overflow-x: auto; }' });
            await drawingOf(page).focus();
            const isShown = async () => {
                const [band, panel] = await Promise.all([
                    drawingOf(page).locator('[data-selected-band]').boundingBox(),
                    page.locator('#chart').boundingBox(),
                ]);
                return (
                    (band?.x ?? -1) >= (panel?.x ?? 0) - 1 &&
                    (band?.x ?? 0) + (band?.width ?? 0) <= (panel?.x ?? 0) + (panel?.width ?? 0) + 1
                );
            };

            for (const key of [undefined, 'Home', 'End']) {
                if (key) await page.keyboard.press(key);
                await chart.settle();
                await expect(tooltipOf(page)).toHaveCount(1);
                expect(await isShown(), key ?? 'focus').toBe(true);
            }
        });

        test('a page that forbids style attributes still gets a placed tooltip', async ({ page }) => {
            await page.route('**/*', async (route) => {
                const response = await route.fetch();
                await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "style-src 'self'" } });
            });
            await page.reload();
            await drawingOf(page).waitFor();
            await page.locator('#toggle').focus();
            await page.keyboard.press('Tab');

            await expect(tooltipOf(page)).toHaveCSS('position', 'fixed');
            await expect(tooltipOf(page)).toHaveCSS('display', 'grid');
        });

        test('the colors follow the color scheme, and the background that the application sets', async ({ page }) => {
            await page.emulateMedia({ colorScheme: 'dark' });
            await tabToChart(page);
            const colors = () => tooltipOf(page).evaluate((box) => [getComputedStyle(box).color, getComputedStyle(box).backgroundColor]);
            const [text, background] = await colors();
            expect(text).not.toBe(background);

            await page.keyboard.press('Escape');
            await page.addStyleTag({ content: '#chart { --kurabe-chart-background: rgb(1, 2, 3); color: rgb(250, 240, 230); }' });
            await page.keyboard.press('ArrowLeft');
            expect(await colors()).toEqual(['rgb(250, 240, 230)', 'rgb(1, 2, 3)']);
        });

        test.describe('touch', () => {
            test.use({ hasTouch: true });

            test('a tap shows and moves the tooltip, and a tap elsewhere closes it', async ({ page }) => {
                await chart.chooseData('margin');
                const { plot, series } = await chart.inspect();
                const vertices = series[0]?.stretches.flat() ?? [];
                const tap = async (x: number) => {
                    const point = await onScreen(page, x, (plot?.top ?? 0) + 20);
                    await page.touchscreen.tap(point.x, point.y);
                };

                await tap(vertices[2]?.x ?? 0);
                await expect(placeOf(page)).toHaveText('2025-03');
                await tap(vertices[8]?.x ?? 0);
                await expect(placeOf(page)).toHaveText('2025-09');
                await expect(tooltipOf(page)).toHaveCount(1);
                // The page scrolls up and down from the chart as usual, and the browser keeps its zoom.
                await expect(drawingOf(page)).toHaveCSS('touch-action', 'pan-y pinch-zoom');

                await page.touchscreen.tap(5, 5);
                await expect(tooltipOf(page)).toHaveCount(0);
            });

            test('a finger moves the tooltip sideways, and scrolls the page up and down', async ({ page, browserName }) => {
                test.skip(browserName !== 'chromium', 'Only Chromium can be given a moving finger.');
                await page.addStyleTag({ content: 'main { padding-bottom: 900px; }' });
                await chart.chooseData('margin');
                const { plot, series } = await chart.inspect();
                const vertices = series[0]?.stretches.flat() ?? [];
                const y = (plot?.bottom ?? 0) - 10;
                const session = await page.context().newCDPSession(page);
                const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
                    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });

                const from = await onScreen(page, vertices[1]?.x ?? 0, y);
                const to = await onScreen(page, vertices[9]?.x ?? 0, y);
                await touch('touchStart', from);
                for (let step = 1; step <= 8; step += 1) await touch('touchMove', { x: from.x + ((to.x - from.x) * step) / 8, y: from.y });
                await touch('touchEnd');
                await expect(placeOf(page)).toHaveText('2025-10');
                expect(await page.evaluate(() => window.scrollY)).toBe(0);

                const start = await onScreen(page, vertices[4]?.x ?? 0, y);
                await touch('touchStart', start);
                for (let step = 1; step <= 10; step += 1) await touch('touchMove', { x: start.x, y: start.y - step * 20 });
                await touch('touchEnd');
                await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
            });
        });
    });
}
