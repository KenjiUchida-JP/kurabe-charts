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
/** The widths offered by the playground. `null` fills the page. */
export type ContainerWidth = 480 | 320 | 160 | null;
export const labelOrientations = ['horizontal', 'slanted'] as const;
export type LabelOrientation = (typeof labelOrientations)[number];

interface TextBox {
    readonly text: string;
    /** `heading` is the name and the unit, `value` and `time` are tick labels, and `message` is the empty state. */
    readonly kind: 'heading' | 'value' | 'time' | 'message';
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

export interface Inspection {
    readonly drawing: { readonly width: number; readonly height: number; readonly label: string | null; readonly role: string | null };
    /** Width available to the drawing in its container. */
    readonly available: number;
    readonly texts: readonly TextBox[];
    /** Horizontal extent of the plot, taken from the grid lines. */
    readonly plot: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } | null;
    /** The vertices of each stretch of the line. */
    readonly stretches: readonly (readonly Point[])[];
    readonly isolated: readonly Point[];
}

export class ChartPage {
    readonly svg: Locator;

    constructor(readonly page: Page) {
        this.svg = page.locator('#chart svg');
    }

    async open(variant: { readonly path: string }): Promise<void> {
        await this.page.goto(variant.path);
        await this.svg.waitFor();
        await this.settle();
    }

    async chooseData(key: DataKey): Promise<void> {
        await this.page.locator('select[name="data"]').selectOption(key);
        await this.settle();
    }

    async chooseLabels(orientation: LabelOrientation): Promise<void> {
        await this.page.locator('select[name="labels"]').selectOption(orientation);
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

            const stretches: Point[][] = [];
            for (const path of svg.querySelectorAll('path')) {
                for (const [, command, x, y] of (path.getAttribute('d') ?? '').matchAll(/([ML])(-?[\d.e+-]+),(-?[\d.e+-]+)/g)) {
                    if (command === 'M') stretches.push([]);
                    stretches.at(-1)?.push({ x: Number(x), y: Number(y) });
                }
            }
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
                stretches,
                isolated: [...svg.querySelectorAll('circle')].map((circle) => ({ x: number(circle, 'cx'), y: number(circle, 'cy') })),
            };
        });
    }
}
