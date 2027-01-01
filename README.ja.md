# Kurabe Charts

[English](README.md)

値を読み違えずに比べるための、TypeScript 製チャートライブラリです。汎用のライブラリを目標とし、財務や時系列の比較に使うグラフから作ります。

> **現在の状況:** 開発の初期段階です。core パッケージと React パッケージで 1 系列の折れ線を表示できます。npm パッケージはまだありません。

## 対応予定の範囲

- 左右の軸を使える折れ線・棒・複合グラフと、スパークライン
- 欠損した値は途切れとして表示し、黙ってつないだり補ったりしない
- React 用のパッケージと、React なしで使える core パッケージ
- マウス、タッチ、キーボードによる操作
- 外部への通信や利用状況の収集は行わない

その後、円グラフや散布図などを追加します。地図、3D グラフ、ネットワーク図は当面の対象外です。

## 折れ線を表示する

パッケージは npm で未公開で、名前も仮のものです。そのため、`pnpm add @kurabe-charts/core` はまだ使えません。CI では、2 つのパッケージを pack したファイルを、このリポジトリの外のアプリに導入し、このページの 2 つの例をそのまま実行して確かめています（[CONTRIBUTING.md](CONTRIBUTING.md#check-the-packages-that-users-install)、英語）。同じ折れ線が動くページは [playground](playground/src/main.ts) にあります。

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

// データを差し替えるときは、新しい設定を chart.update() に渡します。
// グラフをページから取り除くときは chart.destroy() を呼びます。
```

- 時刻のラベルは UTC で表示します。次に説明する月も UTC で判定します。`new Date('2025-01-01')` は UTC の午前 0 時です。`new Date(2025, 0, 1)` は実行環境の時間帯での午前 0 時なので、前日の位置に描かれることがあります。
- 欠損した値は `value: null` と書きます。そこで線が切れ、0 や前の値で埋めることはありません。前後がどちらも欠損した値は点で描きます。
- `observationInterval: 'month'` を指定すると、データの行がない月でも線が切れます。1 つの月に置ける行は 1 行までで、同じ月に 2 行あるとエラーになります。指定しない場合は、行の間隔が空いていても線をつなぎ、`null` の位置だけで切れます。
- 時間軸の文字は横向きです。`timeAxis: { labelOrientation: 'slanted' }` を指定すると、45 度の固定の角度で斜めに表示します（初期値は `'horizontal'`）。斜めの文字は間隔を詰められるので、同じ幅でより多くの目盛りを表示できます。その分、線の下に広い余白が必要です。`height` が足りない場合は、何ピクセル増やせばよいかを示すエラーになります。
- 時間軸は、日、月、四半期、年といった暦の区切りで、幅に収まる数の目盛りを表示します。上限は 24 個です。観測の最も短い間隔より細かい区切りは使いません。区切りの細かさは行数にも左右されるので、行のない期間が多いデータでは、幅に余裕があっても目盛りが少なくなることがあります。
- 行がない場合や、すべての値が欠損の場合は、軸の代わりに「No data to show」と表示します。
- `width` を指定しない場合、グラフは `chart.destroy()` を呼ぶまで、コンテナの幅に追従します。幅は 160 px 以上が必要で、それより狭いコンテナでは、コンテナよりグラフが広くなります。幅を固定するときは `width` を渡します。コンテナの幅がグラフに左右されない必要があるので、ブロック要素にするか、flex の子要素には `flex: 1` と `min-width: 0` を指定してください。`inline-block` の要素や `flex: 1` のない flex の子要素のように、中身に合わせて縮むコンテナでは、グラフは 640 px で描かれ、追従しません。
- 複数の系列には、まだ対応していません。`NaN` などの不正な値を渡すと、描画せずにエラーを返します。

## React で折れ線を表示する

`@kurabe-charts/react` には、利用アプリ側の React 19 が必要です。部品には `createLineChart` と同じ設定を渡します。props を変えるとグラフを描き直し、部品を取り除くとグラフも取り除かれます。サーバーでは空の `div` だけを出力し、ブラウザが最初の描画の後にグラフを描きます。こちらも npm では未公開です。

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

- パッケージの入口は `'use client'` で始まるので、React Server Components に対応したフレームワークなどのサーバーコンポーネントから、`LineChart` を直接 import できます。サーバーコンポーネントが渡す props は、React がブラウザへ送れる値に限ります。プレーンなオブジェクト、配列、文字列、数値、`null`、`Date` は渡せるので、`series`、`valueAxis`、`timeAxis` を渡せます。データベースのライブラリが返す行のようなクラスのインスタンスや、関数は渡せません。先にプレーンなオブジェクトへ変換してください。
- `series`、`valueAxis`、`timeAxis` は、部品の外で定義するか `useMemo` で保持します。props のどれかが新しいオブジェクトになるたびに、グラフを描き直します。
- `NaN` の値などの不正な props を渡すと、React が描画を確定するときにエラーになります。メッセージを表示するには、グラフの上位にエラー境界を置きます。エラー境界は、リセットするまでメッセージを表示し続けるので、props が変わったときに（たとえば `key` を変えて）リセットしてください。すでに描いたグラフも、エラーとともに取り除かれます。

## 開発

Git と、[.node-version](.node-version) に書かれた版の [Node.js](https://nodejs.org/)、[package.json](package.json) の `packageManager` に書かれた版の [pnpm](https://pnpm.io/installation) が必要です。[fnm](https://github.com/Schniz/fnm) を使う場合は、リポジトリの中で `fnm install` を実行すると、指定した版の Node.js が入ります。

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` が表示する URL（通常は `http://localhost:5173/`）を開くと、月次の合成データの折れ線が表示されます。React パッケージで描いた同じ折れ線は `/react.html` にあります。終了するには、端末で Ctrl+C を押します。

PR を作る前に、次のコマンドを実行してください。CI でも同じ検証が動きます。

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

設計や方針の文書は日本語で書いています。Issue と PR は、英語でも日本語でも書けます。

- [何を作るか](docs/PRODUCT.md)
- [どう作るか](docs/ARCHITECTURE.md)
- [開発時のセキュリティ方針](docs/SECURITY.md)
- [開発の進め方](.harness/GUIDE.md)

## ライセンス

[MIT ライセンス](LICENSE)で公開しています。

## 参加方法

[CONTRIBUTING.md](CONTRIBUTING.md)（英語）を参照してください。脆弱性は [SECURITY.md](SECURITY.md)（英語）の手順で非公開に報告してください。
