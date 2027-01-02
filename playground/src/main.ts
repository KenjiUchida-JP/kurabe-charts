import { createBarChart, createComboChart, createLineChart, type BarChart, type ComboChart, type LineChart } from '@kurabe-charts/core';
import { chooseChart, firstSeries, type Arrangement, type DatasetKey, type LabelOrientation } from './data.js';

const find = <T extends Element>(selector: string, type: new () => T): T => {
    const element = document.querySelector(selector);
    if (!(element instanceof type)) throw new Error(`${selector} was not found`);
    return element;
};

const container = find('#chart', HTMLDivElement);
const dataSelect = find('select[name="data"]', HTMLSelectElement);
const nameInput = find('input[name="name"]', HTMLInputElement);
const colorInput = find('input[name="color"]', HTMLInputElement);
const arrangementSelect = find('select[name="arrangement"]', HTMLSelectElement);
const grayscaleInput = find('input[name="grayscale"]', HTMLInputElement);
const pointsInput = find('input[name="points"]', HTMLInputElement);
const tooltipInput = find('input[name="tooltip"]', HTMLInputElement);
const message = find('#message', HTMLParagraphElement);
const toggle = find('#toggle', HTMLButtonElement);
const labelsSelect = find('select[name="labels"]', HTMLSelectElement);
const periodButtons = [...document.querySelectorAll<HTMLButtonElement>('.periods button')];
const digitsSelect = find('select[name="digits"]', HTMLSelectElement);
const rightDigitsSelect = find('select[name="right-digits"]', HTMLSelectElement);
const widthSelect = find('select[name="width"]', HTMLSelectElement);
const chartWidthSelect = find('select[name="chart-width"]', HTMLSelectElement);

/** The number of years that the chart shows, or an empty string for all rows. */
let years = '';

const currentChoice = () =>
    chooseChart({
        key: dataSelect.value as DatasetKey,
        name: nameInput.value,
        color: colorInput.value,
        arrangement: arrangementSelect.value as Arrangement,
        labelOrientation: labelsSelect.value as LabelOrientation,
        showPoints: pointsInput.checked,
        tooltip: tooltipInput.checked,
        ...(years && { years: Number(years) }),
        ...(digitsSelect.value && { digits: Number(digitsSelect.value) }),
        ...(rightDigitsSelect.value && { rightDigits: Number(rightDigitsSelect.value) }),
        ...(chartWidthSelect.value && { chartWidth: Number(chartWidthSelect.value) }),
    });

type Shown =
    | { readonly kind: 'line'; readonly chart: LineChart }
    | { readonly kind: 'bar'; readonly chart: BarChart }
    | { readonly kind: 'combo'; readonly chart: ComboChart };

let shown: Shown | undefined;

/** Updates the chart on the page, or replaces it when the data needs another kind of chart. */
const show = () => {
    const choice = currentChoice();
    if (shown?.kind === 'line' && choice.chart === 'line') shown.chart.update(choice.options);
    else if (shown?.kind === 'bar' && choice.chart === 'bar') shown.chart.update(choice.options);
    else if (shown?.kind === 'combo' && choice.chart === 'combo') shown.chart.update(choice.options);
    else {
        shown?.chart.destroy();
        shown = undefined;
        shown =
            choice.chart === 'line'
                ? { kind: 'line', chart: createLineChart(container, choice.options) }
                : choice.chart === 'bar'
                  ? { kind: 'bar', chart: createBarChart(container, choice.options) }
                  : { kind: 'combo', chart: createComboChart(container, choice.options) };
    }
};

show();

/** Shows why a chart cannot be drawn, for example while a color is being typed. A chart on the page keeps its drawing. */
const explainErrors = (draw: () => void): boolean => {
    message.textContent = '';
    try {
        draw();
        return true;
    } catch (error) {
        message.textContent = `The chart could not be drawn: ${error instanceof Error ? error.message : String(error)}`;
        return false;
    }
};

const update = () => {
    if (shown) explainErrors(show);
};

for (const button of periodButtons) {
    button.addEventListener('click', () => {
        const previous = years;
        years = button.dataset['years'] ?? '';
        // A chart that cannot be drawn again keeps its period, so the buttons keep naming that one.
        if (shown && !explainErrors(show)) years = previous;
        for (const other of periodButtons) other.setAttribute('aria-pressed', String(other.dataset['years'] === years));
    });
}

dataSelect.addEventListener('change', () => {
    const { name, color } = firstSeries(dataSelect.value as DatasetKey);
    nameInput.value = name;
    colorInput.value = color;
    update();
});

for (const input of [nameInput, colorInput]) input.addEventListener('input', update);
for (const control of [arrangementSelect, labelsSelect, digitsSelect, rightDigitsSelect, chartWidthSelect, pointsInput, tooltipInput]) control.addEventListener('change', update);

grayscaleInput.addEventListener('change', () => {
    container.classList.toggle('grayscale', grayscaleInput.checked);
});

widthSelect.addEventListener('change', () => {
    container.style.width = widthSelect.value ? `${widthSelect.value}px` : '';
});

toggle.addEventListener('click', () => {
    if (shown) {
        shown.chart.destroy();
        shown = undefined;
        message.textContent = '';
    } else {
        explainErrors(show);
    }
    toggle.textContent = shown ? 'Remove chart' : 'Show chart';
});

find('#controls', HTMLFormElement).addEventListener('submit', (event) => {
    event.preventDefault();
});
