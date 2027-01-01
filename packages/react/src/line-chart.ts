import { createLineChart, type LineChartOptions, type ObservationInterval } from '@kurabe-charts/core';
import type { ReactElement } from 'react';
import { useChart } from './use-chart.js';

/** The same settings as the options of `createLineChart` in `@kurabe-charts/core`. */
export interface LineChartProps {
    readonly series: LineChartOptions['series'];
    readonly valueAxis: LineChartOptions['valueAxis'];
    readonly timeAxis?: LineChartOptions['timeAxis'] | undefined;
    readonly observationInterval?: ObservationInterval | undefined;
    /** Marks every value where there is room for it. Defaults to `false`. */
    readonly showPoints?: boolean | undefined;
    /** Omit it to follow the width of the parent element. */
    readonly width?: number | undefined;
    readonly height?: number | undefined;
}

/**
 * Draws a line chart with `@kurabe-charts/core`.
 *
 * It renders nothing but an empty `div` on the server and draws in the browser after the first render.
 * Invalid props throw an error during the commit, so an error boundary above the chart can catch it.
 * To recover, render the chart again with valid props, for example by changing the `key` of the boundary.
 */
export function LineChart(props: LineChartProps): ReactElement {
    return useChart(createLineChart, props);
}
