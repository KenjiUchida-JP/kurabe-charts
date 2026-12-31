# Kurabe Charts

[日本語](README.ja.md)

A TypeScript charting library for comparing values without misreading them. It aims to be general purpose, starting with charts for financial and time series comparisons.

> **Status:** Early development. The core package can draw a single line chart. There is no npm package yet.

## Planned scope

- Line, bar and combined charts with left and right axes, plus sparklines
- Missing values shown as gaps, never silently connected or filled in
- A React package, and a core package that works without React
- Mouse, touch and keyboard interaction
- No network requests or usage tracking

Pie charts, scatter plots and other types will follow. Maps, 3D charts and network diagrams are out of scope for now.

## Drawing a line chart

The packages are not on npm yet, so this example runs only inside this repository. The [playground](playground/src/main.ts) shows it in a working page.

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
- When there is no row or no value, the chart shows "No data to show" instead of axes.
- Multiple series and automatic resizing are not supported yet. Invalid values, such as `NaN`, throw an error instead of being drawn.

## Development

You need Git, [Node.js](https://nodejs.org/) at the version in [.node-version](.node-version), and [pnpm](https://pnpm.io/installation) at the version in the `packageManager` field of [package.json](package.json). If you use [fnm](https://github.com/Schniz/fnm), run `fnm install` in the repository to get the right Node.js version.

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL that `pnpm dev` prints, usually `http://localhost:5173/`. The page shows a line chart with synthetic monthly data. Press Ctrl+C in the terminal to stop it.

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
