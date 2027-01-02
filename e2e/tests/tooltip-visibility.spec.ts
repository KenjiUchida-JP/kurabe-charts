import type { Page } from '@playwright/test';
import { ChartPage, expect, test, variants } from './chart-page.ts';

// Both packages draw and watch the chart with the same code of core, so one page is enough here.
const [core] = variants;

const tooltipOf = (page: Page) => page.locator('[data-kurabe-tooltip]');

/** Number of open tooltips, also inside shadow trees that are open. */
const tooltips = (page: Page) => tooltipOf(page).count();

const focusChart = async (chart: ChartPage) => {
    await chart.svg.evaluate((svg: SVGSVGElement) => {
        svg.focus({ preventScroll: true });
    });
    await chart.settle();
};

/** Position of the chart in the window, and of its plot. */
const plotOf = async (chart: ChartPage) => {
    const { plot } = await chart.inspect();
    const box = await chart.svg.boundingBox();
    if (!plot || !box) throw new Error('The chart is not on the screen.');
    return { box, plot };
};

const addStyle = async (page: Page, chart: ChartPage, content: string) => {
    await page.addStyleTag({ content });
    await chart.settle();
};

/** Puts the chart into a panel of the given style, between spacers that give it room to scroll. */
const wrapInPanel = (page: Page, panelStyle: string, { before = 0, after = 900 } = {}) =>
    page.evaluate(
        ([style, above, below]) => {
            const container = document.querySelector('#chart') as HTMLElement;
            const panel = document.createElement('div');
            panel.id = 'panel';
            panel.setAttribute('style', style);
            const spacer = (height: number) => {
                const element = document.createElement('div');
                element.style.height = `${String(height)}px`;
                return element;
            };
            container.before(panel);
            panel.append(spacer(above), container, spacer(below));
        },
        [panelStyle, before, after] as const,
    );

/** Moves the element into a new shadow tree, whose host takes its place. */
const intoShadow = (page: Page, selector: string, id: string) =>
    page.evaluate(
        ([target, name]) => {
            const find = (root: Document | ShadowRoot): Element | null =>
                root.querySelector(target) ??
                [...root.querySelectorAll('*')].reduce<Element | null>(
                    (found, element) => found ?? (element.shadowRoot ? find(element.shadowRoot) : null),
                    null,
                );
            const element = find(document) as HTMLElement;
            const host = document.createElement('div');
            host.id = name;
            element.before(host);
            host.attachShadow({ mode: 'open' }).append(element);
        },
        [selector, id] as const,
    );

const scrollTo = async (page: Page, chart: ChartPage, selector: string, top: number) => {
    await page.locator(selector).evaluate((panel, value) => {
        panel.scrollTop = value;
    }, top);
    await chart.settle();
};

test.describe('the tooltip shows only a place of the plot that can be seen', () => {
    let chart: ChartPage;

    test.beforeEach(async ({ page }) => {
        chart = new ChartPage(page);
        await chart.open(core);
    });

    // The panel is 200 px high. 180 px above the chart leave only its headings inside the panel.
    const PANEL = 'height: 200px; overflow: auto;';

    test('closes when a panel shows the headings but not the plot, and opens again when the plot is back', async ({ page }) => {
        await wrapInPanel(page, PANEL, { before: 180 });
        await scrollTo(page, chart, '#panel', 180);
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await scrollTo(page, chart, '#panel', 0);
        await expect(tooltipOf(page)).toHaveCount(0);

        await page.keyboard.press('ArrowLeft');
        await expect(tooltipOf(page)).toHaveCount(1);
    });

    test('closes when a panel shows only the time axis below the plot', async ({ page }) => {
        await wrapInPanel(page, PANEL);
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);
        const { plot } = await plotOf(chart);

        await scrollTo(page, chart, '#panel', plot.bottom + 2);

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('stays while a part of the plot can be seen', async ({ page }) => {
        await wrapInPanel(page, PANEL, { before: 180 });
        await scrollTo(page, chart, '#panel', 180);
        await focusChart(chart);
        const { plot } = await plotOf(chart);

        // Only the lowest 20 px of the plot, and then only its highest 20 px.
        for (const top of [180 + plot.bottom - 20, plot.top + 20 - 20]) {
            await scrollTo(page, chart, '#panel', top);
            expect(await tooltips(page), String(top)).toBe(1);
        }
    });

    test('does not open for a pointer on the time axis while the plot is scrolled away', async ({ page }) => {
        await wrapInPanel(page, PANEL);
        const { plot } = await plotOf(chart);
        await scrollTo(page, chart, '#panel', plot.bottom + 2);
        const { box } = await plotOf(chart);

        await page.mouse.move(box.x + plot.left + 100, box.y + plot.bottom + 12);
        await chart.settle();

        expect(await tooltips(page)).toBe(0);
    });

    test('closes when the plot leaves the window while the headings stay', async ({ page }) => {
        await addStyle(page, chart, 'main { margin: 900px auto; }');
        await chart.svg.evaluate((svg) => {
            svg.scrollIntoView({ block: 'center' });
        });
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        // 20 px of the chart are left at the bottom of the window.
        await page.evaluate(() => {
            const { top } = (document.querySelector('#chart svg') as Element).getBoundingClientRect();
            window.scrollBy(0, top - (window.innerHeight - 20));
        });

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when a panel around the shadow tree of the chart hides it', async ({ page }) => {
        await intoShadow(page, '#chart', 'host');
        await page.evaluate(() => {
            const host = document.querySelector('#host') as HTMLElement;
            const panel = document.createElement('div');
            panel.id = 'panel';
            panel.setAttribute('style', 'height: 360px; overflow: auto;');
            const spacer = document.createElement('div');
            spacer.style.height = '900px';
            host.before(panel);
            panel.append(host, spacer);
        });
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await scrollTo(page, chart, '#panel', 600);

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when a panel inside the shadow tree of the chart hides it', async ({ page }) => {
        await wrapInPanel(page, 'height: 360px; overflow: auto;');
        await intoShadow(page, '#panel', 'host');
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await scrollTo(page, chart, '#panel', 600);

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when a panel between two nested shadow trees hides the chart', async ({ page }) => {
        await intoShadow(page, '#chart', 'inner');
        await page.evaluate(() => {
            const inner = document.querySelector('#inner') as HTMLElement;
            const panel = document.createElement('div');
            panel.id = 'panel';
            panel.setAttribute('style', 'height: 360px; overflow: auto;');
            const spacer = document.createElement('div');
            spacer.style.height = '900px';
            inner.before(panel);
            panel.append(inner, spacer);
        });
        await intoShadow(page, '#panel', 'outer');
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await scrollTo(page, chart, '#panel', 600);

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when a panel around the slot of the chart hides it', async ({ page }) => {
        await page.evaluate(() => {
            const container = document.querySelector('#chart') as HTMLElement;
            const host = document.createElement('div');
            container.before(host);
            host.append(container);
            const panel = document.createElement('div');
            panel.id = 'panel';
            panel.setAttribute('style', 'height: 360px; overflow: auto;');
            const spacer = document.createElement('div');
            spacer.style.height = '900px';
            panel.append(document.createElement('slot'), spacer);
            host.attachShadow({ mode: 'open' }).append(panel);
        });
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await scrollTo(page, chart, '#panel', 600);

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when a body that scrolls on its own hides the chart', async ({ page }) => {
        await addStyle(
            page,
            chart,
            // The body stands low in the window, so that what it hides is still inside the window.
            'html { overflow: hidden; } body { height: 450px; overflow: auto; margin: 200px 0 0; } body::after { content: ""; display: block; height: 900px; }',
        );
        await chart.svg.evaluate((svg) => {
            svg.scrollIntoView({ block: 'start' });
        });
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await page.evaluate(() => {
            document.body.scrollTop += 340;
        });

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('closes when the container becomes too low to show the plot', async ({ page }) => {
        await addStyle(page, chart, '#chart { overflow: hidden; }');
        await focusChart(chart);
        await expect(tooltipOf(page)).toHaveCount(1);

        await addStyle(page, chart, '#chart { height: 12px; }');

        await expect(tooltipOf(page)).toHaveCount(0);
    });

    for (const [name, panelStyle] of [
        ['clips only sideways, above a chart that hangs out below', 'height: 20px; overflow-x: clip; overflow-y: visible;'],
        ['does not hold an absolute chart', 'height: 10px; overflow: hidden;'],
    ] as const) {
        test(`shows and stays in a parent that ${name}`, async ({ page }) => {
            await wrapInPanel(page, panelStyle, { after: 0 });
            if (name.includes('absolute')) await addStyle(page, chart, '#chart { position: absolute; width: 600px; }');
            await addStyle(page, chart, 'body { padding-bottom: 900px; }');

            await focusChart(chart);
            await expect(tooltipOf(page)).toHaveCount(1);
            await page.evaluate(() => {
                window.scrollBy(0, 30);
            });
            await chart.settle();

            expect(await tooltips(page)).toBe(1);
        });
    }

    test('shows in a modal dialog that stands inside a smaller moved parent', async ({ page }) => {
        await page.evaluate(() => {
            const container = document.querySelector('#chart') as HTMLElement;
            const panel = document.createElement('div');
            panel.setAttribute('style', 'height: 10px; overflow: hidden; transform: translateZ(0);');
            const dialog = document.createElement('dialog');
            dialog.style.width = '640px';
            container.before(panel);
            panel.append(dialog);
            dialog.append(container);
            dialog.showModal();
        });
        await chart.settle();

        await focusChart(chart);

        await expect(tooltipOf(page)).toHaveCount(1);
    });

    test('shows a chart inside a foreignObject of another drawing', async ({ page }) => {
        await page.evaluate(() => {
            const container = document.querySelector('#chart') as HTMLElement;
            const create = (name: string) => document.createElementNS('http://www.w3.org/2000/svg', name);
            const [outer, frame] = [create('svg'), create('foreignObject')];
            for (const element of [outer, frame]) {
                element.setAttribute('width', '720');
                element.setAttribute('height', '320');
            }
            container.before(outer);
            outer.append(frame);
            frame.append(container);
        });
        await chart.settle();

        await page.locator('#chart svg[aria-label]').evaluate((svg: SVGSVGElement) => {
            svg.focus({ preventScroll: true });
        });

        await expect(tooltipOf(page)).toHaveCount(1);
    });

    test('shows the last time of a chart in a panel that is shrunk to a third', async ({ page }) => {
        await wrapInPanel(page, 'width: 721px; height: 340px; overflow: hidden; transform: scale(0.333); transform-origin: top left;', {
            after: 0,
        });
        await addStyle(page, chart, '#chart { width: 721px; }');

        await focusChart(chart);

        await expect(tooltipOf(page)).toHaveCount(1);
    });

    test('does not show a place under the border of a clipping parent', async ({ page }) => {
        await wrapInPanel(page, 'height: 20px; overflow: clip; border-bottom: 400px solid gray;', { after: 0 });

        await focusChart(chart);

        expect(await tooltips(page)).toBe(0);
    });

    test('does not show a place that paint containment cuts off', async ({ page }) => {
        await wrapInPanel(page, 'height: 20px; contain: paint;', { after: 0 });

        await focusChart(chart);

        expect(await tooltips(page)).toBe(0);
    });

    test('stays for a chart that a panel cuts off sideways, while the selected time can be seen', async ({ page }) => {
        await wrapInPanel(page, 'width: 300px; overflow: auto;', { after: 0 });
        await addStyle(page, chart, '#chart { width: 600px; } body { padding-bottom: 900px; }');
        const { box, plot } = await plotOf(chart);
        await page.mouse.move(box.x + 150, box.y + plot.top + 20);
        await expect(tooltipOf(page)).toHaveCount(1);

        await page.evaluate(() => {
            window.scrollBy(0, 30);
        });
        await chart.settle();
        expect(await tooltips(page)).toBe(1);

        await page.locator('#panel').evaluate((panel) => {
            panel.scrollLeft = 300;
        });
        await expect(tooltipOf(page)).toHaveCount(0);
    });

    test('lets the keyboard leave a period that can never be seen', async ({ page }) => {
        // Seven series over ten years do not fit into 160 px. A clipping container cannot be scrolled.
        await chart.chooseData('bar-segments');
        await chart.setContainerWidth(160);
        await addStyle(page, chart, '#chart { overflow-x: clip; }');
        await focusChart(chart);
        expect(await tooltips(page)).toBe(0);

        await page.keyboard.press('Home');

        await expect(tooltipOf(page)).toHaveCount(1);
    });
});

test.describe('the scroll position stays when the chart measures its container', () => {
    let chart: ChartPage;

    test.beforeEach(async ({ page }) => {
        chart = new ChartPage(page);
        await chart.open(core);
    });

    const scrollOf = (page: Page, selector: string) =>
        page.evaluate((target) => {
            const element = document.querySelector(target) ?? document.documentElement;
            return [element.scrollLeft, element.scrollTop];
        }, selector);

    const setScroll = async (page: Page, selector: string, left: number, top = 0) => {
        await page.evaluate(
            ([target, x, y]) => {
                (document.querySelector(target) ?? document.documentElement).scrollTo(x, y);
            },
            [selector, left, top] as const,
        );
        await chart.settle();
        return scrollOf(page, selector);
    };

    /** Number of times the chart is drawn again in the next frames. */
    const redraws = () =>
        chart.svg.evaluate(
            (svg) =>
                new Promise<number>((resolve) => {
                    let count = 0;
                    const observer = new MutationObserver((records) => (count += records.length));
                    observer.observe(svg, { childList: true });
                    let frames = 10;
                    const next = () => {
                        frames -= 1;
                        if (frames > 0) requestAnimationFrame(next);
                        else {
                            observer.disconnect();
                            resolve(count);
                        }
                    };
                    requestAnimationFrame(next);
                }),
        );

    const widths = [
        {
            name: 'an automatic width',
            redrawn: true,
            prepare: async () => {
                // Seven series over ten years do not fit into 160 px, so the chart is wider than its container.
                await chart.chooseData('bar-segments');
                await chart.setContainerWidth(160);
            },
        },
        {
            name: 'a fixed width',
            redrawn: false,
            prepare: async (page: Page) => {
                await page.locator('select[name="chart-width"]').selectOption('900');
                await chart.setContainerWidth(320);
            },
        },
    ];

    for (const { name, prepare } of widths) {
        test(`in the container of a chart with ${name}, without a redraw and with the tooltip open`, async ({ page }) => {
            await prepare(page);
            await addStyle(page, chart, '#chart { overflow-x: auto; }');
            await focusChart(chart);
            await expect(tooltipOf(page)).toHaveCount(1);
            const before = await setScroll(page, '#chart', 10_000);
            expect(before[0]).toBeGreaterThan(0);

            // The position comes back at once, also where the page asks for smooth scrolling.
            await addStyle(page, chart, '#chart { height: 400px; scroll-behavior: smooth; }');

            expect(await scrollOf(page, '#chart')).toEqual(before);
            await expect(tooltipOf(page)).toHaveCount(1);
        });
    }

    for (const { name, prepare, redrawn } of widths) {
        test(`in the container of a chart with ${name} whose width changes`, async ({ page }) => {
            await prepare(page);
            await addStyle(page, chart, '#chart { overflow-x: auto; }');
            const before = await setScroll(page, '#chart', 10);
            expect(before[0]).toBe(10);
            await chart.svg.evaluate((svg) => svg.firstElementChild?.setAttribute('data-old', ''));

            // The new width leaves the chart wider than its container, so the position is still there.
            await addStyle(page, chart, '#chart { width: 180px !important; }');

            await expect(chart.svg.locator('[data-old]')).toHaveCount(redrawn ? 0 : 1);
            expect(await scrollOf(page, '#chart')).toEqual(before);
        });
    }

    for (const { name, prepare } of widths) {
        test(`in a panel around a container that grows to a chart with ${name}`, async ({ page }) => {
            await prepare(page);
            await wrapInPanel(page, 'width: 120px; overflow: auto;', { after: 0 });
            await addStyle(page, chart, '#chart { width: max-content !important; min-width: 120px; }');
            await focusChart(chart);
            const before = await setScroll(page, '#panel', 10_000);
            expect(before[0]).toBeGreaterThan(0);

            await addStyle(page, chart, '#chart { height: 400px; }');

            expect(await scrollOf(page, '#panel')).toEqual(before);
            expect(await redraws()).toBe(0);
        });
    }

    test('of the page, sideways', async ({ page }) => {
        // A container that grows to its chart is 640 px wide here, which the window is not.
        // The chart finds that out only when the size of the container changes, so the height changes too.
        await page.setViewportSize({ width: 360, height: 700 });
        await addStyle(page, chart, '#chart { width: max-content; height: 390px; }');
        const before = await setScroll(page, 'html', 200);
        expect(before[0]).toBe(200);

        await addStyle(page, chart, '#chart { height: 400px; }');

        expect(await scrollOf(page, 'html')).toEqual(before);
    });

    test('of the page, sideways, when the width of the container of a fixed width changes', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 700 });
        await page.locator('select[name="chart-width"]').selectOption('900');
        await addStyle(page, chart, '#chart { width: 320px; }');
        const before = await setScroll(page, 'html', 300);
        expect(before[0]).toBe(300);

        await addStyle(page, chart, '#chart { width: 330px; }');

        expect(await scrollOf(page, 'html')).toEqual(before);
    });

    test('of the page, up and down', async ({ page }) => {
        // The block beside the chart fits on its line only while the chart is measured, which makes the page lower.
        // Scroll anchoring would move the position with the block as it moves down.
        await addStyle(page, chart, 'html { overflow-anchor: none; } main { max-width: none; width: 800px; } #chart { display: inline-block; }');
        await page.evaluate(() => {
            const beside = document.createElement('div');
            beside.setAttribute('style', 'display: inline-block; width: 200px; height: 900px;');
            document.querySelector('#chart')?.after(beside);
        });
        await chart.settle();
        const before = await setScroll(page, 'html', 0, 10_000);
        expect(before[1]).toBeGreaterThan(0);

        await addStyle(page, chart, '#chart { height: 340px; }');

        expect(await scrollOf(page, 'html')).toEqual(before);
    });

    test('of a panel beside a chart with a fixed width, when only the height of its container changes', async ({ page }) => {
        // The panel takes the room that the chart leaves, so it grows while the chart is not there.
        await page.locator('select[name="chart-width"]').selectOption('900');
        await page.evaluate(() => {
            const container = document.querySelector('#chart') as HTMLElement;
            const row = document.createElement('div');
            row.setAttribute('style', 'display: flex; width: 1100px; align-items: start;');
            const beside = document.createElement('div');
            beside.id = 'beside';
            beside.setAttribute('style', 'flex: 1 1 0; min-width: 0; overflow: auto;');
            beside.innerHTML = '<div style="width: 600px; height: 20px"></div>';
            container.before(row);
            row.append(container, beside);
        });
        await chart.settle();
        const before = await setScroll(page, '#beside', 10_000);
        expect(before[0]).toBeGreaterThan(0);

        await addStyle(page, chart, '#chart { height: 400px; }');

        expect(await scrollOf(page, '#beside')).toEqual(before);
    });
});
