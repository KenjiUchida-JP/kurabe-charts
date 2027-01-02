import type { ChartPlan, SeriesPlan } from './chart-plan.js';
import { formatValue } from './format-value.js';
import type { Draw } from './mount-chart.js';
import type { Stops } from './stops.js';
import { selfAndAncestors, visibleArea } from './surroundings.js';

/** A drawing whose places can be selected. */
export interface Drawing {
    readonly plan: ChartPlan<unknown> & { readonly rightUnit?: string; readonly rightFractionDigits?: number | undefined };
    readonly stops: () => Stops;
}

type Handlers = Readonly<Record<string, (event: never) => void>>;

const MARGIN = 4;
const OFFSET = 12;
const MAX_WIDTH = 320;
/**
 * When the number of places times the number of series exceeds this, the marks of the selected place get a compositing
 * layer of their own. For lines, that product is at least the number of their points.
 */
const LAYERED_POINTS = 10_000;

const listen = (target: EventTarget | null | undefined, handlers: Handlers, method: 'addEventListener' | 'removeEventListener', capture = false): void => {
    for (const [type, handler] of Object.entries(handlers)) target?.[method](type, handler as EventListener, capture);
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
    /** What reports scrolling while the tooltip is open. Scrolling inside a shadow tree is reported only there. */
    let watched: (EventTarget | null | undefined)[] = [];
    /** Whether the place that the keyboard selected last cannot be seen, so that the keys still move from it. */
    let unseen = false;
    /** Whether the keyboard selected the place that is announced. It is then announced also while the tooltip is closed. */
    let byKeys = false;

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

    /**
     * Whether a part of the selected place in the plot can be seen. A place at a side edge stays despite rounding.
     * A chart that is not rendered hides the tooltip beside it too.
     */
    const isSeen = ({ plan }: Drawing, stops: Stops, at = index): boolean => {
        const chart = svg.getBoundingClientRect();
        const parent = svg.parentElement;
        if (!chart.width || !parent) return true;
        const scale = chart.width / plan.width;
        const area = visibleArea(parent, view?.getComputedStyle(svg).position ?? '');
        const middle = chart.left + stops.x(at) * scale;
        const half = ((stops.width ?? 0) * scale) / 2;
        return (
            Math.min(middle + half, area.right) - Math.max(middle - half, area.left) >= -1 &&
            Math.min(chart.top + plan.plot.bottom * scale, area.bottom) - Math.max(chart.top + plan.plot.top * scale, area.top) >= 1
        );
    };

    /** Puts the box beside the selected place, or above or below the plot when neither side has room. */
    const place = (box: HTMLElement, shown: Drawing, stops: Stops): void => {
        const { plan } = shown;
        const { style } = box;
        style.left = style.top = '0';
        const visible = visibleArea(box.parentElement as Element, 'fixed');
        const area = { left: visible.left + MARGIN, top: visible.top + MARGIN, right: visible.right - MARGIN, bottom: visible.bottom - MARGIN };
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

    /** The content of the box, and the same as a text. */
    const contentOf = ({ plan }: Drawing, stops: Stops, highlight: SVGElement) => {
        const header = element('div', stops.label(index));
        header.setAttribute('data-place', '');
        header.style.gridColumn = '1 / -1';
        header.style.fontWeight = '600';
        const values = [stops.label(index)];
        const rows = plan.series.flatMap((series, item) => {
            const { value, mark } = stops.read(item, index);
            const sample = draw('svg', { width: series.textX, height: 12, 'aria-hidden': 'true' });
            // アプリが `svg` に指定した大きさで、列が崩れないようにする。
            sample.style.width = `${String(series.textX)}px`;
            sample.style.height = '12px';
            sample.append(...drawSample(series));
            const name = element('span', series.name);
            name.setAttribute('data-name-of', series.id);
            const cell = element('span');
            cell.setAttribute('data-value-of', series.id);
            cell.style.textAlign = 'right';
            if (typeof value === 'number') {
                const isRight = (series as { readonly axis?: string }).axis === 'right';
                const number = element('b', formatValue(value, isRight ? plan.rightFractionDigits : plan.fractionDigits));
                // 桁の途中で折り返すと、別の値に読める。
                number.style.whiteSpace = 'nowrap';
                const unit = element('span', isRight ? plan.rightUnit : plan.unit);
                unit.style.fontSize = '11px';
                cell.append(number, ' ', unit);
            } else {
                cell.textContent = value === null ? 'missing' : 'not observed';
            }
            values.push(`${series.name}: ${cell.textContent}`);
            if (mark) highlight.append(draw('circle', { cx: mark.x, cy: mark.y, r: 7, 'data-selected-of': series.id }));
            return [sample, name, cell];
        });
        return { content: [header, ...rows], text: values.join('; ') };
    };

    /** Tells assistive technology the values of the selected place, and where it is from 0 to 100, as the value of a slider. */
    const announce = (text = 'No time selected', position = 100): void => {
        svg.setAttribute('aria-valuenow', String(position));
        svg.setAttribute('aria-valuetext', text);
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

    const hide = (): void => {
        box?.remove();
        marks?.remove();
        box = marks = undefined;
        if (frame !== undefined) view?.cancelAnimationFrame(frame);
        frame = undefined;
        listen(document, documentHandlers, 'removeEventListener', true);
        for (const target of watched) listen(target, viewHandlers, 'removeEventListener', true);
        watched = [];
    };

    const close = (): void => {
        hide();
        unseen = byKeys = false;
        announce();
    };

    /** Closes the tooltip, but goes on announcing a place that the keyboard selected. */
    const dismiss = (): void => {
        if (byKeys) hide();
        else close();
    };

    const open = (): HTMLDivElement => {
        const created = createBox();
        svg.after(created);
        listen(document, documentHandlers, 'addEventListener', true);
        const roots = selfAndAncestors(svg).map((element) => element.getRootNode()).filter((root) => root !== document);
        watched = [view, view?.visualViewport, ...new Set(roots)];
        for (const target of watched) listen(target, viewHandlers, 'addEventListener', true);
        return created;
    };

    /**
     * `reveal` scrolls to the place, for the keyboard, which can select one that is out of view. `keys` is whether the
     * place was selected with the keyboard, now or before the chart was drawn again. Without `opens`, the place is only
     * announced.
     */
    const select = (next: number, reveal = false, keys = reveal, opens = true): void => {
        if (!drawing) return;
        const stops = stopsOf(drawing);
        const clamped = clamp(next, 0, stops.count - 1);
        if (clamped === index) {
            keys ||= byKeys;
            if (box) {
                byKeys = keys;
                return;
            }
        }
        // 見えない場所は開けないので、ポインターがそこを指しても、キーボードで選んだ値を残す。
        if (byKeys && !reveal && !isSeen(drawing, stops, clamped)) {
            hide();
            return;
        }
        index = clamped;
        selected = stops.keyAt(index);
        marks?.remove();
        marks = draw('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'pointer-events': 'none' });
        // 同じレイヤーにある目印を書き換えると、線全体がラスタライズし直され、点が多いと遅れる。レイヤーを分けると
        // 線のアンチエイリアスがわずかに変わり、メモリも使うので、点が少ない描画では分けない。
        if (stops.count * drawing.plan.series.length > LAYERED_POINTS) marks.style.willChange = 'transform';
        marks.append(placeMark(drawing.plan.plot, stops));
        svg.append(marks);
        // 滑らかなスクロールの途中では場所が見えないので、すぐに移動する。
        if (reveal) marks.firstElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const { content, text } = contentOf(drawing, stops, marks);
        const isShown = opens && isSeen(drawing, stops);
        if (isShown) {
            box ??= open();
            box.replaceChildren(...content);
            place(box, drawing, stops);
        } else close();
        unseen = !isShown && reveal;
        byKeys = keys;
        if (isShown || keys) announce(text, (index / (stops.count - 1)) * 100 || 0);
    };

    const reposition = (): void => {
        frame = undefined;
        if (!box || !drawing) return;
        const stops = stopsOf(drawing);
        // 選んだ場所が隠れると、値がほかのグラフや内容のものに見える。
        if (isSeen(drawing, stops)) place(box, drawing, stops);
        else dismiss();
    };

    // scroll のイベントの中で位置を変えると、Firefox が警告を出すので、次のフレームで変える。
    const follow = (): void => {
        if (box && view && frame === undefined) frame = view.requestAnimationFrame(reposition);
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

    const point = ({ type, clientX, clientY, movementX, movementY, pointerType }: PointerEvent): void => {
        if (!drawing) return;
        // WebKit は、止まっているマウスの下でページが動いたときも pointermove を送る。キーボードで選んだ値をそれで変えない。
        // 移動量を知らせないブラウザでは、動いたものとして扱う。
        if (byKeys && type === 'pointermove' && pointerType === 'mouse' && movementX === 0 && movementY === 0) return;
        const rect = svg.getBoundingClientRect();
        const scale = rect.width ? drawing.plan.width / rect.width : 1;
        if ((clientY - rect.top) * scale < drawing.plan.plot.top) {
            if (pointerType === 'mouse') dismiss();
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
            if (pointerType === 'mouse') dismiss();
        },
        // ブラウザがタッチをスクロールに使い始めた。
        pointercancel: dismiss,
        focus: () => {
            if (!drawing || box || !svg.matches(':focus-visible')) return;
            const stops = stopsOf(drawing);
            select(indexOfSelected(stops) ?? stops.count - 1, true);
        },
        blur: close,
        keydown: (event: KeyboardEvent) => {
            const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
            if (!drawing || altKey || ctrlKey || metaKey || shiftKey) return;
            if (key === 'Escape') {
                const wasOpen = box !== undefined;
                close();
                if (!wasOpen) return;
                event.stopPropagation();
            } else {
                const stops = stopsOf(drawing);
                const last = stops.count - 1;
                const page = Math.ceil(last / 10);
                const from = box ? index : (indexOfSelected(stops) ?? last);
                const isArrow = key === 'ArrowLeft' || key === 'ArrowRight';
                const moving = box !== undefined || unseen || (byKeys && isArrow);
                const moves: Readonly<Record<string, number>> = {
                    ArrowLeft: from - 1,
                    ArrowRight: from + 1,
                    PageUp: from - page,
                    PageDown: from + page,
                    Home: 0,
                    End: last,
                };
                const to = moves[key];
                // 閉じている間は、ページを動かすキーを横取りしない。左右の矢印は、値を伝えていなければ、動かさずに同じ場所を開く。
                if (to === undefined || (!moving && !isArrow)) return;
                select(moving ? to : from, true);
            }
            event.preventDefault();
        },
    };

    return {
        /**
         * Lets a sideways swipe scroll a chart that is wider than its room, and otherwise move the tooltip.
         * The browser still scrolls the page up and down and zooms it.
         */
        fit: (room: number): void => {
            if (drawing) svg.style.touchAction = drawing.plan.width > room ? '' : 'pan-y pinch-zoom';
        },
        /** Moves or closes the open tooltip in the next frame, after the page changed around the chart. */
        follow,
        /** Follows a new drawing. Without one, the chart gets no tooltip. */
        connect: (next: Drawing | undefined): void => {
            const [wasOpen, wasUnseen, keys] = [box !== undefined, unseen, byKeys];
            close();
            drawing = next;
            found = undefined;
            // スクリーンリーダーは、スライダーにフォーカスがある間、矢印キーを横取りせずにグラフへ渡す。
            svg.setAttribute('role', next ? 'slider' : 'img');
            if (!next) {
                listen(svg, chartHandlers, 'removeEventListener');
                for (const name of ['tabindex', 'aria-valuenow', 'aria-valuetext']) svg.removeAttribute(name);
                svg.style.touchAction = '';
                return;
            }
            listen(svg, chartHandlers, 'addEventListener');
            svg.setAttribute('tabindex', '0');
            if (!wasOpen && !keys) return;
            const at = indexOfSelected(stopsOf(next));
            if (at === undefined) return;
            // 閉じていたツールチップは、グラフの更新では開かない。
            select(at, false, keys, wasOpen);
            unseen = wasUnseen;
        },
    };
};
