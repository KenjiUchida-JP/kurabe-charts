import { timeScale } from './chart-plan.js';
import { periodOf, placeLine, valueExtent, type LineMarks } from './line-plan.js';
import { splitIntoStretches } from './line-segments.js';
import type { SparklineOptions } from './sparkline-options.js';

/** Room between the line and the edges of its drawing, for the dots and the ends of the line. */
const INSET = 3;

/**
 * Reads the rows once, and returns what places the line in a drawing of a size. Neither touches the DOM.
 * A later change of the arrays or the rows does not change the line.
 * The values fill the height from the lowest to the highest one, without zero, as in a line chart.
 */
export const planSparkline = ({ data, observationInterval, breakBefore }: SparklineOptions) => {
    const stretches = splitIntoStretches(data, observationInterval, breakBefore);
    const period = periodOf([{ data }]);
    const start = period.start.getTime();
    const length = period.end.getTime() - start;
    const [minimum, maximum] = valueExtent(stretches);
    return (width: number, height: number): LineMarks => {
        const x = timeScale({ left: INSET, right: Math.max(INSET, width - INSET) }, length);
        const y = (value: number) => height - INSET - ((value - minimum) / (maximum - minimum)) * (height - INSET * 2);
        return placeLine(stretches, (time) => x(time.getTime() - start), y, false);
    };
};
