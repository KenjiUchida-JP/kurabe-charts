# @kurabe-charts/react

[日本語の案内](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)

React components for comparing values without misreading them: line charts, bar charts, combined charts of bars and lines with value axes on the left and the right, and sparklines. A value of `null` is shown as a gap, never silently connected or filled in. A month without a row needs a setting, described under Missing values below. The library makes no network requests and does not track usage.

This is the React package of [Kurabe Charts](https://github.com/KenjiUchida-JP/kurabe-charts). Without React, use `@kurabe-charts/core`.

## Install

You need a React 19 app (`react@^19.0.0`) that is built with a bundler such as Vite.

```sh
pnpm add @kurabe-charts/react
```

This also installs `@kurabe-charts/core`. With npm or Yarn, use their command to add a package.

## Show a line chart

Save this component as `src/Revenue.tsx`. Its data is made up.

<!-- example: react -->

```tsx
import { LineChart } from '@kurabe-charts/react';

const series = [
    {
        id: 'revenue',
        name: 'Revenue',
        data: [
            { time: new Date('2025-01-01'), value: 1200 },
            { time: new Date('2025-02-01'), value: 1260 },
            { time: new Date('2025-03-01'), value: 1230 },
        ],
    },
] as const;

export const Revenue = () => <LineChart series={series} valueAxis={{ unit: 'million yen' }} />;
```

Then render `<Revenue />` where you want the chart. It has the title **Revenue**, the unit **(million yen)** and one line through three points. Move the mouse over a point, or tap it, to see its date and value. Dates are shown in UTC. In a JavaScript app, name the file `.jsx` and delete `as const`.

## Missing values

In every chart, pass a missing value as a row with `value: null`, such as `{ time: new Date('2025-04-01'), value: null }`. A line is cut there, and a bar is left out.

A month that has **no row** is not detected by default: a line connects the values before and after it, and a chart with bars gives no place to a month without a row in any series. For monthly data, pass `observationInterval="month"` to the component: `<LineChart>`, `<BarChart>`, `<ComboChart>` or `<Sparkline>`. A line is then cut at a month without a row, and a chart with bars keeps a place for it. With this setting, each series can have only one row per month, and months are counted in UTC. For yearly data, `<BarChart>` and `<ComboChart>` also accept `observationInterval="year"`, with the same effect per year. `<LineChart>` and `<Sparkline>` do not accept it.

The setting cannot tell that the latest months are absent. Pass rows with `value: null` for them, or a `<Sparkline>` shows an earlier value as the latest one.

## Types of the data and the settings

Import the types of what you pass to the components, such as `LineSeries`, `ValueAxisOptions` and `TimeRange`, from this package. You do not have to add `@kurabe-charts/core` to your app. Version 0.1.0 does not export these types.

<!-- example: react-types -->

```tsx
import { LineChart, type LineSeries, type TimeRange, type ValueAxisOptions } from '@kurabe-charts/react';

const series: readonly LineSeries[] = [
    {
        id: 'sales',
        name: 'Sales',
        data: [
            { time: new Date('2024-12-01'), value: 790 },
            { time: new Date('2025-12-01'), value: 860 },
        ],
    },
];
const valueAxis: ValueAxisOptions = { unit: 'million yen' };

// Pass a value such as { end: new Date('2025-12-01'), years: 3 }, or nothing to show all rows.
export const SalesChart = ({ timeRange }: { readonly timeRange?: TimeRange }) => (
    <LineChart series={series} valueAxis={valueAxis} timeRange={timeRange} />
);
```

The guide lists [all of the types](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.md#types-of-the-data-and-the-settings).

## Supported environments

- **Browsers:** Chrome, Edge, Firefox and Safari, on desktop and mobile, in versions released within the last 30 months. There are no polyfills.
- **React:** React 19.0.0 or later, below 20 (`react@^19.0.0`).
- **Modules:** ES modules with type declarations. There is no CommonJS build. In TypeScript, set `moduleResolution` to `bundler`, `node16` or `nodenext`.
- **Server rendering:** importing the package on a server does not throw, but charts are drawn only in the browser. The components render an empty `div` on the server. The package has not been tested in a framework that supports React Server Components.

## Documentation

The [guide in the repository](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.md) ([日本語](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)) describes the other charts and their settings. It follows the latest source, so it can describe changes that are not in the version that you installed.
