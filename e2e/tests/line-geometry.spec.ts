import {
    ChartPage,
    expect,
    labelOrientations,
    test,
    variants,
    type ContainerWidth,
    type DataKey,
    type Inspection,
    type LabelOrientation,
} from './chart-page.ts';
import { expectations, readScales, stretchesOf } from './expected.ts';

// Firefox rounds the horizontal extent of a text outwards to whole pixels, and its text measure differs by a pixel.
const EDGE_ROUNDING = 2;

const keys: readonly DataKey[] = ['revenue', 'margin', 'gaps', 'irregular', 'large', 'empty'];
const widths: readonly ContainerWidth[] = [null, 480, 320, 160];

/** Ends that the time axis must label when its labels are horizontal, as the labels of the first and the last tick. */
const labelledEnds: readonly (readonly [DataKey, ContainerWidth, readonly [string, string]])[] = [
    ['margin', null, ['2025-01', '2025-12']],
    ['gaps', null, ['2025-01', '2025-12']],
    ['margin', 160, ['2025-01', '2025-12']],
    ['gaps', 160, ['2025-01', '2025-12']],
    ['irregular', 160, ['2025-01', '2025-12']],
    ['large', 320, ['2025-01', '2025-12']],
    ['large', 160, ['2025-01', '2025-12']],
];

type Box = Inspection['texts'][number];

/** How far two texts reach into each other. Texts that do not overlap can be separated along an edge of one of them. */
const overlapDepth = (first: Box, second: Box): number => {
    let depth = Infinity;
    for (const { corners } of [first, second]) {
        const [a, b, c] = corners;
        if (!a || !b || !c) throw new Error('A text box needs four corners.');
        for (const [from, to] of [[a, b], [b, c]] as const) {
            const length = Math.hypot(to.x - from.x, to.y - from.y);
            if (length === 0) continue;
            const along = (box: Box) => box.corners.map(({ x, y }) => (x * (to.x - from.x) + y * (to.y - from.y)) / length);
            const [one, other] = [along(first), along(second)];
            depth = Math.min(depth, Math.min(Math.max(...one), Math.max(...other)) - Math.max(Math.min(...one), Math.min(...other)));
        }
    }
    return depth;
};

const isUpright = ({ corners: [a, b] }: Box): boolean => a?.y === b?.y;

const expectReadable = (inspection: Inspection, key: DataKey, width: ContainerWidth, orientation: LabelOrientation): void => {
    const { name, unit } = expectations[key];
    const { drawing, available, texts, plot, stretches, isolated } = inspection;
    const drawn = stretches.flat();

    expect(drawing.role).toBe('img');
    expect(drawing.label).toBe(`${name} (${unit})${key === 'empty' ? ': no data' : ''}`);
    // The labels of large values need more room than 160 px, and the chart then becomes wider than its container.
    if (key === 'large' && width === 160) expect(drawing.width).toBeGreaterThan(available);
    else expect(drawing.width).toBe(available);

    // Nothing is cut off at an edge, and no two texts overlap.
    for (const text of texts) {
        expect(text.left, `left edge of "${text.text}"`).toBeGreaterThanOrEqual(-EDGE_ROUNDING);
        expect(text.right, `right edge of "${text.text}"`).toBeLessThanOrEqual(drawing.width + EDGE_ROUNDING);
        expect(text.top, `top edge of "${text.text}"`).toBeGreaterThanOrEqual(-EDGE_ROUNDING);
        expect(text.bottom, `bottom edge of "${text.text}"`).toBeLessThanOrEqual(drawing.height + EDGE_ROUNDING);
        expect(text.text, 'a text must not be shortened').not.toContain('…');
    }
    texts.forEach((first, index) => {
        for (const second of texts.slice(index + 1)) {
            const overlapX = Math.min(first.right, second.right) - Math.max(first.left, second.left);
            const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
            const overlaps =
                isUpright(first) && isUpright(second)
                    ? overlapX > EDGE_ROUNDING && overlapY > 0.5
                    : overlapDepth(first, second) > 0.5;
            expect(overlaps, `"${first.text}" overlaps "${second.text}"`).toBe(false);
        }
    });

    if (key === 'empty') {
        expect(texts.map(({ text }) => text)).toEqual([name, `(${unit})`, 'No data to show']);
        expect(drawn).toEqual([]);
        expect(isolated).toEqual([]);
        return;
    }
    if (!plot) throw new Error('The plot has no grid.');

    // The line is where the labels say it is. Positions are read back from the labels, not from the chart's own numbers.
    const { x, y, times, timeOf } = readScales(inspection);
    const stretchesExpected = stretchesOf(expectations[key]);
    const lines = stretchesExpected.filter((stretch) => stretch.length > 1);
    expect(stretches.length, 'stretches of the line').toBe(lines.length);
    lines.forEach((stretch, index) => {
        expect(stretches[index]).toHaveLength(stretch.length);
        stretch.forEach(({ time, value }, point) => {
            expect(stretches[index]?.[point]?.x, `x of ${new Date(time).toISOString()}`).toBeCloseTo(x(time), 1);
            expect(stretches[index]?.[point]?.y, `y of ${String(value)}`).toBeCloseTo(y(value ?? NaN), 1);
        });
    });
    const alone = stretchesExpected.filter((stretch) => stretch.length === 1).flat();
    expect(isolated, 'isolated values').toHaveLength(alone.length);
    alone.forEach(({ time, value }, index) => {
        expect(isolated[index]?.x).toBeCloseTo(x(time), 1);
        expect(isolated[index]?.y).toBeCloseTo(y(value ?? NaN), 1);
    });
    for (const point of [...drawn, ...isolated]) {
        expect(point.x).toBeGreaterThanOrEqual(plot.left - 0.01);
        expect(point.x).toBeLessThanOrEqual(plot.right + 0.01);
        expect(point.y).toBeGreaterThanOrEqual(plot.top - 0.01);
        expect(point.y).toBeLessThanOrEqual(plot.bottom + 0.01);
    }

    // The time axis starts where the period starts and ends where it ends.
    const { observations } = expectations[key];
    const [start, end] = [observations[0]?.time ?? NaN, observations.at(-1)?.time ?? NaN];
    expect(x(start)).toBeCloseTo(plot.left, 1);
    expect(x(end)).toBeCloseTo(plot.right, 1);
    expect(timeOf(times[0]?.text ?? '')).toBe(start);
    expect(timeOf(times.at(-1)?.text ?? '')).toBeLessThanOrEqual(end);
    // Slanted labels leave room for round dates where horizontal ones can only label the two ends.
    const ends = labelledEnds.find(
        ([dataKey, containerWidth]) => orientation === 'horizontal' && dataKey === key && containerWidth === width,
    )?.[2];
    if (ends) {
        expect(times.map(({ text }) => text).filter((_, index) => index === 0 || index === times.length - 1)).toEqual(ends);
    }
};

for (const variant of variants) {
    for (const orientation of labelOrientations) {
        for (const key of keys) {
            for (const width of widths) {
                const scene = `${variant.name}: ${key} with ${orientation} labels at ${String(width ?? 'full')} px`;
                test(`${scene} is readable and drawn where the labels say`, async ({ page }) => {
                    const chart = new ChartPage(page);
                    await chart.open(variant);
                    await chart.chooseData(key);
                    await chart.chooseLabels(orientation);
                    await chart.setContainerWidth(width);
                    const afterResize = await chart.inspect();
                    expectReadable(afterResize, key, width, orientation);

                    // A chart drawn from scratch at this width looks the same as the one that followed the resize.
                    await chart.toggle();
                    await expect(chart.svg).toHaveCount(0);
                    await chart.toggle();
                    expect(await chart.inspect()).toEqual(afterResize);
                });
            }
        }
    }

    test.describe(`${variant.name}: 24 months of monthly values`, () => {
        const timeLabels = async (chart: ChartPage) => (await chart.inspect()).texts.filter(({ kind }) => kind === 'time');

        test('shows the time labels horizontally unless told otherwise', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);

            await expect(chart.svg.locator('text[transform]')).toHaveCount(0);
        });

        for (const width of [null, 480, 320] as const) {
            test(`shows more slanted labels than horizontal ones at ${String(width ?? 'full')} px`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.setContainerWidth(width);
                const horizontal = await timeLabels(chart);

                await chart.chooseLabels('slanted');

                expect((await timeLabels(chart)).length).toBeGreaterThan(horizontal.length);
            });
        }

        for (const orientation of labelOrientations) {
            test(`labels every month with ${orientation} labels in a wide window`, async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await page.addStyleTag({ content: 'main { max-width: none !important; }' });
                await chart.chooseLabels(orientation);
                await chart.setWindowWidth(1600);

                expect(await timeLabels(chart)).toHaveLength(24);
                expectReadable(await chart.inspect(), 'revenue', null, orientation);
            });
        }

        test('draws the unit smaller than the numbers, also at 160 px', async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variant);
            await chart.setContainerWidth(160);
            const sizeOf = (content: string) =>
                chart.svg
                    .locator('text', { hasText: content })
                    .first()
                    .evaluate((text) => parseFloat(getComputedStyle(text).fontSize));

            await expect(chart.svg.locator('text', { hasText: '(million yen)' })).toHaveText('(million yen)');
            expect(await sizeOf('(million yen)')).toBeLessThan(await sizeOf('1,200'));
        });
    });
}
