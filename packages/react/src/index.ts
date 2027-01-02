'use client';

export { BarChart } from './bar-chart.js';
export type { BarChartProps } from './bar-chart.js';
export { ComboChart } from './combo-chart.js';
export type { ComboChartProps } from './combo-chart.js';
export { LineChart } from './line-chart.js';
export type { LineChartProps } from './line-chart.js';
export { Sparkline } from './sparkline.js';
export type { SparklineProps } from './sparkline.js';
// The types of core that the props are made of, so that an app can name them without depending on core.
export type {
    BarPoint,
    BarSeries,
    ComboBarSeries,
    ComboLineSeries,
    ComboSeries,
    LinePoint,
    LineSeries,
    ObservationInterval,
    TimeAxisOptions,
    TimeRange,
    ValueAxisOptions,
    ValueAxisSide,
} from '@kurabe-charts/core';
