import { ChartPage, expect, test, variants } from './chart-page.ts';

// The two variants draw the same, so the images are taken of one of them.
const [core] = variants;

const cases = [
    { name: 'tooltip-combo-480', data: 'combo-margin', width: 480, scheme: 'light', grayscale: false, key: 'Home' },
    // June has no ratio, and the names and the symbols have to be told apart without colors.
    { name: 'tooltip-mixed-gray-320', data: 'mixed', width: 320, scheme: 'light', grayscale: true, key: 'End' },
    { name: 'tooltip-segments-dark-320', data: 'bar-segments', width: 320, scheme: 'dark', grayscale: false, key: 'End' },
    // Each axis has its own unit and decimal places, and the units are smaller than the values.
    { name: 'tooltip-decimals-320', data: 'combo-decimals', width: 320, scheme: 'light', grayscale: false, key: 'Home', digits: [2, 1] },
] as const;

for (const { name, data, width, scheme, grayscale, key, ...rest } of cases) {
    test(name, async ({ page }) => {
        const chart = new ChartPage(page);
        await page.emulateMedia({ colorScheme: scheme });
        // A narrow window, as on a phone, where the tooltip has to stay inside.
        await page.setViewportSize({ width: width + 16, height: 640 });
        await chart.open(core);
        await chart.chooseData(data);
        if ('digits' in rest) await chart.chooseDigits(...rest.digits);
        await chart.setContainerWidth(width);
        if (grayscale) await chart.setGrayscale();
        await chart.isolate();
        await chart.svg.focus();
        // After a click elsewhere, the focus alone does not open the tooltip, but an arrow does, at the same place.
        // Moving an open one would leave the traces of another selection in the image.
        if ((await page.locator('[data-kurabe-tooltip]').count()) === 0) await page.keyboard.press('ArrowLeft');
        await page.keyboard.press(key);
        await chart.settle();

        // The tooltip can reach out of the drawing, so the window is taken.
        await expect(page).toHaveScreenshot(`${name}.png`, { clip: { x: 0, y: 0, width: width + 16, height: 420 } });
    });
}
