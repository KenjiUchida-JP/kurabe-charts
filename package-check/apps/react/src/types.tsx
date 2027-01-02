import {
    BarChart,
    ComboChart,
    LineChart,
    Sparkline,
    type BarPoint,
    type BarSeries,
    type ComboBarSeries,
    type ComboLineSeries,
    type ComboSeries,
    type LinePoint,
    type LineSeries,
    type ObservationInterval,
    type TimeAxisOptions,
    type TimeRange,
    type ValueAxisOptions,
    type ValueAxisSide,
} from '@kurabe-charts/react';

// This app depends only on the React package. Every type that the props are made of can be written by name from it, and a
// value of that type can be passed to the components.
const time = new Date('2025-01-01');
const linePoint: LinePoint = { time, value: 1 };
const barPoint: BarPoint = { time, value: null };
const lineSeries: LineSeries = { id: 'margin', name: 'Margin', data: [linePoint], breakBefore: [time] };
const barSeries: BarSeries = { id: 'sales', name: 'Sales', data: [barPoint] };
const side: ValueAxisSide = 'right';
const comboBars: ComboBarSeries = { ...barSeries, type: 'bar', axis: 'left' };
const comboLine: ComboLineSeries = { ...lineSeries, type: 'line', axis: side };
const comboSeries: readonly ComboSeries[] = [comboBars, comboLine];
const valueAxis: ValueAxisOptions = { unit: 'million yen', fractionDigits: 1 };
const timeAxis: TimeAxisOptions = { labelOrientation: 'slanted' };
const timeRange: TimeRange = { end: time, years: 1 };
const observationInterval: ObservationInterval = 'month';

const shared = { valueAxis, timeAxis, timeRange, observationInterval };

export const Typed = () => (
    <>
        <LineChart series={[lineSeries]} {...shared} />
        <BarChart series={[barSeries]} {...shared} />
        <ComboChart series={comboSeries} rightValueAxis={{ unit: '%' }} {...shared} />
        <Sparkline name="Sales" unit="million yen" data={[linePoint]} observationInterval={observationInterval} />
    </>
);
