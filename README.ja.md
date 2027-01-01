# Kurabe Charts

[English](README.md)

値を読み違えずに比べるための、TypeScript 製チャートライブラリです。汎用のライブラリを目標とし、財務や時系列の比較に使うグラフから作ります。

> **現在の状況:** 開発の初期段階です。core パッケージと React パッケージで、7 系列までの折れ線と棒グラフを表示できます。npm パッケージはまだありません。

## 対応予定の範囲

- 左右の軸を使える折れ線・棒・複合グラフと、スパークライン
- 欠損した値は途切れとして表示し、黙ってつないだり補ったりしない
- React 用のパッケージと、React なしで使える core パッケージ
- マウス、タッチ、キーボードによる操作
- 外部への通信や利用状況の収集は行わない

その後、円グラフや散布図などを追加します。地図、3D グラフ、ネットワーク図は当面の対象外です。

## 折れ線を表示する

パッケージは npm で未公開で、名前も仮のものです。そのため、`pnpm add @kurabe-charts/core` はまだ使えません。CI では、2 つのパッケージを pack したファイルを、このリポジトリの外のアプリに導入し、このページの最初と最後の例をそのまま実行し、残りの例は型を確かめています（[CONTRIBUTING.md](CONTRIBUTING.md#check-the-packages-that-users-install)、英語）。同じ折れ線が動くページは [playground](playground/src/main.ts) にあります。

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
- `showPoints: true` を指定すると、値のあるすべての点に記号の印を付け、観測値の位置が分かるようにします。初期値は `false` で、印が付くのは前後がどちらも欠損した値だけです。React の `LineChart` にも `showPoints` として渡せます。欠損した値の位置には印を付けません。
- 印は系列ごとにすべて表示するか、すべて省きます。一部だけを省くと、印のない位置に観測値がないように見えるためです。系列の中に、隣り合う値の横の間隔が 16 px 未満の箇所が 1 つでもあると、その系列の印は、前後がどちらも欠損した値を除いて省きます。全体としてはまばらなデータでも、近い日付の観測が 2 つあれば省きます。コンテナの幅に追従するグラフは、幅が広がって間隔が空くと印を表示します。複数の系列では系列ごとに判断し、印の形は凡例と同じ記号です。
- 時間軸の文字は横向きです。`timeAxis: { labelOrientation: 'slanted' }` を指定すると、45 度の固定の角度で斜めに表示します（初期値は `'horizontal'`）。斜めの文字は間隔を詰められるので、同じ幅でより多くの目盛りを表示できます。その分、線の下に広い余白が必要です。`height` が足りない場合は、何ピクセル増やせばよいかを示すエラーになります。
- 時間軸は、日、月、四半期、年といった暦の区切りで、幅に収まる数の目盛りを表示します。上限は 24 個です。同じ系列の観測の最も短い間隔より、細かい区切りは使いません。区切りの細かさは行数にも左右されるので、行のない期間が多いデータでは、幅に余裕があっても目盛りが少なくなることがあります。
- どの系列にも値がない場合は、軸の代わりに「No data to show」と表示します。
- `width` を指定しない場合、グラフは `chart.destroy()` を呼ぶまで、コンテナの幅に追従します。幅は 160 px 以上が必要で、それより狭いコンテナや、軸の文字と凡例が収まらないコンテナでは、コンテナよりグラフが広くなります。幅を固定するときは `width` を渡します。コンテナの幅がグラフに左右されない必要があるので、ブロック要素にするか、flex の子要素には `flex: 1` と `min-width: 0` を指定してください。`inline-block` の要素や `flex: 1` のない flex の子要素のように、中身に合わせて縮むコンテナでは、グラフは 640 px で描かれ、追従しません。
- `NaN` などの不正な値を渡すと、描画せずにエラーを返します。

### 複数の系列を比べる

同じ単位の系列を 7 本まで渡せます。2 本以上になると、タイトルの代わりに凡例が表示されます。

<!-- example: several-series -->

```ts
import { createLineChart } from '@kurabe-charts/core';

createLineChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'north',
            name: 'North',
            data: [
                { time: new Date('2025-01-01'), value: 820 },
                { time: new Date('2025-02-01'), value: 845 },
                { time: new Date('2025-03-01'), value: 830 },
            ],
        },
        {
            id: 'south',
            name: 'South',
            color: '#008080',
            data: [
                { time: new Date('2025-01-15'), value: 610 },
                { time: new Date('2025-02-15'), value: null },
                { time: new Date('2025-03-15'), value: 655 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
});
```

- 系列ごとに、色、線種、孤立した値を示す記号が異なるので、色が分からなくても線を見分けられます。破線のすき間は 3 px です。それより広い途切れは、値の欠損を表します。
- グラフは `id` で系列を識別します。系列を並べ替えたり、名前を変えたり、ほかの系列を追加・削除したりしても、残った系列の見た目は変わりません。同じ `id` の系列が 2 つあるとエラーになります。
- 系列の色は `color` で指定します。`var(--brand)` のようなカスタムプロパティを含む CSS の色を使えます。使う背景の上で読めるかどうかを確かめてください。既定の色は、明るい背景でも暗い背景でも読めます。線種と記号は指定できません。
- 新しいグラフは、系列の順に既定の見た目を割り当てます。React の部品をマウントし直した場合も同じです。ただし、`chart.destroy()` の後に同じコンテナで作り直したグラフでは、同じ `id` の系列が前の見た目を引き継ぎます。複数のグラフで同じ系列の色をそろえるときは、`color` を指定してください。
- 系列ごとに観測時刻が違っていてもかまいません。時間軸は、すべての系列の行を含む範囲になります。`observationInterval` はすべての系列に適用されます。
- 値が 1 つもない系列は、凡例の名前の後に「(no data)」が付きます。ほかの系列の線は通常どおり描かれます。
- グラフの幅が狭いと凡例は折り返し、行が増えた分だけ線を描く高さが減ります。収まらない名前は短く表示します。`height` が足りず線を描けない場合、コンテナの幅に追従するグラフは幅を広げます。`width` を固定したグラフは、何ピクセル増やせばよいかを示すエラーになります。
- 系列が 7 本を超えると、線を見分けられないのでエラーになります。系列を減らすか、複数のグラフに分けてください。

## 棒グラフを表示する

月や会計年度など、区切られた期間の金額や件数を比べるときは、棒グラフを使います。同じ期間の棒は横に並びます。

<!-- example: bars -->

```ts
import { createBarChart } from '@kurabe-charts/core';

createBarChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'revenue',
            name: 'Revenue',
            data: [
                { time: new Date('2023-03-31'), value: 1200 },
                { time: new Date('2024-03-31'), value: 1260 },
                { time: new Date('2025-03-31'), value: 1410 },
            ],
        },
        {
            id: 'profit',
            name: 'Profit',
            data: [
                { time: new Date('2023-03-31'), value: 90 },
                { time: new Date('2024-03-31'), value: -40 },
                { time: new Date('2025-03-31'), value: null },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
    observationInterval: 'year',
});
```

- 値の軸には必ず 0 が含まれ、どの棒も 0 から始まります。負の値は 0 から下に伸びます。
- 欠損した値（`value: null`）の場所は空きます。値が 0 の期間には、0 の線の上に薄く平らな印を描きます。目盛りに対して小さすぎる値は、欠損に見えないように高さ 2 px で描きます。
- 1 行が暦の 1 か月または 1 年を表す場合は、`observationInterval` に `'month'` または `'year'` を指定します（UTC で判定します）。最初の行から最後の行までのすべての月や年に、同じ幅の場所を割り当てます。行のない期間の場所は空きます。軸の文字は、`2025-03` や `2025` のように月や年を表します。日付が違っていても、同じ期間に入る行は系列をまたいで 1 つの組に並びます。1 つの系列が 1 つの期間に置ける行は 1 行までで、2 行あるとエラーになります。「終わりなし」を表す 9999 年の日付が混ざっている場合など、行の範囲が 5,000 期間を超えるときもエラーになります（値がすべて欠損のときを除きます）。会計年度は、渡した `time` の暦年で表示します。
- `observationInterval` を指定しない場合は、間隔の長さにかかわらず、異なる `time` ごとに同じ幅の場所を割り当て、日付を表示します。行が足りなくても、それを示すものは表示されません。決算期の変更などで長さの違う期間が混ざるときは、この書き方を使います。
- 収まらない軸の文字は省き、どの期間にも小さな目盛りを残します。文字を省くのは、文字と文字の間にある棒の日付を数えられるときだけです。28 日以内の等しい間隔で並ぶ行と、毎月・四半期ごと・毎年の同じ日（その日がない短い月は末日）の行で、UTC の月も等しい間隔で並ぶものが当てはまります。それ以外では、すべての棒に文字を付けます。30 日おきの行や、夏時間のある地域の現地 0 時で作った行がその例です。現地 0 時で作ると、毎日や毎週の行は、時刻が切り替わるときに UTC での間隔が変わります。冬の時刻が UTC と同じロンドンでは、毎月 1 日の行が、夏の間だけ UTC で前の月になります。`new Date('2025-04-01')` のように UTC の 0 時で日付を作れば、これを避けられます。その結果、グラフがコンテナより広くなることがあります。斜めの文字（`timeAxis: { labelOrientation: 'slanted' }`）なら、必要な幅が小さくなります。
- 系列ごとに色と模様が異なり、どの期間でも棒は凡例の順に並ぶので、色が分からなくても系列を見分けられます。模様を読み取るには、棒の幅が 6 px ほど必要です。スマートフォンに 10 年分の 7 系列を表示するときのように、それより細い棒では、色と並び順だけが手がかりになります。
- `id`、`name`、`color`、凡例、7 系列の上限、`width`、`height`、空の状態の扱いは、折れ線と同じです。模様は指定できません。棒の幅は 2 px 以上なので、棒が多いグラフは狭いコンテナより広くなります。`width` を固定したグラフは、何ピクセル増やせばよいかを示すエラーになります。
- 積み上げ棒グラフには対応していません。

## React でグラフを表示する

`@kurabe-charts/react` には、利用アプリ側の React 19 が必要です。`LineChart` には `createLineChart` と、`BarChart` には `createBarChart` と同じ設定を渡します。props を変えるとグラフを描き直し、部品を取り除くとグラフも取り除かれます。サーバーでは空の `div` だけを出力し、ブラウザが最初の描画の後にグラフを描きます。こちらも npm では未公開です。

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

- パッケージの入口は `'use client'` で始まるので、React Server Components に対応したフレームワークなどのサーバーコンポーネントから、`LineChart` と `BarChart` を直接 import できます。サーバーコンポーネントが渡す props は、React がブラウザへ送れる値に限ります。プレーンなオブジェクト、配列、文字列、数値、`null`、`Date` は渡せるので、`series`、`valueAxis`、`timeAxis` を渡せます。データベースのライブラリが返す行のようなクラスのインスタンスや、関数は渡せません。先にプレーンなオブジェクトへ変換してください。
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

`pnpm dev` が表示する URL（通常は `http://localhost:5173/`）を開くと、月次の合成データの折れ線が表示されます。**Data** で別のデータを選ぶと、複数系列の折れ線や棒グラフを確認できます。React パッケージで描いた同じグラフは `/react.html` にあります。終了するには、端末で Ctrl+C を押します。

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
