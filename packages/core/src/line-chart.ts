import { assertLineChartOptions, invalidSetting, type LineChartOptions } from './line-options.js';
import { LABEL_FONT_SIZE, planLineChart, type LinePlan, type MeasureText } from './line-plan.js';

export interface LineChart {
    /** Redraws the chart with new options. If they are invalid, it throws and keeps the current drawing. */
    readonly update: (options: LineChartOptions) => void;
    /** Removes everything the chart added to the page. Calling it again has no effect. */
    readonly destroy: () => void;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FALLBACK_WIDTH = 640;
const MIN_AUTOMATIC_WIDTH = 160;
const DEFAULT_HEIGHT = 320;
const LINE_COLOR = '#3987e5';
const POINT_RADIUS = 4;
const TITLE_FONT = { 'font-size': 14, 'font-weight': 600 };
const UNIT_FONT = { 'font-size': 11 };
const FONTS = { label: {}, title: TITLE_FONT, unit: UNIT_FONT };

/** Used while the chart is hidden and the browser cannot measure text. */
const estimateWidth = (text: string): number => {
    let width = 0;
    for (const character of text) width += character > '\u2E7F' ? 14 : 8;
    return width;
};

const isElement = (value: unknown): value is Element =>
    typeof value === 'object' && value !== null && 'nodeType' in value && value.nodeType === 1;

const availableWidth = (container: Element): number => {
    const style = container.ownerDocument.defaultView?.getComputedStyle(container);
    const padding = (parseFloat(style?.paddingLeft ?? '') || 0) + (parseFloat(style?.paddingRight ?? '') || 0);
    const width = container.clientWidth - padding;
    return width > 0 ? Math.max(width, MIN_AUTOMATIC_WIDTH) : FALLBACK_WIDTH;
};

type Attributes = Readonly<Record<string, string | number>>;

const createSvgElement = <Name extends keyof SVGElementTagNameMap>(
    document: Document,
    name: Name,
    attributes: Attributes,
    text?: string,
): SVGElementTagNameMap[Name] => {
    const element = document.createElementNS(SVG_NAMESPACE, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    return element;
};

const drawPlan = (document: Document, plan: LinePlan): SVGElement[] => {
    const { plot } = plan;
    const text = (attributes: Attributes, content: string) =>
        createSvgElement(document, 'text', { fill: 'currentColor', ...attributes }, content);
    const heading = (attributes: Attributes, content: string, fullText: string) => {
        const element = text(attributes, content);
        if (content !== fullText) element.append(createSvgElement(document, 'title', {}, fullText));
        return element;
    };
    const rule = (x1: number, y1: number, x2: number, y2: number, opacity: number) =>
        createSvgElement(document, 'line', {
            x1, y1, x2, y2, stroke: 'currentColor', 'stroke-opacity': opacity,
        });

    const headings = [
        ...plan.lines.map(({ name, label }) => heading({ x: 0, y: 16, ...TITLE_FONT }, label, name)),
        heading({ x: 0, y: 38, ...UNIT_FONT }, plan.unitLabel, `(${plan.unit})`),
    ];
    if (plan.emptyMessage !== undefined) {
        const message = text(
            { x: plan.width / 2, y: (plot.top + plot.bottom) / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle' },
            plan.emptyMessage,
        );
        return [...headings, message];
    }

    return [
        ...headings,
        ...plan.valueTicks.flatMap(({ position, label }) => [
            rule(plot.left, position, plot.right, position, 0.15),
            text({ x: plot.left - 8, y: position, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, label),
        ]),
        rule(plot.left, plot.bottom, plot.right, plot.bottom, 0.6),
        ...plan.timeTicks.flatMap(({ position, label }) => {
            const { y, angle } = plan.timeLabel;
            const placement =
                angle === 0
                    ? { 'text-anchor': 'middle' }
                    : { 'text-anchor': 'end', transform: `rotate(${String(angle)} ${String(position)} ${String(y)})` };
            return [
                rule(position, plot.bottom, position, plot.bottom + 5, 0.6),
                text({ x: position, y, ...placement }, label),
            ];
        }),
        ...plan.lines.flatMap(({ id, path, isolated }) => [
            createSvgElement(document, 'path', {
                'data-series-id': id,
                d: path,
                fill: 'none',
                stroke: LINE_COLOR,
                'stroke-width': 2,
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
            }),
            ...isolated.map(({ x, y }) =>
                createSvgElement(document, 'circle', { 'data-isolated-of': id, cx: x, cy: y, r: POINT_RADIUS, fill: LINE_COLOR }),
            ),
        ]),
    ];
};

/**
 * Draws a line chart inside the container, after its existing content.
 * Unless `width` is given, the chart follows the width of the container as long as it exists.
 * Call `destroy` when the chart is no longer needed.
 */
export const createLineChart = (container: Element, options: LineChartOptions): LineChart => {
    if (!isElement(container)) {
        throw invalidSetting('container', 'an Element', container, 'Check that the element exists before drawing.');
    }
    const document = container.ownerDocument;
    const svg = createSvgElement(document, 'svg', { role: 'img', 'font-size': LABEL_FONT_SIZE });
    svg.style.display = 'block';
    let destroyed = false;
    let current = options;
    /** Width of the container at the last drawing, or `undefined` while a fixed width is used. */
    let measuredWidth: number | undefined;

    const measureText: MeasureText = (text, font) => {
        const probe = createSvgElement(document, 'text', FONTS[font], text);
        svg.append(probe);
        const width = probe.getComputedTextLength();
        probe.remove();
        return width || estimateWidth(text);
    };

    /** Measures the container without the current drawing, which could hold it open. */
    const measureContainer = (): number => {
        const previousWidth = svg.getAttribute('width');
        svg.setAttribute('width', '0');
        const width = availableWidth(container);
        if (previousWidth !== null) svg.setAttribute('width', previousWidth);
        return width;
    };

    const draw = (next: LineChartOptions): void => {
        assertLineChartOptions(next);
        const attached = svg.parentNode === container;
        if (!attached) container.append(svg);
        const canWiden = next.width === undefined;
        const size = { width: next.width ?? measureContainer(), height: next.height ?? DEFAULT_HEIGHT, canWiden };
        let plan: LinePlan;
        try {
            plan = planLineChart(next, size, measureText);
        } catch (error) {
            if (!attached) svg.remove();
            throw error;
        }
        const [{ name }] = next.series;

        svg.setAttribute('width', String(plan.width));
        svg.setAttribute('height', String(size.height));
        svg.setAttribute('aria-label', `${name} (${plan.unit})${plan.emptyMessage === undefined ? '' : ': no data'}`);
        svg.replaceChildren(...drawPlan(document, plan));
        current = next;
        measuredWidth = canWiden ? size.width : undefined;
    };

    draw(options);

    const view = document.defaultView;
    let frame: number | undefined;
    // Drawing never reports a new size by itself: the container is measured without the drawing,
    // and the chart is redrawn only when that width differs from the one it was drawn for.
    const redrawIfResized = (): void => {
        frame = undefined;
        if (destroyed || measuredWidth === undefined || measureContainer() === measuredWidth) return;
        draw(current);
    };
    const scheduleRedraw = (): void => {
        if (view === null || frame !== undefined || measuredWidth === undefined) return;
        frame = view.requestAnimationFrame(redrawIfResized);
    };
    const observer = typeof view?.ResizeObserver === 'function' ? new view.ResizeObserver(scheduleRedraw) : undefined;
    observer?.observe(container);

    return {
        update: (next) => {
            if (destroyed) throw new Error('This chart was destroyed. Create a new chart instead of updating it.');
            draw(next);
        },
        destroy: () => {
            destroyed = true;
            observer?.disconnect();
            if (view !== null && frame !== undefined) view.cancelAnimationFrame(frame);
            frame = undefined;
            svg.remove();
        },
    };
};
