import { LineChart } from '@kurabe-charts/react';

// The declarations of the package must reject a value of the wrong type. If they are missing or typed as any,
// this directive has nothing to suppress and the type check fails.
export const Misuse = () => (
    // @ts-expect-error `series` must be an array of series.
    <LineChart series="revenue" valueAxis={{ unit: 'million yen' }} />
);
