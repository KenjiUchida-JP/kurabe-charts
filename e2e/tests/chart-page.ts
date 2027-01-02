import { expect, test as base, type Locator, type Page } from '@playwright/test';

export const variants = [
    { name: 'core', path: '/' },
    { name: 'react', path: '/react.html' },
] as const;
export type Variant = (typeof variants)[number];

/** A page that fails the test when the console reports an error or a warning. */
export const test = base.extend({
    page: async ({ page }, use) => {
        const problems: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`);
        });
        page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
        await use(page);
        expect(problems, 'the console must stay clean').toEqual([]);
    },
});
export { expect };

export type DataKey = 'revenue' | 'margin' | 'gaps' | 'irregular' | 'large' | 'empty';
/** Datasets with several series. */
export type SeriesDataKey = 'regions' | 'mixed' | 'breaks' | 'decade' | 'decade-regions';
/** Datasets drawn as bars and lines with two value axes. */
export type ComboDataKey = 'combo-margin' | 'combo-profit' | 'combo-segments' | 'combo-dense' | 'combo-units' | 'combo-planned' | 'combo-decimals';
/** Datasets drawn as bars. */
export type BarDataKey = 'bar-profit' | 'bar-orders' | 'bar-plan' | 'bar-segments' | 'bar-changed' | 'bar-empty';
export type Arrangement = 'all' | 'reversed' | 'without-first';
/** The widths offered by the playground. `null` fills the page. */
export type ContainerWidth = 480 | 320 | 160 | null;
export const labelOrientations = ['horizontal', 'slanted'] as const;
export type LabelOrientation = (typeof labelOrientations)[number];

export const periodsOf = (page: Page): Locator => page.getByRole('group', { name: 'Time range' });
export const periodOf = (page: Page, name: string): Locator => periodsOf(page).getByRole('button', { name });

/** The first and the last time that the keyboard can select. */
export const selectable = async (chart: ChartPage) => {
    const { page } = chart;
    const place = page.locator('[data-kurabe-tooltip] [data-place]');
    await page.locator('#toggle').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Home');
    const first = await place.textContent();
    await page.keyboard.press('End');
    const last = await place.textContent();
    await page.keyboard.press('Escape');
    await chart.settle();
    return { first, last };
};

interface TextBox {
    readonly text: string;
    /**
     * `heading` is the name of a series and a unit, `value` and `time` are tick labels, and `message` is the empty state.
     * `right-value` is a label of the value axis on the right.
     */
    readonly kind: 'heading' | 'value' | 'right-value' | 'time' | 'message';
    /** Position of the text in the coordinates of the drawing. */
    readonly x: number;
    readonly y: number;
    /**
     * Horizontal extent on the screen, relative to the drawing, as the browser reports it.
     * The vertical extent is estimated from the size of the font and the baseline, because browsers report the
     * height of the line, which differs between them and is taller than the glyphs.
     */
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    /** Corners of the text, clockwise. They are not parallel to the edges of the drawing when the text is turned. */
    readonly corners: readonly Point[];
}

interface Point {
    readonly x: number;
    readonly y: number;
}

interface Extent {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

/** What is drawn for one series. */
export interface DrawnSeries {
    readonly id: string;
    /** The color that the browser uses, and the dash pattern. */
    readonly color: string;
    readonly dashes: string;
    readonly stretches: readonly (readonly Point[])[];
    readonly isolated: readonly Point[];
    /** Shapes of the values that stand alone, without their positions. */
    readonly isolatedShapes: readonly string[];
    /** Marks on the values of the stretches, and their shapes. */
    readonly points: readonly Point[];
    readonly pointShapes: readonly string[];
    /** The entry of the series in the legend, or `null` when there is no legend. */
    readonly legend: {
        readonly text: string;
        readonly color: string;
        readonly dashes: string;
        readonly shape: string;
        /** Extent of the piece of line and the symbol. */
        readonly sample: Extent;
    } | null;
}

export interface Inspection {
    readonly drawing: { readonly width: number; readonly height: number; readonly label: string | null; readonly role: string | null };
    /** Width available to the drawing in its container. */
    readonly available: number;
    readonly texts: readonly TextBox[];
    /** Horizontal extent of the plot, taken from the grid lines. */
    readonly plot: Extent | null;
    readonly series: readonly DrawnSeries[];
    /** The vertices of each stretch of the line. */
    readonly stretches: readonly (readonly Point[])[];
    readonly isolated: readonly Point[];
}

export class ChartPage {
    readonly svg: Locator;

    constructor(readonly page: Page) {
        // The tooltip has small drawings of its own.
        this.svg = page.locator('#chart svg[aria-label]');
    }

    async open(variant: { readonly path: string }): Promise<void> {
        await this.page.goto(variant.path);
        await this.svg.waitFor();
        await this.settle();
    }

    async chooseData(key: DataKey | SeriesDataKey | BarDataKey | ComboDataKey): Promise<void> {
        await this.page.locator('select[name="data"]').selectOption(key);
        await this.settle();
    }

    async chooseLabels(orientation: LabelOrientation): Promise<void> {
        await this.page.locator('select[name="labels"]').selectOption(orientation);
        await this.settle();
    }

    async arrange(arrangement: Arrangement): Promise<void> {
        await this.page.locator('select[name="arrangement"]').selectOption(arrangement);
        await this.settle();
    }

    async renameFirst(name: string): Promise<void> {
        await this.page.locator('input[name="name"]').fill(name);
        await this.settle();
    }

    async colorFirst(color: string): Promise<void> {
        await this.page.locator('input[name="color"]').fill(color);
        await this.settle();
    }

    async setShowPoints(show: boolean): Promise<void> {
        await this.page.locator('input[name="points"]').setChecked(show);
        await this.settle();
    }

    async setGrayscale(): Promise<void> {
        await this.page.locator('input[name="grayscale"]').check();
        await this.settle();
    }

    /** Shows this many calendar years up to the latest row, or all rows. */
    async chooseYears(years: 3 | 5 | null): Promise<void> {
        await periodOf(this.page, years === null ? 'All rows' : `${String(years)} years`).click();
        await this.settle();
    }

    /** Chooses the decimal places of the only or the left axis, and of the right one. `null` leaves them to the chart. */
    async chooseDigits(left: 0 | 1 | 2 | 3 | null, right: 0 | 1 | 2 | 3 | null = null): Promise<void> {
        await this.page.locator('select[name="digits"]').selectOption(String(left ?? ''));
        await this.page.locator('select[name="right-digits"]').selectOption(String(right ?? ''));
        await this.settle();
    }

    async setContainerWidth(width: ContainerWidth): Promise<void> {
        await this.page.locator('select[name="width"]').selectOption(width === null ? '' : String(width));
        await this.settle();
    }

    async setWindowWidth(width: number): Promise<void> {
        await this.page.setViewportSize({ width, height: 700 });
        await this.settle();
    }

    /**
     * Hides everything above the chart. Browsers draw the same chart a little differently at different positions
     * on the page, so an image is taken where the chart is at the same place whatever the page has above it.
     */
    async isolate(): Promise<void> {
        // The chart moves up, and would open its tooltip under a pointer that stayed on a control.
        await this.page.mouse.move(0, 0);
        await this.page.addStyleTag({ content: 'h1, p, form { display: none !important; }' });
        await this.settle();
    }

    async toggle(): Promise<void> {
        await this.page.locator('#toggle').click();
        await this.settle();
    }

    /**
     * Waits until the chart has followed a change of width. The size observer reports in the frame after the change,
     * and the chart draws in the frame after that.
     */
    async settle(): Promise<void> {
        await this.page.evaluate(
            () =>
                new Promise<void>((resolve) => {
                    let frames = 4;
                    const next = () => {
                        frames -= 1;
                        if (frames === 0) resolve();
                        else requestAnimationFrame(next);
                    };
                    requestAnimationFrame(next);
                }),
        );
    }

    async inspect(): Promise<Inspection> {
        return this.svg.evaluate((svg): Inspection => {
            const origin = svg.getBoundingClientRect();
            const number = (element: Element, name: string) => Number(element.getAttribute(name));
            const kindOf = (text: Element): TextBox['kind'] => {
                if (text.hasAttribute('transform')) return 'time';
                if (text.getAttribute('data-unit') === 'right') return 'heading';
                if (text.getAttribute('data-axis') === 'right') return 'right-value';
                const anchor = text.getAttribute('text-anchor');
                if (anchor === 'end') return 'value';
                if (anchor === 'middle') return text.hasAttribute('dominant-baseline') ? 'message' : 'time';
                return 'heading';
            };
            const texts = [...svg.querySelectorAll<SVGTextElement>('text')].map((text): TextBox => {
                const box = text.getBoundingClientRect();
                const fontSize = Number(text.getAttribute('font-size') ?? svg.getAttribute('font-size'));
                const y = number(text, 'y');
                // Digits and capitals are about 0.72 of the font size above the baseline, and descenders about 0.2 below it.
                const [above, below] = text.hasAttribute('dominant-baseline') ? [0.36, 0.36] : [0.72, 0.2];
                const x = number(text, 'x');
                const turn = /^rotate\((-?[\d.]+) /.exec(text.getAttribute('transform') ?? '');
                // The box of a turned text on the screen includes empty space, so its own box is turned instead.
                const flat = turn
                    ? { left: text.getBBox().x, right: text.getBBox().x + text.getBBox().width }
                    : { left: box.left - origin.left, right: box.right - origin.left };
                const angle = (Number(turn?.[1] ?? 0) * Math.PI) / 180;
                const corners = (
                    [
                        [flat.left, y - above * fontSize],
                        [flat.right, y - above * fontSize],
                        [flat.right, y + below * fontSize],
                        [flat.left, y + below * fontSize],
                    ] as const
                ).map(([cornerX, cornerY]) => ({
                    x: x + (cornerX - x) * Math.cos(angle) - (cornerY - y) * Math.sin(angle),
                    y: y + (cornerX - x) * Math.sin(angle) + (cornerY - y) * Math.cos(angle),
                }));
                return {
                    // The shortened form of a text keeps the full text in a title, which is not on the screen.
                    text: [...text.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(''),
                    kind: kindOf(text),
                    x,
                    y,
                    left: Math.min(...corners.map((corner) => corner.x)),
                    right: Math.max(...corners.map((corner) => corner.x)),
                    top: Math.min(...corners.map((corner) => corner.y)),
                    bottom: Math.max(...corners.map((corner) => corner.y)),
                    corners,
                };
            });

            const rules = [...svg.querySelectorAll('line')].map((line) => ({
                x1: number(line, 'x1'),
                x2: number(line, 'x2'),
                y1: number(line, 'y1'),
                opacity: number(line, 'stroke-opacity'),
            }));
            const grid = rules.filter(({ opacity }) => opacity < 0.5);
            const axis = rules.find(({ opacity }) => opacity >= 0.5);
            const plot =
                grid.length > 0 && axis
                    ? {
                          left: Math.min(...grid.map(({ x1 }) => x1)),
                          right: Math.max(...grid.map(({ x2 }) => x2)),
                          top: Math.min(...grid.map(({ y1 }) => y1)),
                          bottom: axis.y1,
                      }
                    : null;

            const stretchesOf = (path: Element | null): Point[][] => {
                const stretches: Point[][] = [];
                for (const [, command, x, y] of (path?.getAttribute('d') ?? '').matchAll(/([ML])(-?[\d.e+-]+),(-?[\d.e+-]+)/g)) {
                    if (command === 'M') stretches.push([]);
                    stretches.at(-1)?.push({ x: Number(x), y: Number(y) });
                }
                return stretches;
            };
            // A circle has its center in attributes, and every other symbol is a path that starts by moving to its center.
            const centerOf = (symbol: Element): Point => {
                if (symbol.tagName === 'circle') return { x: number(symbol, 'cx'), y: number(symbol, 'cy') };
                const [, x, y] = /^M([\d.]+),([\d.]+)/.exec(symbol.getAttribute('d') ?? '') ?? [];
                return { x: Number(x), y: Number(y) };
            };
            const shapeOf = (symbol: Element): string =>
                symbol.tagName === 'circle' ? 'circle' : (symbol.getAttribute('d') ?? '').replace(/^M[\d.,]+/, '');
            const extentOf = (elements: readonly Element[]): Extent => {
                const boxes = elements.map((element) => element.getBoundingClientRect());
                return {
                    left: Math.min(...boxes.map(({ left }) => left)) - origin.left,
                    right: Math.max(...boxes.map(({ right }) => right)) - origin.left,
                    top: Math.min(...boxes.map(({ top }) => top)) - origin.top,
                    bottom: Math.max(...boxes.map(({ bottom }) => bottom)) - origin.top,
                };
            };
            const dashesOf = (line: Element) => getComputedStyle(line).strokeDasharray;
            const series = [...svg.querySelectorAll('path[data-series-id]')].map((path): DrawnSeries => {
                const id = path.getAttribute('data-series-id') ?? '';
                const symbolsBy = (attribute: string) =>
                    [...svg.querySelectorAll(`[${attribute}]`)].filter((symbol) => symbol.getAttribute(attribute) === id);
                const symbols = symbolsBy('data-isolated-of');
                const marks = symbolsBy('data-point-of');
                const entry = [...svg.querySelectorAll('[data-legend-of]')].find((candidate) => candidate.getAttribute('data-legend-of') === id);
                const [line, symbol, text] = [...(entry?.children ?? [])];
                return {
                    id,
                    color: getComputedStyle(path).stroke,
                    dashes: dashesOf(path),
                    stretches: stretchesOf(path),
                    isolated: symbols.map(centerOf),
                    isolatedShapes: symbols.map(shapeOf),
                    points: marks.map(centerOf),
                    pointShapes: marks.map(shapeOf),
                    legend:
                        line && symbol && text
                            ? {
                                  text: text.firstChild?.textContent ?? '',
                                  color: getComputedStyle(line).stroke,
                                  dashes: dashesOf(line),
                                  shape: shapeOf(symbol),
                                  sample: extentOf([line, symbol]),
                              }
                            : null,
                };
            });
            const parent = svg.parentElement;
            return {
                drawing: {
                    width: number(svg, 'width'),
                    height: number(svg, 'height'),
                    label: svg.getAttribute('aria-label'),
                    role: svg.getAttribute('role'),
                },
                available: parent?.clientWidth ?? 0,
                texts,
                plot,
                series,
                stretches: series.flatMap(({ stretches }) => stretches),
                isolated: series.flatMap(({ isolated }) => isolated),
            };
        });
    }
}
