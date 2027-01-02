import type { InspectContext, PackageExpectation } from './inspect.ts';

export const fixtureLicense = `MIT License

Copyright (c) 2026 Example Owner

Permission is hereby granted, free of charge, to any person obtaining a copy of this software.
`;

export const fixtureContext: InspectContext = {
    license: fixtureLicense,
    machinePaths: ['/home/maintainer/work/kurabe-charts', '/home/maintainer'],
};

export const coreExpectation: PackageExpectation = { name: '@kurabe-charts/core', clientDirective: false };
export const reactExpectation: PackageExpectation = { name: '@kurabe-charts/react', clientDirective: true };

const json = (value: unknown): Buffer => Buffer.from(`${JSON.stringify(value, null, 4)}\n`);

/** A small package that satisfies every check, shaped like the real ones: ESM files, declarations, a README and a license. */
export const validCore = (): Map<string, Buffer> =>
    new Map([
        [
            'package.json',
            json({
                name: '@kurabe-charts/core',
                version: '0.0.0',
                license: 'MIT',
                repository: { type: 'git', url: 'git+https://github.com/KenjiUchida-JP/kurabe-charts.git', directory: 'packages/core' },
                type: 'module',
                sideEffects: false,
                exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
                files: ['dist'],
                dependencies: { 'd3-scale': '^4.0.3' },
            }),
        ],
        ['LICENSE', Buffer.from(fixtureLicense)],
        ['README.md', Buffer.from('# @kurabe-charts/core\n\nCharts.\n')],
        ['dist/index.js', Buffer.from(`export { createLineChart } from './line-chart.js';\n`)],
        ['dist/index.d.ts', Buffer.from(`export { createLineChart } from './line-chart.js';\n`)],
        [
            'dist/line-chart.js',
            Buffer.from(`import { scaleLinear } from 'd3-scale';\n\n/** Draws a chart. */\nexport const createLineChart = () => scaleLinear();\n`),
        ],
        ['dist/line-chart.d.ts', Buffer.from(`export declare const createLineChart: () => unknown;\n`)],
    ]);

export const validReact = (): Map<string, Buffer> =>
    new Map([
        [
            'package.json',
            json({
                name: '@kurabe-charts/react',
                version: '0.0.0',
                license: 'MIT',
                repository: { type: 'git', url: 'git+https://github.com/KenjiUchida-JP/kurabe-charts.git', directory: 'packages/react' },
                type: 'module',
                sideEffects: false,
                exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
                files: ['dist'],
                dependencies: { '@kurabe-charts/core': '0.0.0' },
                peerDependencies: { react: '^19.0.0' },
            }),
        ],
        ['LICENSE', Buffer.from(fixtureLicense)],
        ['README.md', Buffer.from('# @kurabe-charts/react\n\nCharts.\n')],
        ['dist/index.js', Buffer.from(`'use client';\nexport { LineChart } from './line-chart.js';\n`)],
        ['dist/index.d.ts', Buffer.from(`export { LineChart } from './line-chart.js';\n`)],
        [
            'dist/line-chart.js',
            Buffer.from(
                `import { createLineChart } from '@kurabe-charts/core';\nimport { createElement } from 'react';\nexport const LineChart = () => createElement('div', { ref: createLineChart });\n`,
            ),
        ],
        [
            'dist/line-chart.d.ts',
            Buffer.from(`import { type ReactElement } from 'react';\nexport declare function LineChart(): ReactElement;\n`),
        ],
    ]);
