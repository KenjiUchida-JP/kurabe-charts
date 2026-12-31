# Kurabe Charts

[English](README.md)

値を読み違えずに比べるための、TypeScript 製チャートライブラリです。汎用のライブラリを目標とし、財務や時系列の比較に使うグラフから作ります。

> **現在の状況:** 開発の初期段階です。core パッケージで 1 系列の折れ線を表示できます。npm パッケージはまだありません。

## 対応予定の範囲

- 左右の軸を使える折れ線・棒・複合グラフと、スパークライン
- 欠損した値は途切れとして表示し、黙ってつないだり補ったりしない
- React 用のパッケージと、React なしで使える core パッケージ
- マウス、タッチ、キーボードによる操作
- 外部への通信や利用状況の収集は行わない

その後、円グラフや散布図などを追加します。地図、3D グラフ、ネットワーク図は当面の対象外です。

## 折れ線を表示する

パッケージは npm で未公開のため、次の例はこのリポジトリの中でだけ動きます。実際に動くページは [playground](playground/src/main.ts) にあります。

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
- 行がない場合や、すべての値が欠損の場合は、軸の代わりに「No data to show」と表示します。
- 複数の系列と幅の自動追従には、まだ対応していません。`NaN` などの不正な値を渡すと、描画せずにエラーを返します。

## 開発

Git と、[.node-version](.node-version) に書かれた版の [Node.js](https://nodejs.org/)、[package.json](package.json) の `packageManager` に書かれた版の [pnpm](https://pnpm.io/installation) が必要です。[fnm](https://github.com/Schniz/fnm) を使う場合は、リポジトリの中で `fnm install` を実行すると、指定した版の Node.js が入ります。

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` が表示する URL（通常は `http://localhost:5173/`）を開くと、月次の合成データの折れ線が表示されます。終了するには、端末で Ctrl+C を押します。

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
