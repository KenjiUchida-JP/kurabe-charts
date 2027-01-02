import { BarChart, LineChart, type TimeRange } from '@kurabe-charts/react';
// @ts-expect-error The functions of core are not part of the React package.
import { createLineChart } from '@kurabe-charts/react';

// The declarations of the package must reject a value of the wrong type. If they are missing or typed as any,
// this directive has nothing to suppress and the type check fails.
export const Misuse = () => (
    // @ts-expect-error `series` must be an array of series.
    <LineChart series="revenue" valueAxis={{ unit: 'million yen' }} />
);

export const MisuseOfBars = () => (
    // @ts-expect-error `observationInterval` must be a calendar month or year.
    <BarChart series={[]} valueAxis={{ unit: 'million yen' }} observationInterval="week" />
);

// @ts-expect-error `TimeRange` takes either years or months.
export const misuseOfTimeRange: TimeRange = { end: new Date('2025-01-01'), years: 1, months: 1 };

export const misuseOfCore: unknown = createLineChart;
