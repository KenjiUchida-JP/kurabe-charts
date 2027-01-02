import { createComboChart, type ComboChartOptions } from '@kurabe-charts/core';
import type { ReactElement } from 'react';
import { useChart } from './use-chart.js';

/** The same settings as the options of `createComboChart` in `@kurabe-charts/core`. */
export interface ComboChartProps {
    readonly series: ComboChartOptions['series'];
    /** The value axis on the left. */
    readonly valueAxis: ComboChartOptions['valueAxis'];
    /** The value axis on the right. It is required when a series uses it. */
    readonly rightValueAxis?: ComboChartOptions['rightValueAxis'] | undefined;
    readonly timeAxis?: ComboChartOptions['timeAxis'] | undefined;
    /** The calendar period to show, the same for every series. Omit it to show all rows. */
    readonly timeRange?: ComboChartOptions['timeRange'] | undefined;
    readonly observationInterval?: ComboChartOptions['observationInterval'] | undefined;
    /** Marks every value of the lines with the symbol of its series. Defaults to `false`. */
    readonly showPoints?: boolean | undefined;
    /** Shows the exact values under the pointer and for the keyboard. Defaults to `true`. */
    readonly tooltip?: boolean | undefined;
    /** Omit it to follow the width of the parent element. */
    readonly width?: number | undefined;
    readonly height?: number | undefined;
}

/**
 * Draws a chart of bars and lines with a value axis on each side with `@kurabe-charts/core`.
 *
 * It renders nothing but an empty `div` on the server and draws in the browser after the first render.
 * Invalid props throw an error during the commit, so an error boundary above the chart can catch it.
 * To recover, render the chart again with valid props, for example by changing the `key` of the boundary.
 */
export function ComboChart(props: ComboChartProps): ReactElement {
    return useChart(createComboChart, props);
}
