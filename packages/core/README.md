# @kurabe-charts/core

[日本語の案内](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)

TypeScript charts for comparing values without misreading them, usable without a UI framework: line charts, bar charts, combined charts of bars and lines with value axes on the left and the right, and sparklines. A value of `null` is shown as a gap, never silently connected or filled in. A month without a row needs a setting, described under Missing values below. The library makes no network requests and does not track usage.

This is the core package of [Kurabe Charts](https://github.com/KenjiUchida-JP/kurabe-charts). In a React app, use `@kurabe-charts/react` instead, which installs this package too.

## Install

```sh
pnpm add @kurabe-charts/core
```

With npm or Yarn, use their command to add a package.

## Show a line chart

Build your page with a bundler such as Vite. Put an element for the chart in the page:

<!-- example: core-html -->

```html
<div id="chart"></div>
```

Then run this in a script of the page, after the element, such as `src/main.ts` in the TypeScript template of Vite. The data is made up.

<!-- example: core -->

```ts
import { createLineChart } from '@kurabe-charts/core';

const container = document.querySelector('#chart')!;

export const chart = createLineChart(container, {
    series: [
        {
            id: 'revenue',
            name: 'Revenue',
            data: [
                { time: new Date('2025-01-01'), value: 1200 },
                { time: new Date('2025-02-01'), value: 1260 },
                { time: new Date('2025-03-01'), value: 1230 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
});

// Call chart.update() with new options to replace the data.
// Call chart.destroy() to remove the chart from the page.
```

The chart has the title **Revenue**, the unit **(million yen)** and one line through three points. Move the mouse over a point, or tap it, to see its date and value. Dates are shown in UTC. In a JavaScript file, delete the `!` after `querySelector('#chart')`.

## Missing values

In every chart, pass a missing value as a row with `value: null`, such as `{ time: new Date('2025-04-01'), value: null }`. A line is cut there, and a bar is left out.

A month that has **no row** is not detected by default: a line connects the values before and after it, and a chart with bars gives no place to a month without a row in any series. For monthly data, set `observationInterval: 'month'` in the options of the chart, such as next to `series` in `createLineChart` or next to `data` in `createSparkline`. A line is then cut at a month without a row, and a chart with bars keeps a place for it. With this setting, each series can have only one row per month, and months are counted in UTC. For yearly data, bar charts and combined charts also accept `observationInterval: 'year'`, with the same effect per year. Line charts and sparklines do not accept it.

The setting cannot tell that the latest months are absent. Pass rows with `value: null` for them, or a sparkline shows an earlier value as the latest one.

## Supported environments

- **Browsers:** Chrome, Edge, Firefox and Safari, on desktop and mobile, in versions released within the last 30 months. There are no polyfills.
- **Frameworks:** none is needed.
- **Modules:** ES modules with type declarations. There is no CommonJS build. In TypeScript, set `moduleResolution` to `bundler`, `node16` or `nodenext`.
- **Server rendering:** importing the package on a server does not throw, but charts are drawn only in the browser, in an element of a page.

## Documentation

The [guide in the repository](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.md) ([日本語](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)) describes the other charts and their settings. It follows the latest source, so it can describe changes that are not in the version that you installed.
