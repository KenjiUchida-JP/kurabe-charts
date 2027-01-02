import { expect, type Inspection } from './chart-page.ts';

// Firefox rounds the horizontal extent of a text outwards to whole pixels, and its text measure differs by a pixel.
export const EDGE_ROUNDING = 2;

type Box = Inspection['texts'][number];

/** How far two texts reach into each other. Texts that do not overlap can be separated along an edge of one of them. */
const overlapDepth = (first: Box, second: Box): number => {
    let depth = Infinity;
    for (const { corners } of [first, second]) {
        const [a, b, c] = corners;
        if (!a || !b || !c) throw new Error('A text box needs four corners.');
        for (const [from, to] of [[a, b], [b, c]] as const) {
            const length = Math.hypot(to.x - from.x, to.y - from.y);
            if (length === 0) continue;
            const along = (box: Box) => box.corners.map(({ x, y }) => (x * (to.x - from.x) + y * (to.y - from.y)) / length);
            const [one, other] = [along(first), along(second)];
            depth = Math.min(depth, Math.min(Math.max(...one), Math.max(...other)) - Math.max(Math.min(...one), Math.min(...other)));
        }
    }
    return depth;
};

const isUpright = ({ corners: [a, b] }: Box): boolean => a?.y === b?.y;

/** Nothing is cut off at an edge or shortened, and no two texts overlap. Legend entries may be shortened when asked. */
export const expectTextsApart = ({ drawing, texts }: Inspection, { allowShortened = false } = {}): void => {
    for (const text of texts) {
        expect(text.left, `left edge of "${text.text}"`).toBeGreaterThanOrEqual(-EDGE_ROUNDING);
        expect(text.right, `right edge of "${text.text}"`).toBeLessThanOrEqual(drawing.width + EDGE_ROUNDING);
        expect(text.top, `top edge of "${text.text}"`).toBeGreaterThanOrEqual(-EDGE_ROUNDING);
        expect(text.bottom, `bottom edge of "${text.text}"`).toBeLessThanOrEqual(drawing.height + EDGE_ROUNDING);
        if (!allowShortened) expect(text.text, 'a text must not be shortened').not.toContain('…');
    }
    texts.forEach((first, index) => {
        for (const second of texts.slice(index + 1)) {
            const overlapX = Math.min(first.right, second.right) - Math.max(first.left, second.left);
            const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
            const overlaps =
                isUpright(first) && isUpright(second)
                    ? overlapX > EDGE_ROUNDING && overlapY > 0.5
                    : overlapDepth(first, second) > 0.5;
            expect(overlaps, `"${first.text}" overlaps "${second.text}"`).toBe(false);
        }
    });
};
