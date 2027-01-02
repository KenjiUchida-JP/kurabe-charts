import { createBarChart, type BarChartOptions } from '@kurabe-charts/core';
import type { ReactElement } from 'react';
import { useChart } from './use-chart.js';

/** The same settings as the options of `createBarChart` in `@kurabe-charts/core`. */
export interface BarChartProps {
    readonly series: BarChartOptions['series'];
    readonly valueAxis: BarChartOptions['valueAxis'];
    readonly timeAxis?: BarChartOptions['timeAxis'] | undefined;
    /** The calendar period to show, the same for every series. Omit it to show all rows. */
    readonly timeRange?: BarChartOptions['timeRange'] | undefined;
    readonly observationInterval?: BarChartOptions['observationInterval'] | undefined;
    /** Shows the exact values under the pointer and for the keyboard. Defaults to `true`. */
    readonly tooltip?: boolean | undefined;
    /** Omit it to follow the width of the parent element. */
    readonly width?: number | undefined;
    readonly height?: number | undefined;
}

/**
 * Draws a bar chart with `@kurabe-charts/core`.
 *
 * It renders nothing but an empty `div` on the server and draws in the browser after the first render.
 * Invalid props throw an error during the commit, so an error boundary above the chart can catch it.
 * To recover, render the chart again with valid props, for example by changing the `key` of the boundary.
 */
export function BarChart(props: BarChartProps): ReactElement {
    return useChart(createBarChart, props);
}
