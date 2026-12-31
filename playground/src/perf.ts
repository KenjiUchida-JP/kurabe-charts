import { createLineChart, type LineChart } from '@kurabe-charts/core';
import { installPerf } from './perf-harness.js';

const container = document.querySelector('#chart');
if (!(container instanceof HTMLDivElement)) throw new Error('#chart was not found');

let chart: LineChart | undefined;
const retained: LineChart[] = [];

installPerf({
    mount: (options) => {
        chart = createLineChart(container, options);
    },
    update: (options) => {
        chart?.update(options);
    },
    unmount: () => {
        chart?.destroy();
        chart = undefined;
    },
    cycle: async (first, second, mode, nextFrame) => {
        // The `forget` cycle draws in a container that the page drops without calling `destroy`.
        const own = mode === 'forget' ? container.appendChild(document.createElement('div')) : container;
        const drawn = createLineChart(own, first);
        await nextFrame();
        drawn.update(second);
        await nextFrame();
        if (mode === 'forget') {
            own.remove();
            return;
        }
        drawn.destroy();
        if (mode === 'retain') retained.push(drawn);
    },
});
