/** The cells of a comparison table that the application has before it draws sparklines into them. */
export const tableCells = (container: Element, rows: number): readonly Element[] => {
    const cells = container.querySelectorAll('td[data-cell]');
    if (cells.length === rows) return [...cells];
    const table = document.createElement('table');
    const body = table.appendChild(document.createElement('tbody'));
    const created = Array.from({ length: rows }, (_, index) => {
        const row = body.appendChild(document.createElement('tr'));
        row.appendChild(document.createElement('th')).textContent = `Row ${String(index + 1)}`;
        const cell = row.appendChild(document.createElement('td'));
        cell.setAttribute('data-cell', '');
        return cell;
    });
    container.replaceChildren(table);
    return created;
};
