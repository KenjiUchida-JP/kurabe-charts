import type { Page } from '@playwright/test';
import { ChartPage, expect, periodOf, test, variants, type BarDataKey, type ComboDataKey, type SeriesDataKey } from './chart-page.ts';

const datasets: readonly { readonly key: SeriesDataKey | BarDataKey | ComboDataKey; readonly series: string; readonly all: string; readonly three: string }[] = [
    { key: 'decade-regions', series: 'Line chart of North, South, East (', all: '2016-01 to 2025-12', three: '2023-01 to 2025-12' },
    { key: 'bar-segments', series: 'Bar chart of ', all: '2016 to 2025', three: '2023 to 2025' },
    { key: 'combo-dense', series: 'Combined chart of Sales (left axis, ', all: '2016-01 to 2025-12', three: '2023-01 to 2025-12' },
];

/** Moves the focus to the chart as a keyboard user does. */
const tabToChart = async (page: Page) => {
    await page.locator('#toggle').focus();
    await page.keyboard.press('Tab');
};

/** What the open tooltip shows, written as one text. */
const shownIn = (page: Page) =>
    page.locator('[data-kurabe-tooltip]').evaluate((box) =>
        [
            box.querySelector('[data-place]')?.textContent,
            ...[...box.querySelectorAll('[data-name-of]')].map((name) => `${name.textContent}: ${name.nextElementSibling?.textContent ?? ''}`),
        ].join('; '),
    );

for (const variant of variants) {
    test.describe(`${variant.name}: assistive technology`, () => {
        for (const { key, series, all, three } of datasets) {
            test(`reads the series and the period of ${key}, and the values that the tooltip shows`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(key);
                const slider = page.getByRole('slider', { name: series });
                await expect(slider).toHaveAccessibleName(new RegExp(`, ${all}$`));
                await expect(slider).toHaveAttribute('aria-valuetext', 'No time selected');

                await tabToChart(page);
                await expect(slider).toBeFocused();
                for (const press of ['Home', 'ArrowRight', 'PageDown', 'End', 'ArrowLeft']) {
                    await page.keyboard.press(press);
                    await expect(slider).toHaveAttribute('aria-valuetext', await shownIn(page));
                }

                // The focus stays in the chart while the app changes the period, and the first time is not in the new one.
                await page.keyboard.press('Home');
                await expect(slider).toHaveAttribute('aria-valuetext', /^2016/);
                await periodOf(page, '3 years').evaluate((button: HTMLButtonElement) => {
                    button.click();
                });
                await chart.settle();
                await expect(slider).toBeFocused();
                await expect(slider).toHaveAccessibleName(new RegExp(`, ${three}$`));
                await expect(slider).toHaveAttribute('aria-valuetext', 'No time selected');
                await page.keyboard.press('ArrowLeft');
                await expect(slider).toHaveAttribute('aria-valuetext', /^2025/);
            });
        }

        test('reads rounded values, zero and missing values of both axes', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('combo-decimals');
            await chart.chooseDigits(2, 1);
            await expect(chart.svg).toHaveAccessibleName('Combined chart of Sales (left axis, 億円), Margin (right axis, %), 2025-01 to 2025-06');

            await tabToChart(page);
            await page.keyboard.press('Home');
            const read: (string | null)[] = [];
            for (let month = 0; month < 5; month += 1) {
                read.push(await chart.svg.getAttribute('aria-valuetext'));
                await page.keyboard.press('ArrowRight');
            }
            expect(read).toEqual([
                '2025-01; Sales: 1.01 億円; Margin: 1.1 %',
                '2025-02; Sales: 1.28 億円; Margin: 0.8 %',
                '2025-03; Sales: missing; Margin: 0.5 %',
                '2025-04; Sales: 0.00 億円; Margin: missing',
                '2025-05; Sales: −0.35 億円; Margin: −0.3 %',
            ]);
        });

        test('keeps the values of the time that the keyboard selected when scrolling takes the chart away from the mouse', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('combo-decimals');
            await chart.chooseDigits(2, 1);
            await page.addStyleTag({ content: 'body { padding-bottom: 3000px; }' });
            const tooltip = page.locator('[data-kurabe-tooltip]');
            const scrollTo = async (top: number) => {
                await page.evaluate((value) => {
                    window.scrollTo({ top: value, behavior: 'instant' });
                }, top);
                await chart.settle();
            };

            await tabToChart(page);
            const before = await page.evaluate(() => window.scrollY);
            const box = await chart.svg.boundingBox();
            if (!box) throw new Error('The chart is not on the screen.');
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.keyboard.press('Home');
            await page.keyboard.press('ArrowRight');
            await expect(tooltip).toHaveCount(1);
            const text = '2025-02; Sales: 1.28 億円; Margin: 0.8 %';
            await expect(chart.svg).toHaveAttribute('aria-valuetext', text);

            await scrollTo(before + 2000);
            await expect(tooltip).toHaveCount(0);
            await expect(chart.svg).toHaveAttribute('aria-valuetext', text);

            await scrollTo(before);
            await expect(chart.svg).toHaveAttribute('aria-valuetext', text);
            // The app draws the chart again while the focus stays in it.
            await page.locator('select[name="digits"]').evaluate((select: HTMLSelectElement) => {
                select.value = '1';
                for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
            });
            await chart.settle();
            await expect(chart.svg).toBeFocused();
            await expect(chart.svg).toHaveAttribute('aria-valuetext', '2025-02; Sales: 1.3 億円; Margin: 0.8 %');
            await expect(tooltip).toHaveCount(0);

            await page.keyboard.press('ArrowLeft');
            await expect(chart.svg).toHaveAttribute('aria-valuetext', '2025-01; Sales: 1.0 億円; Margin: 1.1 %');
            await expect(tooltip).toHaveCount(1);
        });

        test('reads that a chart has no data, which cannot be focused', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('bar-empty');
            await expect(page.getByRole('img', { name: 'Bar chart of Nothing observed (%), no data' })).toHaveCount(1);
            await tabToChart(page);
            await expect(chart.svg).not.toBeFocused();
        });
    });
}

test('the browser passes the name, the value and the focus on to assistive technology', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test read its accessibility tree.');
    const chart = new ChartPage(page);
    await chart.open(variants[0]);
    await chart.chooseData('combo-decimals');
    await tabToChart(page);
    const client = await page.context().newCDPSession(page);
    const { nodes } = await client.send('Accessibility.getFullAXTree');
    const sliders = nodes.filter(({ role }) => role?.value === 'slider');
    expect(sliders).toHaveLength(1);
    expect(sliders[0]?.name?.value).toBe('Combined chart of Sales (left axis, 億円), Margin (right axis, %), 2025-01 to 2025-06');
    // The protocol leaves the text of a value empty, for every slider, so only its number is checked.
    expect(sliders[0]?.value?.value).toBe(100);
    expect(sliders[0]?.properties?.find(({ name }) => name === 'focused')?.value.value).toBe(true);
});
