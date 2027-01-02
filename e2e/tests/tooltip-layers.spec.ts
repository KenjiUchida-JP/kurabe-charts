import type { CDPSession, Page } from '@playwright/test';
import { expect, test } from './chart-page.ts';

// For a line with many points, the marks of the selected place get a compositing layer of their own. Without it, the
// browser rasterizes the whole line again at every move. Only Chromium reports its layers.
// The page of the performance measurement is used, because it has a dataset of that size.

interface Layer {
    readonly layerId: string;
    readonly width: number;
}

/** Widths of the layers that `will-change` made, and whether the tooltip is in the latest report of the browser. */
const watchLayers = async (cdp: CDPSession) => {
    let layers: (Layer & { readonly backendNodeId?: number })[] = [];
    cdp.on('LayerTree.layerTreeDidChange', (event) => {
        if (event.layers) layers = event.layers;
    });
    await cdp.send('DOM.enable');
    await cdp.send('LayerTree.enable');
    return async () => {
        const found = await Promise.all(
            layers.map(async ({ layerId, width, backendNodeId }) => {
                // A layer or a node that was removed since the report cannot be looked up.
                const [reasons, described] = await Promise.all([
                    cdp.send('LayerTree.compositingReasons', { layerId }).catch(() => undefined),
                    backendNodeId === undefined ? undefined : cdp.send('DOM.describeNode', { backendNodeId }).catch(() => undefined),
                ]);
                return {
                    width,
                    willChange: reasons?.compositingReasonIds.some((reason) => reason.startsWith('WillChange')) ?? false,
                    tooltip: described?.node.attributes?.includes('data-kurabe-tooltip') ?? false,
                };
            }),
        );
        return { marks: found.filter(({ willChange }) => willChange).map(({ width }) => width), tooltip: found.some(({ tooltip }) => tooltip) };
    };
};

const draw = (page: Page, dataset: 'months1200' | 'points100k') =>
    page.evaluate(async (key) => {
        window.__perf.prepare(key);
        await window.__perf.first(false);
    }, dataset);

const tooltipOf = (page: Page) => page.locator('[data-kurabe-tooltip]');
const drawingOf = (page: Page) => page.locator('#chart svg[role="img"]');

/** Points the mouse at a share of the width of the drawing. */
const hover = async (page: Page, share: number) => {
    const box = await drawingOf(page).boundingBox();
    if (!box) throw new Error('The chart is not on the screen.');
    await page.mouse.move(box.x + box.width * share, box.y + box.height / 2);
};

test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports its compositing layers.');
    await page.goto('/perf.html');
});

test('only the marks of a line with many points get a compositing layer, while the tooltip is open', async ({ page }) => {
    await draw(page, 'points100k');
    const layers = await watchLayers(await page.context().newCDPSession(page));

    for (const share of [0.3, 0.7]) {
        await hover(page, share);
        await expect(tooltipOf(page)).toHaveCount(1);
        // The layer is as narrow as the marks, not as wide as the chart.
        await expect.poll(async () => (await layers()).marks).toEqual([expect.any(Number)]);
        expect((await layers()).marks[0]).toBeLessThan(40);
    }
    // The ring stands on a point of the line, whose path has rounded coordinates.
    const distance = await drawingOf(page).evaluate((svg) => {
        const ring = svg.querySelector('[data-selected-of]');
        const [x, y] = [Number(ring?.getAttribute('cx')), Number(ring?.getAttribute('cy'))];
        const path = svg.querySelector('path[data-series-id]')?.getAttribute('d') ?? '';
        return path.split(/[ML]/).reduce((nearest, point) => {
            const [px, py] = point.split(',').map(Number);
            return point ? Math.min(nearest, Math.hypot((px ?? 0) - x, (py ?? 0) - y)) : nearest;
        }, Infinity);
    });
    expect(distance).toBeLessThan(0.01);

    await page.mouse.move(0, 0);
    await expect(tooltipOf(page)).toHaveCount(0);
    await expect.poll(async () => (await layers()).marks).toEqual([]);

    // Removing the chart while the tooltip is open releases the layer too.
    await hover(page, 0.5);
    await expect.poll(async () => (await layers()).marks).toHaveLength(1);
    await page.evaluate(() => window.__perf.unmount());
    await expect.poll(async () => (await layers()).marks).toEqual([]);
});

test('a line with fewer points keeps the marks in the layer of the drawing', async ({ page }) => {
    await draw(page, 'months1200');
    const layers = await watchLayers(await page.context().newCDPSession(page));

    await hover(page, 0.5);
    await expect(tooltipOf(page)).toHaveCount(1);
    // A report with the layer of the tooltip is from after it opened.
    await expect.poll(async () => (await layers()).tooltip).toBe(true);
    expect((await layers()).marks).toEqual([]);
});
