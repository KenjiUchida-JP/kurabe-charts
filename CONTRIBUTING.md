# Contributing

Thank you for your interest in Kurabe Charts. Bug reports, questions and pull requests are welcome.

You can write issues and pull requests in English or Japanese. The maintainer writes in Japanese and may reply in either language.

Everyone who takes part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). It applies to issues, pull requests, reviews and the other places that its [Scope](CODE_OF_CONDUCT.md#scope) lists.

## Where to ask and report

| What you have | Where to send it | Who can see it |
| --- | --- | --- |
| A question about using or contributing to the library | [Open an issue](https://github.com/KenjiUchida-JP/kurabe-charts/issues/new) | Everyone |
| A bug or an idea | [Open an issue](https://github.com/KenjiUchida-JP/kurabe-charts/issues/new) | Everyone |
| A security vulnerability | The private form described in [SECURITY.md](SECURITY.md) | You and the maintainer |
| A possible violation of the Code of Conduct | The same private form, with a title that starts with `[Conduct]`. Read [Reporting an issue](CODE_OF_CONDUCT.md#reporting-an-issue) first | You and the maintainer |

## Before you start

- For a bug or a small fix, open a pull request, or an issue first if you are unsure.
- For a large change, such as a new chart type, a change to the public API or a new dependency, please open an issue and discuss it before writing code. This avoids work on a change that does not fit the project. The goals and the scope are in [docs/PRODUCT.md](docs/PRODUCT.md) (Japanese).
- Report security vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Do not open a public issue.
- Use synthetic data in tests, examples, screenshots and issues. Do not include real data or the names of private applications.

## Set up the environment

You need Git, Node.js at the version in [.node-version](.node-version), and pnpm at the version in the `packageManager` field of [package.json](package.json). Other versions may fail the checks.

Fetch the code and install the dependencies from the lock file. To contribute from a fork, clone your fork instead.

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
git switch -c my-change
```

If you use [fnm](https://github.com/Schniz/fnm), run these commands in the repository. They install and select the Node.js version in `.node-version`.

```sh
fnm install
fnm use
```

Then install the dependencies.

```sh
pnpm install --frozen-lockfile
```

## Check your changes

Run the playground to see the chart in a browser.

```sh
pnpm dev
```

Open the local URL that the command prints, usually `http://localhost:5173/`. Press Ctrl+C to stop it.

Before you open a pull request, run these commands from the repository root. The same checks run in CI.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Run them one after another. `pnpm lint`, `pnpm typecheck` and `pnpm build` write to the same `packages/core/dist` folder and must not run at the same time. To run a single test file, use `pnpm exec vitest run <part of the path>`.

The browser tests check how the chart looks in Chromium, Firefox and WebKit. They run in a pinned Playwright Docker image, so a laptop and CI draw the same pixels. You need [Docker](https://docs.docker.com/get-started/get-docker/) to run them. The script runs the container as your user, so use a regular (rootful) Docker. Rootless Docker and Podman are not supported.

```sh
pnpm e2e
```

The first run pulls the image, which is about 4 GB. The container has no network, and it does not share `node_modules` with your checkout. Do not run `pnpm e2e` at the same time as `pnpm lint`, `pnpm typecheck` or `pnpm build`. To run a part of the tests, pass the options of Playwright, for example `pnpm e2e --project chromium` or `pnpm e2e --grep gaps`.

Images in `e2e/screenshots` must match exactly. If you change how the chart looks on purpose, run `pnpm e2e --update-snapshots`, open every changed image to check that it is what you meant, run `pnpm e2e` again, and commit the images with your change. On a machine that is not x86-64, the tests run under emulation and are slower.

### Check the packages that users install

Users install the files that `pnpm pack` makes, not the sources in this repository. Tests that run against the sources cannot find a missing file, a wrong entry in `exports`, a lost declaration file or a second copy of core. This command can.

```sh
pnpm package-check
```

It builds both packages from scratch, packs them, and inspects the packed files (contents, README, license, declarations, `'use client'`, paths of the machine that built them, one version number for both packages, whether npm accepts the manifest, and [publint](https://publint.dev/)). Then it installs only the packed files into two apps in a temporary folder outside the repository, one for core and one for React, and runs the examples of `README.md` as written. It type-checks and builds both apps and draws them in Chromium, Firefox and WebKit. Both apps must use the core that was packed with them, which the command checks by content. The core app must install no React, and both READMEs must state the React versions that the React package asks for.

It needs Docker, like `pnpm e2e`, and a network connection to fetch the dependencies of the apps. Do not run it at the same time as `pnpm lint`, `pnpm typecheck`, `pnpm build` or `pnpm e2e`, because they write to the same `dist` folders. CI also publishes the packed files to a temporary registry on the CI machine and installs them from there by version (`pnpm npm-release rehearse`), to check the order and the commands of a release. Add `--no-browser` to skip the browsers, `--keep-going` to see every problem and not only the first, and `--keep` to keep the temporary folder. The command never publishes anything to npm.

The first code block after `<!-- example: core -->` and after `<!-- example: react -->` in `README.md` is the example that the apps run. The blocks after `<!-- example: several-series -->`, `<!-- example: breaks -->`, `<!-- example: time-range -->`, `<!-- example: period-buttons -->`, `<!-- example: bars -->`, `<!-- example: combo -->`, `<!-- example: decimals -->` and `<!-- example: sparkline -->` are only type-checked in the core app, and the blocks after `<!-- example: period-buttons-react -->`, `<!-- example: sparkline-react -->` and `<!-- example: react-types -->` in the React app. The React app does not depend on core, and `package-check/apps/react/src/types.tsx` imports the types of the props from the React package alone. Keep the examples in `README.ja.md` the same, apart from comments.

`packages/core/README.md` and `packages/react/README.md` are packed with the packages, and the npm page of a published version cannot be changed afterwards. Their `core-html`, `core`, `react` and `react-types` examples are the same code as in `README.md`, so change them together. Use `https` URLs for links and images, and do not write whether the packages are published or how to build them from this repository. The command fails if a package has no `README.md` or breaks one of these rules.

### Measure performance

```sh
pnpm perf
```

It measures how long each kind of chart takes to draw and to update, the time between frames while the pointer moves over a tooltip, whether memory keeps growing after a chart is removed, and how large the packages are. It runs the pages of the playground in the same pinned Playwright image as `pnpm e2e`, so it needs Docker. The short run takes about four and a half minutes and uses Chromium only; `--only` with `line`, `bar`, `combo` or `sparkline`, separated by commas, measures those charts only. `pnpm perf --full` uses all three browsers and takes about 43 minutes. Do not run anything heavy while it runs, and do not run it at the same time as the other commands in this section. Compare results only from the same machine. The table at the end judges the result against the agreed limits. Of these limits, CI checks the size that each kind of chart in core and react adds to an application, with `pnpm size` (no Docker needed), and its browser tests fail when a removed chart leaves elements or listeners behind. If your change touches how a chart is drawn or computed, run `pnpm perf` and put the table in your pull request. The `verify` skill (`.agents/skills/verify/SKILL.md`) explains what is measured, how to repeat it and how to read the tables.

When you change the behavior, add or update a test. When you change the README, change `README.md` and `README.ja.md` together so that they say the same thing.

## Open a pull request

1. Branch from `develop` and open the pull request against `develop`.
2. Describe what changes for users, why you chose this approach, and how you checked it.
3. Wait for the CI checks to pass. The maintainer reviews every pull request and merges it.

## The development harness is optional

The repository contains a development harness for AI coding agents: `AGENTS.md`, `CLAUDE.md`, the skill folders (`.agents/`, `.claude/`, `.codex/`, `.grok/`) and `.harness/`. The maintainer uses it. You do not need it. You can contribute with any editor and the commands above, without an AI tool.

If you do use an AI tool, you are responsible for the pull request. Read and check the changes before you submit them.

## Changes to AI instructions

A pull request that changes `AGENTS.md`, `CLAUDE.md`, a skill, an agent definition or anything under `.harness/` changes what AI agents do in this repository. The maintainer always reviews these pull requests carefully, and they may take longer to merge. Explain the reason for the change in the description. Do not include secrets, and do not widen the permissions of agents or skip the checks.

## License

By contributing, you agree that your contribution is released under the [MIT License](LICENSE).
