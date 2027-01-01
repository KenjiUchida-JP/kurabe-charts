import type { BarChartOptions, ComboChartOptions, LineChartOptions } from '@kurabe-charts/core';
import { createElement, useLayoutEffect, useRef, type ReactElement } from 'react';

type Options = LineChartOptions | BarChartOptions | ComboChartOptions;

/** The options of a chart as props, where an optional one may also be `undefined`. */
export type PropsOf<ChartOptions extends Options> = {
    readonly [Name in keyof ChartOptions]: undefined extends ChartOptions[Name] ? ChartOptions[Name] | undefined : ChartOptions[Name];
};

/**
 * Renders an empty `div` and lets core draw in it. It redraws the chart when one of the props is a new value,
 * and removes the chart with the component. `create` must be the same function at every render.
 */
export const useChart = <ChartOptions extends Options>(
    create: (container: Element, options: ChartOptions) => { update: (options: ChartOptions) => void; destroy: () => void },
    {
        series,
        valueAxis,
        rightValueAxis,
        timeAxis,
        observationInterval,
        showPoints,
        tooltip,
        width,
        height,
    }: PropsOf<ChartOptions> & { readonly rightValueAxis?: ComboChartOptions['rightValueAxis'] | undefined; readonly showPoints?: boolean | undefined },
): ReactElement => {
    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<ReturnType<typeof create> | null>(null);

    // A layout effect draws before the browser paints, so the empty `div` is never shown on its own.
    useLayoutEffect(() => {
        const container = containerRef.current;
        if (container === null) return;
        const options = {
            series,
            valueAxis,
            ...(rightValueAxis !== undefined && { rightValueAxis }),
            ...(timeAxis !== undefined && { timeAxis }),
            ...(observationInterval !== undefined && { observationInterval }),
            ...(showPoints !== undefined && { showPoints }),
            ...(tooltip !== undefined && { tooltip }),
            ...(width !== undefined && { width }),
            ...(height !== undefined && { height }),
        } as ChartOptions;
        if (chartRef.current === null) chartRef.current = create(container, options);
        else chartRef.current.update(options);
    }, [create, series, valueAxis, rightValueAxis, timeAxis, observationInterval, showPoints, tooltip, width, height]);

    // Strict Mode and Offscreen run this cleanup and then draw again, so the chart is created by the effect above.
    useLayoutEffect(
        () => () => {
            chartRef.current?.destroy();
            chartRef.current = null;
        },
        [],
    );

    return createElement('div', { ref: containerRef });
};
