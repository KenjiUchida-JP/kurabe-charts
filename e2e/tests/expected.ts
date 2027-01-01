import { expect } from '@playwright/test';
import type { DataKey, Inspection, SeriesDataKey } from './chart-page.ts';

interface Observation {
    readonly time: number;
    readonly value: number | null;
}

interface ExpectedLine {
    readonly name: string;
    readonly observations: readonly Observation[];
    /** Whether a month without a row cuts the line. */
    readonly monthly: boolean;
    /** Times before which the line is cut. */
    readonly breaks?: readonly number[];
}

interface Expectation extends ExpectedLine {
    readonly unit: string;
}

const monthly = (year: number, values: readonly (number | null)[], skipMonths: readonly number[] = []): Observation[] =>
    values.flatMap((value, month) => (skipMonths.includes(month) ? [] : [{ time: Date.UTC(year, month, 1), value }]));

// The values are written out again here, so that a change in the playground is noticed by the tests.
export const expectations: Readonly<Record<DataKey, Expectation>> = {
    revenue: {
        name: 'Revenue',
        unit: 'million yen',
        monthly: false,
        observations: monthly(
            2024,
            Array.from({ length: 24 }, (_, month) => Math.round(1200 + month * 18 + 140 * Math.sin(month / 2))),
        ),
    },
    margin: {
        name: 'Margin',
        unit: '%',
        monthly: false,
        observations: monthly(2025, [4.2, 3.1, 1.4, -0.8, -2.5, -1.2, 0.6, 2.9, 4.8, 5.3, 6.1, 5.7]),
    },
    gaps: {
        name: 'Margin with gaps',
        unit: '%',
        monthly: true,
        // March, September and November are missing values, and May has no row. April, October and December stand alone.
        observations: monthly(2025, [4.2, 3.1, null, -0.8, null, -1.2, 0.6, 2.9, null, 5.3, null, 5.7], [4]),
    },
    irregular: {
        name: 'Irregular observations',
        unit: 'million yen',
        monthly: false,
        observations: [
            { time: Date.UTC(2025, 0, 1), value: 1200 },
            { time: Date.UTC(2025, 1, 15), value: 1260 },
            { time: Date.UTC(2025, 5, 1), value: 1190 },
            { time: Date.UTC(2025, 5, 20), value: 1310 },
            { time: Date.UTC(2025, 11, 1), value: 1280 },
        ],
    },
    large: {
        name: 'Large values',
        unit: 'yen',
        monthly: false,
        observations: monthly(2025, [
            48_210_000_000, 52_900_000_000, 61_350_000_000, 58_040_000_000, 73_660_000_000, 69_120_000_000,
            81_470_000_000, 94_500_000_000, 88_230_000_000, 102_780_000_000, 97_310_000_000, 115_960_000_000,
        ]),
    },
    empty: {
        name: 'Nothing observed',
        unit: '%',
        monthly: true,
        observations: monthly(2025, [null, null, null]),
    },
};

const line = (name: string, observations: readonly Observation[]): ExpectedLine => ({ name, observations, monthly: false });

const decade = (
    base: number,
    swing: number,
    phase: number,
    { missing = [], absent = [] }: { missing?: readonly number[]; absent?: readonly number[] } = {},
): Observation[] =>
    monthly(
        2016,
        Array.from({ length: 120 }, (_, month) =>
            missing.includes(month) ? null : Math.round(base + month * 1.4 + swing * Math.sin(month / 9 + phase) + 5 * Math.sin(month * 1.7 + phase)),
        ),
        absent,
    );

/** The series of the datasets with more than one, by id. */
export const seriesExpectations: Readonly<Record<SeriesDataKey, { readonly unit: string; readonly lines: Readonly<Record<string, ExpectedLine>> }>> = {
    regions: {
        unit: 'million yen',
        lines: Object.fromEntries(
            ['North', 'East', 'South', 'West', 'Central', 'Islands', 'Overseas'].map((name, index) => [
                name.toLowerCase(),
                line(
                    name,
                    monthly(
                        2024,
                        Array.from({ length: 24 }, (_, month) =>
                            // The value between two missing ones stands alone, in another month for each series.
                            [3 + index * 2, 5 + index * 2].includes(month)
                                ? null
                                : Math.round(820 - index * 90 + 70 * Math.sin(month / 3 + index * 1.7) + month * (index - 3)),
                        ),
                    ),
                ),
            ]),
        ),
    },
    mixed: {
        unit: '%',
        lines: {
            monthly: line('Monthly', monthly(2025, [4.2, 3.1, null, 2.8, null, 1.2, 0.6, 2.9, 3.4, null, 5.3, 5.7])),
            quarterly: line('Quarterly', [
                { time: Date.UTC(2025, 1, 15), value: 1.5 },
                { time: Date.UTC(2025, 4, 15), value: 2.4 },
                { time: Date.UTC(2025, 7, 15), value: -1.1 },
                { time: Date.UTC(2025, 10, 15), value: 0.4 },
            ]),
            'since-june': line('Since June', monthly(2025, [0, 0, 0, 0, 0, -2.2, -1.4, -2.6, null, -0.5, null, 0.3], [0, 1, 2, 3, 4])),
            planned: line('Planned', monthly(2025, [null, null, null])),
        },
    },
    breaks: {
        unit: 'million yen',
        lines: {
            redefined: {
                ...line('Redefined', monthly(2025, [520, 545, 560, 410, 430, 425, 450, 470, 610, 630, null, 655])),
                breaks: [Date.UTC(2025, 2, 15), Date.UTC(2025, 7, 1), Date.UTC(2025, 8, 1)],
            },
            unchanged: line('Unchanged', monthly(2025, [300, 310, 305, 320, 335, 330, 345, 350, 360, 355, 370, 380])),
        },
    },
    decade: {
        unit: 'million yen',
        lines: {
            decade: {
                name: 'Ten years',
                monthly: true,
                observations: decade(500, 60, 0, { missing: [36, 38, 40, 42, 44, 46, 57], absent: [92] }),
                breaks: [Date.UTC(2018, 3, 1)],
            },
        },
    },
    'decade-regions': {
        unit: 'million yen',
        lines: {
            north: { name: 'North', monthly: true, observations: decade(640, 35, 2) },
            south: { name: 'South', monthly: true, observations: decade(500, 50, 0, { missing: [73] }), breaks: [Date.UTC(2018, 3, 1)] },
            east: { name: 'East', monthly: true, observations: decade(380, 40, 4, { absent: [54] }) },
        },
    },
};

const monthIndex = (time: number): number => new Date(time).getUTCFullYear() * 12 + new Date(time).getUTCMonth();

/** Splits the observations where the line must be cut: at a missing value, at a month without a row if it is monthly, and at a break. */
export const stretchesOf = ({ observations, monthly: isMonthly, breaks = [] }: ExpectedLine): Observation[][] => {
    const stretches: Observation[][] = [];
    let previous: Observation | undefined;
    for (const observation of observations) {
        if (observation.value === null) {
            previous = undefined;
            continue;
        }
        const since = previous?.time;
        const continues =
            since !== undefined &&
            (!isMonthly || monthIndex(observation.time) - monthIndex(since) === 1) &&
            !breaks.some((time) => time > since && time <= observation.time);
        if (!continues) stretches.push([]);
        stretches.at(-1)?.push(observation);
        previous = observation;
    }
    return stretches;
};

/** Reads the date that a tick label stands for. Labels are ISO 8601 dates, shortened to the year or the month. */
const timeOf = (label: string): number => {
    const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(label);
    if (!match) throw new Error(`Unexpected time label: ${label}`);
    return Date.UTC(Number(match[1]), Number(match[2] ?? '1') - 1, Number(match[3] ?? '1'));
};

const valueOf = (label: string): number => Number(label.replace('\u2212', '-').replaceAll(',', ''));

/** A straight line through the first and the last tick, which every other tick must lie on. */
const fit = (ticks: readonly { readonly at: number; readonly position: number }[]) => {
    const [first, last] = [ticks[0], ticks.at(-1)];
    if (!first || !last || first.at === last.at) throw new Error('Two different ticks are needed to read positions.');
    const slope = (last.position - first.position) / (last.at - first.at);
    const positionOf = (at: number) => first.position + (at - first.at) * slope;
    for (const tick of ticks) expect(tick.position, `tick at ${String(tick.at)}`).toBeCloseTo(positionOf(tick.at), 1);
    return positionOf;
};

const valueTexts = ({ texts }: Inspection) => texts.filter(({ kind }) => kind === 'value');

/** Turns a value into a coordinate, as the labels of the value axis show it. */
export const readValueScale = (inspection: Inspection) => fit(valueTexts(inspection).map(({ text, y }) => ({ at: valueOf(text), position: y })));

export const readScales = (inspection: Inspection) => {
    const times = inspection.texts.filter(({ kind }) => kind === 'time');
    const values = valueTexts(inspection);
    return {
        times,
        values,
        x: fit(times.map(({ text, x }) => ({ at: timeOf(text), position: x }))),
        y: readValueScale(inspection),
        timeOf,
    };
};
