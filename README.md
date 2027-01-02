# Kurabe Charts

[日本語](README.ja.md)

A TypeScript charting library for comparing values without misreading them, with components for React. It aims to be general purpose, starting with charts for financial and time series comparisons.

- **React:** [install it and show your first line chart](#getting-started). It needs React 19 (`react@^19.0.0`), a bundler such as Vite and a recent browser ([supported environments](#supported-environments)).
- **Without React:** use [the core package](#without-react-the-core-package).

> **Status:** Early development. The packages are published to npm as 0.x versions: [`@kurabe-charts/react`](https://www.npmjs.com/package/@kurabe-charts/react) and [`@kurabe-charts/core`](https://www.npmjs.com/package/@kurabe-charts/core).

## What it draws

- Line charts, bar charts and combined charts of bars and lines (with value axes on the left and the right), each with up to seven series, and sparklines
- Values passed as `null` shown as gaps, never silently connected or filled in. To treat a month without a row as missing, set `observationInterval`
- A React package, and a core package that works without React
- Mouse, touch and keyboard interaction, and values that screen readers can read
- No network requests or usage tracking

## Getting started

These steps add a line chart to an existing React app. The examples are written in TypeScript.

### 1. Install the React package

Run this in the folder of your app. It also installs the core package. With npm or Yarn, use their command to add a package.

<!-- example: add-react -->

```sh
pnpm add @kurabe-charts/react
```

### 2. Show a line chart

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

Then render `<Revenue />` where you want the chart. To try it in a new app, such as one made with the React and TypeScript template of Vite, replace the content of `src/App.tsx` with this:

<!-- example: render -->

```tsx
import { Revenue } from './Revenue';

export default function App() {
    return <Revenue />;
}
```

Start your app as usual, for example with `pnpm dev`. In a JavaScript app, name the files `.jsx` and delete `as const`.

### 3. Check what you see

![A line chart titled Revenue in million yen. The line rises from 1,200 in 2025-01 to 1,260 in 2025-02 and falls to 1,230 in 2025-03.](e2e/screenshots/packaged-line-chromium.png)

The chart has the title **Revenue**, the unit **(million yen)** and one line through three points. Move the mouse over each point, or tap it, and a tooltip shows its date and value. The chart shows your data if they are these:

| Date in the tooltip | Value in the tooltip | Row in the example |
| --- | --- | --- |
| 2025-01 | Revenue 1,200 million yen | `new Date('2025-01-01')`, `value: 1200` |
| 2025-02 | Revenue 1,260 million yen | `new Date('2025-02-01')`, `value: 1260` |
| 2025-03 | Revenue 1,230 million yen | `new Date('2025-03-01')`, `value: 1230` |

The value axis starts at 1,200, not at zero, because a line chart shows the range of its values. Read the values from the labels, not from the height of the line. The chart takes the width of its container and the font and text color of your page, so it can look a little different from the picture.

If the page stays empty or the chart shows an error, see the console of the browser. Errors of the chart say which setting is wrong.

### Without React: the core package

The core package draws the same charts in any page that is built with a bundler such as Vite. It does not need React.

Run this in the folder of your app:

<!-- example: add-core -->

```sh
pnpm add @kurabe-charts/core
```

Put an element for the chart in your page:

<!-- example: core-html -->

```html
<div id="chart"></div>
```

Then run this in a script of the page that your bundler builds, after the element, such as `src/main.ts` in the TypeScript template of Vite:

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

It draws the same chart as the [React example](#3-check-what-you-see).

CI installs the packed files of both packages into apps outside this repository, runs the React and core examples above as written, and type-checks the TypeScript examples of the sections below (see [CONTRIBUTING.md](CONTRIBUTING.md#check-the-packages-that-users-install)).

## Supported environments

- **Browsers:** Chrome, Edge, Firefox and Safari, on desktop and mobile, in versions released within the last 30 months. The library uses only web features that are [Baseline Widely available](https://web.dev/baseline) and includes no polyfills. Older versions are not supported. For example, shortening a long name needs `Intl.Segmenter`, which Firefox has had since version 125. The tests run on the Chromium, Firefox and WebKit builds of Playwright, not on the browsers that vendors ship, real mobile devices or older versions.
- **React:** React 19.0.0 or later, below 20 (`react@^19.0.0`). Only `@kurabe-charts/react` needs it. `@kurabe-charts/core` works without React.
- **Modules:** ES modules with type declarations. There is no CommonJS build. In TypeScript, set `moduleResolution` to `bundler`, `node16` or `nodenext`.
- **Server rendering:** Importing either package on a server does not throw, but charts are drawn only in the browser. The functions of core need an element of a page, and the React components render an empty `div` on the server. The HTML from the server therefore has no chart and no values, and the `div` has no height until the chart is drawn. The packages have not been tested in a framework that supports React Server Components.

## Not supported

- **Other chart types.** Pie charts, scatter plots and others will follow. Maps, 3D charts and network diagrams are out of scope for now.
- **Stacked bars.**
- **CommonJS, React 18 or earlier and older browsers.** See [supported environments](#supported-environments).
- **Charts drawn on the server.** Charts are drawn only in the browser.
- **Zooming or panning by dragging, and built-in period buttons.** Your app [passes the period to show](#showing-a-part-of-the-period).
- **Time zones other than UTC** for the labels and the tooltip.
- **Translation** of the words that the chart adds, such as "missing". They are in English.
- **Loading data and converting units or currencies.** Your app passes the values as they are shown.

## Drawing a line chart

`createLineChart` of core and `LineChart` of React draw line charts, as the examples in [Getting started](#getting-started) do.

- Time labels are shown in UTC, and so are the months described below. `new Date('2025-01-01')` is midnight in UTC, while `new Date(2025, 0, 1)` is midnight in the local time zone and may be drawn on the previous day.
- Write a missing value as `value: null`. The line is cut there, and the value is never drawn as zero or filled in. A value whose neighbours are both missing is drawn as a point.
- Set `observationInterval: 'month'` to cut the line also at a month that has no row. Each month may have at most one row, and two rows in the same month throw an error. Without it, rows are connected however far apart they are, and only `null` and [`breakBefore`](#cutting-a-line-where-values-cannot-be-compared) cut the line.
- Where the values on both sides of a cut are less than 8 px apart, as in ten years of months on a phone, the space in the line is too narrow to see. The chart then draws two short slanted strokes (`//`) across the line, halfway between the two values, in the color of the text. This is the same for a missing value, a month without a row and [`breakBefore`](#cutting-a-line-where-values-cannot-be-compared). No value is moved or filled in. The symbol of a value that stands alone is drawn over the strokes, so next to it only the parts around the symbol show. A cut within 4 px of the previous strokes shares them, so where cuts follow each other closely, the strokes show where the line is broken but not how many times. Where another line runs within a few pixels, it can be hard to tell which line the strokes belong to. Cuts between values that are 8 px or more apart get no strokes.
- Pass `showPoints: true` to mark every value with a symbol, so that readers see where the observations are (the default is `false`, which marks only the values that stand alone). The React `LineChart` takes it as `showPoints`. Missing values get no mark.
- The marks of a series are drawn all together or not at all, because a value without a mark would look as if it had not been observed. While any two neighbouring values of a series are closer than 16 px from left to right, that series gets marks only on the values that stand alone. This includes two observations that are close to each other in otherwise sparse data. A chart that follows its container shows the marks once it is wide enough. With several series, each one is decided on its own, and its marks have the symbol that its legend shows.
- Time labels are horizontal. Pass `timeAxis: { labelOrientation: 'slanted' }` to draw them at a fixed angle of 45 degrees (the default is `'horizontal'`). Slanted labels can stand closer together, so more of them fit into the same width, but they need more room below the line. If `height` is too small for them, the chart throws an error that says how many pixels to add.
- The time axis shows as many labels as fit, up to 24, in calendar steps such as days, months, quarters or years. It does not step finer than the shortest interval between the observations of a series. The number of rows also limits how finely it steps, so data with many absent rows can get fewer labels than the width allows.
- When no series has a value, the chart shows "No data to show" instead of axes.
- Unless you pass `width`, the chart follows the width of its container until you call `chart.destroy()`. It needs at least 160 px and becomes wider than the container below that, or when the axis labels or the legend need more room. Pass `width` to fix it. The width of the container must not depend on the chart: use a block element, or give a flex item `flex: 1` and `min-width: 0`. In a container that shrinks to fit its content, such as an inline-block element or a flex item without `flex: 1`, the chart is drawn at 640 px and does not follow.
- Invalid values, such as `NaN`, throw an error instead of being drawn.

### Comparing several series

Pass up to seven series that share one unit. The chart then shows a legend in place of the title.

<!-- example: several-series -->

```ts
import { createLineChart } from '@kurabe-charts/core';

createLineChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'north',
            name: 'North',
            data: [
                { time: new Date('2025-01-01'), value: 820 },
                { time: new Date('2025-02-01'), value: 845 },
                { time: new Date('2025-03-01'), value: 830 },
            ],
        },
        {
            id: 'south',
            name: 'South',
            color: '#008080',
            data: [
                { time: new Date('2025-01-15'), value: 610 },
                { time: new Date('2025-02-15'), value: null },
                { time: new Date('2025-03-15'), value: 655 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
});
```

- Each series has its own color and dash pattern, and its own symbol for values that stand alone, so the lines can be told apart without color. The gaps inside a dashed line are 3 px. A wider break, or two slanted strokes across the line, is a cut made by a missing value, a month without a row or `breakBefore`.
- The chart recognizes a series by its `id`. The remaining series keep their look when you reorder or rename series, or add or remove others. Two series with the same `id` throw an error.
- Pass `color` to choose the color of a series: any CSS color, including a custom property such as `var(--brand)`. Check that it is readable on your background. The default colors are readable on light and dark backgrounds. You cannot choose the dash pattern or the symbol.
- A new chart picks its default looks in the order of the series. So does a React component that is mounted again. The exception is a chart that you create in the same container after `chart.destroy()`: series with the same `id` keep their look. Pass `color` if a series must have the same color in several charts.
- The series may be observed at different times. The time axis covers the rows of all of them. `observationInterval` applies to every series.
- A series without a value has "(no data)" after its name in the legend, and the other lines are drawn as usual.
- The legend wraps when the chart is narrow, and every row of it leaves less height for the lines. A name that does not fit is shortened. If `height` leaves no room for the lines, a chart that follows its container becomes wider, and a chart with a fixed `width` throws an error that says how many pixels to add.
- More than seven series throw an error, because their lines could not be told apart. Show fewer series, or split them into several charts.

### Cutting a line where values cannot be compared

Pass `breakBefore` with a series when its values before and after a point in time do not measure the same thing, such as after the categories are redefined. The chart does not work out these times: your app passes them.

<!-- example: breaks -->

```ts
import { createLineChart } from '@kurabe-charts/core';

createLineChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2025-02-01'), value: 820 },
                { time: new Date('2025-03-01'), value: 845 },
                { time: new Date('2025-04-01'), value: 610 },
                { time: new Date('2025-05-01'), value: 630 },
            ],
            // The categories changed on April 1, so March and April are not connected.
            breakBefore: [new Date('2025-04-01')],
        },
    ],
    valueAxis: { unit: 'million yen' },
});
```

- The line is cut between the last observation before the given time and the first one at or after it. **An observation at exactly that time belongs to the later side.** Above, the value of April 1 starts the new line.
- The time needs no observation: `new Date('2025-03-15')` also cuts between March and April. Pass as many times as you need, in any order. A time before the first observation or after the last one changes nothing.
- Every value stays visible. A value that a cut leaves alone is drawn as a point.
- Only the series that has `breakBefore` is cut. To cut all lines, pass the same array to every series.
- Times are compared as instants, and labels show them in UTC. Make the times of `data` and `breakBefore` in the same way, such as `new Date('2025-04-01')` for both. In New York, `new Date(2025, 3, 1)` is four hours after `new Date('2025-04-01')`, so an observation made the second way would stay on the earlier side of a break made the first way.
- The cut is as wide as the space between the observations on its two sides. Where that space is too narrow to see, [two slanted strokes](#drawing-a-line-chart) show the cut.
- `createLineChart` and the React `LineChart` take the same `series`, so `breakBefore` works the same in both. Bar charts do not use it.

## Drawing a bar chart

Use bars to compare the amounts of separate periods, such as months or fiscal years. The bars of a period stand side by side.

<!-- example: bars -->

```ts
import { createBarChart } from '@kurabe-charts/core';

createBarChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'revenue',
            name: 'Revenue',
            data: [
                { time: new Date('2023-03-31'), value: 1200 },
                { time: new Date('2024-03-31'), value: 1260 },
                { time: new Date('2025-03-31'), value: 1410 },
            ],
        },
        {
            id: 'profit',
            name: 'Profit',
            data: [
                { time: new Date('2023-03-31'), value: 90 },
                { time: new Date('2024-03-31'), value: -40 },
                { time: new Date('2025-03-31'), value: null },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
    observationInterval: 'year',
});
```

- The value axis always includes zero, and every bar starts there. Negative values reach down from zero.
- A missing value (`value: null`) leaves its place empty. Zero is drawn as a thin flat mark on the zero line. A value that is too small for the scale keeps a height of 2 px, so that it does not look missing.
- Set `observationInterval` to `'month'` or `'year'` when each row stands for a calendar month or year, in UTC. Every month or year between the first and the last row then has a place of the same width, also when it has no row, and its label names the month or the year, such as `2025-03` or `2025`. Rows of different series that fall into the same period stand together, even if their days differ. Each series may have one row per period, and two rows throw an error. So do rows that span more than 5,000 periods, such as a date in the year 9999 that stands for "no end", unless every value is missing. A fiscal year is named after the calendar year of the `time` that you pass.
- Without `observationInterval`, every different `time` has a place of the same width, whatever the distance between them, and its label is the date. Nothing shows that a row is absent. Use this for periods of different lengths, for example after a change of the closing date.
- The axis leaves out labels that do not fit, and keeps a small mark for every period. It does so only if the date of a bar between two labels can be counted from them: the rows follow each other at one distance of at most 28 days, or they are on the same day of every month, quarter or year, or on the last day of a month that is too short for it, and their months in UTC are evenly spaced too. Otherwise every bar keeps its label. This happens for rows every 30 days, and for dates made at local midnight in a place with summer time: days and weeks are not evenly spaced in UTC when the clocks change, and in London, which is on UTC in winter, the first day of a month is in the month before during the summer. Make the dates at midnight in UTC, such as `new Date('2025-04-01')`, to avoid this. This can make the chart wider than its container. Slanted labels (`timeAxis: { labelOrientation: 'slanted' }`) need less width.
- Each series has its own color and its own texture, and the bars of every period stand in the order of the legend, so they can be told apart without color. The textures need bars of about 6 px. On thinner bars, such as ten years of seven series on a phone, only the color and the order remain.
- `id`, `name`, `color`, the legend, the limit of seven series, `width`, `height` and the empty state work as in the line chart. You cannot choose the textures. A bar is at least 2 px wide, so a chart with many bars becomes wider than a narrow container, and a chart with a fixed `width` throws an error that says how many pixels to add.
- Stacked bars are not supported.

## Drawing a combined chart

Use a combined chart to compare values of different units over the same periods, such as amounts as bars and a ratio as a line. It has a value axis on each side. The legend says for every series which axis it is read from, such as "Revenue (left)" and "Margin (right)", also in grayscale.

<!-- example: combo -->

```ts
import { createComboChart } from '@kurabe-charts/core';

createComboChart(document.querySelector('#chart')!, {
    series: [
        {
            type: 'bar',
            axis: 'left',
            id: 'revenue',
            name: 'Revenue',
            data: [
                { time: new Date('2025-01-01'), value: 1200 },
                { time: new Date('2025-02-01'), value: 1260 },
                { time: new Date('2025-03-01'), value: 1230 },
            ],
        },
        {
            type: 'line',
            axis: 'right',
            id: 'margin',
            name: 'Margin',
            data: [
                { time: new Date('2025-01-31'), value: 4.2 },
                { time: new Date('2025-02-28'), value: -0.8 },
                { time: new Date('2025-03-31'), value: 2.9 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
    rightValueAxis: { unit: '%' },
    observationInterval: 'month',
});
```

- Each series has a `type`, `'bar'` or `'line'`, and an `axis`, `'left'` or `'right'`. Both are required. `valueAxis` is the left axis and `rightValueAxis` the right one, which is required when a series uses it. Any type can use any axis, and lines of two units can be drawn without bars. The legend is shown also for a single series.
- Both axes share their grid lines, so every line across the chart can be read on both sides. **When both axes include zero, it is at the same height.** An axis with bars always includes zero. An axis with lines only shows the range of their values, as the line chart does, so it may not include zero, and its labels show the range. To make room for a shared zero, one axis may get negative labels although it has no negative value.
- With bars, every period has a place of the same width, and a point of a line stands in the middle of the place of its period. The lines are not placed by their times.
- With `observationInterval` (`'month'` or `'year'`, in UTC), a line is cut at a period without a row, and each series may have one row per period. With bars, rows of the same month or year then share a place even if their days differ, as in the example.
- Without `observationInterval`, every different time of the bars has a place, and every value of a line must be at one of these times. Otherwise the chart throws an error, because the value would stand next to its bar and look like the value of another period.
- Make all dates the same way. The period is read in UTC, so a date made at local midnight east of UTC belongs to the day before.
- Without bars, the lines are placed by their times, as in the line chart.
- Missing values, `breakBefore`, `showPoints`, the symbols of values that stand alone and the slanted strokes at narrow cuts work as in the line chart, and missing values and zero are drawn as in the bar chart. A line over bars has a thin edge in the color of the background, and the mark of a zero bar is drawn over the line. The edge uses the `Canvas` color, which is the background color of the browser for the [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme) of the page. If your chart stands on another background, set the CSS custom property `--kurabe-chart-background` to it on the container or on an element above it.
- When every series of one axis has no value, that axis shows its unit but no numbers, and the other one can be read as usual.
- `id`, `name`, `color`, the limit of seven series, `timeAxis`, `width`, `height` and the empty state work as in the line and bar charts. Stacked bars are not supported.

## Drawing a sparkline

A sparkline is a small line without axes, followed by its latest value. Use it to compare many items at a glance, such as one in every row of a table.

![A table with a sparkline in every row](e2e/screenshots/sparklines-chromium.png)

<!-- example: sparkline -->

```ts
import { createSparkline } from '@kurabe-charts/core';

// The container is the element that holds the sparkline, such as a table cell.
export const sparkline = createSparkline(document.querySelector('#sales-trend')!, {
    name: 'Sales',
    unit: 'million yen',
    data: [
        { time: new Date('2025-01-01'), value: 820 },
        { time: new Date('2025-02-01'), value: null },
        { time: new Date('2025-03-01'), value: 845 },
        { time: new Date('2025-04-01'), value: 830 },
    ],
});

// Call sparkline.update() with new options to replace the data.
// Call sparkline.destroy() to remove the sparkline from the page.
```

In React, `Sparkline` takes the same settings.

<!-- example: sparkline-react -->

```tsx
import { Sparkline } from '@kurabe-charts/react';

const data = [
    { time: new Date('2025-01-01'), value: 820 },
    { time: new Date('2025-02-01'), value: 845 },
    { time: new Date('2025-03-01'), value: 830 },
];

export const SalesRow = () => (
    <tr>
        <th scope="row">Sales</th>
        <td>
            <Sparkline name="Sales" unit="million yen" data={data} />
        </td>
    </tr>
);
```

- **Each sparkline has its own scale.** Its height runs from its lowest to its highest value, and its width from its first to its last row. Zero is not included, so the line does not show where zero is. A small change can look large, so compare shapes between rows, not heights or slopes. When the size of the change matters, use a line chart with its axes.
- The latest value is the value of the last row, written with all its digits, as in a tooltip without `fractionDigits`. When that value is `null`, the sparkline says **missing**. It never shows an earlier value in its place. The chart cannot know of rows that you do not pass: if a period should have a value and does not, pass a row with `value: null`.
- Without any value, as with `data: []` or only `null`, it says **no data**.
- Missing values, months without a row and `breakBefore` cut the line as in the line chart, and a value whose neighbours are both missing is drawn as a dot. Where the values on both sides of a cut are less than 8 px apart, two short slanted strokes (`//`) show it, smaller than in the line chart. Where many cuts follow each other closely, as when every other month of several years is missing, the strokes and dots show that the line is broken there but not how many times.
- The line is 96 px wide. The latest value stands beside it, and moves below it when there is no room, so the lines of one table column have the same width. The line gets narrower only when the column itself is narrower than 96 px. A number is never cut off or broken, so in a column of a fixed width that is narrower than the number, the number reaches out of the column.
- A sparkline has no tooltip and cannot be focused, so a table of them adds no Tab stops. Readers see only the latest value. Show the other values in a line chart or a table of numbers where they are needed.
- Assistive technology reads it as one image: the name, the unit, and the latest value with its date, such as "Sales (million yen): latest 830, 2025-04-01".

| Setting | Meaning |
| --- | --- |
| `name` | Required. Name of the line. It is not shown; assistive technology reads it. |
| `unit` | Required. Unit of the values. It is written after the latest value in a smaller font. |
| `data` | Required. `{ time, value }` rows from the oldest to the newest, without repeated times. |
| `breakBefore` | Times before which the line is cut, as in the [line chart](#cutting-a-line-where-values-cannot-be-compared). |
| `observationInterval` | `'month'` cuts the line also at a month without a row. |
| `color` | CSS color of the line. Defaults to the first color of the line chart. |
| `showUnit` | Defaults to `true`. Pass `false` when the heading of the column shows the unit. Assistive technology still reads the unit. |
| `width` | Width of the line in CSS pixels, at least 24. The latest value takes its own width beside it. Without it, the width is decided as described above. |
| `height` | Height of the line in CSS pixels, at least 12. Defaults to 24. |

## Showing a part of the period

Pass `timeRange` to a line, bar or combined chart to show only the latest years or months of the data. Keep passing all rows: the chart leaves out the others, for every series alike.

<!-- example: time-range -->

```ts
import { createLineChart, type LineChartOptions } from '@kurabe-charts/core';

const options: LineChartOptions = {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2020-12-01'), value: 640 },
                { time: new Date('2021-12-01'), value: 690 },
                { time: new Date('2022-12-01'), value: 720 },
                { time: new Date('2023-12-01'), value: 810 },
                { time: new Date('2024-12-01'), value: 790 },
                { time: new Date('2025-12-01'), value: 860 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
};
const end = new Date('2025-12-01');

// Shows 2023, 2024 and 2025. The row of December 1, 2022 is not included.
const chart = createLineChart(document.querySelector('#chart')!, { ...options, timeRange: { end, years: 3 } });

// Shows 2021 to 2025, with axes that follow the added rows.
chart.update({ ...options, timeRange: { end, years: 5 } });
```

In React, pass the same object as `timeRange={range}`, and keep it outside the component or with `useMemo`.

- `end` is the latest time to show. Pass either `years` or `months` with it, as a positive whole number. The chart does not choose the end: pass the time of your latest row to show the latest years.
- **The row at `end` is included, and the row exactly the given length earlier is not.** With `end` on December 1, 2025 and `years: 3`, the rows after December 1, 2022 up to December 1, 2025 are shown. So three complete years of monthly rows are 36 rows, not 37.
- The length is counted on the calendar in UTC, never in rows. When months are absent, fewer rows are shown, not older ones.
- **With `observationInterval`, whole months or years are compared**, because each row stands for one. The month or year that contains `end` is the last one shown, and the given length is the number of them. Rows dated at the start and at the end of the same month are therefore shown together. With `observationInterval: 'year'`, `months` must be a multiple of 12.
- Without `observationInterval`, times are compared as instants: a row later on the day of `end` than `end` itself is not shown. From the last day of a month, the chart counts back to the last day of a month, so one year up to February 28, 2025 starts after February 29, 2024. A day that the earlier month does not have becomes its last day.
- Make `end` and the times of the rows at midnight in UTC, such as `new Date('2025-02-28')`. A date made at local midnight can be on another day in UTC, or an hour off after a clock change, so without `observationInterval` a row at the start of the range may be included by mistake. In Tokyo, rows at local month ends up to February 28, 2025 would include February 29, 2024 in one year.
- The axes, the legend, the tooltip and the [summary for screen readers](#reading-a-chart-with-assistive-technology) follow the rows inside the range, as if you had passed only those. The time axis runs from the first to the last of these rows, so it can be shorter than the range. Missing values, months without a row and `breakBefore` cut the line as before, and a value whose neighbours are outside the range is drawn as a point.
- A series without a value in the range has "(no data)" after its name, and when no series has one, the chart shows "No data to show".
- Without `timeRange`, all rows are shown. Your `data` arrays are not changed, and rows outside the range are still checked for invalid values.
- Going back to an earlier range at the same width draws the same chart again. A tooltip closes when its time is no longer in the range.
- Sparklines do not take `timeRange`.

### Switching the period with buttons

The chart draws no buttons of its own, so your app adds them and passes the chosen `timeRange`. A drag on the chart moves the tooltip or scrolls, not the period. Native buttons in a group work with a mouse, touch and the keyboard: Tab moves to a button, and Enter or Space chooses it.

<!-- example: period-buttons -->

```ts
import { createLineChart, type LineChartOptions } from '@kurabe-charts/core';

const options: LineChartOptions = {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2020-12-01'), value: 640 },
                { time: new Date('2021-12-01'), value: 690 },
                { time: new Date('2022-12-01'), value: 720 },
                { time: new Date('2023-12-01'), value: 810 },
                { time: new Date('2024-12-01'), value: 790 },
                { time: new Date('2025-12-01'), value: 860 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
};
const end = new Date('2025-12-01');
const showing = (years: number): LineChartOptions => ({ ...options, timeRange: { end, years } });

const container = document.querySelector('#chart')!;
const chart = createLineChart(container, showing(3));

// The buttons are outside the chart, so the focus stays on them while it is drawn again.
const group = document.createElement('div');
group.className = 'periods';
group.setAttribute('role', 'group');
group.setAttribute('aria-label', 'Time range');

const buttons = [3, 5].map((years) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${String(years)} years`;
    button.setAttribute('aria-pressed', String(years === 3));
    button.addEventListener('click', () => {
        chart.update(showing(years));
        // Marked after the update: a chart that cannot be drawn keeps its period, and so does the mark.
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    });
    return button;
});
group.append(...buttons);
container.before(group);
```

In React, keep the chosen number of years in state.

<!-- example: period-buttons-react -->

```tsx
import { LineChart } from '@kurabe-charts/react';
import { useMemo, useState } from 'react';

const series = [
    {
        id: 'sales',
        name: 'Sales',
        data: [
            { time: new Date('2020-12-01'), value: 640 },
            { time: new Date('2021-12-01'), value: 690 },
            { time: new Date('2022-12-01'), value: 720 },
            { time: new Date('2023-12-01'), value: 810 },
            { time: new Date('2024-12-01'), value: 790 },
            { time: new Date('2025-12-01'), value: 860 },
        ],
    },
] as const;
const valueAxis = { unit: 'million yen' };
const end = new Date('2025-12-01');

export const Sales = () => {
    const [years, setYears] = useState(3);
    const timeRange = useMemo(() => ({ end, years }), [years]);
    return (
        <>
            <div className="periods" role="group" aria-label="Time range">
                {[3, 5].map((choice) => (
                    <button key={choice} type="button" aria-pressed={choice === years} onClick={() => setYears(choice)}>
                        {choice} years
                    </button>
                ))}
            </div>
            <LineChart series={series} valueAxis={valueAxis} timeRange={timeRange} />
        </>
    );
};
```

Style the chosen button and the focus with something other than color:

```css
.periods {
    display: flex;
    gap: 0.25rem;
    margin-block-end: 0.5rem;
}

.periods button {
    padding: 0.375rem 0.75rem;
}

/* Underlined and bold, so that the chosen period can be told apart without color. */
.periods button[aria-pressed='true'] {
    font-weight: 700;
    text-decoration-line: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 3px;
}

.periods button:focus-visible {
    outline: 3px solid;
    outline-offset: 2px;
}
```

- `aria-pressed` tells assistive technology which period is chosen, and `aria-label` names the group.
- The underline and the focus ring are drawn in the text color of the button. If your page also has a dark background, set its [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme) to match, so that the browser draws the buttons for that background. A page that follows the system setting uses `:root { color-scheme: light dark; }`.
- The chart is drawn again without animation, also for readers who prefer reduced motion. If you add transitions to your buttons, turn them off in `@media (prefers-reduced-motion: reduce)`.
- The tooltip works as before after a switch.

## Choosing the decimal places

Pass `fractionDigits` with `valueAxis` in a line, bar or combined chart to write its values with a fixed number of decimal places. In a combined chart, `rightValueAxis` has its own number and its own unit. React takes the same settings.

<!-- example: decimals -->

```ts
import { createComboChart } from '@kurabe-charts/core';

createComboChart(document.querySelector('#chart')!, {
    series: [
        {
            type: 'bar',
            axis: 'left',
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2025-01-01'), value: 12.345 },
                { time: new Date('2025-02-01'), value: 13.08 },
                { time: new Date('2025-03-01'), value: 11.9 },
            ],
        },
        {
            type: 'line',
            axis: 'right',
            id: 'margin',
            name: 'Margin',
            data: [
                { time: new Date('2025-01-01'), value: 4.25 },
                { time: new Date('2025-02-01'), value: 3.1 },
                { time: new Date('2025-03-01'), value: 2.875 },
            ],
        },
    ],
    // The tooltip writes 12.345 as 12.35 億円 (億円 means 100 million yen).
    valueAxis: { unit: '億円', fractionDigits: 2 },
    // The tooltip writes 4.25 as 4.3 %.
    rightValueAxis: { unit: '%', fractionDigits: 1 },
    observationInterval: 'month',
});
```

- `fractionDigits` is a whole number from 0 to 20. It applies to the labels of that axis and to the values of its series in the tooltip. Zeros fill up missing places: with 2, `1.5` is written `1.50`.
- **The tooltip rounds the value that you passed, half away from zero.** With 2, `1.005` becomes `1.01` and `-1.005` becomes `−1.01`. A value that is rounded to zero is written without a sign, such as `0.00`, and looks the same as zero there. A missing value still says "missing".
- **The labels of the axis are never rounded.** Where the steps of the axis need more decimal places than `fractionDigits`, all its labels get them. With 0, an axis in steps of 0.5 is still labeled `0.0`, `0.5`, `1.0`, because whole numbers would repeat a label or name a value that is not at that place. The tooltip keeps to `fractionDigits`, so there it is coarser than the axis: a point on the line of `0.5` reads `1`. Pass as many decimal places as your readers need to tell the values apart.
- Only the text changes. Rounding does not move a point, a bar or a grid line to another value. Longer labels take more width, so the plot gets narrower, and a chart that follows its container becomes wider than it when they do not fit.
- Without `fractionDigits`, the axis has as many decimal places as its steps need, and the tooltip shows [every digit](#reading-exact-values).
- The chart does not convert units. To show yen as 億円 or a ratio as a percentage, convert the values before you pass them. The unit is always plain text, in a smaller font than the values.
- Sparklines do not take `fractionDigits`.

## Reading exact values

Line, bar and combined charts have a tooltip with the values of one time, exact unless you [choose the decimal places](#choosing-the-decimal-places). Sparklines have none. It shows the time in UTC and, for every series, the sample from the legend, the name, the value and the unit. A band behind the bars of a period, or a line through a time with rings on the values, shows which place is selected. The tooltip is on by default. Pass `tooltip: false` (`tooltip={false}` in React) to turn it off.

| Input | Show and move | Close |
| --- | --- | --- |
| Mouse | Move the pointer over the chart. | Move the pointer away, or press Escape. |
| Touch | Tap the chart, or drag sideways. A vertical swipe scrolls the page. | Touch the page outside the chart, or swipe up or down. |
| Keyboard | Move to the chart with Tab. Left and Right go one time back or forward, Page Up and Page Down a tenth of the times, and Home and End to the first and the last. A wide chart scrolls to the selected time. | Press Escape, or leave the chart with Tab. After Escape, Left or Right opens the tooltip again, and the other keys scroll the page. |

- Without `fractionDigits`, values are written with all the digits that the number has, so `0.1 + 0.2` reads `0.30000000000000004`. Thousands are grouped with commas and negative values start with "−", as on the value axis. Very large numbers (from 1e21) and very small ones (below 0.000001) then use the exponent form.
- **missing** stands for a value that is `null`. In a chart with bars and `observationInterval`, it also stands for a period without a row.
- **not observed** stands for a series without a row at the selected time. A value of another time is never shown in its place.
- A chart with bars lets you select every period that has a place. A line chart, and a combined chart without bars, let you select every time that has a row in any series, including rows with `null`. A month without any row cannot be selected there.
- Names and units are always shown as text. HTML in them is not interpreted.
- Each chart with a tooltip and a value can be focused, which adds one Tab stop per chart. On a page with many charts, such as one in every row of a table, turn the tooltip off where it is not needed.
- Screen readers get the same values. See [Reading a chart with assistive technology](#reading-a-chart-with-assistive-technology).
- The tooltip reads the `data` arrays again when it is used. Do not change them in place; pass new arrays to `update` (or new props).
- The tooltip is shown only while a part of the selected time can be seen inside the plot. It closes, or does not open, when scrolling or a container cuts that place off, even if the legend or the time axis is still in view. Elements drawn on top of the chart, such as a sticky header, are not taken into account, and neither are `clip-path` or the inside of a closed shadow root that the chart is slotted into.
- The tooltip stays inside the window, also from a container with `overflow: hidden`. One that is taller than the window, as with many long names on a low screen, is cut off at the bottom. In a chart that is wider than its container, a sideways swipe scrolls instead of moving the tooltip; a tap still selects.
- The tooltip uses the `Canvas` and `CanvasText` colors of the browser. If you set `--kurabe-chart-background`, it uses that background and the text color of the chart.

### Reading a chart with assistive technology

Line, bar and combined charts need no setting for screen readers. The summary is the accessible name of the chart, and a chart with a tooltip and a value is a slider whose value is the selected time.

| What | Example |
| --- | --- |
| Summary | `Combined chart of Sales (left axis, 億円), Margin (right axis, %), 2025-01 to 2025-06` |
| Selected time | `2025-02; Sales: 1.28 億円; Margin: 0.8 %` |

- **The summary** has the kind of the chart, every series with its unit, and the first and the last time that are shown. In a combined chart, it also says which axis each series uses. It follows `timeRange` and every update. A series without a value is marked "no data", and when no series has one, "no data" stands in place of the period.
- **The selected time** has the name, the value and the unit of every series, written as in the tooltip, also with `fractionDigits`. "missing" and "not observed" mean the same as there, so a missing value never reads as `0`.
- Move to the chart with Tab, which selects the time that was selected last, or the latest one. The [keys of the tooltip](#reading-exact-values) then move between the times. As in the table there, Page Up goes back and Page Down goes forward, which is the other way round than in many sliders.
- Before a time is selected and after the tooltip is closed, the chart says "No time selected". It also does when a new range leaves the selected time out, so no old value stays behind. A time that the keyboard selected can still be read while its tooltip is not shown, which is where the page cuts it off or scrolls it away, and after the mouse leaves the chart. An update then changes the values without opening the tooltip, and Left and Right go on from that time and open it. Pointing at another time selects that one instead.
- With `tooltip: false`, the chart is an image with the same summary. It cannot be focused, and its values cannot be read one by one. Give readers a table of the numbers where they need them.
- A sparkline is an image that is named after its series, unit and latest value. It adds no Tab stop.
- The words of the chart, such as "missing", are in English.

## Using the charts in React

`@kurabe-charts/react` needs React 19, which your app provides. `LineChart` takes the same settings as `createLineChart`, `BarChart` as `createBarChart`, `ComboChart` as `createComboChart`, and `Sparkline` as [`createSparkline`](#drawing-a-sparkline). Changing the props redraws the chart, and removing the component removes the chart. On the server they render an empty `div`, and the browser draws the chart after the first render. [Getting started](#getting-started) shows an example of `LineChart`.

- The entry of the package starts with `'use client'`, so a Server Component, such as one in a framework that supports React Server Components, can import `LineChart`, `BarChart`, `ComboChart` and `Sparkline` directly. The props that a Server Component passes must be values that React can send to the browser: plain objects, arrays, strings, numbers, `null` and `Date` work, so `series`, `valueAxis`, `rightValueAxis`, `timeAxis`, `timeRange`, `data` and `breakBefore` can be passed. Instances of classes, such as rows from some database libraries, and functions cannot. Convert them to plain objects first.
- Define the `series`, `valueAxis`, `rightValueAxis`, `timeAxis`, `timeRange`, `data` and `breakBefore` values outside the component, or keep them with `useMemo`. The chart is redrawn whenever one of the props is a new object.
- Invalid props, such as a `NaN` value, throw an error when React commits the render. Put an error boundary above the chart to show a message. The boundary shows the message until it is reset, so reset it when the props change, for example by changing its `key`. A chart that was already drawn is removed with the error.

### Types of the data and the settings

Import the types of the data and the settings that you pass to the components from `@kurabe-charts/react`. They are the same types as in `@kurabe-charts/core`, so your app does not have to add core as a dependency.

> **Not in 0.1.0.** Version 0.1.0 of `@kurabe-charts/react` does not export these types, and importing one fails with `has no exported member` (TS2305). With that version, take a type from the props of a component instead, such as `LineChartProps['series'][number]` for `LineSeries` or `NonNullable<LineChartProps['timeRange']>` for `TimeRange`.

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

| Type | What it describes |
| --- | --- |
| `LineSeries`, `LinePoint` | A series of `LineChart` and one row of it. `Sparkline` takes `LinePoint` rows as `data`. |
| `BarSeries`, `BarPoint` | A series of `BarChart` and one row of it. |
| `ComboSeries`, `ComboBarSeries`, `ComboLineSeries` | A series of `ComboChart`: either one, the bars or the line. |
| `ValueAxisSide` | The `axis` of a series of `ComboChart`. |
| `ValueAxisOptions` | `valueAxis` and `rightValueAxis`. |
| `TimeAxisOptions` | `timeAxis`. |
| `TimeRange` | `timeRange`. |
| `ObservationInterval` | `observationInterval` of `LineChart` and `Sparkline`, which is `'month'`. `BarChart` and `ComboChart` also accept `'year'`: use `BarChartProps['observationInterval']` or `ComboChartProps['observationInterval']` for their value. |

## Development

You need Git, [Node.js](https://nodejs.org/) at the version in [.node-version](.node-version), and [pnpm](https://pnpm.io/installation) at the version in the `packageManager` field of [package.json](package.json). If you use [fnm](https://github.com/Schniz/fnm), run `fnm install` in the repository to get the right Node.js version.

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL that `pnpm dev` prints, usually `http://localhost:5173/`. The page shows a line chart with synthetic monthly data. Select another dataset under **Data** to see several series or bars. The same charts drawn with the React package are on `/react.html`, and tables of sparklines are on `/sparklines.html` and `/sparklines-react.html`. Press Ctrl+C in the terminal to stop it.

Run these commands before opening a pull request. The same checks run in CI.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The project documents are written in Japanese. Issues and pull requests can be written in English or Japanese.

- [Product goals](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security policy for development](docs/SECURITY.md)
- [Development guide](.harness/GUIDE.md)

## License

Released under the [MIT License](LICENSE).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, follow [SECURITY.md](SECURITY.md).
