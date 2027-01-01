import {
    ChartPage,
    expect,
    test,
    variants,
    type ContainerWidth,
    type DataKey,
    type LabelOrientation,
    type SeriesDataKey,
} from './chart-page.ts';

/** The width of the container, which the page offers, or of the window. */
type Width = { readonly container: ContainerWidth } | { readonly window: number };

interface Scenario {
    /** The name of the image. Both implementations are compared with the same image. */
    readonly image: string;
    readonly data: DataKey | SeriesDataKey;
    readonly width: Width;
    /** Another width to pass through before the target, so that the chart has to follow two changes. */
    readonly via: Width;
    /** Direction of the time labels. Horizontal when omitted. */
    readonly labels?: LabelOrientation;
    /** Draws without color, or on the background of a dark page. */
    readonly look?: 'grayscale' | 'dark';
}

// Each scenario is a case in which a chart is easy to misread. The images are few, so that a person can review them
// when they are updated. The checks of positions and texts are in line-geometry.spec.ts.
const scenarios: readonly Scenario[] = [
    { image: 'revenue-full', data: 'revenue', width: { container: null }, via: { container: 160 } },
    // Negative values below the zero line, and a label for every month.
    { image: 'margin-full', data: 'margin', width: { container: null }, via: { container: 160 } },
    // Missing values, a month without a row and values that stand alone, in a narrow container.
    { image: 'gaps-320', data: 'gaps', width: { container: 320 }, via: { container: 160 } },
    { image: 'gaps-160', data: 'gaps', width: { container: 160 }, via: { container: 480 } },
    // Values of twelve digits on the width of a phone.
    { image: 'large-phone', data: 'large', width: { window: 375 }, via: { window: 500 } },
    { image: 'empty-480', data: 'empty', width: { container: 480 }, via: { container: null } },
    // Slanted labels for every month, and in the narrowest container.
    { image: 'revenue-slanted-full', data: 'revenue', width: { container: null }, via: { container: 320 }, labels: 'slanted' },
    { image: 'gaps-slanted-160', data: 'gaps', width: { container: 160 }, via: { container: 480 }, labels: 'slanted' },
    // Seven series and a value of each that stands alone. Without color, only the dashes and the symbols tell them apart.
    { image: 'regions-gray-full', data: 'regions', width: { container: null }, via: { container: 160 }, look: 'grayscale' },
    { image: 'regions-gray-160', data: 'regions', width: { container: 160 }, via: { container: 480 }, look: 'grayscale' },
    { image: 'regions-dark-480', data: 'regions', width: { container: 480 }, via: { container: 320 }, look: 'dark' },
    // Series observed at different times, one of them without any value and one with a color of its own.
    { image: 'mixed-320', data: 'mixed', width: { container: 320 }, via: { container: null } },
    // Breaks in one of two series, one of which leaves a value alone, in a narrow container.
    { image: 'breaks-320', data: 'breaks', width: { container: 320 }, via: { container: null } },
    // Ten years of months on the width of a phone, where the cuts need a mark to be seen.
    { image: 'decade-320', data: 'decade', width: { container: 320 }, via: { container: null } },
    { image: 'decade-regions-gray-320', data: 'decade-regions', width: { container: 320 }, via: { container: 480 }, look: 'grayscale' },
];

const apply = async (chart: ChartPage, width: Width): Promise<void> => {
    if ('window' in width) await chart.setWindowWidth(width.window);
    else await chart.setContainerWidth(width.container);
};

const applyLook = async (chart: ChartPage, look: Scenario['look']): Promise<void> => {
    if (look === 'grayscale') await chart.setGrayscale();
    if (look === 'dark') await chart.page.emulateMedia({ colorScheme: 'dark' });
};

for (const variant of variants) {
    for (const { image, data, width, via, labels = 'horizontal', look } of scenarios) {
        test.describe(`${variant.name}: ${image}`, () => {
            test('looks the same when the width is set after the chart is drawn', async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await chart.chooseData(data);
                await chart.chooseLabels(labels);
                await apply(chart, width);
                await applyLook(chart, look);
                await chart.isolate();
                await expect(chart.svg).toHaveScreenshot(`${image}.png`);
            });

            test('looks the same after following another width first', async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await apply(chart, via);
                await chart.chooseData(data);
                await chart.chooseLabels(labels);
                await apply(chart, width);
                await applyLook(chart, look);
                await chart.isolate();
                await expect(chart.svg).toHaveScreenshot(`${image}.png`);
            });

            test('looks the same when the chart is removed and shown again', async ({ page }) => {
                const chart = new ChartPage(page);
                await chart.open(variant);
                await apply(chart, width);
                await chart.chooseData(data);
                await chart.chooseLabels(labels);
                await chart.toggle();
                await chart.toggle();
                await applyLook(chart, look);
                await chart.isolate();
                await expect(chart.svg).toHaveScreenshot(`${image}.png`);
            });
        });
    }
}

// The comparison must notice a broken drawing. Each case damages the drawing of an image that the tests above compare.
// `not.toHaveScreenshot` passes only when the screenshot differs from the stored image.
test.describe('image comparison detects a broken drawing', () => {
    const damages: readonly (readonly [string, (svg: SVGSVGElement) => void])[] = [
        ['a value that stands alone is not drawn', (svg) => svg.querySelector('circle')?.remove()],
        [
            'two stretches are joined across a missing value',
            (svg) => {
                const line = svg.querySelector('path');
                const joined = (line?.getAttribute('d') ?? '').replace(/(?<=.)M/g, 'L');
                line?.setAttribute('d', joined);
            },
        ],
        ['the line is one pixel off', (svg) => svg.querySelector('path')?.setAttribute('transform', 'translate(1 0)')],
        [
            'a label is one pixel off',
            (svg) => {
                const label = svg.querySelector('text:last-of-type');
                label?.setAttribute('x', String(Number(label.getAttribute('x')) + 1));
            },
        ],
        [
            'a label reads another month',
            (svg) => {
                const label = [...svg.querySelectorAll('text')].find(({ textContent }) => textContent === '2025-04');
                if (label) label.textContent = '2025-05';
            },
        ],
        ['the line is thinner', (svg) => svg.querySelector('path')?.setAttribute('stroke-width', '1.5')],
        [
            'the points are hidden',
            (svg) => {
                for (const point of svg.querySelectorAll('circle')) point.setAttribute('r', '0');
            },
        ],
    ];

    for (const [description, damage] of damages) {
        test(description, async ({ page }) => {
            const chart = new ChartPage(page);
            await chart.open(variants[0]);
            await chart.chooseData('gaps');
            await chart.setContainerWidth(320);
            await chart.isolate();
            await expect(chart.svg).toHaveScreenshot('gaps-320.png');

            await chart.svg.evaluate(damage);
            await expect(chart.svg).not.toHaveScreenshot('gaps-320.png');
        });
    }
});
