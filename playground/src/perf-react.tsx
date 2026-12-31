import { LineChart } from '@kurabe-charts/react';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { installPerf } from './perf-harness.js';
import type { LineChartOptions } from '@kurabe-charts/core';

const container = document.querySelector('#chart');
if (!(container instanceof HTMLDivElement)) throw new Error('#chart was not found');

const root = createRoot(container);
const retained: Root[] = [];

const chartOf = (options: LineChartOptions) =>
    createElement(LineChart, {
        series: options.series,
        valueAxis: options.valueAxis,
        ...(options.observationInterval && { observationInterval: options.observationInterval }),
    });

const render = (options: LineChartOptions | null): void => {
    flushSync(() => {
        root.render(options && chartOf(options));
    });
};

installPerf({
    mount: render,
    update: render,
    unmount: () => {
        render(null);
    },
    cycle: async (first, second, mode, nextFrame) => {
        // The `retain` and `forget` cycles use a root of their own and never unmount it.
        const leaking = mode !== 'normal';
        const own = leaking ? container.appendChild(document.createElement('div')) : container;
        const cycleRoot = leaking ? createRoot(own) : root;
        flushSync(() => {
            cycleRoot.render(chartOf(first));
        });
        await nextFrame();
        flushSync(() => {
            cycleRoot.render(chartOf(second));
        });
        await nextFrame();
        if (mode === 'normal') {
            render(null);
            return;
        }
        own.remove();
        if (mode === 'retain') retained.push(cycleRoot);
    },
});
