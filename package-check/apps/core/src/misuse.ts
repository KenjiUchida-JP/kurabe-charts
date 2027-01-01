import { createBarChart, createLineChart } from '@kurabe-charts/core';

// The declarations of the package must reject a value of the wrong type. If they are missing or typed as any,
// this directive has nothing to suppress and the type check fails.
export const misuse = () =>
    // @ts-expect-error `series` must be an array of series.
    createLineChart(document.body, { series: 'revenue', valueAxis: { unit: 'million yen' } });

export const misuseOfBars = () =>
    // @ts-expect-error Bars are not stacked.
    createBarChart(document.body, { series: [], valueAxis: { unit: 'million yen' }, stacked: true });
