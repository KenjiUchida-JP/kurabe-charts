import { BarChart, LineChart } from '@kurabe-charts/react';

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
