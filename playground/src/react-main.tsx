import { BarChart, ComboChart, LineChart } from '@kurabe-charts/react';
import { Component, StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { chooseChart, datasets, firstSeries, titleOf, type Arrangement, type DatasetKey, type LabelOrientation } from './data.js';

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

const periods = [
    { value: '', label: 'All rows' },
    { value: '3', label: '3 years' },
    { value: '5', label: '5 years' },
] as const;

// A NaN value is what an application would pass after a failed calculation.
const breakValue = <Series extends { readonly data: readonly object[] }>(series: readonly Series[]): Series[] =>
    series.map((item) => ({ ...item, data: item.data.map((point, index) => (index === 1 ? { ...point, value: NaN } : point)) }));

function App() {
    const [key, setKey] = useState<DatasetKey>('revenue');
    const [name, setName] = useState(firstSeries('revenue').name);
    const [color, setColor] = useState('');
    const [arrangement, setArrangement] = useState<Arrangement>('all');
    const [grayscale, setGrayscale] = useState(false);
    const [showPoints, setShowPoints] = useState(false);
    const [width, setWidth] = useState('');
    const [tooltip, setTooltip] = useState(true);
    const [labels, setLabels] = useState<LabelOrientation>('horizontal');
    const [range, setRange] = useState('');
    const [digits, setDigits] = useState('');
    const [rightDigits, setRightDigits] = useState('');
    const [shown, setShown] = useState(true);
    const [broken, setBroken] = useState(false);

    const choice = chooseChart({
        key,
        name,
        color,
        arrangement,
        labelOrientation: labels,
        showPoints,
        tooltip,
        ...(range && { years: Number(range) }),
        ...(digits && { digits: Number(digits) }),
        ...(rightDigits && { rightDigits: Number(rightDigits) }),
    });
    const chart =
        choice.chart === 'line' ? (
            <LineChart {...choice.options} series={broken ? breakValue(choice.options.series) : choice.options.series} />
        ) : choice.chart === 'bar' ? (
            <BarChart {...choice.options} series={broken ? breakValue(choice.options.series) : choice.options.series} />
        ) : (
            <ComboChart {...choice.options} series={broken ? breakValue(choice.options.series) : choice.options.series} />
        );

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
                            setName(firstSeries(next).name);
                            setColor(firstSeries(next).color);
                        }}
                    >
                        {dataKeys.map((value) => (
                            <option key={value} value={value}>{titleOf(value)}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Name of the first series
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
                    Color of the first series
                    <input
                        name="color"
                        value={color}
                        placeholder="Automatic"
                        onChange={(event) => {
                            setColor(event.target.value);
                        }}
                    />
                </label>
                <label>
                    Series
                    <select
                        name="arrangement"
                        value={arrangement}
                        onChange={(event) => {
                            setArrangement(event.target.value as Arrangement);
                        }}
                    >
                        <option value="all">All</option>
                        <option value="reversed">All, in reverse order</option>
                        <option value="without-first">Without the first</option>
                    </select>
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
                <div className="periods" role="group" aria-label="Time range">
                    {periods.map(({ value, label }) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={value === range}
                            onClick={() => {
                                setRange(value);
                            }}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <label>
                    Decimal places
                    <select
                        name="digits"
                        value={digits}
                        onChange={(event) => {
                            setDigits(event.target.value);
                        }}
                    >
                        <option value="">Automatic</option>
                        <option value="0">0</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                    </select>
                </label>
                <label>
                    On the right axis
                    <select
                        name="right-digits"
                        value={rightDigits}
                        onChange={(event) => {
                            setRightDigits(event.target.value);
                        }}
                    >
                        <option value="">Automatic</option>
                        <option value="0">0</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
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
                            name="points"
                            checked={showPoints}
                            onChange={(event) => {
                                setShowPoints(event.target.checked);
                            }}
                        />{' '}
                        Mark every point of the lines
                    </span>
                </label>
                <label>
                    <span>
                        <input
                            type="checkbox"
                            name="tooltip"
                            checked={tooltip}
                            onChange={(event) => {
                                setTooltip(event.target.checked);
                            }}
                        />{' '}
                        Tooltip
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
            <div id="chart" className={grayscale ? 'grayscale' : undefined} style={width ? { width: `${width}px` } : undefined}>
                {shown && (
                    <ErrorBoundary resetKey={`${key}|${name}|${color}|${arrangement}|${labels}|${range}|${digits}|${rightDigits}|${String(showPoints)}|${String(tooltip)}|${String(broken)}`}>
                        {chart}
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
