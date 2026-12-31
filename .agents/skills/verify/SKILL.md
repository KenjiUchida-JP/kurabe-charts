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
| ブラウザテスト | `pnpm e2e`。Docker が要る。playground をビルドし、版を固定した Playwright のイメージで Chromium、Firefox、WebKit のテストを実行する。対象を絞る場合は `pnpm e2e --project chromium` や `pnpm e2e --grep gaps`。結果は下の「ブラウザテスト」を参照 |
| 配布物 | `pnpm package-check`。Docker とネットワーク（依存の取得）が要る。2 つのパッケージを一から build して `pnpm pack` し、中身の検査、publint、リポジトリの外のアプリへの導入、型チェック、ビルド、ブラウザでの表示までを行う。詳細は下の「配布物の検証」を参照 |
| 依存の脆弱性 | `.harness/scripts/security lock pnpm-lock.yaml` |
| ブラウザテストのイメージの脆弱性 | 先に `docker pull --platform linux/amd64 "$(cat e2e/PLAYWRIGHT_IMAGE)"` で取得し、Trivy を `PATH` に加えて `node e2e/image-security.ts`。`.harness/scripts/security --all image` の結果を、`e2e/image-exceptions.json`（HIGH の一覧と期限）で判定する。判定の単体テストは `pnpm test` に含まれる。失敗したときの対応は下の「イメージの検査が失敗したとき」 |
| 秘密情報 | `.harness/scripts/security secrets` |
| Node.js のサポート期限と更新 | `.harness/scripts/runtime node --check "$(cat .node-version)"` |

- `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm e2e`、`pnpm package-check` は同じ `packages/*/dist` に書き込む（`pnpm package-check` は最初に消して作り直す）ため、同時に実行しない。`pnpm test` と検査は並行できる。`pnpm e2e` と `pnpm package-check` は、公開するポートや名前付きのコンテナを使わないので、ほかの作業のコンテナと衝突しない。
- 脆弱性と秘密情報の検査には Trivy が要る。`.github/workflows/security.yml` と同じ版を公式の GitHub リリースから一時フォルダに取得し、チェックサムを確かめて、実行時だけ `PATH` に加える。端末への導入はユーザーの許可を得てから行う。
- Trivy は `pnpm-lock.yaml` のうちプロジェクトの依存を調べる。先頭の文書に記録された pnpm 本体は対象に含まれない。

## ブラウザテスト

`e2e/` に Playwright のテストがある。テストは `e2e/PLAYWRIGHT_IMAGE` が指すイメージ（タグとダイジェストで固定）の中で動き、手元と CI で同じ描画になる。コンテナはネットワークを持たず、実行したユーザーの権限で動く。ホストの `node_modules` は共有せず、`pnpm --filter e2e deploy` で作った依存を使う。

| ファイル | 確かめること |
|---|---|
| `line-geometry.spec.ts` | 6 つのデータ × 4 つの幅 × core と React で、文字が端で切れず重ならないこと、時間軸の始点と終点、線と点の位置が目盛りの示す値と時刻に一致すること（欠損、孤立した値、データの行がない月、負数、空の状態を含む） |
| `line-screenshots.spec.ts` | 6 つの場面の画像。core と React は同じ画像と比べる。幅を変えた後、別の幅を経由した後、解除して再表示した後のどれも同じ画像になること。意図的に崩した描画を画像の比較が検出すること |
| `line-lifecycle.spec.ts` | 解除と再表示を 20 回繰り返しても、要素、イベント、サイズの監視、予約した描画が増えないこと |

- 画像は `e2e/screenshots/<名前>-<ブラウザ>.png` にある。許容差は 0 で、1 ピクセルでも違えば失敗する。不安定さを許容差で隠さない。同じ条件で繰り返して安定していることを確かめる。
- 画像が失敗したら、`e2e/test-results/output/` の `*-actual.png`、`*-expected.png`、`*-diff.png` を見る。意図しない変化なら直す。
- 意図した表示の変更なら、基準画像を更新する。
    1. `pnpm e2e --update-snapshots` を実行する。
    2. `git status e2e/screenshots` で変わった画像を調べ、1 枚ずつ開いて、欠損、負数、桁数の大きい値、時間軸の両端が正しく読めることを目で確かめる。変わるはずのない画像が変わっていたら、原因を調べる。
    3. `pnpm e2e` をもう一度実行し、同じ画像で成功することを確かめる。
    4. 画像を変更と同じコミットに含め、PR に何がなぜ変わったかを書く。
- Playwright の版を変えるときは、`e2e/package.json` の `@playwright/test` と `e2e/PLAYWRIGHT_IMAGE` のタグ（`v<版>-noble`）を同じ版にそろえ、`docker pull --platform linux/amd64 mcr.microsoft.com/playwright:v<版>-noble` で取得したイメージのダイジェスト（`docker image inspect --format '{{index .RepoDigests 0}}'`）も書き換える。`pnpm install` でロックを更新し、イメージを脆弱性検査にかけ、基準画像（配布物の `packaged-line-*.png` も、`pnpm package-check --update-snapshots` で）を更新する。`pnpm e2e` は、版がそろっていないと実行前に失敗する。
- 画像は linux/amd64 のイメージで作る。Apple Silicon などでは、スクリプトが `--platform linux/amd64` を指定するので、エミュレーションで動き、遅くなる。
- 描画は、ページの上にある要素の位置で少し変わる。画像は、`isolate` で見出しと操作を隠して、チャートが常に同じ位置にある状態で撮る。
- playground のデータを変えたら、期待する値を書いた `e2e/tests/expected.ts` も同じ変更で直す。

### イメージの検査が失敗したとき

`node e2e/image-security.ts` は、CRITICAL、一覧にない HIGH、期限切れ、別のイメージ向けの一覧、検査不能のどれでも終了値 1 で失敗する。MEDIUM と LOW は件数だけを表示する。`NG:` の行を読んで対応する。検査を緩めたり、一覧に無断で足したりしない。

- **一覧にない HIGH、CRITICAL、重大度が不明な検出（`cannot be judged`）**　ID、パッケージ、重大度、修正版の有無を確かめる。重大度が不明なものは、DB の更新を待つか、一次情報で重大度を調べ、同じ扱いで判断を求める。まず、修正版を含む新しいイメージ（Playwright の版を上げる）で解消できるかを調べる。解消できなければ、一覧に足さず、影響、緩和策、期限を示して管理者に判断を求める。承認後に `e2e/image-exceptions.json` へ足し、`docs/SECURITY.md` も直す。
- **期限切れ**　新しいイメージに移って一覧を作り直すか、管理者の承認を得て `validThroughJst` を延ばす。期限は日本時間の日付で、その日の終わりまで有効である。
- **別のイメージ向けの一覧**　`e2e/PLAYWRIGHT_IMAGE` を変えたら、新しいイメージを検査して HIGH を確かめ、一覧の `image` と項目を作り直す。内容は管理者が確認する。
- **検査不能（終了値 2 など）**　Trivy が `PATH` にあるか、イメージを取得したか、脆弱性 DB を取得できたかを確かめて再実行する。合格として扱わない。
- **使われなくなった項目の表示**　失敗ではない。そのイメージで検出されなくなったので、次に一覧を変更する PR で削除する。一覧の変更は、管理者が内容を確認する。

検査の結果は脆弱性 DB の更新で変わる。CI の結果と手元の結果が違うときは、DB の更新日時を比べる。

## 配布物の検証

利用者が導入するのは、リポジトリの中のソースではなく、`pnpm pack` が作るファイルである。`pnpm package-check`（`package-check/run.ts`）は、次の順に確かめ、`NG:` の行と最後の一覧で失敗を示す。作業用のフォルダは `os.tmpdir()` の下に作り、終了時に消す。残す場合は `--keep` を付ける。

| 段階 | 確かめること |
|---|---|
| 作業場所 | 作業用のフォルダがリポジトリの外にあり、親のフォルダに `node_modules`、`package.json`、`pnpm-workspace.yaml` がない |
| build と pack | `packages/*/dist` を消して作り直し、`pnpm pack` で core と react の tarball を作る。tarball の `dist` が、今の build と同じ内容である |
| 中身の検査（`inspect.ts`） | `exports` の入口と型定義が実在する、`type: module`、配布するのは `package.json`・`LICENSE`・`dist` の `.js` と `.d.ts` だけ（テスト、デモ、ソース、source map を含まない）、`dist` の import がすべて配布物の中か宣言した依存を指す、端末固有のパス（ホームや一時フォルダ、pnpm のストア）を含まない、`workspace:` や `link:` を含まない、`LICENSE` がリポジトリのものと同じで著作権表示を含む、他のプロジェクトの表示（`/*!`、`@license`、`Copyright`）がない（依存を同梱した場合に必要になる表示が欠けないようにする）、react の入口が `'use client'` で始まる、react が同じ版の core に依存する |
| 検査が誤りを見つけられること | 実際の tarball に、上の各項目を壊す変更（`mutations.ts`）を 1 つずつ加え、すべて見つかることを確かめる。見逃すと失敗する |
| publint | 2 つの tarball を `--strict` で検査する |
| README の例 | `README.md` の `<!-- example: core -->` と `<!-- example: react -->` の直後のコードブロックを取り出し、アプリにそのまま置く。`README.ja.md` の例と、コメントを除いて同じである |
| 導入 | 一時フォルダに core 用と react 用のアプリを作り、tarball だけを導入する（`pnpm install --ignore-scripts`）。React、Vite、TypeScript の版はこのリポジトリと同じ。react アプリでは、react が依存する core も、同じ変更の tarball に差し替える（`pnpm-workspace.yaml` の `overrides`。npm にある同名のものを取得しないためでもある） |
| 導入物の確認 | ロックファイルが tarball のハッシュを持ち、`workspace:` や `link:`、リポジトリのパスを含まない。導入された `node_modules` の中身が tarball と同じ内容で、react が読み込む core も同じ tarball の内容である |
| 型チェック | 各アプリで `tsc --noEmit`（`skipLibCheck: false`、strict）。読み込んだファイルがすべてアプリの中にある。型定義が効いていることは、間違った引数を渡す `@ts-expect-error` で確かめる |
| ビルド | `vite build`。source map の `sources` がすべてアプリの中にあり、`@kurabe-charts/*` のファイルは tarball と同じ内容である |
| ブラウザ | `e2e/package-tests/packaged-line.spec.ts` を、`e2e/run.sh`（`E2E_SITE`、`E2E_CONFIG`）で Chromium、Firefox、WebKit に対して実行する。README の例の折れ線が目盛りの示す位置にあり、基準画像（`e2e/screenshots/packaged-line-<ブラウザ>.png`）と一致し、core と React の SVG が同じである。画像を更新する手順は上の「ブラウザテスト」と同じで、`pnpm package-check --update-snapshots` を使う |

- 失敗の原因を分けて見たいときは `--keep-going`（最後まで進める）、ブラウザを省くときは `--no-browser`、作業用のフォルダを残すときは `--keep` を付ける。`--other-core <tgz>` は、react のアプリに別の core を入れて、検査がそれを見つけることを確かめるためのものである。
- 単体テスト（`package-check/*.test.ts`、`pnpm test` に含まれる）は、検査の各項目を小さなパッケージで壊して確かめる。
- 配布物に含める依存が増えたとき（bundler で同梱するなど）は、`inspect.ts` が他のプロジェクトの表示を見つけて失敗する。その依存のライセンス文を配布物に含める方法を決めてから、検査を直す。
- 配布物に `README` を含めるときは、`inspect.ts` の許可する名前（`README`、`README.md`）にそろえる。
- npm への公開、パッケージ名の確定、実際の RSC 対応フレームワークでの確認は、この検証の範囲に含まない。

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
| `ci.yml` | `check` | `develop` と `main` 宛ての PR | ジョブ `lint-and-test`（lint、型チェック、テスト、ビルド）、`browser`（`pnpm e2e`）、`package`（`pnpm package-check`）を並行して実行する。`check` は 3 つの結果を集め、どれかが成功でなければ失敗する |
| `security.yml` | `inspect` | `develop` と `main` 宛ての PR、毎週月曜 12:17（日本時間）、手動 | 秘密情報、依存の脆弱性、ブラウザテスト用のイメージの脆弱性（`e2e/image-security.ts`）。イメージは、PR ではイメージの指定、一覧、判定スクリプト、`security` スクリプト、このワークフローを変更した場合に検査し、定期と手動では常に検査する。省いたときはログに書く。定期と手動では Node.js のサポート期限と更新も調べる |

- 下書きの PR でも動く。push だけでは動かない。
- 必須の `check` は、集約するだけのジョブである。`lint-and-test`、`browser`、`package` のどれかが失敗、取り消し、省略のいずれでも、`check` は省略されずに失敗する。ジョブ名 `check` と `inspect` は、ブランチ保護の必須チェックの名前なので変えない。
- `docs/` とルートの Markdown だけを変えた PR では、`lint-and-test`、`browser`、`package` は検証を省いて成功し、`check` も成功する。ただし `package` は、`README.md` か `README.ja.md` を変える PR では省かない（README の例をそのまま実行して確かめるため）。`inspect` は省かない。
- 検査は、検出した場合も、検査できなかった場合も失敗する。ただし、ブラウザテスト用のイメージの HIGH だけは、期限つきの一覧で受け入れる（`docs/SECURITY.md`）。定期の検査が失敗すると、GitHub からワークフローの管理者に通知が届く。
- 定期と手動の実行には、`develop` にあるワークフローが使われる。手動では `gh workflow run security.yml` で起動する。
- Dependabot は、既知の脆弱性を GitHub 上で通知し、修正の PR を作る。通常の版の更新は行わない。
