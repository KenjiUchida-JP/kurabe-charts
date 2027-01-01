import {
    createLineChart,
    type LineChart as CoreLineChart,
    type LineChartOptions,
    type ObservationInterval,
} from '@kurabe-charts/core';
import { createElement, useLayoutEffect, useRef, type ReactElement } from 'react';

/** The same settings as the options of `createLineChart` in `@kurabe-charts/core`. */
export interface LineChartProps {
    readonly series: LineChartOptions['series'];
    readonly valueAxis: LineChartOptions['valueAxis'];
    readonly timeAxis?: LineChartOptions['timeAxis'] | undefined;
    readonly observationInterval?: ObservationInterval | undefined;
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
export function LineChart({
    series,
    valueAxis,
    timeAxis,
    observationInterval,
    width,
    height,
}: LineChartProps): ReactElement {
    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<CoreLineChart | null>(null);

    // A layout effect draws before the browser paints, so the empty `div` is never shown on its own.
    useLayoutEffect(() => {
        const container = containerRef.current;
        if (container === null) return;
        const options: LineChartOptions = {
            series,
            valueAxis,
            ...(timeAxis !== undefined && { timeAxis }),
            ...(observationInterval !== undefined && { observationInterval }),
            ...(width !== undefined && { width }),
            ...(height !== undefined && { height }),
        };
        if (chartRef.current === null) chartRef.current = createLineChart(container, options);
        else chartRef.current.update(options);
    }, [series, valueAxis, timeAxis, observationInterval, width, height]);

    // Strict Mode and Offscreen run this cleanup and then draw again, so the chart is created by the effect above.
    useLayoutEffect(
        () => () => {
            chartRef.current?.destroy();
            chartRef.current = null;
        },
        [],
    );

    return createElement('div', { ref: containerRef });
}
