import { createSparkline, type LinePoint, type ObservationInterval, type SparklineOptions } from '@kurabe-charts/core';
import type { ReactElement } from 'react';
import { useDrawing } from './use-chart.js';

/** The same settings as the options of `createSparkline` in `@kurabe-charts/core`. */
export interface SparklineProps {
    /** Name of the line, such as the name of the table row. It is not shown. Assistive technology reads it. */
    readonly name: string;
    readonly unit: string;
    /** The last row is the latest value. */
    readonly data: readonly LinePoint[];
    readonly breakBefore?: readonly Date[] | undefined;
    readonly observationInterval?: ObservationInterval | undefined;
    readonly color?: string | undefined;
    /** Writes the unit after the latest value. Defaults to `true`. */
    readonly showUnit?: boolean | undefined;
    /** Width of the line. Omit it to draw 96 pixels, or fewer where the parent element has less room. */
    readonly width?: number | undefined;
    readonly height?: number | undefined;
}

/**
 * Draws a sparkline with `@kurabe-charts/core`: a small line without axes, followed by its latest value.
 * It renders nothing but an empty `div` on the server, and invalid props throw during the commit, as in `LineChart`.
 */
export function Sparkline({
    name,
    unit,
    data,
    breakBefore,
    observationInterval,
    color,
    showUnit,
    width,
    height,
}: SparklineProps): ReactElement {
    return useDrawing(
        createSparkline,
        (): SparklineOptions => ({
            name,
            unit,
            data,
            ...(breakBefore !== undefined && { breakBefore }),
            ...(observationInterval !== undefined && { observationInterval }),
            ...(color !== undefined && { color }),
            ...(showUnit !== undefined && { showUnit }),
            ...(width !== undefined && { width }),
            ...(height !== undefined && { height }),
        }),
        [name, unit, data, breakBefore, observationInterval, color, showUnit, width, height],
    );
}
