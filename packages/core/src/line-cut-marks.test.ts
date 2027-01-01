import { describe, expect, it } from 'vitest';
import type { LineChartOptions, LinePoint, LineSeries } from './line-options.js';
import { planLineChart } from './line-plan.js';

const measureText = (text: string) => text.length * 7;
const narrow = { width: 320, height: 320 };

const month = (index: number) => new Date(Date.UTC(2016, index, 1));

/** Ten years of months. Neighbouring values differ too little to separate them from top to bottom. */
const decade = ({
    missing = [],
    absent = [],
    rise = 1,
}: { missing?: readonly number[]; absent?: readonly number[]; rise?: number } = {}): LinePoint[] =>
    Array.from({ length: 120 }, (_, index) => ({ time: month(index), value: missing.includes(index) ? null : 500 + index * rise })).filter(
        (_, index) => !absent.includes(index),
    );

const chartOf = (...series: readonly Omit<LineSeries, 'id' | 'name'>[]): LineChartOptions => ({
    series: series.map((item, index) => ({ id: `s${String(index)}`, name: `Series ${String(index)}`, ...item })),
    valueAxis: { unit: 'million yen' },
    observationInterval: 'month',
});

const planned = (options: LineChartOptions, size = narrow) => planLineChart(options, size, measureText);

/** Ends of the stretches and the values that stand alone, from left to right. */
const pieces = ({ path, isolated }: ReturnType<typeof planned>['series'][number]) =>
    [
        ...path
            .split('M')
            .filter(Boolean)
            .map((stretch) => {
                const vertices = stretch.split('L').map((vertex) => {
                    const [x = NaN, y = NaN] = vertex.split(',').map(Number);
                    return { x, y };
                });
                return { first: vertices[0]!, last: vertices.at(-1)! };
            }),
        ...isolated.map((point) => ({ first: point, last: point })),
    ].sort((a, b) => a.first.x - b.first.x);

/** Places between two neighbouring pieces, which are where the line is cut. */
const cuts = (series: ReturnType<typeof planned>['series'][number]) => {
    const all = pieces(series);
    return all.slice(1).map((piece, index) => {
        const { last } = all[index]!;
        return {
            x: (last.x + piece.first.x) / 2,
            y: (last.y + piece.first.y) / 2,
            length: Math.hypot(piece.first.x - last.x, piece.first.y - last.y),
        };
    });
};

describe('marks for cuts that are too narrow to see', () => {
    it.each([
        ['a time of breakBefore', { data: decade(), breakBefore: [month(40)] }],
        ['a missing value', { data: decade({ missing: [40] }) }],
        ['a month without a row', { data: decade({ absent: [40] }) }],
    ])('marks the cut made by %s, halfway between the values on both sides', (_, series) => {
        const [line] = planned(chartOf(series)).series;
        const [cut] = cuts(line!);

        expect(cut?.length).toBeLessThan(8);
        expect(line?.cutMarks).toHaveLength(1);
        expect(line?.cutMarks[0]?.x).toBeCloseTo(cut!.x, 2);
        expect(line?.cutMarks[0]?.y).toBeCloseTo(cut!.y, 2);
    });

    it('does not move or fill in any value', () => {
        const [line] = planned(chartOf({ data: decade({ missing: [40] }) })).series;
        const { plot } = planned(chartOf({ data: decade({ missing: [40] }) }));
        const drawn = line!.path
            .split(/[ML]/)
            .filter(Boolean)
            .map((vertex) => Number(vertex.split(',')[0]));
        const first = month(0).getTime();
        const length = month(119).getTime() - first;

        expect(drawn).toHaveLength(119);
        const expected = decade({ missing: [40] })
            .filter(({ value }) => value !== null)
            .map(({ time }) => plot.left + ((time.getTime() - first) / length) * (plot.right - plot.left));
        drawn.forEach((x, index) => expect(x).toBeCloseTo(expected[index]!, 2));
    });

    it('marks nothing where the cut can be seen', () => {
        const data = decade({ missing: [40] }).slice(24, 60);
        const [line] = planned(chartOf({ data, breakBefore: [month(50)] }), { width: 640, height: 320 }).series;

        expect(cuts(line!)).toHaveLength(2);
        expect(line?.cutMarks).toEqual([]);
    });

    it('marks nothing where the values on both sides are far apart from top to bottom', () => {
        const data = decade().map(({ time }, index) => ({ time, value: index < 40 ? 100 : 500 }));
        const [line] = planned(chartOf({ data, breakBefore: [month(40)] })).series;

        expect(cuts(line!)[0]?.length).toBeGreaterThan(8);
        expect(line?.cutMarks).toEqual([]);
    });

    it('marks only the series that is cut', () => {
        const plan = planned(chartOf({ data: decade() }, { data: decade(), breakBefore: [month(40)] }));

        expect(plan.series.map(({ cutMarks }) => cutMarks.length)).toEqual([0, 1]);
    });

    it('marks nothing for rows that are missing before the first value or after the last one', () => {
        const [line] = planned(chartOf({ data: decade({ missing: [0, 1, 119] }) })).series;

        expect(line?.cutMarks).toEqual([]);
    });

    it('gives each of two cuts that are a few months apart its own mark', () => {
        const [line] = planned(chartOf({ data: decade({ rise: 0 }), breakBefore: [month(40), month(44)] })).series;
        const [first, second] = cuts(line!);

        expect(second!.x - first!.x).toBeLessThan(10);

        expect(line?.cutMarks).toHaveLength(2);
    });

    it('marks both sides of a value that stands alone, whose symbol would hide the cuts', () => {
        const [line] = planned(chartOf({ data: decade({ missing: [30, 32], rise: 0 }) })).series;
        const [before, after] = cuts(line!);

        expect(line?.cutMarks).toHaveLength(2);
        expect(line?.cutMarks[0]?.x).toBeCloseTo(before!.x, 2);
        expect(line?.cutMarks[1]?.x).toBeCloseTo(after!.x, 2);
    });

    // 5 年の月次では隣り合う値が約 4.5 px 離れ、線の端と孤立した値の間は約 9 px になる。
    it('marks nothing next to a value that stands alone once the background shows around its symbol', () => {
        const data = decade({ missing: [30, 32], rise: 0 }).slice(0, 60);
        const [line] = planned(chartOf({ data })).series;

        expect(cuts(line!).map(({ length }) => length > 8 && length < 11)).toEqual([true, true]);
        expect(line?.cutMarks).toEqual([]);
    });

    it('lets cuts that follow each other within 4 px share a mark, so that no cut is left without one', () => {
        const everyMonth = Array.from({ length: 12 }, (_, index) => month(30 + index));
        const [line] = planned(chartOf({ data: decade({ rise: 0 }), breakBefore: everyMonth })).series;
        const marks = line!.cutMarks;
        const hidden = cuts(line!).filter(({ length }) => length < 8);

        expect(hidden).toHaveLength(12);
        expect(marks.length).toBeLessThan(12);
        marks.slice(1).forEach(({ x, y }, index) => {
            expect(Math.hypot(x - marks[index]!.x, y - marks[index]!.y)).toBeGreaterThanOrEqual(4);
        });
        for (const cut of hidden) {
            expect(Math.min(...marks.map(({ x, y }) => Math.hypot(x - cut.x, y - cut.y)))).toBeLessThan(4);
        }
    });
});
