/** What tells a line apart from the others: its color, and for readers who cannot see colors, its dashes and its symbol. */
export interface LineStyle {
    readonly color: string;
    /** Value of `stroke-dasharray`, or `undefined` for a solid line. */
    readonly dashes: string | undefined;
    /** Path of the symbol, relative to its center, or `undefined` for a circle. It marks the values that stand alone. */
    readonly symbol: string | undefined;
}

// 色は、白と濃い灰色の背景のどちらでも 3:1 以上の明暗差を持ち、色覚の特性によらず隣どうしを区別できる値と順序にしている。
// 破線のすき間はすべて 3 px にそろえる。それより広い途切れは欠損だと分かるようにするためである。
export const LINE_STYLES: readonly LineStyle[] = [
    { color: '#3987e5', dashes: undefined, symbol: undefined },
    { color: '#d95926', dashes: '12 3', symbol: 'm-3.5-3.5h7v7h-7z' },
    { color: '#199e70', dashes: '2 3', symbol: 'm0-5l4.5 8h-9z' },
    { color: '#c98500', dashes: '9 3 2 3', symbol: 'm0-5l5 5l-5 5l-5-5z' },
    { color: '#d55181', dashes: '5 3', symbol: 'm-1.5-5h3v3.5h3.5v3h-3.5v3.5h-3v-3.5h-3.5v-3h3.5z' },
    { color: '#008300', dashes: '9 3 2 3 2 3 2 3', symbol: 'm0 5l-4.5-8h9z' },
    { color: '#9085e9', dashes: '18 3 4 3', symbol: 'm-4.5-2.4l2.1-2.1 2.4 2.4 2.4-2.4 2.1 2.1-2.4 2.4 2.4 2.4-2.1 2.1-2.4-2.4-2.4 2.4-2.1-2.1 2.4-2.4z' },
];

/** More lines than this could not be told apart. */
export const MAX_SERIES = LINE_STYLES.length;

/** Index in `LINE_STYLES` for the id of each series. */
export type StyleAssignment = ReadonlyMap<string, number>;

/** Keeps the styles of the series that were already drawn, and gives the others the first styles that are free. */
export const assignStyles = (series: readonly { readonly id: string }[], previous: StyleAssignment): StyleAssignment => {
    const taken = new Set(series.map(({ id }) => previous.get(id)));
    const free = [...LINE_STYLES.keys()].filter((index) => !taken.has(index));
    return new Map(series.map(({ id }) => [id, previous.get(id) ?? free.shift() ?? 0]));
};
