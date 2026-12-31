---
name: verify
description: 実装前に検証環境を確認し、コミットや完了報告の前に変更したものを実際に動かして確かめる。
---

# 動作を確かめる

最初に `.harness/verify.md` の共通手順を読む。ここには、このプロジェクト固有の起動方法、コマンド、注意点だけを記す。

## 準備

`node -v` が `.node-version` と違う場合は切り替える。fnm を使う場合は、シェルごとに次を実行する。

```sh
eval "$(fnm env --shell bash)" && fnm use
pnpm install --frozen-lockfile
```

`pnpm` が見つからない場合や、`package.json` の `packageManager` と版が違う場合は、導入方法をユーザーに確認する。

## コマンド

ルートで実行する。

| 確かめること | コマンド |
|---|---|
| 起動 | `pnpm dev`。表示された URL を開く。5173 番が使用中なら別のポートで起動する。core と react の変更も画面に反映される。core 版は `/`、React 版（Strict Mode）は `/react.html` |
| テスト | `pnpm test`。対象を絞る場合は `pnpm exec vitest run <パスの一部>` |
| lint と型 | `pnpm lint` と `pnpm typecheck`。どちらも先に `packages/` の配布物（core、react の順）をビルドする |
| ビルド | `pnpm build`。react は、`dist/index.js` が `'use client'` で始まることも確かめ、なければ失敗する（`packages/react/scripts/check-dist.ts`）。playground は core と react のビルド結果を参照するため、公開する入口の誤りも見つかる |
| 依存の向き | `pnpm lint`。`packages/core/src` と `packages/react/src` から許可していないものを参照すると失敗する。規則自体は各パッケージの `boundaries.test.ts` で確かめる |
| サーバー側の描画 | `pnpm exec vitest run packages/react/src/line-chart.server`。DOM のない Node.js の環境で `renderToString` を実行する。ビルド後は、`playground` フォルダで `node --input-type=module -e` から `@kurabe-charts/react` を読み込んでも確かめられる |
| 依存の脆弱性 | `.harness/scripts/security lock pnpm-lock.yaml` |
| 秘密情報 | `.harness/scripts/security secrets` |
| Node.js のサポート期限と更新 | `.harness/scripts/runtime node --check "$(cat .node-version)"` |

- `pnpm lint`、`pnpm typecheck`、`pnpm build` は同じ `packages/*/dist` に書き込むため、同時に実行しない。`pnpm test` と検査は並行できる。
- 脆弱性と秘密情報の検査には Trivy が要る。`.github/workflows/security.yml` と同じ版を公式の GitHub リリースから一時フォルダに取得し、チェックサムを確かめて、実行時だけ `PATH` に加える。端末への導入はユーザーの許可を得てから行う。
- Trivy は `pnpm-lock.yaml` のうちプロジェクトの依存を調べる。先頭の文書に記録された pnpm 本体は対象に含まれない。

## 画面の確認

playground で、次の操作の結果をブラウザで確かめる。単体テストは文字の幅とレイアウトを再現しないため、表示の崩れは画面で見る。

- 「Data」を切り替えると、線、両方の軸、単位が変わる。
- 「Series name」に HTML を入力しても、文字のまま表示される。
- 「Remove chart」を押すと、`#chart` の中が空になる。「Show chart」で再び表示される。
- 幅 375 px 程度で表示しても、ラベルが重ならず、端で切れない。
- 「Container width」を 160 px、480 px、「Fill the page」に切り替える、またはウィンドウの幅を変えると、グラフの幅が追従する。160 px でも線と軸が読める。
- `/react.html`（Strict Mode）でも同じ操作を行う。同じデータと幅なら、core 版と同じ折れ線になる。「Pass an invalid value」を入れるとエラーのメッセージが出て、外すとグラフが戻る。
- 開発者ツールのコンソールにエラーや警告が出ない。意図して不正な値を渡したときの React のエラーは除く。

## CI

| ワークフロー | 必須チェック | 起動する条件 | 内容 |
|---|---|---|---|
| `ci.yml` | `check` | `develop` と `main` 宛ての PR | lint、型チェック、テスト、ビルド |
| `security.yml` | `inspect` | `develop` と `main` 宛ての PR、毎週月曜 12:17（日本時間）、手動 | 秘密情報と依存の脆弱性。定期と手動では Node.js のサポート期限と更新も調べる |

- 下書きの PR でも動く。push だけでは動かない。
- `docs/` とルートの Markdown だけを変えた PR では、`check` は検証を省いて成功する。`inspect` は省かない。
- 検査は、検出した場合も、検査できなかった場合も失敗する。定期の検査が失敗すると、GitHub からワークフローの管理者に通知が届く。
- 定期と手動の実行には、`develop` にあるワークフローが使われる。手動では `gh workflow run security.yml` で起動する。
- Dependabot は、既知の脆弱性を GitHub 上で通知し、修正の PR を作る。通常の版の更新は行わない。
