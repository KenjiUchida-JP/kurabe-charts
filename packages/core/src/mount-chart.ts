import { invalidSetting } from './chart-options.js';
import { LABEL_FONT_SIZE, type ChartPlan, type ChartSize, type MeasureText } from './chart-plan.js';
import { assignStyles, type SeriesStyle, type StyleAssignment } from './series-style.js';
import type { Stops } from './stops.js';
import { selfAndAncestors } from './surroundings.js';
import { createTooltip } from './tooltip.js';

/** A chart on the page. */
export interface Chart<Options> {
    /** Redraws the chart with new options. If they are invalid, it throws and keeps the current drawing. */
    readonly update: (options: Options) => void;
    /** Removes everything the chart added to the page. Calling it again has no effect. */
    readonly destroy: () => void;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FALLBACK_WIDTH = 640;
const MIN_AUTOMATIC_WIDTH = 160;
const DEFAULT_HEIGHT = 320;
const TITLE_FONT = { 'font-size': 14, 'font-weight': 600 };
export const UNIT_FONT = { 'font-size': 11 };
const FONTS = { label: {}, title: TITLE_FONT, unit: UNIT_FONT };

/**
 * The styles of the chart that was last removed from each container. A chart drawn there again keeps the colors of its
 * series. React draws a chart again in the same container, for example when it shows a hidden part of the page.
 */
const releasedStyles = new WeakMap<Element, StyleAssignment>();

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

export type Attributes = Readonly<Record<string, string | number>>;

/** Creates an element of the drawing. */
export type Draw = <Name extends keyof SVGElementTagNameMap>(
    name: Name,
    attributes: Attributes,
    text?: string,
) => SVGElementTagNameMap[Name];

const drawIn =
    (document: Document): Draw =>
    (name, attributes, text) => {
        const element = document.createElementNS(SVG_NAMESPACE, name);
        for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
        if (text !== undefined) element.textContent = text;
        return element;
    };

interface MountOptions {
    readonly series: readonly { readonly id: string }[];
    readonly width?: number;
    readonly height?: number;
    readonly tooltip?: boolean;
}

/** What a kind of chart does on its own. */
export interface ChartKind<Options, Plan extends ChartPlan<unknown>> {
    readonly assertOptions: (options: Options) => void;
    readonly plan: (options: Options, size: ChartSize, measureText: MeasureText, styles: StyleAssignment) => Plan;
    readonly drawMarks: (draw: Draw, plan: Plan) => SVGElement[];
    /** Finds the places to select in a plan with a value. */
    readonly stops: (options: Options, plan: Plan) => Stops;
    /** Draws what stands above the plot besides the names and the unit, also in the empty state. */
    readonly drawHeadings?: (draw: Draw, plan: Plan) => SVGElement[];
    /** Says what the chart shows to readers who cannot see it. By default, the names of the series and the unit. */
    readonly describe?: (plan: Plan) => string;
    /** Draws how a series looks at the start of its entry in the legend. */
    readonly drawSample: (draw: Draw, style: SeriesStyle, x: number, middle: number, series: Plan['series'][number]) => SVGElement[];
}

export const drawRule = (draw: Draw, x1: number, y1: number, x2: number, y2: number, opacity: number): SVGElement =>
    draw('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-opacity': opacity });

const drawPlan = <Options, Plan extends ChartPlan<unknown>>(
    draw: Draw,
    plan: Plan,
    { drawMarks, drawHeadings, drawSample }: ChartKind<Options, Plan>,
): SVGElement[] => {
    const { plot } = plan;
    const text = (attributes: Attributes, content: string) => draw('text', { fill: 'currentColor', ...attributes }, content);
    const heading = (attributes: Attributes, content: string, fullText: string) => {
        const element = text(attributes, content);
        if (content !== fullText) element.append(draw('title', {}, fullText));
        return element;
    };
    const drawName = (series: Plan['series'][number]) => {
        const { id, name, label, labelAt: { x, y }, textX, style } = series;
        if (!plan.hasLegend) return heading({ x, y, ...TITLE_FONT }, label, name);
        const entry = draw('g', { 'data-legend-of': id });
        entry.append(
            ...drawSample(draw, style, x, y - LABEL_FONT_SIZE / 3, series),
            heading({ x: x + textX, y }, label, label.startsWith(name) ? label : name),
        );
        return entry;
    };

    const headings = [
        ...plan.series.map(drawName),
        ...(plan.unitLabel ? [heading({ x: 0, y: plan.unitY, ...UNIT_FONT }, plan.unitLabel, `(${plan.unit})`)] : []),
        ...(drawHeadings?.(draw, plan) ?? []),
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
            drawRule(draw, plot.left, position, plot.right, position, 0.15),
            ...(label ? [text({ x: plot.left - 8, y: position, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, label)] : []),
        ]),
        drawRule(draw, plot.left, plot.bottom, plot.right, plot.bottom, 0.6),
        ...plan.timeTicks.flatMap(({ position, label }) => {
            const { y, angle } = plan.timeLabel;
            const placement =
                angle === 0
                    ? { 'text-anchor': 'middle' }
                    : { 'text-anchor': 'end', transform: `rotate(${String(angle)} ${String(position)} ${String(y)})` };
            return [
                drawRule(draw, position, plot.bottom, position, plot.bottom + 5, 0.6),
                text({ x: position, y, ...placement }, label),
            ];
        }),
        ...drawMarks(draw, plan),
    ];
};

/** Names every series, its unit, and what has no data, for readers who cannot see the drawing. */
const describePlan = ({ series, unit, emptyMessage }: ChartPlan<unknown>): string => {
    const isEmpty = emptyMessage !== undefined;
    const names = series.map(({ name, hasValue }) => (hasValue || isEmpty ? name : `${name} (no data)`));
    return `${names.join(', ')} (${unit})${isEmpty ? ': no data' : ''}`;
};

/** Draws a chart inside the container, and redraws it when the container changes its width, until it is destroyed. */
export const mountChart = <Options extends MountOptions, Plan extends ChartPlan<unknown>>(
    container: Element,
    options: Options,
    kind: ChartKind<Options, Plan>,
): Chart<Options> => {
    if (!isElement(container)) {
        throw invalidSetting('container', 'an Element', container, 'Check that the element exists before drawing.');
    }
    const document = container.ownerDocument;
    const drawElement = drawIn(document);
    const svg = drawElement('svg', { role: 'img', 'font-size': LABEL_FONT_SIZE });
    svg.style.display = 'block';
    let destroyed = false;
    let current = options;
    let styles = releasedStyles.get(container) ?? new Map<string, number>();
    /** Width of the container at the last drawing, or `undefined` while a fixed width is used. */
    let measuredWidth: number | undefined;
    const tooltip = createTooltip(svg, drawElement, (series) => kind.drawSample(drawElement, series.style, 0, 6, series));

    const measureText: MeasureText = (text, font) => {
        const probe = drawElement('text', FONTS[font], text);
        svg.append(probe);
        const width = probe.getComputedTextLength();
        probe.remove();
        return width || estimateWidth(text);
    };

    /** Measures the container without the current drawing, which could hold it open. */
    const measureContainer = (): number => {
        const previousWidth = svg.getAttribute('width');
        // Scrolling areas shrink without the drawing, and the browser does not move their positions back.
        // Nothing was drawn before the first measurement, so there is nothing to keep then.
        const scrolled = (previousWidth === null ? [] : selfAndAncestors(container))
            .filter((element) => element.scrollLeft || element.scrollTop)
            .map((element) => ({ element, left: element.scrollLeft, top: element.scrollTop }));
        svg.setAttribute('width', '0');
        const width = availableWidth(container);
        if (previousWidth !== null) svg.setAttribute('width', previousWidth);
        for (const { element, left, top } of scrolled) {
            if (element.scrollLeft !== left || element.scrollTop !== top) element.scrollTo({ left, top, behavior: 'instant' });
        }
        return width;
    };

    /** The room for a fixed width, and the width that the container had with the drawing when it was found. */
    let fixedRoom: { readonly room: number; readonly seen: number } | undefined;
    // It is found again only when the container has another width, because measuring can move what is around it.
    const roomOfFixedWidth = (): number => {
        if (fixedRoom?.seen !== availableWidth(container)) fixedRoom = { room: measureContainer(), seen: availableWidth(container) };
        return fixedRoom.room;
    };

    const draw = (next: Options): void => {
        kind.assertOptions(next);
        const attached = svg.parentNode === container;
        if (!attached) container.append(svg);
        const canWiden = next.width === undefined;
        const size = { width: next.width ?? measureContainer(), height: next.height ?? DEFAULT_HEIGHT, canWiden };
        const nextStyles = assignStyles(next.series, styles);
        let plan: Plan;
        try {
            plan = kind.plan(next, size, measureText, nextStyles);
        } catch (error) {
            if (!attached) svg.remove();
            throw error;
        }

        svg.setAttribute('width', String(plan.width));
        svg.setAttribute('height', String(size.height));
        svg.setAttribute('aria-label', (kind.describe ?? describePlan)(plan));
        svg.replaceChildren(...drawPlan(drawElement, plan, kind));
        const hasTooltip = next.tooltip !== false && plan.emptyMessage === undefined;
        tooltip.connect(hasTooltip ? { plan, stops: () => kind.stops(next, plan) } : undefined);
        if (hasTooltip) tooltip.fit(canWiden ? size.width : roomOfFixedWidth());
        current = next;
        styles = nextStyles;
        measuredWidth = canWiden ? size.width : undefined;
    };

    draw(options);
    releasedStyles.delete(container);

    const view = document.defaultView;
    let frame: number | undefined;
    // Drawing never reports a new size by itself: the container is measured without the drawing,
    // and the chart is redrawn only when that width differs from the one it was drawn for.
    // A chart of a fixed width is not redrawn, but what a swipe on it does depends on the width.
    const redrawIfResized = (): void => {
        frame = undefined;
        if (destroyed) return;
        if (measuredWidth === undefined) tooltip.fit(roomOfFixedWidth());
        else if (measureContainer() !== measuredWidth) {
            draw(current);
            return;
        }
        tooltip.follow();
    };
    const scheduleRedraw = (): void => {
        if (view === null || frame !== undefined || (measuredWidth === undefined && current.tooltip === false)) return;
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
            if (destroyed) return;
            destroyed = true;
            releasedStyles.set(container, styles);
            observer?.disconnect();
            if (view !== null && frame !== undefined) view.cancelAnimationFrame(frame);
            frame = undefined;
            tooltip.connect(undefined);
            svg.remove();
        },
    };
};
