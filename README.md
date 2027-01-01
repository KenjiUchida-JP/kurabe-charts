# Kurabe Charts

[日本語](README.ja.md)

A TypeScript charting library for comparing values without misreading them. It aims to be general purpose, starting with charts for financial and time series comparisons.

> **Status:** Early development. The core package and the React package can draw line charts with up to seven series. There is no npm package yet.

## Planned scope

- Line, bar and combined charts with left and right axes, plus sparklines
- Missing values shown as gaps, never silently connected or filled in
- A React package, and a core package that works without React
- Mouse, touch and keyboard interaction
- No network requests or usage tracking

Pie charts, scatter plots and other types will follow. Maps, 3D charts and network diagrams are out of scope for now.

## Drawing a line chart

The packages are not published to npm yet, and their names are provisional, so `pnpm add @kurabe-charts/core` does not work yet. CI installs the packed files of both packages into apps outside this repository and runs the first and the last example on this page as written, and type-checks the other one (see [CONTRIBUTING.md](CONTRIBUTING.md#check-the-packages-that-users-install)). The [playground](playground/src/main.ts) shows the same chart in a working page.

<!-- example: core -->

```ts
import { createLineChart } from '@kurabe-charts/core';

const container = document.querySelector('#chart')!;

const chart = createLineChart(container, {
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

- Time labels are shown in UTC, and so are the months described below. `new Date('2025-01-01')` is midnight in UTC, while `new Date(2025, 0, 1)` is midnight in the local time zone and may be drawn on the previous day.
- Write a missing value as `value: null`. The line is cut there, and the value is never drawn as zero or filled in. A value whose neighbours are both missing is drawn as a point.
- Set `observationInterval: 'month'` to cut the line also at a month that has no row. Each month may have at most one row, and two rows in the same month throw an error. Without it, rows are connected however far apart they are, and only `null` cuts the line.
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

- Each series has its own color and dash pattern, and its own symbol for values that stand alone, so the lines can be told apart without color. The gaps inside a dashed line are 3 px, and a wider break means that values are missing.
- The chart recognizes a series by its `id`. The remaining series keep their look when you reorder or rename series, or add or remove others. Two series with the same `id` throw an error.
- Pass `color` to choose the color of a series: any CSS color, including a custom property such as `var(--brand)`. Check that it is readable on your background. The default colors are readable on light and dark backgrounds. You cannot choose the dash pattern or the symbol.
- A new chart picks its default looks in the order of the series. So does a React component that is mounted again. The exception is a chart that you create in the same container after `chart.destroy()`: series with the same `id` keep their look. Pass `color` if a series must have the same color in several charts.
- The series may be observed at different times. The time axis covers the rows of all of them. `observationInterval` applies to every series.
- A series without a value has "(no data)" after its name in the legend, and the other lines are drawn as usual.
- The legend wraps when the chart is narrow, and every row of it leaves less height for the lines. A name that does not fit is shortened. If `height` leaves no room for the lines, a chart that follows its container becomes wider, and a chart with a fixed `width` throws an error that says how many pixels to add.
- More than seven series throw an error, because their lines could not be told apart. Show fewer series, or split them into several charts.

## Using the chart in React

`@kurabe-charts/react` needs React 19, which your app provides. The component takes the same settings as `createLineChart`. Changing the props redraws the chart, and removing the component removes the chart. On the server it renders an empty `div`, and the browser draws the chart after the first render. It is not published to npm yet either.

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

- The entry of the package starts with `'use client'`, so a Server Component, such as one in a framework that supports React Server Components, can import `LineChart` directly. The props that a Server Component passes must be values that React can send to the browser: plain objects, arrays, strings, numbers, `null` and `Date` work, so `series`, `valueAxis` and `timeAxis` can be passed. Instances of classes, such as rows from some database libraries, and functions cannot. Convert them to plain objects first.
- Define the `series`, `valueAxis` and `timeAxis` values outside the component, or keep them with `useMemo`. The chart is redrawn whenever one of the props is a new object.
- Invalid props, such as a `NaN` value, throw an error when React commits the render. Put an error boundary above the chart to show a message. The boundary shows the message until it is reset, so reset it when the props change, for example by changing its `key`. A chart that was already drawn is removed with the error.

## Development

You need Git, [Node.js](https://nodejs.org/) at the version in [.node-version](.node-version), and [pnpm](https://pnpm.io/installation) at the version in the `packageManager` field of [package.json](package.json). If you use [fnm](https://github.com/Schniz/fnm), run `fnm install` in the repository to get the right Node.js version.

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL that `pnpm dev` prints, usually `http://localhost:5173/`. The page shows a line chart with synthetic monthly data. Select another dataset under **Data** to see several series. The same chart drawn with the React package is on `/react.html`. Press Ctrl+C in the terminal to stop it.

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
