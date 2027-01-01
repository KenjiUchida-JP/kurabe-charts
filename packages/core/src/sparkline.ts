import { assertContainer } from './chart-options.js';
import { formatValue } from './format-value.js';
import type { LineMarks } from './line-plan.js';
import type { Chart } from './mount-chart.js';
import { FIRST_COLOR } from './series-style.js';
import { assertSparklineOptions, type SparklineOptions } from './sparkline-options.js';
import { planSparkline } from './sparkline-plan.js';
import { exactLabels } from './stops.js';
import { drawIn, type Draw } from './svg.js';

export type Sparkline = Chart<SparklineOptions>;

const DEFAULT_HEIGHT = 24;
/** Width of the line where there is room for it. */
const PREFERRED_WIDTH = 96;
/** Narrowest width of the line in a column that fits its content, such as a table cell. */
const NARROWEST_WIDTH = 40;
const LINE_WIDTH = 1.5;
const DOT_RADIUS = 2;
// 折れ線グラフの印（高さ 12 px）は、高さ 24 px の線では値の急な変化に見えるので、小さくする。
const MARK_HEIGHT = 9;
const MARK_STROKE_WIDTH = 3;

/** Two short slanted strokes across each place, moved inside the drawing where they would stick out of it. */
const cutMarksPath = (marks: LineMarks['cutMarks'], height: number): string =>
    marks
        .map(({ x, y }) => {
            const bottom = Math.min(height, Math.max(MARK_HEIGHT, y + MARK_HEIGHT / 2));
            const stroke = `l${String(MARK_STROKE_WIDTH)},${String(-MARK_HEIGHT)}`;
            return `M${String(x - MARK_STROKE_WIDTH)},${String(bottom)}${stroke}m0,${String(MARK_HEIGHT)}${stroke}`;
        })
        .join('');

const drawLine = (draw: Draw, { path, cutMarks, isolated }: LineMarks, color: string, height: number): SVGElement[] => [
    ...(path
        ? [
              draw('path', {
                  'data-line': '',
                  d: path,
                  fill: 'none',
                  color,
                  stroke: 'currentColor',
                  'stroke-width': LINE_WIDTH,
                  'stroke-linejoin': 'round',
                  'stroke-linecap': 'round',
              }),
          ]
        : []),
    ...(cutMarks.length > 0
        ? // 系列の色にすると値の急な変化に見えるので、文字の色にする。
          [draw('path', { 'data-cut-marks': '', d: cutMarksPath(cutMarks, height), fill: 'none', stroke: 'currentColor', 'stroke-width': 1 })]
        : []),
    // 孤立した値は、印に隠れないように最後に描く。
    ...isolated.map(({ x, y }) => draw('circle', { cx: x, cy: y, r: DOT_RADIUS, color, fill: 'currentColor' })),
];

/**
 * Draws a sparkline inside the container, after its existing content: a small line without axes, followed by its latest
 * value. It has no tooltip and cannot be focused, so a table can hold many of them.
 * Unless `width` is given, the line follows the room that the container has, up to 96 pixels.
 * Call `destroy` when the chart is no longer needed.
 */
export const createSparkline = (container: Element, options: SparklineOptions): Sparkline => {
    assertContainer(container);
    assertSparklineOptions(options);
    const document = container.ownerDocument;
    const draw = drawIn(document);
    const span = (text = '') => {
        const element = document.createElement('span');
        element.textContent = text;
        return element;
    };

    // `style` の指定は CSP で止められないように、属性ではなくプロパティで設定する。
    const root = span();
    root.setAttribute('data-kurabe-sparkline', '');
    root.setAttribute('role', 'img');
    Object.assign(root.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '6px' });
    // 線は絶対配置にして、描いた幅がコンテナの幅を左右しないようにする。表の列が広がり続けたり、縮められなくなったりしない。
    const room = span();
    room.style.position = 'relative';
    const svg = draw('svg', { 'aria-hidden': 'true' });
    Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', display: 'block' });
    const latest = span();
    latest.setAttribute('data-latest', '');
    room.append(svg);
    root.append(room, latest);

    /** What the line is drawn from, as read at the last creation or update. */
    let shown: {
        readonly place: ReturnType<typeof planSparkline>;
        readonly width: number | undefined;
        readonly height: number;
        readonly color: string;
    };
    let destroyed = false;
    let watching = false;
    /** Width of the room for a line without a fixed width, as the size observer reported it. */
    let roomWidth: number | undefined;
    let drawnWidth = 0;

    const redraw = (): void => {
        const { place, width, height, color } = shown;
        drawnWidth = width ?? roomWidth ?? PREFERRED_WIDTH;
        svg.setAttribute('width', String(drawnWidth));
        svg.setAttribute('height', String(height));
        // アプリが `svg` に指定した大きさで、線が引き伸ばされないようにする。
        svg.style.width = `${String(drawnWidth)}px`;
        svg.style.height = `${String(height)}px`;
        svg.replaceChildren(...drawLine(draw, place(drawnWidth, height), color, height));
    };

    // 大きさは監視の通知から受け取り、描く前に画面を測らない。行が多くても、レイアウトの計算が行ごとに繰り返されない。
    const view = document.defaultView;
    const observer =
        typeof view?.ResizeObserver === 'function'
            ? new view.ResizeObserver((entries) => {
                  const width = entries.at(-1)?.contentRect.width ?? 0;
                  // A width of zero means that the chart is hidden.
                  if (destroyed || shown.width !== undefined || width <= 0) return;
                  roomWidth = width;
                  if (width !== drawnWidth) redraw();
              })
            : undefined;

    const fitRoom = (): void => {
        const { width, height } = shown;
        const follows = width === undefined;
        // 列の指定は、中身に合わせて幅を決める表や flex に、線の希望の幅（96 px）と最小の幅（40 px）を伝える。
        // 横に値を置けない場合は、線を縮めずに値を下の行に送る。縮めると、値の長さによって行ごとに線の幅が変わり、
        // 同じ列の線を見比べられない。
        Object.assign(room.style, {
            display: follows ? 'grid' : 'block',
            gridTemplateColumns: follows ? `minmax(${String(NARROWEST_WIDTH)}px, ${String(PREFERRED_WIDTH)}px)` : '',
            flex: follows ? `0 1 ${String(PREFERRED_WIDTH)}px` : 'none',
            minWidth: follows ? `min(${String(NARROWEST_WIDTH)}px, 100%)` : '',
            width: follows ? '' : `${String(width)}px`,
            height: `${String(height)}px`,
        });
        if (follows && !watching) observer?.observe(room);
        else if (!follows) {
            observer?.disconnect();
            roomWidth = undefined;
        }
        watching = follows;
    };

    const writeLatest = ({ name, unit, data, showUnit = true }: SparklineOptions): void => {
        const title = `${name} (${unit})`;
        const last = data.at(-1);
        if (!last || data.every(({ value }) => value === null)) {
            latest.replaceChildren('no data');
            root.setAttribute('aria-label', `${title}: no data`);
            return;
        }
        const time = exactLabels([last.time])[0] ?? '';
        if (last.value === null) {
            latest.replaceChildren('missing');
            root.setAttribute('aria-label', `${title}: latest value missing, ${time}`);
            return;
        }
        const number = span(formatValue(last.value));
        // 桁の途中で折り返すと、別の値に読める。
        Object.assign(number.style, { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' });
        const unitText = span(unit);
        Object.assign(unitText.style, { fontSize: '0.8em', overflowWrap: 'anywhere' });
        latest.replaceChildren(number, ...(showUnit ? [' ', unitText] : []));
        root.setAttribute('aria-label', `${title}: latest ${number.textContent}, ${time}`);
    };

    // 幅が変わると線だけを描き直すので、設定はここで読み切る。後から読むと、アプリが配列や行を書き換えた場合に、
    // 線と最新の値が食い違う。
    const apply = (next: SparklineOptions): void => {
        const { width, height = DEFAULT_HEIGHT, color = FIRST_COLOR } = next;
        shown = { place: planSparkline(next), width, height, color };
        writeLatest(next);
        fitRoom();
        redraw();
    };

    container.append(root);
    apply(options);

    return {
        update: (next) => {
            if (destroyed) throw new Error('This chart was destroyed. Create a new chart instead of updating it.');
            assertSparklineOptions(next);
            apply(next);
        },
        destroy: () => {
            if (destroyed) return;
            destroyed = true;
            observer?.disconnect();
            root.remove();
        },
    };
};
