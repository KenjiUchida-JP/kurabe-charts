import { createLineChart, type LineChart } from '@kurabe-charts/core';
import { chartOptions, datasets, type DatasetKey, type LabelOrientation } from './data.js';

const find = <T extends Element>(selector: string, type: new () => T): T => {
    const element = document.querySelector(selector);
    if (!(element instanceof type)) throw new Error(`${selector} was not found`);
    return element;
};

const container = find('#chart', HTMLDivElement);
const dataSelect = find('select[name="data"]', HTMLSelectElement);
const nameInput = find('input[name="name"]', HTMLInputElement);
const toggle = find('#toggle', HTMLButtonElement);
const labelsSelect = find('select[name="labels"]', HTMLSelectElement);
const widthSelect = find('select[name="width"]', HTMLSelectElement);

const currentDataset = () => datasets[dataSelect.value as DatasetKey];

const currentOptions = () =>
    chartOptions(dataSelect.value as DatasetKey, nameInput.value, labelsSelect.value as LabelOrientation);

let chart: LineChart | undefined = createLineChart(container, currentOptions());

dataSelect.addEventListener('change', () => {
    nameInput.value = currentDataset().name;
    chart?.update(currentOptions());
});

nameInput.addEventListener('input', () => chart?.update(currentOptions()));

labelsSelect.addEventListener('change', () => chart?.update(currentOptions()));

widthSelect.addEventListener('change', () => {
    container.style.width = widthSelect.value ? `${widthSelect.value}px` : '';
});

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
