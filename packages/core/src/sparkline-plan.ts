import { timeScale } from './chart-plan.js';
import { periodOf, placeLine, valueExtent, type LineMarks } from './line-plan.js';
import { splitIntoStretches } from './line-segments.js';
import type { SparklineOptions } from './sparkline-options.js';

/** Room between the line and the edges of its drawing, for the dots and the ends of the line. */
const INSET = 3;

/**
 * Places the line in a drawing of this size. It does not touch the DOM.
 * The values fill the height from the lowest to the highest one, without zero, as in a line chart.
 */
export const planSparkline = (
    { data, observationInterval, breakBefore }: SparklineOptions,
    width: number,
    height: number,
): LineMarks => {
    const stretches = splitIntoStretches(data, observationInterval, breakBefore);
    const period = periodOf([{ data }]);
    const start = period.start.getTime();
    const x = timeScale({ left: INSET, right: Math.max(INSET, width - INSET) }, period.end.getTime() - start);
    const [minimum, maximum] = valueExtent(stretches);
    const y = (value: number) => height - INSET - ((value - minimum) / (maximum - minimum)) * (height - INSET * 2);
    return placeLine(stretches, (time) => x(time.getTime() - start), y, false);
};
