import { createLineChart } from '@kurabe-charts/core';

// Used on the global object so that the bundler keeps it, as an application that calls it would.
Object.assign(globalThis, { createLineChart });
