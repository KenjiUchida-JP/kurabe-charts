import type { ChartPlan, SeriesPlan } from './chart-plan.js';
import type { Draw } from './mount-chart.js';
import type { Stops } from './stops.js';

/** A drawing whose places can be selected. */
export interface Drawing {
    readonly plan: ChartPlan<unknown> & { readonly rightUnit?: string };
    readonly stops: () => Stops;
    /** The chart is wider than its room, so that a sideways swipe has to scroll to the rest of it. */
    readonly isWider: boolean;
}

type Handlers = Readonly<Record<string, (event: never) => void>>;

const MARGIN = 4;
const OFFSET = 12;
const MAX_WIDTH = 320;

const listen = (target: EventTarget | null, handlers: Handlers, method: 'addEventListener' | 'removeEventListener', capture = false): void => {
    for (const [type, handler] of Object.entries(handlers)) target?.[method](type, handler as EventListener, capture);
};

/** Writes a value with every digit that it has, grouped and signed as on the value axis. */
const formatValue = (value: number): string => {
    const [integer = '', ...fraction] = String(Math.abs(value)).split('.');
    return (value < 0 ? '−' : '') + [integer.replace(/\B(?=(\d{3})+$)/g, ','), ...fraction].join('.');
};

/** Index of the place whose value is nearest to the target, for values that ascend. */
const nearest = (count: number, at: (index: number) => number, target: number): number => {
    let low = 0;
    let high = count - 1;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (at(middle) + at(middle + 1) < 2 * target) low = middle + 1;
        else high = middle;
    }
    return low;
};

const clamp = (value: number, lowest: number, highest: number): number => Math.max(lowest, Math.min(value, highest));

/**
 * Shows the values of one place of the drawing in the SVG element, for the mouse, touch and the keyboard.
 * It adds an element next to the drawing only while the values are shown.
 */
export const createTooltip = (svg: SVGSVGElement, draw: Draw, drawSample: (series: SeriesPlan) => SVGElement[]) => {
    const document = svg.ownerDocument;
    const view = document.defaultView;
    let drawing: Drawing | undefined;
    /** Found at the first use of a drawing, because it reads every row. */
    let found: Stops | undefined;
    let box: HTMLDivElement | undefined;
    let marks: SVGElement | undefined;
    let index = 0;
    /** Key of the last selected place. It stays when the tooltip is closed and when the chart is drawn again. */
    let selected: number | undefined;
    let frame: number | undefined;

    const stopsOf = (shown: Drawing): Stops => (found ??= shown.stops());

    const indexOfSelected = (stops: Stops): number | undefined => {
        if (selected === undefined) return undefined;
        const at = nearest(stops.count, stops.keyAt, selected);
        return stops.keyAt(at) === selected ? at : undefined;
    };

    const element = <Name extends keyof HTMLElementTagNameMap>(name: Name, text = '') => {
        const created = document.createElement(name);
        created.textContent = text;
        return created;
    };

    /** The part of the window where the box is not cut off. */
    const visibleArea = (box: HTMLElement) => {
        const visual = view?.visualViewport;
        let left = visual?.offsetLeft ?? 0;
        let top = visual?.offsetTop ?? 0;
        let right = left + (visual?.width ?? document.documentElement.clientWidth);
        let bottom = top + (visual?.height ?? document.documentElement.clientHeight);
        // 固定配置の要素は、祖先が transform などで基準になる場合だけ、その祖先と外側の overflow で切れる。
        for (let parent = box.offsetParent; parent && parent !== document.body; parent = parent.parentElement) {
            if (view?.getComputedStyle(parent).overflow === 'visible') continue;
            const rect = parent.getBoundingClientRect();
            left = Math.max(left, rect.left);
            top = Math.max(top, rect.top);
            right = Math.min(right, rect.right);
            bottom = Math.min(bottom, rect.bottom);
        }
        return { left: left + MARGIN, top: top + MARGIN, right: right - MARGIN, bottom: bottom - MARGIN };
    };

    /** Puts the box beside the selected place, or above or below the plot when neither side has room. */
    const place = (box: HTMLElement, { plan }: Drawing, stops: Stops): void => {
        const { style } = box;
        style.left = style.top = '0';
        const area = visibleArea(box);
        style.maxWidth = `${String(Math.min(MAX_WIDTH, area.right - area.left))}px`;
        // 左上を 0 にしたときの位置が、固定配置の基準の位置である。
        const size = box.getBoundingClientRect();
        // transform で縮尺された祖先の中では、指定する長さと画面上の長さが違う。
        const zoom = box.offsetWidth ? Math.round((size.width / box.offsetWidth) * 100) / 100 : 1;
        const chart = svg.getBoundingClientRect();
        const scale = chart.width / plan.width || 1;
        const x = chart.left + stops.x(index) * scale;
        let left = x + OFFSET;
        let top = chart.top + plan.plot.top * scale;
        if (left + size.width > area.right) left = x - OFFSET - size.width;
        if (left < area.left) {
            left = x - size.width / 2;
            top -= size.height + MARGIN;
            if (top < area.top) top = chart.top + plan.plot.bottom * scale + MARGIN;
        }
        style.left = `${String((clamp(left, area.left, area.right - size.width) - size.left) / zoom)}px`;
        style.top = `${String((clamp(top, area.top, area.bottom - size.height) - size.top) / zoom)}px`;
    };

    const createBox = (): HTMLDivElement => {
        const created = element('div');
        created.setAttribute('data-kurabe-tooltip', '');
        // 背景を指定しない場合は、どの画面でも読めるように、背景と文字の両方をブラウザの色にする。
        const hasBackground = view?.getComputedStyle(svg).getPropertyValue('--kurabe-chart-background');
        // `style` の指定は CSP で止められないように、属性ではなくプロパティで設定する。
        Object.assign(created.style, {
            position: 'fixed',
            zIndex: '2147483647',
            pointerEvents: 'none',
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr) auto',
            alignItems: 'center',
            gap: '2px 8px',
            boxSizing: 'border-box',
            width: 'max-content',
            margin: '0',
            padding: '6px 8px',
            border: '1px solid',
            borderRadius: '4px',
            boxShadow: '0 2px 8px #0003',
            background: 'var(--kurabe-chart-background, Canvas)',
            color: hasBackground ? '' : 'CanvasText',
            fontSize: '12px',
            fontWeight: '400',
            lineHeight: '1.4',
            textAlign: 'left',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
        });
        return created;
    };

    const contentOf = ({ plan }: Drawing, stops: Stops, highlight: SVGElement): Element[] => {
        const header = element('div', stops.label(index));
        header.setAttribute('data-place', '');
        header.style.gridColumn = '1 / -1';
        header.style.fontWeight = '600';
        const rows = plan.series.flatMap((series, item) => {
            const { value, mark } = stops.read(item, index);
            const sample = draw('svg', { width: series.textX, height: 12, 'aria-hidden': 'true' });
            sample.append(...drawSample(series));
            const name = element('span', series.name);
            name.setAttribute('data-name-of', series.id);
            const cell = element('span');
            cell.setAttribute('data-value-of', series.id);
            cell.style.textAlign = 'right';
            if (typeof value === 'number') {
                const number = element('b', formatValue(value));
                // 桁の途中で折り返すと、別の値に読める。
                number.style.whiteSpace = 'nowrap';
                const unit = element('span', (series as { readonly axis?: string }).axis === 'right' ? plan.rightUnit : plan.unit);
                unit.style.fontSize = '11px';
                cell.append(number, ' ', unit);
            } else {
                cell.textContent = value === null ? 'missing' : 'not observed';
            }
            if (mark) highlight.append(draw('circle', { cx: mark.x, cy: mark.y, r: 7, 'data-selected-of': series.id }));
            return [sample, name, cell];
        });
        return [header, ...rows];
    };

    /** A band behind the bars of a period, and a line through a time without bars. */
    const placeMark = ({ top, bottom }: ChartPlan<unknown>['plot'], { x, width }: Stops): SVGElement => {
        if (width === undefined) {
            const at = String(x(index));
            return draw('path', { d: `M${at},${String(top)}V${String(bottom)}`, 'stroke-width': 1, 'stroke-opacity': 0.4 });
        }
        // 棒の色を変えないように薄く塗る。細い期間でも見えるように、幅の下限を設ける。
        const size = Math.max(width, 3);
        const band = { x: x(index) - size / 2, y: top, width: size, height: bottom - top };
        return draw('rect', { ...band, fill: 'currentColor', 'fill-opacity': 0.14, stroke: 'none', 'data-selected-band': '' });
    };

    const close = (): void => {
        if (!box) return;
        box.remove();
        marks?.remove();
        box = marks = undefined;
        if (frame !== undefined) view?.cancelAnimationFrame(frame);
        frame = undefined;
        listen(document, documentHandlers, 'removeEventListener', true);
        listen(view, viewHandlers, 'removeEventListener', true);
    };

    const select = (next: number): void => {
        if (!drawing) return;
        const stops = stopsOf(drawing);
        const clamped = clamp(next, 0, stops.count - 1);
        if (box && clamped === index) return;
        index = clamped;
        selected = stops.keyAt(index);
        if (!box) {
            box = createBox();
            svg.after(box);
            listen(document, documentHandlers, 'addEventListener', true);
            listen(view, viewHandlers, 'addEventListener', true);
        }
        marks?.remove();
        marks = draw('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'pointer-events': 'none' });
        marks.append(placeMark(drawing.plan.plot, stops));
        box.replaceChildren(...contentOf(drawing, stops, marks));
        svg.append(marks);
        place(box, drawing, stops);
    };

    const reposition = (): void => {
        frame = undefined;
        if (!box || !drawing) return;
        const chart = svg.getBoundingClientRect();
        const area = visibleArea(box);
        if (chart.bottom < area.top || chart.top > area.bottom || chart.right < area.left || chart.left > area.right) close();
        else place(box, drawing, stopsOf(drawing));
    };

    // scroll のイベントの中で位置を変えると、Firefox が警告を出すので、次のフレームで変える。
    const follow = (): void => {
        if (view && frame === undefined) frame = view.requestAnimationFrame(reposition);
    };

    // Shadow DOM の中では `target` が外側の要素に置き換わるので、経路の最初で調べる。
    const isFromChart = (event: Event): boolean => svg.contains(event.composedPath()[0] as Node);

    const documentHandlers: Handlers = {
        pointerdown: (event: PointerEvent) => {
            if (!isFromChart(event)) close();
        },
        // グラフにフォーカスがある場合の Escape は、ほかに伝えないようにグラフで処理する。
        keydown: (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isFromChart(event)) close();
        },
    };
    const viewHandlers: Handlers = { scroll: follow, resize: follow };

    const point = ({ clientX, clientY, pointerType }: PointerEvent): void => {
        if (!drawing) return;
        const rect = svg.getBoundingClientRect();
        const scale = rect.width ? drawing.plan.width / rect.width : 1;
        if ((clientY - rect.top) * scale < drawing.plan.plot.top) {
            if (pointerType === 'mouse') close();
            return;
        }
        const stops = stopsOf(drawing);
        select(nearest(stops.count, stops.x, (clientX - rect.left) * scale));
    };

    const chartHandlers: Handlers = {
        pointerdown: point,
        pointermove: point,
        // タッチでは指を離すと leave が起きるので、閉じない。
        pointerleave: ({ pointerType }: PointerEvent) => {
            if (pointerType === 'mouse') close();
        },
        // ブラウザがタッチをスクロールに使い始めた。
        pointercancel: close,
        focus: () => {
            if (!drawing || box || !svg.matches(':focus-visible')) return;
            const stops = stopsOf(drawing);
            select(indexOfSelected(stops) ?? stops.count - 1);
        },
        blur: close,
        keydown: (event: KeyboardEvent) => {
            const { key, altKey, ctrlKey, metaKey } = event;
            if (!drawing || altKey || ctrlKey || metaKey) return;
            if (key === 'Escape') {
                if (!box) return;
                event.stopPropagation();
                close();
            } else {
                const stops = stopsOf(drawing);
                const last = stops.count - 1;
                const page = Math.ceil(last / 10);
                const from = box ? index : (indexOfSelected(stops) ?? last);
                const moves: Readonly<Record<string, number>> = {
                    ArrowLeft: from - 1,
                    ArrowRight: from + 1,
                    PageUp: from - page,
                    PageDown: from + page,
                    Home: 0,
                    End: last,
                };
                const to = moves[key];
                if (to === undefined) return;
                // 閉じた後の最初のキーは、動かさずに同じ場所を開く。
                select(box || key === 'Home' || key === 'End' ? to : from);
            }
            event.preventDefault();
        },
    };

    return {
        /** Follows a new drawing. Without one, the chart gets no tooltip. */
        connect: (next: Drawing | undefined): void => {
            const wasOpen = box !== undefined;
            close();
            drawing = next;
            found = undefined;
            if (!next) {
                listen(svg, chartHandlers, 'removeEventListener');
                svg.removeAttribute('tabindex');
                svg.style.touchAction = '';
                return;
            }
            listen(svg, chartHandlers, 'addEventListener');
            svg.setAttribute('tabindex', '0');
            svg.style.touchAction = next.isWider ? '' : 'pan-y pinch-zoom';
            if (!wasOpen) return;
            const at = indexOfSelected(stopsOf(next));
            if (at !== undefined) select(at);
        },
    };
};
