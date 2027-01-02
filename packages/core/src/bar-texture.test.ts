import { describe, expect, it } from 'vitest';
import { texturePath } from './bar-texture.js';
import { SERIES_STYLES } from './series-style.js';

/** End points of the strokes after the outline. */
const strokesOf = (path: string) =>
    [...path.slice(path.indexOf('z') + 1).matchAll(/M([-\d.]+),([-\d.]+)(?:L([-\d.]+),([-\d.]+)|h([-\d.]+)|v([-\d.]+))/g)].map(
        ([, x = '', y = '', toX, toY, across, down]) => {
            const [fromX, fromY] = [Number(x), Number(y)];
            return [
                { x: fromX, y: fromY },
                { x: toX === undefined ? fromX + Number(across ?? 0) : Number(toX), y: toY === undefined ? fromY + Number(down ?? 0) : Number(toY) },
            ] as const;
        },
    );

describe('textures of the bars', () => {
    it('are different for every series, and the first one is a solid bar', () => {
        const textures = SERIES_STYLES.map(({ texture }) => texture);
        expect(new Set(textures).size).toBe(SERIES_STYLES.length);
        expect(textures[0]).toBeUndefined();
    });

    it.each(['/', '\\', '-', '|'])('draw strokes in the direction of %s inside the bar, whatever its size', (direction) => {
        for (const [width, height] of [[2, 2], [2, 200], [7, 3], [12, 12], [48, 1.5], [40, 90]] as const) {
            const bar = { x: 30, y: 50, width, height };
            const strokes = strokesOf(texturePath(bar, direction));

            expect(strokes.length).toBeGreaterThan(0);
            for (const [from, to] of strokes) {
                for (const { x, y } of [from, to]) {
                    expect(x).toBeGreaterThanOrEqual(30 - 0.01);
                    expect(x).toBeLessThanOrEqual(30 + width + 0.01);
                    expect(y).toBeGreaterThanOrEqual(50 - 0.01);
                    expect(y).toBeLessThanOrEqual(50 + height + 0.01);
                }
                const [dx, dy] = [to.x - from.x, to.y - from.y];
                if (direction === '-') expect(dy).toBe(0);
                if (direction === '|') expect(dx).toBe(0);
                if (direction === '/') expect(dx).toBeCloseTo(-dy, 1);
                if (direction === '\\') expect(dx).toBeCloseTo(dy, 1);
            }
        }
    });

    it('draw the outline inside the bar, and nothing else without directions', () => {
        expect(texturePath({ x: 10, y: 20, width: 6, height: 30 }, '')).toBe('M10.5,20.5h5v29h-5z');
    });
});
