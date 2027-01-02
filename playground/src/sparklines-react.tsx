import { Sparkline } from '@kurabe-charts/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { layouts, rows, type Layout } from './sparkline-data.js';

function App() {
    const [layout, setLayout] = useState<Layout>('table-auto');
    const [width, setWidth] = useState('');
    const [showUnit, setShowUnit] = useState(true);
    const [grayscale, setGrayscale] = useState(false);
    const [shown, setShown] = useState(true);

    const isTable = layout === 'table-auto' || layout === 'table-fixed';
    const List = isTable ? 'table' : 'div';
    const Row = isTable ? 'tr' : 'div';
    const Name = isTable ? 'th' : 'div';
    const Cell = isTable ? 'td' : 'div';
    const items = rows.map(({ id, name, note, ...options }) => (
        <Row key={id} className="row" data-row={id}>
            <Name className="name">{name}</Name>
            <Cell className="cell">{shown && <Sparkline {...options} name={name} showUnit={showUnit} />}</Cell>
            <Cell className="note">{note}</Cell>
        </Row>
    ));

    return (
        <>
            <form
                id="controls"
                onSubmit={(event) => {
                    event.preventDefault();
                }}
            >
                <label>
                    Layout
                    <select
                        name="layout"
                        value={layout}
                        onChange={(event) => {
                            setLayout(event.target.value as Layout);
                        }}
                    >
                        {Object.entries(layouts).map(([value, title]) => (
                            <option key={value} value={value}>{title}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Container width
                    <select
                        name="width"
                        value={width}
                        onChange={(event) => {
                            setWidth(event.target.value);
                        }}
                    >
                        <option value="">Fill the page</option>
                        <option value="480">480 px</option>
                        <option value="320">320 px</option>
                        <option value="240">240 px</option>
                    </select>
                </label>
                <label>
                    <span>
                        <input
                            type="checkbox"
                            name="units"
                            checked={showUnit}
                            onChange={(event) => {
                                setShowUnit(event.target.checked);
                            }}
                        />{' '}
                        Units beside the values
                    </span>
                </label>
                <label>
                    <span>
                        <input
                            type="checkbox"
                            name="grayscale"
                            checked={grayscale}
                            onChange={(event) => {
                                setGrayscale(event.target.checked);
                            }}
                        />{' '}
                        Show in grayscale
                    </span>
                </label>
                <button
                    type="button"
                    id="toggle"
                    onClick={() => {
                        setShown(!shown);
                    }}
                >
                    {shown ? 'Remove sparklines' : 'Show sparklines'}
                </button>
            </form>
            <div id="rows" className={grayscale ? 'rows grayscale' : 'rows'} style={width ? { width: `${width}px` } : undefined}>
                <List className={layout}>{isTable ? <tbody>{items}</tbody> : items}</List>
            </div>
        </>
    );
}

const app = document.querySelector('#app');
if (!app) throw new Error('#app was not found');
createRoot(app).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
