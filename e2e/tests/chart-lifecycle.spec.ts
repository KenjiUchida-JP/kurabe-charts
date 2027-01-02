import { ChartPage, expect, test, variants } from './chart-page.ts';

interface Counts {
    /** Elements in the whole document. */
    readonly elements: number;
    /** Elements and texts in the area of the chart. */
    readonly chartNodes: number;
    /** Registered event listeners, counting a listener once per target, type and capture setting. */
    readonly listeners: number;
    /** Elements watched by size observers. */
    readonly observed: number;
    /** Animation frames that were requested and have neither run nor been cancelled. */
    readonly frames: number;
}

declare global {
    interface Window {
        __probe: { count: () => Counts };
    }
}

/** Counts what a chart could leave behind. It must run before the page does. */
const installProbe = (): void => {
    const listeners = new Map<EventTarget, Set<string>>();
    const ids = new WeakMap<object, number>();
    let lastId = 0;
    const idOf = (listener: object): number => {
        const known = ids.get(listener);
        if (known !== undefined) return known;
        lastId += 1;
        ids.set(listener, lastId);
        return lastId;
    };
    const key = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions | EventListenerOptions) =>
        `${type}|${String(idOf(listener))}|${String(typeof options === 'boolean' ? options : (options?.capture ?? false))}`;
    // The original methods are always called on the target that they were called on.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const add = EventTarget.prototype.addEventListener;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
        if (listener) {
            const registered = listeners.get(this) ?? new Set<string>();
            registered.add(key(type, listener, options));
            listeners.set(this, registered);
        }
        add.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
        if (listener) listeners.get(this)?.delete(key(type, listener, options));
        remove.call(this, type, listener, options);
    };

    const observed = new Map<ResizeObserver, Set<Element>>();
    const NativeObserver = window.ResizeObserver;
    window.ResizeObserver = class extends NativeObserver {
        override observe(target: Element, options?: ResizeObserverOptions): void {
            observed.set(this, (observed.get(this) ?? new Set()).add(target));
            super.observe(target, options);
        }
        override unobserve(target: Element): void {
            observed.get(this)?.delete(target);
            super.unobserve(target);
        }
        override disconnect(): void {
            observed.delete(this);
            super.disconnect();
        }
    };

    const frames = new Set<number>();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
        const id = request((time) => {
            frames.delete(id);
            callback(time);
        });
        frames.add(id);
        return id;
    };
    window.cancelAnimationFrame = (id) => {
        frames.delete(id);
        cancel(id);
    };

    const nodesIn = (root: Element | null): number => {
        if (!root) return 0;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ALL);
        let nodes = 0;
        while (walker.nextNode()) nodes += 1;
        return nodes;
    };
    window.__probe = {
        count: () => ({
            elements: document.querySelectorAll('*').length,
            chartNodes: nodesIn(document.querySelector('#chart')),
            listeners: [...listeners.values()].reduce((total, registered) => total + registered.size, 0),
            observed: [...observed.values()].reduce((total, targets) => total + targets.size, 0),
            frames: frames.size,
        }),
    };
};

for (const variant of variants) {
    test.describe(variant.name, () => {
        test.beforeEach(async ({ page }) => {
            await page.addInitScript(installProbe);
        });

        const count = (chart: ChartPage) => chart.page.evaluate(() => window.__probe.count());

        for (const data of ['gaps', 'bar-segments', 'combo-profit'] as const) test(`removing and showing the chart again leaves nothing behind (${data})`, async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData(data);
            const shown = await count(chart);
            expect(shown.observed, 'the chart follows the width of its container').toBe(1);
            expect(shown.frames).toBe(0);

            await chart.toggle();
            await expect(chart.svg).toHaveCount(0);
            const removed = await count(chart);
            expect(removed.observed, 'the size observer is released').toBe(0);
            expect(removed.frames).toBe(0);
            expect(removed.chartNodes).toBeLessThan(shown.chartNodes);

            for (let cycle = 1; cycle <= 20; cycle += 1) {
                await chart.toggle();
                await expect(chart.svg).toHaveCount(1);
                expect(await count(chart), `shown again, cycle ${String(cycle)}`).toEqual(shown);
                await chart.toggle();
                expect(await count(chart), `removed again, cycle ${String(cycle)}`).toEqual(removed);
            }
        });

        test('removing the chart while its tooltip is open leaves nothing behind', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            const tooltip = page.locator('[data-kurabe-tooltip]');
            // The controls would take the focus and close the tooltip, so the button is clicked from the page.
            const toggle = async () => {
                await page.evaluate(() => document.querySelector<HTMLElement>('#toggle')?.click());
                await chart.settle();
            };
            const open = async () => {
                await chart.svg.focus();
                await page.keyboard.press('ArrowLeft');
                await expect(tooltip).toHaveCount(1);
            };
            await toggle();
            const removed = await count(chart);
            await toggle();
            const shown = await count(chart);
            await open();
            expect((await count(chart)).listeners, 'the open tooltip listens to the page').toBeGreaterThan(shown.listeners);
            await page.keyboard.press('Escape');
            expect(await count(chart), 'closed again').toEqual(shown);

            for (let cycle = 1; cycle <= 5; cycle += 1) {
                await open();
                await toggle();
                await expect(tooltip).toHaveCount(0);
                expect(await count(chart), `removed with an open tooltip, cycle ${String(cycle)}`).toEqual(removed);
                await toggle();
                expect(await count(chart), `shown again, cycle ${String(cycle)}`).toEqual(shown);
            }
        });

        test('a removed chart does not follow the width, and one that is shown again does', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.toggle();
            await chart.setContainerWidth(320);
            await expect(chart.svg).toHaveCount(0);

            await chart.toggle();
            expect((await chart.inspect()).drawing.width).toBe(320);
            await chart.setContainerWidth(480);
            expect((await chart.inspect()).drawing.width).toBe(480);
        });

        test('a redraw that is waiting for the next frame is cancelled when the chart is removed', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            const counts = await page.evaluate(
                () =>
                    new Promise<{ waiting: number; after: Counts }>((resolve) => {
                        document.querySelector<HTMLElement>('#chart')?.style.setProperty('width', '300px');
                        // The size observer reports in this frame, after the callbacks of the frame. The chart then asks
                        // for a frame to draw in. This callback is first in the next frame, so the request is still waiting.
                        requestAnimationFrame(() => {
                            requestAnimationFrame(() => {
                                const waiting = window.__probe.count().frames;
                                document.querySelector<HTMLElement>('#toggle')?.click();
                                // React removes the chart in a microtask after the click, still before the next callback.
                                queueMicrotask(() => {
                                    queueMicrotask(() => {
                                        resolve({ waiting, after: window.__probe.count() });
                                    });
                                });
                            });
                        });
                    }),
            );
            expect(counts.waiting, 'the redraw is waiting for the next frame').toBe(1);
            expect(counts.after.frames, 'frames waiting after the chart was removed').toBe(0);
            expect(counts.after.observed).toBe(0);
        });
    });
}
