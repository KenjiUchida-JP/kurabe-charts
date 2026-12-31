import { expect } from '@playwright/test';
import type { DataKey, Inspection } from './chart-page.ts';

interface Observation {
    readonly time: number;
    readonly value: number | null;
}

interface Expectation {
    readonly name: string;
    readonly unit: string;
    readonly observations: readonly Observation[];
    /** Whether a month without a row cuts the line. */
    readonly monthly: boolean;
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

const monthIndex = (time: number): number => new Date(time).getUTCFullYear() * 12 + new Date(time).getUTCMonth();

/** Splits the observations where the line must be cut: at a missing value, and at a month without a row if it is monthly. */
export const stretchesOf = ({ observations, monthly: isMonthly }: Expectation): Observation[][] => {
    const stretches: Observation[][] = [];
    let previous: Observation | undefined;
    for (const observation of observations) {
        if (observation.value === null) {
            previous = undefined;
            continue;
        }
        const continues = previous !== undefined && (!isMonthly || monthIndex(observation.time) - monthIndex(previous.time) === 1);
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

export const readScales = (inspection: Inspection) => {
    const times = inspection.texts.filter(({ kind }) => kind === 'time');
    const values = inspection.texts.filter(({ kind }) => kind === 'value');
    return {
        times,
        values,
        x: fit(times.map(({ text, x }) => ({ at: timeOf(text), position: x }))),
        y: fit(values.map(({ text, y }) => ({ at: valueOf(text), position: y }))),
        timeOf,
    };
};
