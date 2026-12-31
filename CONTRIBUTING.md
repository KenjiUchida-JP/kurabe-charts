# Contributing

Thank you for your interest in Kurabe Charts. Bug reports, questions and pull requests are welcome.

You can write issues and pull requests in English or Japanese. The maintainer writes in Japanese and may reply in either language.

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
