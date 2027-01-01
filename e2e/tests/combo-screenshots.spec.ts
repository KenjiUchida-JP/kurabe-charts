import { ChartPage, expect, test, variants, type ComboDataKey, type ContainerWidth } from './chart-page.ts';

interface Scenario {
    /** The name of the image. Both implementations are compared with the same image. */
    readonly image: string;
    readonly data: ComboDataKey;
    readonly width: ContainerWidth;
    /** Another width to pass through before the target, so that the chart has to follow two changes. */
    readonly via: ContainerWidth;
    readonly points?: boolean;
    readonly look?: 'grayscale' | 'dark';
}

// Each scenario is a case in which a chart with two axes is easy to misread. The checks of positions are in combo-geometry.spec.ts.
const scenarios: readonly Scenario[] = [
    // A negative ratio below the shared zero, a missing ratio, and rows dated on different days of the months.
    { image: 'combo-margin-480', data: 'combo-margin', width: 480, via: 160 },
    // Negative, zero and missing amounts under a line of values far from zero, on a phone and narrower.
    { image: 'combo-profit-points-gray-320', data: 'combo-profit', width: 320, via: 480, points: true, look: 'grayscale' },
    { image: 'combo-profit-160', data: 'combo-profit', width: 160, via: null },
    // Two series of textured bars behind two lines, without color and on a dark background.
    { image: 'combo-segments-gray-full', data: 'combo-segments', width: null, via: 320, look: 'grayscale' },
    { image: 'combo-segments-dark-480', data: 'combo-segments', width: 480, via: 320, look: 'dark' },
    // Cuts that are too narrow to see, over bars a few pixels wide.
    { image: 'combo-dense-320', data: 'combo-dense', width: 320, via: 480 },
    { image: 'combo-units-480', data: 'combo-units', width: 480, via: 320 },
];

for (const variant of variants) {
    for (const { image, data, width, via, points = false, look } of scenarios) {
        test(`${variant.name}: ${image} looks the same after a change of width, and when it is removed and shown again`, async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.setContainerWidth(via);
            await chart.chooseData(data);
            await chart.setShowPoints(points);
            await chart.setContainerWidth(width);
            if (look === 'grayscale') await chart.setGrayscale();
            if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
            await chart.isolate();
            await expect(chart.svg).toHaveScreenshot(`${image}.png`);

            await chart.page.locator('#toggle').dispatchEvent('click');
            await expect(chart.svg).toHaveCount(0);
            await chart.page.locator('#toggle').dispatchEvent('click');
            await chart.settle();
            await expect(chart.svg).toHaveScreenshot(`${image}.png`);
        });
    }
}
