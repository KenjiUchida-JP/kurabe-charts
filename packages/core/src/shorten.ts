/** Splits a text into what readers see as single characters, such as a joined emoji. */
const split = (text: string): string[] => Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);

/**
 * Shortens a text until it fits, with an ellipsis in place of its end or of its start.
 * At least the ellipsis remains, however narrow the space is.
 */
export const shorten = (
    text: string,
    maxWidth: number,
    measure: (text: string) => number,
    removed: 'end' | 'start' = 'end',
): string => {
    if (measure(text) <= maxWidth) return text;
    const characters = split(text);
    const keep = (length: number) =>
        removed === 'end'
            ? `${characters.slice(0, length).join('')}…`
            : `…${characters.slice(characters.length - length).join('')}`;
    let shortest = 0;
    let longest = characters.length - 1;
    while (shortest < longest) {
        const middle = Math.ceil((shortest + longest) / 2);
        if (measure(keep(middle)) <= maxWidth) shortest = middle;
        else longest = middle - 1;
    }
    return keep(shortest);
};

/** Shortens a text that starts like others, so that the part where it starts to differ from them stays visible. */
export const shortenAmong = (
    text: string,
    others: readonly string[],
    maxWidth: number,
    measure: (text: string) => number,
): string => {
    const characters = split(text);
    const sharedWith = (other: string) => {
        const compared = split(other);
        const difference = characters.findIndex((character, index) => character !== compared[index]);
        return difference === -1 ? characters.length : difference;
    };
    const different = characters.slice(Math.max(...others.map(sharedWith))).join('');
    const ending = shorten(text, maxWidth, measure, 'start');
    return ending.length > different.length ? ending : shorten(`…${different}`, maxWidth, measure);
};
