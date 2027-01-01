import { shorten, shortenAmong } from './shorten.js';

/** Length of the piece of line that an entry starts with. It shows each dash pattern at least once. */
export const LEGEND_LINE_LENGTH = 34;
/** Center of the symbol, from the start of the entry. */
export const LEGEND_SYMBOL_X = 44;
/** Start of the name, from the start of the entry. */
export const LEGEND_TEXT_X = 54;
export const LEGEND_ROW_HEIGHT = 18;
const ENTRY_GAP = 20;
const NO_DATA = ' (no data)';

interface LegendEntry {
    readonly name: string;
    /** Adds a note to the name, which stays readable when the name is shortened. */
    readonly showNoData: boolean;
}

export interface Legend {
    readonly rows: number;
    /** One per entry, in the same order. */
    readonly items: readonly { readonly label: string; readonly x: number; readonly row: number }[];
}

/** Places the entries from left to right, and starts a new row when the next one does not fit. */
export const layoutLegend = (entries: readonly LegendEntry[], width: number, measure: (text: string) => number): Legend => {
    const space = width - LEGEND_TEXT_X;
    // 注記は名前とつなげて測る。ブラウザは文字列の先頭の空白を幅に含めない。
    const labelOf = (name: string, { showNoData }: LegendEntry) => (showNoData ? `${name}${NO_DATA}` : name);
    const measureFor = (entry: LegendEntry) => (name: string) => measure(labelOf(name, entry));
    const shortened = entries.map((entry) => shorten(entry.name, space, measureFor(entry)));
    // 書き出しが同じ名前は、末尾を省くと同じ文字になり、どの線か分からなくなる。
    const names = entries.map((entry, index) => {
        const lookalikes = entries.filter(({ name }, other) => name !== entry.name && shortened[other] === shortened[index]);
        if (lookalikes.length === 0) return shortened[index] ?? '';
        return shortenAmong(entry.name, lookalikes.map(({ name }) => name), space, measureFor(entry));
    });

    let right = 0;
    let row = 0;
    const items = entries.map((entry, index) => {
        const label = labelOf(names[index] ?? '', entry);
        const entryWidth = LEGEND_TEXT_X + measure(label);
        if (right > 0 && right + ENTRY_GAP + entryWidth > width) {
            row += 1;
            right = 0;
        }
        const x = right > 0 ? right + ENTRY_GAP : 0;
        right = x + entryWidth;
        return { label, x, row };
    });
    return { rows: row + 1, items };
};
