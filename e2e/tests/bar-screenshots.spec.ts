import { ChartPage, expect, test, variants, type BarDataKey, type ContainerWidth, type LabelOrientation } from './chart-page.ts';

interface Scenario {
    /** The name of the image. Both implementations are compared with the same image. */
    readonly image: string;
    readonly data: BarDataKey;
    readonly width: ContainerWidth;
    /** Another width to pass through before the target, so that the chart has to follow two changes. */
    readonly via: ContainerWidth;
    readonly labels?: LabelOrientation;
    readonly look?: 'grayscale' | 'dark';
}

// Each scenario is a case in which bars are easy to misread. The checks of positions and lengths are in bar-geometry.spec.ts.
const scenarios: readonly Scenario[] = [
    // A missing value, a month without a row, zero, a value too small for the scale, and negative values.
    { image: 'bar-profit-480', data: 'bar-profit', width: 480, via: 160 },
    { image: 'bar-profit-160', data: 'bar-profit', width: 160, via: null },
    // Ten periods of seven series, without color, in color, and on the width of a phone.
    { image: 'bar-segments-gray-full', data: 'bar-segments', width: null, via: 320, look: 'grayscale' },
    { image: 'bar-segments-dark-full', data: 'bar-segments', width: null, via: 480, look: 'dark' },
    { image: 'bar-segments-320', data: 'bar-segments', width: 320, via: null },
    { image: 'bar-plan-gray-320', data: 'bar-plan', width: 320, via: 480, look: 'grayscale' },
    // Uneven periods keep a label for every bar.
    { image: 'bar-changed-slanted-320', data: 'bar-changed', width: 320, via: 480, labels: 'slanted' },
];

for (const variant of variants) {
    for (const { image, data, width, via, labels = 'horizontal', look } of scenarios) {
        test(`${variant.name}: ${image} looks the same after a change of width, and when it is removed and shown again`, async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.setContainerWidth(via);
            await chart.chooseData(data);
            await chart.chooseLabels(labels);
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
