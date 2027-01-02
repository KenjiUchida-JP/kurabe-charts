# @kurabe-charts/react

[日本語の案内](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)

React components for comparing values without misreading them: line charts, bar charts, combined charts of bars and lines with value axes on the left and the right, and sparklines. Missing values are shown as gaps, never silently connected or filled in. The library makes no network requests and does not track usage.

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

## Supported environments

- **Browsers:** Chrome, Edge, Firefox and Safari, on desktop and mobile, in versions released within the last 30 months. There are no polyfills.
- **React:** React 19.0.0 or later, below 20 (`react@^19.0.0`).
- **Modules:** ES modules with type declarations. There is no CommonJS build. In TypeScript, set `moduleResolution` to `bundler`, `node16` or `nodenext`.
- **Server rendering:** importing the package on a server does not throw, but charts are drawn only in the browser. The components render an empty `div` on the server. The package has not been tested in a framework that supports React Server Components.

## Documentation

The [guide in the repository](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.md) ([日本語](https://github.com/KenjiUchida-JP/kurabe-charts/blob/HEAD/README.ja.md)) describes the other charts and their settings. It follows the latest source, so it can describe changes that are not in the version that you installed.
