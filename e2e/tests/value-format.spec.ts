import { ChartPage, expect, labelOrientations, test, variants, type Inspection } from './chart-page.ts';
import { expectTextsApart } from './geometry.ts';

const numberOf = (text: string) => Number(text.replace('\u2212', '-').replaceAll(',', ''));
const ticksOf = ({ texts }: Inspection, kind: 'value' | 'right-value') =>
    texts.filter((text) => text.kind === kind).map(({ text, y }) => ({ value: numberOf(text), decimals: text.split('.')[1]?.length ?? 0, y }));

for (const variant of variants) {
    test.describe(`${variant.name}: decimal places`, () => {
        test('are chosen for each axis, and change neither the grid lines nor the bars', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('combo-decimals');
            const drawing = () => chart.svg.evaluate((svg) => svg.innerHTML);
            const bars = () =>
                chart.svg.evaluate((svg) => [...(svg.querySelector('[data-series-id="sales"]')?.getAttribute('d') ?? '').matchAll(/,([-\d.]+)h[\d.]+v([-\d.]+)/g)].map(([, y, height]) => [y, height]));
            const [plain, plainDrawing, plainBars] = [await chart.inspect(), await drawing(), await bars()];
            expect(plainBars).toHaveLength(5);

            await chart.chooseDigits(3, 2);
            const exact = await chart.inspect();
            expect(new Set(ticksOf(exact, 'value').map(({ decimals }) => decimals))).toEqual(new Set([3]));
            expect(new Set(ticksOf(exact, 'right-value').map(({ decimals }) => decimals))).toEqual(new Set([2]));

            // The steps are smaller than one, so whole numbers would repeat a label.
            await chart.chooseDigits(0, 0);
            const coarse = await chart.inspect();
            for (const inspection of [exact, coarse]) {
                for (const kind of ['value', 'right-value'] as const) {
                    const places = (from: Inspection) => ticksOf(from, kind).map(({ value, y }) => ({ value, y }));
                    expect(places(inspection)).toEqual(places(plain));
                    expect(new Set(places(inspection).map(({ value }) => value)).size).toBe(places(plain).length);
                }
            }
            expect(await bars()).toEqual(plainBars);

            await chart.chooseDigits(null);
            expect(await drawing()).toBe(plainDrawing);
        });

        test('round the data in the tooltip, beside smaller units', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.chooseData('combo-decimals');
            const value = (id: string) => page.locator(`[data-kurabe-tooltip] [data-value-of="${id}"]`);
            /** The values of every month, from the first. */
            const readAll = async () => {
                await page.locator('#toggle').focus();
                await page.keyboard.press('Tab');
                await page.keyboard.press('Home');
                const read: (string | null)[][] = [];
                for (let month = 0; month < 6; month += 1) {
                    read.push([await value('sales').textContent(), await value('margin').textContent()]);
                    await page.keyboard.press('ArrowRight');
                }
                return read;
            };

            expect((await readAll()).slice(0, 2)).toEqual([['1.005 億円', '1.125 %'], ['1.28 億円', '0.75 %']]);
            await chart.chooseDigits(2, 1);
            expect(await readAll()).toEqual([
                ['1.01 億円', '1.1 %'],
                ['1.28 億円', '0.8 %'],
                ['missing', '0.5 %'],
                ['0.00 億円', 'missing'],
                ['−0.35 億円', '−0.3 %'],
                ['1.94 億円', '2.3 %'],
            ]);

            const sizes = await value('sales').evaluate((cell) => [...cell.children].map((part) => parseFloat(getComputedStyle(part).fontSize)));
            expect(sizes).toHaveLength(2);
            expect(sizes[1]).toBeLessThan(sizes[0] ?? 0);
            const [unit, tick] = await chart.svg.evaluate((svg) =>
                [...svg.querySelectorAll('text')]
                    .filter((text) => text.textContent === '(億円)' || text.textContent === '0.00')
                    .map((text) => parseFloat(getComputedStyle(text).fontSize)),
            );
            expect(unit).toBeLessThan(tick ?? 0);
        });

        for (const width of [160, 320, 480] as const) {
            for (const orientation of labelOrientations) {
                test(`leave room on both sides at ${String(width)} px with ${orientation} time labels`, async ({ page }) => {
                    const chart = new ChartPage(page);
                    await chart.open(variant);
                    await chart.setContainerWidth(width);
                    await chart.chooseLabels(orientation);
                    for (const data of ['combo-decimals', 'combo-profit'] as const) {
                        await chart.chooseData(data);
                        await chart.chooseDigits(3, 2);
                        const inspection = await chart.inspect();
                        expectTextsApart(inspection, { allowShortened: true });
                        const { plot, texts } = inspection;
                        for (const { kind, left, right } of texts) {
                            if (kind === 'value') expect(right).toBeLessThanOrEqual(plot?.left ?? NaN);
                            if (kind === 'right-value') expect(left).toBeGreaterThanOrEqual(plot?.right ?? NaN);
                        }
                    }
                });
            }
        }
    });
}
