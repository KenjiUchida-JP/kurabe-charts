import { LineChart } from '@kurabe-charts/react';
import { Component, StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { chartOptions, datasets, type DatasetKey, type LabelOrientation } from './data.js';

/** Shows the error, and tries again when `resetKey` changes, which is when the props of the chart have changed. */
class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };

    static getDerivedStateFromError(error: Error) {
        return { error };
    }

    componentDidUpdate(previous: { resetKey: string }) {
        if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
    }

    render() {
        const { error } = this.state;
        return error ? <p role="alert">The chart could not be drawn: {error.message}</p> : this.props.children;
    }
}

const dataKeys = Object.keys(datasets) as DatasetKey[];

function App() {
    const [key, setKey] = useState<DatasetKey>('revenue');
    const [name, setName] = useState(datasets.revenue.name);
    const [width, setWidth] = useState('');
    const [labels, setLabels] = useState<LabelOrientation>('horizontal');
    const [shown, setShown] = useState(true);
    const [broken, setBroken] = useState(false);

    const options = chartOptions(key, name, labels);
    const [series] = options.series;
    // A NaN value is what an application would pass after a failed calculation.
    const props = broken
        ? { ...options, series: [{ ...series, data: series.data.map((point, index) => (index === 1 ? { ...point, value: NaN } : point)) }] as const }
        : options;

    return (
        <>
            <form
                id="controls"
                onSubmit={(event) => {
                    event.preventDefault();
                }}
            >
                <label>
                    Data
                    <select
                        name="data"
                        value={key}
                        onChange={(event) => {
                            const next = event.target.value as DatasetKey;
                            setKey(next);
                            setName(datasets[next].name);
                        }}
                    >
                        {dataKeys.map((value) => (
                            <option key={value} value={value}>{datasets[value].name}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Series name
                    <input
                        name="name"
                        value={name}
                        required
                        onChange={(event) => {
                            setName(event.target.value);
                        }}
                    />
                </label>
                <label>
                    Time labels
                    <select
                        name="labels"
                        value={labels}
                        onChange={(event) => {
                            setLabels(event.target.value as LabelOrientation);
                        }}
                    >
                        <option value="horizontal">Horizontal</option>
                        <option value="slanted">Slanted</option>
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
                        <option value="160">160 px</option>
                    </select>
                </label>
                <label>
                    <span>
                        <input
                            type="checkbox"
                            name="broken"
                            checked={broken}
                            onChange={(event) => {
                                setBroken(event.target.checked);
                            }}
                        />{' '}
                        Pass an invalid value
                    </span>
                </label>
                <button
                    type="button"
                    id="toggle"
                    onClick={() => {
                        setShown(!shown);
                    }}
                >
                    {shown ? 'Remove chart' : 'Show chart'}
                </button>
            </form>
            <div id="chart" style={width ? { width: `${width}px` } : undefined}>
                {shown && (
                    <ErrorBoundary resetKey={`${key}|${name}|${labels}|${String(broken)}`}>
                        <LineChart {...props} />
                    </ErrorBoundary>
                )}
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
