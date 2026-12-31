import { createLineChart, type LineChart, type LineChartOptions } from '@kurabe-charts/core';
import { datasets, type DatasetKey } from './data.js';

const find = <T extends Element>(selector: string, type: new () => T): T => {
    const element = document.querySelector(selector);
    if (!(element instanceof type)) throw new Error(`${selector} was not found`);
    return element;
};

const container = find('#chart', HTMLDivElement);
const dataSelect = find('select[name="data"]', HTMLSelectElement);
const nameInput = find('input[name="name"]', HTMLInputElement);
const toggle = find('#toggle', HTMLButtonElement);

const currentDataset = () => datasets[dataSelect.value as DatasetKey];

const currentOptions = (): LineChartOptions => {
    const { name, unit, data, observationInterval } = currentDataset();
    return {
        series: [{ id: dataSelect.value, name: nameInput.value || name, data }],
        valueAxis: { unit },
        ...(observationInterval && { observationInterval }),
    };
};

let chart: LineChart | undefined = createLineChart(container, currentOptions());

dataSelect.addEventListener('change', () => {
    nameInput.value = currentDataset().name;
    chart?.update(currentOptions());
});

nameInput.addEventListener('input', () => chart?.update(currentOptions()));

toggle.addEventListener('click', () => {
    if (chart) {
        chart.destroy();
        chart = undefined;
    } else {
        chart = createLineChart(container, currentOptions());
    }
    toggle.textContent = chart ? 'Remove chart' : 'Show chart';
});

find('#controls', HTMLFormElement).addEventListener('submit', (event) => {
    event.preventDefault();
});
