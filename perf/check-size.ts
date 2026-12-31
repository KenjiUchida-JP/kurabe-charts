import { checkSizes } from './size.ts';

// Fails when core or react adds more than the limit to an application, or when the size cannot be measured.
// It runs in CI through `pnpm size`. The limit is in e2e/perf-budget.ts, and the way of measuring is in perf/size.ts, as for `pnpm perf`.
const { exitCode, lines } = await checkSizes();
for (const line of lines) console.log(line);
process.exitCode = exitCode;
