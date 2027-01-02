import type { Bar } from './bar-plan.js';

const STROKE_DISTANCE = 5;

const text = (value: number): string => String(Math.round(value * 100) / 100);
const moveTo = (x: number, y: number): string => `M${text(x)},${text(y)}`;

/** Offsets of strokes at an even distance, with the same space before the first and after the last. */
const offsetsIn = (length: number): number[] => {
    const count = Math.max(1, Math.floor(length / STROKE_DISTANCE));
    return Array.from({ length: count }, (_, index) => (length - (count - 1) * STROKE_DISTANCE) / 2 + index * STROKE_DISTANCE);
};

/**
 * Path of the outline of a bar and of the strokes that fill it, for strokes of 1 px.
 * Each direction is the character that looks like the stroke (see `SeriesStyle`). Nothing reaches beyond the bar.
 */
export const texturePath = ({ x, y, width, height }: Bar, directions: string): string => {
    const [innerWidth, innerHeight] = [width - 1, height - 1];
    const outline = `${moveTo(x + 0.5, y + 0.5)}h${text(innerWidth)}v${text(innerHeight)}h${text(-innerWidth)}z`;
    const strokes = Array.from(directions, (direction) => {
        if (direction === '-') return offsetsIn(height).map((offset) => `${moveTo(x, y + offset)}h${text(width)}`);
        if (direction === '|') return offsetsIn(width).map((offset) => `${moveTo(x + offset, y)}v${text(height)}`);
        return offsetsIn(width + height).map((offset) => {
            // 左下から右上への線を、棒の左端からの距離で切り取る。逆向きの線は左右を入れ替える。
            const [start, end] = [Math.max(0, offset - height), Math.min(width, offset)];
            const across = (distance: number) => (direction === '/' ? x + distance : x + width - distance);
            return `${moveTo(across(start), y + offset - start)}L${text(across(end))},${text(y + offset - end)}`;
        });
    });
    return [outline, ...strokes.flat()].join('');
};
