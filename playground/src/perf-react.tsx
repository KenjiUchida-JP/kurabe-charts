import { BarChart, ComboChart, LineChart, Sparkline } from '@kurabe-charts/react';
import { createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Scene } from './perf-data.js';
import { installPerf } from './perf-harness.js';

const container = document.querySelector('#chart');
if (!(container instanceof HTMLDivElement)) throw new Error('#chart was not found');

const root = createRoot(container);
const retained: Root[] = [];

/** The element that draws the scene. `drawn: false` keeps only what the application has without the library. */
const elementOf = (scene: Scene, drawn: boolean): ReactElement | null => {
    if (scene.kind === 'sparklines') {
        return (
            <table>
                <tbody>
                    {scene.rows.map((row) => (
                        <tr key={row.name}>
                            <th>{row.name}</th>
                            <td>{drawn && <Sparkline {...row} />}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }
    if (!drawn) return null;
    if (scene.kind === 'line') return createElement(LineChart, scene.options);
    if (scene.kind === 'bar') return createElement(BarChart, scene.options);
    return createElement(ComboChart, scene.options);
};

const render = (target: Root, element: ReactElement | null): void => {
    flushSync(() => {
        target.render(element);
    });
};

let shown: Scene | undefined;

installPerf({
    host: (scene) => {
        shown = scene;
        render(root, elementOf(scene, false));
    },
    mount: (scene) => {
        shown = scene;
        render(root, elementOf(scene, true));
    },
    update: (scene) => {
        shown = scene;
        render(root, elementOf(scene, true));
    },
    unmount: () => {
        if (shown) render(root, elementOf(shown, false));
    },
    cycle: async (first, second, mode, nextFrame, interact) => {
        // The `retain` and `forget` cycles use a root of their own and never unmount it.
        const leaking = mode !== 'normal';
        const own = leaking ? container.appendChild(document.createElement('div')) : container;
        const cycleRoot = leaking ? createRoot(own) : root;
        render(cycleRoot, elementOf(first, true));
        await nextFrame();
        interact(own);
        render(cycleRoot, elementOf(second, true));
        await nextFrame();
        if (mode === 'normal') {
            render(root, elementOf(first, false));
            return;
        }
        own.remove();
        if (mode === 'retain') retained.push(cycleRoot);
    },
});
