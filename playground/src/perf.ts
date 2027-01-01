import {
    createBarChart,
    createComboChart,
    createLineChart,
    createSparkline,
    type Sparkline,
} from '@kurabe-charts/core';
import type { Scene } from './perf-data.js';
import { installPerf } from './perf-harness.js';
import { tableCells } from './perf-table.js';

const container = document.querySelector('#chart');
if (!(container instanceof HTMLDivElement)) throw new Error('#chart was not found');

interface Handle {
    readonly update: (scene: Scene) => void;
    readonly destroy: () => void;
}

const draw = (target: Element, scene: Scene): Handle => {
    const other = () => new Error('An update keeps the kind of the scene.');
    switch (scene.kind) {
        case 'line': {
            const chart = createLineChart(target, scene.options);
            return {
                update: (next) => {
                    if (next.kind !== 'line') throw other();
                    chart.update(next.options);
                },
                destroy: chart.destroy,
            };
        }
        case 'bar': {
            const chart = createBarChart(target, scene.options);
            return {
                update: (next) => {
                    if (next.kind !== 'bar') throw other();
                    chart.update(next.options);
                },
                destroy: chart.destroy,
            };
        }
        case 'combo': {
            const chart = createComboChart(target, scene.options);
            return {
                update: (next) => {
                    if (next.kind !== 'combo') throw other();
                    chart.update(next.options);
                },
                destroy: chart.destroy,
            };
        }
        case 'sparklines': {
            const cells = tableCells(target, scene.rows.length);
            const charts: Sparkline[] = scene.rows.map((row, index) => createSparkline(cells[index] as Element, row));
            return {
                update: (next) => {
                    if (next.kind !== 'sparklines') throw other();
                    next.rows.forEach((row, index) => charts[index]?.update(row));
                },
                destroy: () => {
                    for (const chart of charts) chart.destroy();
                },
            };
        }
    }
};

let chart: Handle | undefined;
const retained: Handle[] = [];

installPerf({
    host: (scene) => {
        if (scene.kind === 'sparklines') tableCells(container, scene.rows.length);
    },
    mount: (scene) => {
        chart = draw(container, scene);
    },
    update: (scene) => {
        chart?.update(scene);
    },
    unmount: () => {
        chart?.destroy();
        chart = undefined;
    },
    cycle: async (first, second, mode, nextFrame, interact) => {
        // The `forget` cycle draws in a container that the page drops without calling `destroy`.
        const own = mode === 'forget' ? container.appendChild(document.createElement('div')) : container;
        const drawn = draw(own, first);
        await nextFrame();
        interact(own);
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
