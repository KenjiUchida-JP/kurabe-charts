# Kurabe Charts

[English](README.md)

値を読み違えずに比べるための、React の部品を備えた TypeScript 製チャートライブラリです。汎用のライブラリを目標とし、財務や時系列の比較に使うグラフから作ります。

- **React で使う**　[導入して、最初の折れ線を表示する手順](#最初のグラフを表示する)。React 19（`react@^19.0.0`）、Vite などの bundler、新しいブラウザが必要です（[対応環境](#対応環境)）。
- **React を使わない**　[core パッケージ](#react-を使わない場合core-パッケージ)を使います。

> **現在の状況:** 開発の初期段階です。[`@kurabe-charts/react`](https://www.npmjs.com/package/@kurabe-charts/react) と [`@kurabe-charts/core`](https://www.npmjs.com/package/@kurabe-charts/core) の 0.x 版を npm で公開しています。

## できること

- 7 系列までの折れ線、棒グラフ、棒と折れ線の複合グラフ（左右の軸を使えます）と、スパークライン
- `null` で渡した欠損値は途切れとして表示し、黙ってつないだり補ったりしない。行のない月も欠損として扱うには `observationInterval` を指定する
- React 用のパッケージと、React なしで使える core パッケージ
- マウス、タッチ、キーボードによる操作と、スクリーンリーダーで読める値
- 外部への通信や利用状況の収集は行わない

## 最初のグラフを表示する

手元の React アプリに折れ線を 1 つ追加する手順です。例は TypeScript で書いています。

### 1. React パッケージを導入する

アプリのフォルダで次のコマンドを実行します。core パッケージも一緒に入ります。npm や Yarn では、それぞれのパッケージ追加コマンドを使ってください。

<!-- example: add-react -->

```sh
pnpm add @kurabe-charts/react
```

### 2. 折れ線を表示する

次の部品を `src/Revenue.tsx` として保存します。データは架空のものです。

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

次に、グラフを表示したい場所で `<Revenue />` を描画します。Vite の React と TypeScript のテンプレートで作ったような新しいアプリで試す場合は、`src/App.tsx` の中身を次の内容に置き換えます。

<!-- example: render -->

```tsx
import { Revenue } from './Revenue';

export default function App() {
    return <Revenue />;
}
```

`pnpm dev` など、いつもの方法でアプリを起動してください。JavaScript のアプリでは、ファイル名を `.jsx` にして `as const` を削除します。

### 3. 表示された結果を確かめる

![題名が Revenue、単位が million yen の折れ線グラフ。線は 2025-01 の 1,200 から 2025-02 の 1,260 に上がり、2025-03 の 1,230 に下がる。](e2e/screenshots/packaged-line-chromium.png)

グラフには、題名の **Revenue**、単位の **(million yen)**、3 つの点を通る 1 本の線があります。各点にマウスを重ねるかタップすると、日付と値を示すツールチップが出ます。次の内容になっていれば、例のデータのとおりに表示されています。

| ツールチップの日付 | ツールチップの値 | 例のデータの行 |
| --- | --- | --- |
| 2025-01 | Revenue 1,200 million yen | `new Date('2025-01-01')`, `value: 1200` |
| 2025-02 | Revenue 1,260 million yen | `new Date('2025-02-01')`, `value: 1260` |
| 2025-03 | Revenue 1,230 million yen | `new Date('2025-03-01')`, `value: 1230` |

値の軸は 0 ではなく 1,200 から始まります。折れ線グラフは値の範囲を表示するためです。値は線の高さではなく、目盛りの文字から読んでください。グラフはコンテナの幅と、ページの文字の書体と色に合わせるので、画像と少し違って見えることがあります。

何も表示されない場合や、エラーになる場合は、ブラウザのコンソールを確認してください。グラフのエラーは、どの設定が誤っているかを示します。

### React を使わない場合（core パッケージ）

core パッケージは、Vite などの bundler でビルドするページに、同じグラフを表示します。React は必要ありません。

アプリのフォルダで次のコマンドを実行します。

<!-- example: add-core -->

```sh
pnpm add @kurabe-charts/core
```

ページに、グラフを表示する要素を置きます。

<!-- example: core-html -->

```html
<div id="chart"></div>
```

次のコードを、bundler がビルドするページのスクリプトで、要素ができた後に実行します。Vite の TypeScript テンプレートなら `src/main.ts` です。

<!-- example: core -->

```ts
import { createLineChart } from '@kurabe-charts/core';

const container = document.querySelector('#chart')!;

export const chart = createLineChart(container, {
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

[React の例](#3-表示された結果を確かめる)と同じグラフが表示されます。

CI では、2 つのパッケージを pack したファイルを、このリポジトリの外のアプリに導入し、上の React と core の例をそのまま実行して、下の各節の TypeScript の例は型を確かめています（[CONTRIBUTING.md](CONTRIBUTING.md#check-the-packages-that-users-install)、英語）。

## 対応環境

- **ブラウザ**　Chrome、Edge、Firefox、Safari（PC とモバイル）の、直近 30 か月以内に公開された版に対応します。[Baseline の Widely available](https://web.dev/baseline) の Web 機能だけを使い、polyfill は含めません。それより古い版には対応しません。たとえば、長い名前の省略には `Intl.Segmenter` が必要で、Firefox では 125 以降で使えます。テストは Playwright の Chromium、Firefox、WebKit で実行しています。各社が配布するブラウザそのもの、モバイルの実機、古い版では確かめていません。
- **React**　React 19.0.0 以降の 19 系（`react@^19.0.0`）に対応します。React が必要なのは `@kurabe-charts/react` だけで、`@kurabe-charts/core` は React なしで動きます。
- **モジュール形式**　型定義を含む ES modules です。CommonJS 版はありません。TypeScript では、`moduleResolution` に `bundler`、`node16`、`nodenext` のいずれかを指定します。
- **サーバーでの描画**　どちらのパッケージもサーバーで import してエラーになりませんが、グラフを描くのはブラウザだけです。core の関数にはページの要素が必要で、React の部品はサーバーでは空の `div` を出力します。そのため、サーバーが返す HTML にはグラフも値も含まれず、グラフを描くまで `div` に高さはありません。React Server Components に対応したフレームワークでの動作は確認していません。

## 未対応の機能

- **ほかの種類のグラフ**　円グラフや散布図などは、今後追加します。地図、3D グラフ、ネットワーク図は当面の対象外です。
- **積み上げ棒**
- **CommonJS、React 18 以前、古いブラウザ**　[対応環境](#対応環境)を参照してください。
- **サーバーでのグラフの描画**　グラフを描くのはブラウザだけです。
- **ドラッグによる拡大と移動、組み込みの期間ボタン**　[表示する期間は利用アプリが渡します](#表示する期間を絞る)。
- **UTC 以外のタイムゾーン**　目盛りとツールチップは UTC で表示します。
- **グラフが付ける言葉の翻訳**　「missing」などは英語です。
- **データの取得と、単位や通貨の換算**　表示する値をそのまま渡してください。

## 折れ線を表示する

折れ線グラフは、core の `createLineChart` か React の `LineChart` で描きます。例は[最初のグラフを表示する](#最初のグラフを表示する)にあります。

- 時刻のラベルは UTC で表示します。次に説明する月も UTC で判定します。`new Date('2025-01-01')` は UTC の午前 0 時です。`new Date(2025, 0, 1)` は実行環境の時間帯での午前 0 時なので、前日の位置に描かれることがあります。
- 欠損した値は `value: null` と書きます。そこで線が切れ、0 や前の値で埋めることはありません。前後がどちらも欠損した値は点で描きます。
- `observationInterval: 'month'` を指定すると、データの行がない月でも線が切れます。1 つの月に置ける行は 1 行までで、同じ月に 2 行あるとエラーになります。指定しない場合は、行の間隔が空いていても線をつなぎ、`null` の位置と [`breakBefore`](#比べられない値の間で線を切る) で指定した位置だけで切れます。
- 切れ目の両側の値の間隔が 8 px 未満だと、線の途切れは狭すぎて見えません。スマートフォンで 10 年分の月次データを表示する場合などです。このときは、2 つの値の中間に、短い 2 本の斜線（`//`）を文字の色で線に重ねて描きます。欠損した値、行のない月、[`breakBefore`](#比べられない値の間で線を切る) のどれで切れた場合も同じです。値を動かしたり、補ったりはしません。孤立した値の記号は斜線より上に描くので、記号のそばでは、記号からはみ出した部分の斜線が見えます。前の斜線から 4 px 未満の切れ目には新しい斜線を描かないので、切れ目が詰まって続く箇所では、線が切れていることは分かりますが、何回切れているかは分かりません。別の線が数ピクセル以内を通る箇所では、どの線の斜線かを見分けにくいことがあります。値の間隔が 8 px 以上の切れ目には、斜線を描きません。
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

- 系列ごとに、色、線種、孤立した値を示す記号が異なるので、色が分からなくても線を見分けられます。破線のすき間は 3 px です。それより広い途切れと、線に重なる 2 本の斜線は線の切れ目で、値の欠損、行のない月、`breakBefore` の指定のいずれかによるものです。
- グラフは `id` で系列を識別します。系列を並べ替えたり、名前を変えたり、ほかの系列を追加・削除したりしても、残った系列の見た目は変わりません。同じ `id` の系列が 2 つあるとエラーになります。
- 系列の色は `color` で指定します。`var(--brand)` のようなカスタムプロパティを含む CSS の色を使えます。使う背景の上で読めるかどうかを確かめてください。既定の色は、明るい背景でも暗い背景でも読めます。線種と記号は指定できません。
- 新しいグラフは、系列の順に既定の見た目を割り当てます。React の部品をマウントし直した場合も同じです。ただし、`chart.destroy()` の後に同じコンテナで作り直したグラフでは、同じ `id` の系列が前の見た目を引き継ぎます。複数のグラフで同じ系列の色をそろえるときは、`color` を指定してください。
- 系列ごとに観測時刻が違っていてもかまいません。時間軸は、すべての系列の行を含む範囲になります。`observationInterval` はすべての系列に適用されます。
- 値が 1 つもない系列は、凡例の名前の後に「(no data)」が付きます。ほかの系列の線は通常どおり描かれます。
- グラフの幅が狭いと凡例は折り返し、行が増えた分だけ線を描く高さが減ります。収まらない名前は短く表示します。`height` が足りず線を描けない場合、コンテナの幅に追従するグラフは幅を広げます。`width` を固定したグラフは、何ピクセル増やせばよいかを示すエラーになります。
- 系列が 7 本を超えると、線を見分けられないのでエラーになります。系列を減らすか、複数のグラフに分けてください。

### 比べられない値の間で線を切る

区分の定義が変わった場合のように、ある時点の前後で値の意味が異なるときは、系列に `breakBefore` を渡します。グラフは切る位置を推測しません。利用アプリが指定してください。

<!-- example: breaks -->

```ts
import { createLineChart } from '@kurabe-charts/core';

createLineChart(document.querySelector('#chart')!, {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2025-02-01'), value: 820 },
                { time: new Date('2025-03-01'), value: 845 },
                { time: new Date('2025-04-01'), value: 610 },
                { time: new Date('2025-05-01'), value: 630 },
            ],
            // 4 月 1 日に区分が変わったため、3 月と 4 月をつなぎません。
            breakBefore: [new Date('2025-04-01')],
        },
    ],
    valueAxis: { unit: 'million yen' },
});
```

- 指定した時刻より前の最後の観測と、指定した時刻以後の最初の観測の間で線が切れます。**指定した時刻ちょうどの観測は、後の側に入ります。** 上の例では、4 月 1 日の値から新しい線が始まります。
- 指定する時刻に観測がなくてもかまいません。`new Date('2025-03-15')` でも、3 月と 4 月の間で切れます。時刻は必要な数だけ、順不同で渡せます。最初の観測より前や、最後の観測より後の時刻を指定しても、何も変わりません。
- どの値も表示されたままです。切ったことで前後がなくなった値は、点で描きます。
- 切れるのは `breakBefore` を持つ系列だけです。すべての線を切るときは、同じ配列を各系列に渡してください。
- 時刻は瞬間として比べ、軸の文字は UTC で表示します。`data` と `breakBefore` の時刻は、どちらも `new Date('2025-04-01')` のように同じ方法で作ってください。ニューヨークでは、`new Date(2025, 3, 1)` は `new Date('2025-04-01')` の 4 時間後です。そのため、前者の方法で位置を指定すると、後者の方法で作った観測は前の側に残ります。
- 切れ目の幅は、前後の観測の間隔で決まります。途切れが狭くて見えない場合は、[2 本の斜線](#折れ線を表示する)で切れ目を示します。
- `createLineChart` と React の `LineChart` は同じ `series` を受け取るので、`breakBefore` はどちらでも同じように使えます。棒グラフでは使いません。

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

## 複合グラフを表示する

金額を棒、比率を折れ線にするなど、単位の違う値を同じ期間で比べるときは、複合グラフを使います。左右に値の軸があります。凡例には「Revenue (left)」「Margin (right)」のように、各系列がどちらの軸を使うかが表示されるので、白黒でも分かります。

<!-- example: combo -->

```ts
import { createComboChart } from '@kurabe-charts/core';

createComboChart(document.querySelector('#chart')!, {
    series: [
        {
            type: 'bar',
            axis: 'left',
            id: 'revenue',
            name: 'Revenue',
            data: [
                { time: new Date('2025-01-01'), value: 1200 },
                { time: new Date('2025-02-01'), value: 1260 },
                { time: new Date('2025-03-01'), value: 1230 },
            ],
        },
        {
            type: 'line',
            axis: 'right',
            id: 'margin',
            name: 'Margin',
            data: [
                { time: new Date('2025-01-31'), value: 4.2 },
                { time: new Date('2025-02-28'), value: -0.8 },
                { time: new Date('2025-03-31'), value: 2.9 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
    rightValueAxis: { unit: '%' },
    observationInterval: 'month',
});
```

- 系列ごとに `type`（`'bar'` または `'line'`）と `axis`（`'left'` または `'right'`）を指定します。どちらも必須です。`valueAxis` が左の軸、`rightValueAxis` が右の軸で、右の軸を使う系列があるときは `rightValueAxis` が必須です。どちらの種類もどちらの軸にも割り当てられ、棒を使わずに単位の違う折れ線だけを描くこともできます。系列が 1 本でも凡例を表示します。
- 左右の軸は同じ補助線を使うので、どの補助線でも両側の値を読めます。**両方の軸が 0 を含むときは、0 を同じ高さにそろえます。** 棒のある軸は必ず 0 を含みます。折れ線だけの軸は、折れ線グラフと同じく値の範囲を表示するので、0 を含まないことがあります。その場合の範囲は目盛りの数値で分かります。0 をそろえる都合で、負の値がない軸にも負の目盛りが付くことがあります。
- 棒があるときは、期間ごとに同じ幅の場所を割り当て、折れ線の点はその期間の場所の中央に置きます。時刻に比例した位置には置きません。
- `observationInterval`（`'month'` または `'year'`、UTC で判定）を指定すると、行のない期間で線が切れ、1 つの系列が 1 つの期間に置ける行は 1 行までになります。棒があるときは、例のように日付が違っていても、同じ月や年の行が同じ場所に並びます。
- `observationInterval` を指定しない場合は、棒の異なる時刻ごとに場所を割り当てます。折れ線の値は、そのいずれかの時刻になければなりません。ほかの時刻の値は棒の隣に置かれ、別の期間の値に見えるため、エラーになります。
- 日付はすべて同じ方法で作ってください。期間は UTC で判定するので、UTC より東の地域の現地 0 時で作った日付は、前の日になります。
- 棒がない場合は、折れ線グラフと同じく、時刻に比例した位置に置きます。
- 欠損した値、`breakBefore`、`showPoints`、孤立した値の記号、狭い切れ目の斜線は折れ線グラフと同じで、欠損と 0 の棒の描き方は棒グラフと同じです。棒に重なる折れ線には、背景色の細い縁が付き、0 の棒の印は線の上に描きます。縁の色は `Canvas`（ページの [`color-scheme`](https://developer.mozilla.org/ja/docs/Web/CSS/color-scheme) に応じたブラウザの背景色）です。別の背景色の上にグラフを置く場合は、コンテナかその上位の要素で、CSS のカスタムプロパティ `--kurabe-chart-background` にその色を指定してください。
- 片方の軸の系列がすべて欠損の場合、その軸は単位だけを表示して数値を出さず、もう片方の軸は通常どおり読めます。
- `id`、`name`、`color`、7 系列の上限、`timeAxis`、`width`、`height`、空の状態の扱いは、折れ線や棒グラフと同じです。積み上げ棒には対応していません。

## スパークラインを表示する

スパークラインは、軸のない小さな折れ線と、最新の値の組み合わせです。表の各行に置くなど、多くの項目をひと目で見比べるときに使います。

![各行にスパークラインがある表](e2e/screenshots/sparklines-chromium.png)

<!-- example: sparkline -->

```ts
import { createSparkline } from '@kurabe-charts/core';

// コンテナには、スパークラインを入れる要素（表のセルなど）を渡します。
export const sparkline = createSparkline(document.querySelector('#sales-trend')!, {
    name: 'Sales',
    unit: 'million yen',
    data: [
        { time: new Date('2025-01-01'), value: 820 },
        { time: new Date('2025-02-01'), value: null },
        { time: new Date('2025-03-01'), value: 845 },
        { time: new Date('2025-04-01'), value: 830 },
    ],
});

// データを差し替えるときは、新しい設定を sparkline.update() に渡します。
// ページから取り除くときは sparkline.destroy() を呼びます。
```

React では、同じ設定を `Sparkline` に渡します。

<!-- example: sparkline-react -->

```tsx
import { Sparkline } from '@kurabe-charts/react';

const data = [
    { time: new Date('2025-01-01'), value: 820 },
    { time: new Date('2025-02-01'), value: 845 },
    { time: new Date('2025-03-01'), value: 830 },
];

export const SalesRow = () => (
    <tr>
        <th scope="row">Sales</th>
        <td>
            <Sparkline name="Sales" unit="million yen" data={data} />
        </td>
    </tr>
);
```

- **目盛りの範囲は、スパークラインごとに異なります。** 高さはそのデータの最小値から最大値まで（0 を含まないので、線からは 0 の位置は分かりません）、幅は最初の行から最後の行までです。小さな変化も大きく見えるので、行の間では高さや傾きではなく形を比べてください。変化の大きさが重要な場合は、軸のある折れ線グラフを使ってください。
- 最新の値は最後の行の値で、`fractionDigits` を指定しないツールチップと同じく、すべての桁を書きます。その値が `null` の場合は **missing** と表示し、前の値を代わりに表示することはありません。渡していない行のことは分からないので、値があるはずの期間に値がない場合は、`value: null` の行を渡してください。
- `data: []` やすべて `null` のように値がない場合は、**no data** と表示します。
- 欠損した値、行のない月、`breakBefore` の位置では、折れ線グラフと同じく線が切れ、前後がどちらも欠損した値は点で描きます。切れ目の両側の値の間隔が 8 px 未満の場合は、折れ線グラフより小さい 2 本の斜線（`//`）で示します。数年分の月次データで 1 か月おきに欠損するなど、切れ目が詰まって続く箇所では、斜線と点で途切れていることは分かりますが、何回切れているかは分かりません。
- 線の幅は 96 px です。最新の値は線の横に置き、入らないときは下の行に送るので、表の同じ列の線は同じ幅になります。線が縮むのは、列そのものが 96 px より狭い場合だけです。数字は切り取らず、途中で折り返しません。幅を固定した列が数字より狭いと、数字が列からはみ出します。
- ツールチップはなく、フォーカスもできないので、表に並べても Tab の移動先は増えません。読める値は最新の値だけです。ほかの値が必要な場合は、折れ線グラフや数値の表で示してください。
- 支援技術には、名前、単位、最新の値とその日付を持つ 1 つの画像として伝わります。例: 「Sales (million yen): latest 830, 2025-04-01」

| 設定 | 内容 |
| --- | --- |
| `name` | 必須。線の名前です。画面には表示せず、支援技術が読み上げます。 |
| `unit` | 必須。値の単位です。最新の値の後に、小さい文字で表示します。 |
| `data` | 必須。`{ time, value }` の行を、時刻の重複なしで古い順に渡します。 |
| `breakBefore` | 線を切る位置の時刻です。[折れ線グラフ](#比べられない値の間で線を切る)と同じです。 |
| `observationInterval` | `'month'` を指定すると、行のない月でも線が切れます。 |
| `color` | 線の CSS の色です。初期値は、折れ線グラフの最初の色です。 |
| `showUnit` | 初期値は `true` です。列の見出しに単位がある場合は `false` にします。支援技術には引き続き単位を伝えます。 |
| `width` | 線の幅（CSS ピクセル）で、24 以上です。最新の値は、その横に値の幅で並びます。指定しない場合の幅は上の説明のとおりです。 |
| `height` | 線の高さ（CSS ピクセル）で、12 以上です。初期値は 24 です。 |

## 表示する期間を絞る

折れ線、棒、複合グラフに `timeRange` を渡すと、データのうち直近の数年や数か月だけを表示できます。データは全部の行を渡したままで構いません。範囲の外の行は、どの系列でも同じようにグラフが除きます。

<!-- example: time-range -->

```ts
import { createLineChart, type LineChartOptions } from '@kurabe-charts/core';

const options: LineChartOptions = {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2020-12-01'), value: 640 },
                { time: new Date('2021-12-01'), value: 690 },
                { time: new Date('2022-12-01'), value: 720 },
                { time: new Date('2023-12-01'), value: 810 },
                { time: new Date('2024-12-01'), value: 790 },
                { time: new Date('2025-12-01'), value: 860 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
};
const end = new Date('2025-12-01');

// 2023 年、2024 年、2025 年を表示します。2022 年 12 月 1 日の行は含みません。
const chart = createLineChart(document.querySelector('#chart')!, { ...options, timeRange: { end, years: 3 } });

// 2021 年から 2025 年までを表示し、軸も増えた行に合わせて変わります。
chart.update({ ...options, timeRange: { end, years: 5 } });
```

React では、同じオブジェクトを `timeRange={range}` と渡します。部品の外で定義するか、`useMemo` で保持してください。

- `end` は、表示する最後の時刻です。`years` か `months` のどちらか一方を、正の整数で一緒に渡します。グラフは終点を推測しません。直近の数年を表示するときは、最新の行の時刻を渡してください。
- **`end` ちょうどの行は含み、そこから指定した長さだけ前の時刻ちょうどの行は含みません。** `end` が 2025 年 12 月 1 日で `years: 3` なら、2022 年 12 月 1 日より後、2025 年 12 月 1 日までの行を表示します。そのため、毎月の行がそろった 3 年分は、37 行ではなく 36 行です。
- 長さは UTC の暦で数え、行数では数えません。行のない月があるときは、表示する行が減るだけで、さらに古い行が入ることはありません。
- **`observationInterval` を指定した場合は、月や年の単位で比べます。** 各行が 1 つの月や年を表すためです。`end` を含む月や年が最後になり、指定した長さの数だけ月や年を表示します。そのため、同じ月の月初と月末の日付を持つ行は、そろって表示されます。`observationInterval: 'year'` のときの `months` は、12 の倍数にしてください。
- `observationInterval` を指定しない場合は、時刻を瞬間として比べます。`end` と同じ日でも、`end` より後の時刻の行は表示しません。月の最後の日からは、さかのぼった月の最後の日まで数えます。たとえば 2025 年 2 月 28 日までの 1 年は、2024 年 2 月 29 日より後から始まります。さかのぼった月に同じ日がないときは、その月の最後の日とします。
- `end` と行の時刻は、`new Date('2025-02-28')` のように UTC の 0 時で作ってください。現地の 0 時で作った日付は、UTC では別の日になったり、夏時間の切り替えで 1 時間ずれたりします。そのため、`observationInterval` を指定しないと、範囲の始まりの行が誤って入ることがあります。たとえば日本時間の月末で作った行では、2025 年 2 月 28 日までの 1 年に、2024 年 2 月 29 日の行が入ります。
- 軸、凡例、ツールチップ、[スクリーンリーダー向けの要約](#支援技術でグラフを読む)は、範囲の中の行だけを渡した場合と同じになります。時間軸は範囲の中の最初の行から最後の行までなので、指定した期間より短いことがあります。欠損した値、行のない月、`breakBefore` では、これまでどおり線が切れます。前後の値が範囲の外にある値は、点で描きます。
- 範囲の中に値がない系列には、名前の後に「(no data)」が付きます。どの系列にも値がないときは「No data to show」と表示します。
- `timeRange` を指定しなければ、すべての行を表示します。渡した `data` の配列は変更しません。範囲の外の行にも、不正な値がないかの検査は行います。
- 同じ幅で前の範囲に戻すと、同じグラフに戻ります。ツールチップは、選んでいた時点が範囲から外れると閉じます。
- スパークラインでは `timeRange` を使えません。

### ボタンで期間を切り替える

グラフ自体はボタンを表示しないので、利用アプリでボタンを用意し、選んだ `timeRange` を渡します。グラフ上のドラッグは、期間ではなく、ツールチップの移動や横スクロールに使います。ブラウザ標準のボタンをグループにまとめると、マウス、タッチ、キーボードで操作できます。Tab でボタンに移動し、Enter か Space で選びます。

<!-- example: period-buttons -->

```ts
import { createLineChart, type LineChartOptions } from '@kurabe-charts/core';

const options: LineChartOptions = {
    series: [
        {
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2020-12-01'), value: 640 },
                { time: new Date('2021-12-01'), value: 690 },
                { time: new Date('2022-12-01'), value: 720 },
                { time: new Date('2023-12-01'), value: 810 },
                { time: new Date('2024-12-01'), value: 790 },
                { time: new Date('2025-12-01'), value: 860 },
            ],
        },
    ],
    valueAxis: { unit: 'million yen' },
};
const end = new Date('2025-12-01');
const showing = (years: number): LineChartOptions => ({ ...options, timeRange: { end, years } });

const container = document.querySelector('#chart')!;
const chart = createLineChart(container, showing(3));

// ボタンはグラフの外にあるので、グラフを描き直してもフォーカスはボタンに残ります。
const group = document.createElement('div');
group.className = 'periods';
group.setAttribute('role', 'group');
group.setAttribute('aria-label', 'Time range');

const buttons = [3, 5].map((years) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${String(years)} years`;
    button.setAttribute('aria-pressed', String(years === 3));
    button.addEventListener('click', () => {
        chart.update(showing(years));
        // 更新の後で印を付けます。描けなかったグラフは期間が変わらないので、印もそのままにします。
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    });
    return button;
});
group.append(...buttons);
container.before(group);
```

React では、選んだ年数を state で保持します。

<!-- example: period-buttons-react -->

```tsx
import { LineChart } from '@kurabe-charts/react';
import { useMemo, useState } from 'react';

const series = [
    {
        id: 'sales',
        name: 'Sales',
        data: [
            { time: new Date('2020-12-01'), value: 640 },
            { time: new Date('2021-12-01'), value: 690 },
            { time: new Date('2022-12-01'), value: 720 },
            { time: new Date('2023-12-01'), value: 810 },
            { time: new Date('2024-12-01'), value: 790 },
            { time: new Date('2025-12-01'), value: 860 },
        ],
    },
] as const;
const valueAxis = { unit: 'million yen' };
const end = new Date('2025-12-01');

export const Sales = () => {
    const [years, setYears] = useState(3);
    const timeRange = useMemo(() => ({ end, years }), [years]);
    return (
        <>
            <div className="periods" role="group" aria-label="Time range">
                {[3, 5].map((choice) => (
                    <button key={choice} type="button" aria-pressed={choice === years} onClick={() => setYears(choice)}>
                        {choice} years
                    </button>
                ))}
            </div>
            <LineChart series={series} valueAxis={valueAxis} timeRange={timeRange} />
        </>
    );
};
```

選んだボタンとフォーカスは、色以外の手がかりでも分かるようにします。

```css
.periods {
    display: flex;
    gap: 0.25rem;
    margin-block-end: 0.5rem;
}

.periods button {
    padding: 0.375rem 0.75rem;
}

/* 選んだ期間は下線と太字にして、色が分からなくても見分けられるようにします。 */
.periods button[aria-pressed='true'] {
    font-weight: 700;
    text-decoration-line: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 3px;
}

.periods button:focus-visible {
    outline: 3px solid;
    outline-offset: 2px;
}
```

- `aria-pressed` で、どの期間を選んでいるかを支援技術に伝えます。`aria-label` はグループの名前です。
- 下線とフォーカスの枠は、ボタンの文字の色で描きます。暗い背景も使うページでは、[`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme) を背景に合わせて指定して、ブラウザがボタンをその背景向けに描くようにしてください。端末の設定に従うページでは、`:root { color-scheme: light dark; }` とします。
- グラフは、動きを抑える設定に関係なく、アニメーションなしで描き直します。ボタンに transition を付ける場合は、`@media (prefers-reduced-motion: reduce)` で無効にしてください。
- 切り替えた後も、ツールチップはこれまでどおり操作できます。

## 小数の桁数を指定する

折れ線、棒、複合グラフの `valueAxis` に `fractionDigits` を渡すと、その軸の値を決まった小数の桁数で書きます。複合グラフの `rightValueAxis` には、別の桁数と単位を指定できます。React でも同じ設定を使います。

<!-- example: decimals -->

```ts
import { createComboChart } from '@kurabe-charts/core';

createComboChart(document.querySelector('#chart')!, {
    series: [
        {
            type: 'bar',
            axis: 'left',
            id: 'sales',
            name: 'Sales',
            data: [
                { time: new Date('2025-01-01'), value: 12.345 },
                { time: new Date('2025-02-01'), value: 13.08 },
                { time: new Date('2025-03-01'), value: 11.9 },
            ],
        },
        {
            type: 'line',
            axis: 'right',
            id: 'margin',
            name: 'Margin',
            data: [
                { time: new Date('2025-01-01'), value: 4.25 },
                { time: new Date('2025-02-01'), value: 3.1 },
                { time: new Date('2025-03-01'), value: 2.875 },
            ],
        },
    ],
    // ツールチップは 12.345 を「12.35 億円」と書きます。
    valueAxis: { unit: '億円', fractionDigits: 2 },
    // ツールチップは 4.25 を「4.3 %」と書きます。
    rightValueAxis: { unit: '%', fractionDigits: 1 },
    observationInterval: 'month',
});
```

- `fractionDigits` は 0 から 20 までの整数です。その軸の目盛りと、その軸を使う系列のツールチップの値に適用します。足りない桁は 0 で埋めます。2 なら `1.5` は `1.50` です。
- **ツールチップは、渡した値を四捨五入して表示します。** 2 なら `1.005` は `1.01`、`-1.005` は `−1.01` です。丸めて 0 になる値は、符号を付けずに `0.00` のように書くので、ツールチップでは 0 と同じ表示になります。欠損した値は、これまでどおり「missing」と表示します。
- **軸の目盛りは丸めません。** 目盛りの刻みを表すのに `fractionDigits` より多い桁が要るときは、その軸のすべての目盛りの桁を増やします。たとえば 0 を指定しても、0.5 刻みの軸は `0.0`、`0.5`、`1.0` と表示します。整数にすると、同じ数値が並んだり、その位置にない値を示したりするためです。ツールチップは `fractionDigits` のとおりに書くので、このときは軸より粗くなり、`0.5` の補助線の上にある点を `1` と表示します。読む人が値を見分けるのに必要な桁数を指定してください。
- 変わるのは文字だけです。丸めによって、点、棒、補助線が示す値は変わりません。目盛りの文字が長くなると、その分だけ描画の領域は狭くなります。コンテナの幅に合わせるグラフは、文字が収まらなければコンテナより広くなります。
- `fractionDigits` を指定しなければ、軸は刻みに必要な桁数で、ツールチップは[すべての桁](#正確な値を読む)で表示します。
- グラフは単位を換算しません。円を億円で、比率をパーセントで示すときは、換算した値を渡してください。単位は常に文字として、数値より小さく表示します。
- スパークラインでは `fractionDigits` を使えません。

## 正確な値を読む

折れ線、棒、複合グラフには、選んだ時点の値を示すツールチップがあります。[小数の桁数を指定](#小数の桁数を指定する)しなければ、正確な値を表示します。スパークラインにはありません。時点（UTC）と、すべての系列の凡例の見本、名前、値、単位を表示します。選んだ場所は、期間の棒の背後の帯か、その時刻を通る線と値を囲む輪で示します。初期設定で有効です。無効にするには `tooltip: false`（React では `tooltip={false}`）を指定します。

| 操作の手段 | 表示と移動 | 終了 |
| --- | --- | --- |
| マウス | グラフの上でポインターを動かします。 | ポインターをグラフの外に出すか、Escape を押します。 |
| タッチ | グラフをタップするか、横にドラッグします。縦のスワイプはページをスクロールします。 | グラフの外に触れるか、上下にスワイプします。 |
| キーボード | Tab でグラフに移動します。左右の矢印キーで 1 つ前後の時点、Page Up と Page Down で全体の 10 分の 1 ずつ、Home と End で最初と最後に移ります。横に長いグラフは、選んだ時点までスクロールします。 | Escape を押すか、Tab でグラフから離れます。Escape の後は、左右の矢印キーで開き直し、ほかのキーはページをスクロールします。 |

- `fractionDigits` を指定しなければ、値は、その数値が持つすべての桁で書きます。そのため `0.1 + 0.2` は `0.30000000000000004` と表示します。桁区切りのカンマと負の記号「−」は、値の軸と同じです。その場合、とても大きい数（1e21 以上）と小さい数（0.000001 未満）は指数で書きます。
- **missing** は、値が `null` であることを示します。棒のあるグラフで `observationInterval` を指定した場合は、行のない期間もこの表示になります。
- **not observed** は、選んだ時刻に系列の行がないことを示します。別の時刻の値を代わりに表示することはありません。
- 棒のあるグラフでは、場所のあるすべての期間を選べます。折れ線グラフと、棒のない複合グラフでは、いずれかの系列に行がある時刻をすべて選べます（値が `null` の行を含みます）。どの系列にも行がない月は選べません。
- 名前と単位は常に文字として表示します。HTML は解釈しません。
- ツールチップがあり値を持つグラフはフォーカスできるため、グラフ 1 つにつき Tab の移動先が 1 つ増えます。表の行ごとにグラフを置くようなページでは、不要なグラフのツールチップを無効にしてください。
- 同じ値をスクリーンリーダーでも読めます。[支援技術でグラフを読む](#支援技術でグラフを読む)を参照してください。
- ツールチップは、使うときに `data` の配列を読み直します。配列をその場で書き換えず、新しい配列を `update`（React では新しい props）に渡してください。
- ツールチップは、選んだ時点がプロット領域の中で一部でも見えている間だけ表示します。スクロールやコンテナで切り取られて見えなくなると、凡例や時間軸が見えていても閉じます（開きません）。固定ヘッダーのようにグラフの上へ重なる要素、`clip-path`、グラフを slot で受け取る closed な shadow root の内側は判定しません。
- ツールチップは、`overflow: hidden` のコンテナの中からでも、画面内に表示します。低い画面で長い名前の系列が多い場合など、画面より高いときは、下が切れます。コンテナより幅の広いグラフでは、横のスワイプはツールチップの移動ではなくスクロールになります。タップでは選べます。
- ツールチップの色は、ブラウザの `Canvas` と `CanvasText` です。`--kurabe-chart-background` を指定した場合は、その背景色とグラフの文字色を使います。

### 支援技術でグラフを読む

折れ線、棒、複合グラフは、設定しなくてもスクリーンリーダーで読めます。グラフの要約は、グラフのアクセシブルな名前（支援技術が読み上げる名前）になります。ツールチップがあり値を持つグラフは、選んだ時点を値とするスライダーとして伝わります。

| 読める内容 | 例 |
| --- | --- |
| 要約 | `Combined chart of Sales (left axis, 億円), Margin (right axis, %), 2025-01 to 2025-06` |
| 選んだ時点 | `2025-02; Sales: 1.28 億円; Margin: 0.8 %` |

- **要約**には、グラフの種類、すべての系列の名前と単位、表示中の最初と最後の時点が入ります。複合グラフでは、各系列が左右どちらの軸を使うかも示します。`timeRange` の変更や更新にも追従します。値のない系列には「no data」が付き、どの系列にも値がないときは、期間の代わりに「no data」と示します。
- **選んだ時点**には、すべての系列の名前、値、単位が入ります。書き方は、`fractionDigits` を指定した場合も含めてツールチップと同じです。「missing」と「not observed」の意味も同じなので、欠損した値を `0` と読み上げることはありません。
- Tab でグラフに移動すると、前に選んだ時点か、なければ最新の時点を選びます。その後は、[ツールチップの表](#正確な値を読む)にあるキーで時点を移動します。この表のとおり、Page Up で前の時点、Page Down で後の時点に移ります。多くのスライダーとは逆の向きです。
- 時点を選ぶ前と、ツールチップを閉じた後は「No time selected」と伝えます。選んでいた時点が新しい範囲から外れたときも同じで、前の値は残りません。キーボードで選んだ時点は、切り取りやスクロールで隠れたときや、マウスがグラフから離れたときなど、ツールチップが出ていない間も読めます。その間にグラフを更新すると、ツールチップは開かず、値だけが変わります。左右の矢印キーを押すと、その前後の時点に移ってツールチップが開きます。マウスで別の時点を指すと、そちらを選びます。
- `tooltip: false` を指定したグラフは、同じ要約を持つ画像として伝わります。フォーカスはできず、値を 1 つずつ読むこともできません。数値が必要な読者には、表も用意してください。
- スパークラインは、系列の名前、単位、最新の値を名前に持つ画像として伝わります。Tab の移動先は増えません。
- 「missing」など、グラフが付ける言葉は英語です。

## React でグラフを表示する

`@kurabe-charts/react` には、利用アプリ側の React 19 が必要です。`LineChart` には `createLineChart` と、`BarChart` には `createBarChart` と、`ComboChart` には `createComboChart` と、`Sparkline` には [`createSparkline`](#スパークラインを表示する) と同じ設定を渡します。props を変えるとグラフを描き直し、部品を取り除くとグラフも取り除かれます。サーバーでは空の `div` だけを出力し、ブラウザが最初の描画の後にグラフを描きます。`LineChart` の例は[最初のグラフを表示する](#最初のグラフを表示する)にあります。

- パッケージの入口は `'use client'` で始まるので、React Server Components に対応したフレームワークなどのサーバーコンポーネントから、`LineChart`、`BarChart`、`ComboChart`、`Sparkline` を直接 import できます。サーバーコンポーネントが渡す props は、React がブラウザへ送れる値に限ります。プレーンなオブジェクト、配列、文字列、数値、`null`、`Date` は渡せるので、`series`、`valueAxis`、`rightValueAxis`、`timeAxis`、`timeRange`、`data`、`breakBefore` を渡せます。データベースのライブラリが返す行のようなクラスのインスタンスや、関数は渡せません。先にプレーンなオブジェクトへ変換してください。
- `series`、`valueAxis`、`rightValueAxis`、`timeAxis`、`timeRange`、`data`、`breakBefore` は、部品の外で定義するか `useMemo` で保持します。props のどれかが新しいオブジェクトになるたびに、グラフを描き直します。
- `NaN` の値などの不正な props を渡すと、React が描画を確定するときにエラーになります。メッセージを表示するには、グラフの上位にエラー境界を置きます。エラー境界は、リセットするまでメッセージを表示し続けるので、props が変わったときに（たとえば `key` を変えて）リセットしてください。すでに描いたグラフも、エラーとともに取り除かれます。

### データと設定の型

部品に渡すデータと設定の型は、`@kurabe-charts/react` から取り込めます。`@kurabe-charts/core` の型と同じものなので、利用アプリの依存に core を足す必要はありません。

> **0.1.0 にはありません。** `@kurabe-charts/react` の 0.1.0 はこれらの型を公開していないため、取り込むと `has no exported member`（TS2305）のエラーになります。0.1.0 では、部品の props から型を取り出してください。たとえば `LineSeries` は `LineChartProps['series'][number]`、`TimeRange` は `NonNullable<LineChartProps['timeRange']>` です。

<!-- example: react-types -->

```tsx
import { LineChart, type LineSeries, type TimeRange, type ValueAxisOptions } from '@kurabe-charts/react';

const series: readonly LineSeries[] = [
    {
        id: 'sales',
        name: 'Sales',
        data: [
            { time: new Date('2024-12-01'), value: 790 },
            { time: new Date('2025-12-01'), value: 860 },
        ],
    },
];
const valueAxis: ValueAxisOptions = { unit: 'million yen' };

// { end: new Date('2025-12-01'), years: 3 } のような値を渡します。省くと、すべての行を表示します。
export const SalesChart = ({ timeRange }: { readonly timeRange?: TimeRange }) => (
    <LineChart series={series} valueAxis={valueAxis} timeRange={timeRange} />
);
```

| 型 | 表すもの |
| --- | --- |
| `LineSeries`、`LinePoint` | `LineChart` の系列と、その 1 行。`Sparkline` の `data` も `LinePoint` の行です。 |
| `BarSeries`、`BarPoint` | `BarChart` の系列と、その 1 行。 |
| `ComboSeries`、`ComboBarSeries`、`ComboLineSeries` | `ComboChart` の系列（棒か折れ線のどちらか、棒、折れ線）。 |
| `ValueAxisSide` | `ComboChart` の系列の `axis`。 |
| `ValueAxisOptions` | `valueAxis` と `rightValueAxis`。 |
| `TimeAxisOptions` | `timeAxis`。 |
| `TimeRange` | `timeRange`。 |
| `ObservationInterval` | `LineChart` と `Sparkline` の `observationInterval`（`'month'`）。`BarChart` と `ComboChart` は `'year'` も受け付けるので、その値には `BarChartProps['observationInterval']` か `ComboChartProps['observationInterval']` を使います。 |

## 開発

Git と、[.node-version](.node-version) に書かれた版の [Node.js](https://nodejs.org/)、[package.json](package.json) の `packageManager` に書かれた版の [pnpm](https://pnpm.io/installation) が必要です。[fnm](https://github.com/Schniz/fnm) を使う場合は、リポジトリの中で `fnm install` を実行すると、指定した版の Node.js が入ります。

```sh
git clone https://github.com/KenjiUchida-JP/kurabe-charts.git
cd kurabe-charts
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` が表示する URL（通常は `http://localhost:5173/`）を開くと、月次の合成データの折れ線が表示されます。**Data** で別のデータを選ぶと、複数系列の折れ線や棒グラフを確認できます。React パッケージで描いた同じグラフは `/react.html` に、スパークラインを並べた表は `/sparklines.html` と `/sparklines-react.html` にあります。終了するには、端末で Ctrl+C を押します。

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
