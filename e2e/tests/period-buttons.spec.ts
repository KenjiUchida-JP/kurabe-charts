import type { Locator, Page } from '@playwright/test';
import { ChartPage, expect, periodOf, periodsOf, selectable, test, variants } from './chart-page.ts';

/** Every dataset has ten years of rows, and the last one is in 2025. */
const datasets = [
    { kind: 'line', key: 'decade-regions', three: '2023-01', five: '2021-01', last: '2025-12' },
    { kind: 'bar', key: 'bar-segments', three: '2023', five: '2021', last: '2025' },
    { kind: 'combo', key: 'combo-dense', three: '2023-01', five: '2021-01', last: '2025-12' },
] as const;

const names = ['All rows', '3 years', '5 years'] as const;
type Name = (typeof names)[number];

const placeOf = (page: Page): Locator => page.locator('[data-kurabe-tooltip] [data-place]');
const drawingOf = (chart: ChartPage) => chart.svg.evaluate((svg) => svg.innerHTML);

const expectChosen = async (page: Page, name: Name) => {
    await expect(periodsOf(page).getByRole('button', { pressed: true })).toHaveText(name);
};

/** A point of the screen just inside the left edge of the plot, where the first time of the chart is. */
const firstPlace = async (chart: ChartPage) => {
    const box = await chart.svg.boundingBox();
    const { plot } = await chart.inspect();
    if (!box || !plot) throw new Error('The chart is not on the screen.');
    return { x: box.x + plot.left + 1, y: box.y + plot.top + 20 };
};

/** Moves the focus to a button with the Tab key from the control before the buttons. */
const tabTo = async (page: Page, name: Name) => {
    await page.locator('select[name="labels"]').focus();
    for (let presses = 0; presses <= names.indexOf(name); presses += 1) await page.keyboard.press('Tab');
    await expect(periodOf(page, name)).toBeFocused();
};

type Choose = (page: Page, name: Name) => Promise<void>;
type Point = (page: Page, chart: ChartPage) => Promise<void>;

const inputs: readonly { readonly name: string; readonly touch: boolean; readonly choose: Choose; readonly pointAtFirst: Point }[] = [
    {
        name: 'mouse',
        touch: false,
        choose: (page, name) => periodOf(page, name).click(),
        pointAtFirst: async (page, chart) => {
            const { x, y } = await firstPlace(chart);
            await page.mouse.move(x, y);
        },
    },
    {
        name: 'touch',
        touch: true,
        choose: (page, name) => periodOf(page, name).tap(),
        pointAtFirst: async (page, chart) => {
            const { x, y } = await firstPlace(chart);
            await page.touchscreen.tap(x, y);
        },
    },
    {
        name: 'keyboard',
        touch: false,
        choose: async (page, name) => {
            await tabTo(page, name);
            await page.keyboard.press('Enter');
            await expect(periodOf(page, name)).toBeFocused();
        },
        pointAtFirst: async (page) => {
            await page.locator('#toggle').focus();
            await page.keyboard.press('Tab');
            await page.keyboard.press('Home');
        },
    },
];

for (const variant of variants) {
    test.describe(`${variant.name}: period buttons`, () => {
        for (const input of inputs) {
            test.describe(input.name, () => {
                test.use({ hasTouch: input.touch });

                for (const { kind, key, three, five, last } of datasets) {
                    test(`widens a ${kind} chart from three to five years and back, and keeps the tooltip`, async ({ page }) => {
                        const chart = new ChartPage(page);
                        await chart.open(variant);
                        await chart.chooseData(key);
                        await expectChosen(page, 'All rows');
                        const choose = async (name: Name) => {
                            await input.choose(page, name);
                            await chart.settle();
                            await expectChosen(page, name);
                        };

                        await choose('3 years');
                        const before = await drawingOf(chart);
                        expect(await selectable(chart)).toEqual({ first: three, last });

                        await choose('5 years');
                        expect(await selectable(chart)).toEqual({ first: five, last });
                        await input.pointAtFirst(page, chart);
                        await expect(placeOf(page)).toHaveText(five);

                        await choose('3 years');
                        expect(await drawingOf(chart)).toBe(before);
                        expect(await selectable(chart)).toEqual({ first: three, last });
                        await input.pointAtFirst(page, chart);
                        await expect(placeOf(page)).toHaveText(three);
                    });
                }
            });
        }

        test('switches with Tab, Shift+Tab, Enter and Space without losing the focus', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('decade-regions');

            await tabTo(page, '5 years');
            await page.keyboard.press('Enter');
            await expectChosen(page, '5 years');
            await expect(periodOf(page, '5 years')).toBeFocused();

            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Space');
            await expectChosen(page, '3 years');
            await expect(periodOf(page, '3 years')).toBeFocused();

            await page.keyboard.press('Tab');
            await page.keyboard.press('Space');
            await expectChosen(page, '5 years');
            await expect(periodOf(page, '5 years')).toBeFocused();
        });

        test('tells assistive technology which period is chosen', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseYears(3);
            await expect(periodsOf(page)).toMatchAriaSnapshot(`
                - group "Time range":
                  - button "All rows"
                  - button "3 years" [pressed]
                  - button "5 years"
            `);
        });

        for (const colorScheme of ['light', 'dark'] as const) {
            test.describe(`on a ${colorScheme} background`, () => {
                test.use({ colorScheme });

                test('underlines only the chosen period', async ({ page }) => {
                    const chart = new ChartPage(page);
                    await chart.open(variant);
                    for (const years of [3, 5] as const) {
                        await chart.chooseYears(years);
                        for (const name of names) {
                            const chosen = name === `${String(years)} years`;
                            await expect(periodOf(page, name)).toHaveCSS('text-decoration-line', chosen ? 'underline' : 'none');
                        }
                    }
                });

                test('shows where the keyboard focus is, on the chosen period and on another one', async ({ page }) => {
                    const chart = new ChartPage(page);
                    await chart.open(variant);
                    await chart.chooseYears(3);
                    await page.mouse.move(0, 0);

                    for (const name of ['3 years', '5 years'] as const) {
                        const button = periodOf(page, name);
                        await page.locator('select[name="labels"]').focus();
                        const box = await button.boundingBox();
                        if (!box) throw new Error('The button is not on the screen.');
                        const around = { x: box.x - 6, y: box.y - 6, width: box.width + 12, height: box.height + 12 };
                        const without = await page.screenshot({ clip: around });

                        await tabTo(page, name);
                        await expect(button).toHaveCSS('outline-style', 'solid');
                        await expect(button).toHaveCSS('outline-width', '3px');
                        expect((await page.screenshot({ clip: around })).equals(without)).toBe(false);
                    }
                });
            });
        }

        // The configuration of the tests asks the browser to reduce motion.
        test('switches without animation when motion is reduced', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('decade-regions');
            expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);

            for (const name of ['3 years', '5 years'] as const) {
                await periodOf(page, name).click();
                const atOnce = await drawingOf(chart);
                expect(
                    await page.evaluate(() => ({
                        running: document.getAnimations().length,
                        timed: [...document.querySelectorAll('#chart, #chart *, .periods, .periods *')].filter((element) => {
                            const style = getComputedStyle(element);
                            return style.transitionDuration !== '0s' || style.animationName !== 'none';
                        }).length,
                    })),
                ).toEqual({ running: 0, timed: 0 });
                await chart.settle();
                expect(await drawingOf(chart)).toBe(atOnce);
            }
        });
    });
}

test('core: keeps naming the drawn period when the chart cannot be drawn again', async ({ page }) => {
    const chart = new ChartPage(page);
    await chart.open(variants[0]);
    await chart.chooseData('decade-regions');
    await chart.chooseYears(3);
    const before = await drawingOf(chart);

    await chart.colorFirst('not a color');
    await chart.chooseYears(5);
    await expect(page.getByRole('alert')).toContainText('could not be drawn');
    await expectChosen(page, '3 years');
    expect(await drawingOf(chart)).toBe(before);

    await chart.colorFirst('');
    await chart.chooseYears(5);
    await expectChosen(page, '5 years');
    expect(await selectable(chart)).toMatchObject({ first: '2021-01' });
});
