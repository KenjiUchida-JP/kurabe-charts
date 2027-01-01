import { createSparkline, type Sparkline } from '@kurabe-charts/core';
import { rows, type Layout, type SparklineRow } from './sparkline-data.js';

const find = <T extends Element>(selector: string, type: new () => T): T => {
    const element = document.querySelector(selector);
    if (!(element instanceof type)) throw new Error(`${selector} was not found`);
    return element;
};

const container = find('#rows', HTMLDivElement);
const layoutSelect = find('select[name="layout"]', HTMLSelectElement);
const widthSelect = find('select[name="width"]', HTMLSelectElement);
const unitsInput = find('input[name="units"]', HTMLInputElement);
const grayscaleInput = find('input[name="grayscale"]', HTMLInputElement);
const toggle = find('#toggle', HTMLButtonElement);

const optionsOf = ({ name, unit, data, breakBefore, observationInterval }: SparklineRow) => ({
    name,
    unit,
    data,
    showUnit: unitsInput.checked,
    ...(breakBefore && { breakBefore }),
    ...(observationInterval && { observationInterval }),
});

let charts: { readonly row: SparklineRow; readonly chart: Sparkline }[] = [];

const element = (name: string, className: string, text = '') => {
    const created = document.createElement(name);
    created.className = className;
    created.textContent = text;
    return created;
};

/** Builds the rows in the chosen layout, and returns the cell for the sparkline of each one. */
const build = (layout: Layout): HTMLElement[] => {
    const isTable = layout === 'table-auto' || layout === 'table-fixed';
    const list = element(isTable ? 'table' : 'div', layout);
    const cells = rows.map(({ id, name, note }) => {
        const row = element(isTable ? 'tr' : 'div', 'row');
        row.dataset.row = id;
        const cell = element(isTable ? 'td' : 'div', 'cell');
        row.append(element(isTable ? 'th' : 'div', 'name', name), cell, element(isTable ? 'td' : 'div', 'note', note));
        list.append(row);
        return cell;
    });
    container.replaceChildren(list);
    return cells;
};

const remove = () => {
    for (const { chart } of charts) chart.destroy();
    charts = [];
};

const show = () => {
    remove();
    const cells = build(layoutSelect.value as Layout);
    charts = rows.map((row, index) => ({ row, chart: createSparkline(cells[index] as HTMLElement, optionsOf(row)) }));
};

show();

layoutSelect.addEventListener('change', () => {
    if (charts.length > 0) show();
});
unitsInput.addEventListener('change', () => {
    for (const { row, chart } of charts) chart.update(optionsOf(row));
});
widthSelect.addEventListener('change', () => {
    container.style.width = widthSelect.value ? `${widthSelect.value}px` : '';
});
grayscaleInput.addEventListener('change', () => {
    container.classList.toggle('grayscale', grayscaleInput.checked);
});
toggle.addEventListener('click', () => {
    if (charts.length > 0) remove();
    else show();
    toggle.textContent = charts.length > 0 ? 'Remove sparklines' : 'Show sparklines';
});
find('#controls', HTMLFormElement).addEventListener('submit', (event) => {
    event.preventDefault();
});
