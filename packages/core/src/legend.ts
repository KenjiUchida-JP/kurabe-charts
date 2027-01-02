import { shorten, shortenAmong } from './shorten.js';

export const LEGEND_ROW_HEIGHT = 18;
const ENTRY_GAP = 20;

interface LegendEntry {
    readonly name: string;
    /** Added to the name, and stays readable when the name is shortened. */
    readonly note: string;
    /** Start of the name, after the sample of how the series is drawn. */
    readonly textX: number;
}

export interface Legend {
    readonly rows: number;
    /** Width that an entry needs at least, with nothing but an ellipsis left of its name. */
    readonly minWidth: number;
    /** One per entry, in the same order. */
    readonly items: readonly { readonly label: string; readonly x: number; readonly row: number }[];
}

/**
 * Places the entries from left to right, and starts a new row when the next one does not fit.
 * Each entry starts with a sample of how the series is drawn, and its name follows.
 */
export const layoutLegend = (
    entries: readonly LegendEntry[],
    width: number,
    measure: (text: string) => number,
): Legend => {
    // 注記は名前とつなげて測る。ブラウザは文字列の先頭の空白を幅に含めない。
    const labelOf = (name: string, { note }: LegendEntry) => `${name}${note}`;
    const measureFor = (entry: LegendEntry) => (name: string) => measure(labelOf(name, entry));
    const shortened = entries.map((entry) => shorten(entry.name, width - entry.textX, measureFor(entry)));
    // 残った書き出しがほかの名前とも一致すると、どの系列か分からないので、代わりに違いの出る部分を残す。
    const names = entries.map((entry, index) => {
        const short = shortened[index] ?? '';
        const start = short.slice(0, -1);
        if (short === entry.name || start === '') return short;
        const lookalikes = entries.map(({ name }) => name).filter((name) => name !== entry.name && name.startsWith(start));
        return lookalikes.length === 0 ? short : shortenAmong(entry.name, lookalikes, width - entry.textX, measureFor(entry));
    });

    let right = 0;
    let row = 0;
    const items = entries.map((entry, index) => {
        const label = labelOf(names[index] ?? '', entry);
        const entryWidth = entry.textX + measure(label);
        if (right > 0 && right + ENTRY_GAP + entryWidth > width) {
            row += 1;
            right = 0;
        }
        const x = right > 0 ? right + ENTRY_GAP : 0;
        right = x + entryWidth;
        return { label, x, row };
    });
    const minWidth = Math.max(...entries.map((entry) => entry.textX + measureFor(entry)('…')));
    return { rows: row + 1, minWidth, items };
};
