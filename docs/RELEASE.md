# npm に公開する

管理者が `@kurabe-charts/core` と `@kurabe-charts/react` を npm に公開し、導入できることを確かめるための手順である。リリース PR のマージ、タグの作成、npm への公開は、管理者が判断して行う。`pnpm npm-release` は公開してよいかを判定して次のコマンドを表示するだけで、npm へは公開しない。

## 公開の方法

| | 初回 | 2 回目以降 |
|---|---|---|
| 公開する場所 | 管理者の端末 | 当面は初回と同じ。GitHub Actions に移すときは[自動化の条件](#github-actions-からの公開に移すとき)を満たす |
| 認証 | `npm login` で得る 2 時間のセッションと、公開のたびに求められる 2FA | 左と同じ。移した後は Trusted Publisher（OIDC）の短期の認証と、管理者の 2FA による承認 |
| 長期間有効なトークン | 使わない。作らない | 使わない。作らない |

初回を手元から行うのは、[Trusted Publisher を登録するには、パッケージが npm に存在している必要がある](https://github.com/npm/cli/blob/v11.21.0/docs/lib/content/commands/npm-trust.md)ためである。手元からの公開に [staged publishing](https://docs.npmjs.com/staged-publishing) は使わない。公開するのは[手順 2](#2-公開するファイルを作る) で検査したファイルそのもので、`npm publish` のたびに 2FA を求められるので、別の承認の段階を足しても確かめられることが増えないためである。2FA を省けるトークンでの直接の公開は、npm が [2027-02-28 を目標に終了する](https://github.blog/changelog/2026-12-14-npm-ending-bypass-2fa-direct-publishing-feb-28-2027-whats-next-ga/)予定で、2FA による手元からの公開はその後も使える。

手元から公開した版には、どのソースから作られたかを示す来歴（provenance）が付かない。代わりに、公開したファイルがタグから作ったものと同じであることを、ハッシュで確かめる。

## 1. 権限と認証を確認する

必要なものは次の 3 つである。

- npm の組織 `kurabe-charts` への所属。[Owner、Admin、Member のどれでも公開できる](https://docs.npmjs.com/organization-roles-and-permissions)。
- npm のアカウントで有効にした 2FA。
- GitHub の `main` に PR をマージし、タグを push する権限。

公開する端末で、次のコマンドを実行する。

```sh
npm login --registry https://registry.npmjs.org/
npm whoami --registry https://registry.npmjs.org/
npm profile get "two-factor auth" --registry https://registry.npmjs.org/
npm org ls kurabe-charts --registry https://registry.npmjs.org/
```

自分のアカウント名、2FA が有効であること、`kurabe-charts` の一覧に自分がいることを確かめる。どれかを確かめられなければ公開しない。ログインは 2 時間で切れるので、切れたら `npm login` からやり直す。

端末には、`.node-version` と `package.json` の `packageManager` が指す版の Node.js と pnpm、Docker、`gh`（ログイン済み）、[Trivy](https://trivy.dev/) も要る。Trivy の版とチェックサムは `.github/workflows/security.yml` のものを使う。

## 2. 公開するファイルを作る

初めに、公開前の確認として、配布物の README（`packages/core/README.md` と `packages/react/README.md`）を確かめる。この 2 つは npm のパッケージのページになり、**公開した版の内容は後から直せない**。タグを付ける前に直せるように、リリース PR をマージする前に次を確かめる。

- 用途、導入方法、最小例、対応環境の説明が、公開する版と合っている。
- リンク（日本語の案内を含む）を開き、参照先に届く。

README がないこと、相対パスのリンクや画像、未公開という案内、リポジトリから作る手順、ルートの `README.md` と異なる最小例は、配布物の検証が見つける。ルートの `README.md` と `README.ja.md` はリポジトリの文書で、変更が必要なら[公開後に更新する](#6-利用者向けの案内を更新する)。

続けて、次の順に進める。

1. リリース PR（`develop` から `main`）を、CI の `check` と `inspect` が成功した状態で、マージコミットで統合する。
2. そのマージコミットに、版のタグ（`v0.1.0` など）を付けて push する。
3. タグを取り出し、リポジトリの外の新しいフォルダを指定して、次を実行する。

```sh
git fetch origin --tags
git switch --detach v0.1.0
pnpm npm-release prepare v0.1.0 --out ../kurabe-charts-v0.1.0
```

次のどれかが失敗するか、実行できなければ、`STOP:` と理由を表示して終わり、`status` へ進めない。

- GitHub のタグが、取り出しているコミットを指し、作業ツリーに変更がない。
- そのコミットが `main` にあり、このリポジトリのブランチから `main` への PR のマージコミットである。
- その PR の最後のコミットで必須の検査（`check`、`inspect`）が成功していて、マージ後のファイルがそのコミットと同じである。
- 2 つのパッケージの版が、タグと同じである。
- Node.js と pnpm の版が、リポジトリの指定と同じである。
- 秘密情報と依存の脆弱性の検査で、検出が 0 件である。
- [配布物の検証](../CONTRIBUTING.md#check-the-packages-that-users-install)と、公開のリハーサルが成功する。

リハーサルでは、この端末の中だけで動く仮のレジストリに、実際の `npm publish` で core、react の順に公開し、そこから版を指定して導入する。npm には何も送らない。タグがなくても `pnpm npm-release rehearse` で単独に実行でき、CI も PR ごとに実行する。

すべて成功すると、フォルダに `core.tgz`、`react.tgz` と、タグ、コミット、ハッシュを記した `approval.json` ができる。公開後の確認が終わるまで、このフォルダを消さない。

## 3. core、react の順に公開する

公開した版の番号は、取り消しても二度と使えない。公開の直前に次を実行する。

```sh
pnpm npm-release status ../kurabe-charts-v0.1.0
```

npm の状態を調べ、公開してよい場合だけ、次に実行する `npm publish` を 1 つ表示する。表示されたコマンドをそのまま実行し、2FA で承認する。終わったら `status` を再び実行する。1 回目は core、2 回目は react の公開が表示され、3 回目は公開後の確認に進むよう表示される。

### 受け付けの後、npm の処理を待つ

`npm publish` が依頼を受け付けると、`+ @kurabe-charts/core@0.1.0` のように版を表示して正常に終わる（HTTP 202、`Your package is being processed`）。npm はその後で非同期に処理し、[版を検査してから導入できるようにする](https://blog.github.com/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/)ので、版はまだ導入できないことがある。承認の操作は要らない。この間の `status` は `absent` と表示し、**同じ版の公開コマンドをもう一度表示することがある。受け付けられた版の `npm publish` はやり直さない。** 数分おきに `status` を実行し直し、`same` になってから次に進む。処理が終わるまで、その版には `npm deprecate` も取り消しも使えない。

検査は通常 5 分ほどで終わるが、15 分以上かかることもある。15 分を超えても `absent` のままなら、公開し直さずに、npm からの通知と [npm の稼働状況](https://status.npmjs.org/)を確かめる。

- 受け付けられていれば、手動の審査で保留されている可能性があるので待つ。長引く場合は npm に問い合わせる。
- 拒否された場合は、ファイルの内容に原因があるとして[中止し](#4-途中で止まったとき)、次の版にする。
- `npm publish` がエラーで終わって受け付けられたか分からない場合は、通知がなく `absent` のままなら、受け付けられていないとみなして[再開の条件](#4-途中で止まったとき)を確かめる。

0.1.0 の公開で観察した経過は次のとおりである。時間の目安であり、npm が保証する値ではない。

- 新しいパッケージは、処理の間、仮の版 `0.0.0-stage` だけが一般に見える。公開後もこの版は残るが、`latest` は公開した版を指す。
- core は、版の情報が出るまで約 4 分かかり、ファイル本体を取得できたのはその約 2 分後だった。
- react は、ファイル本体を取得できるまで約 5 分かかった。

`status` が `same` と表示しても、ファイル本体を取得できるまでは導入に失敗する。その間に `verify` が失敗した場合は、時間を置いてやり直す。

`packages/` のフォルダで `npm publish` や `pnpm publish` を実行すると、失敗して終わる。検証していないファイルの公開を防ぐためなので、`--ignore-scripts` を付けて避けない。

## 4. 途中で止まったとき

先に `status` を実行し、結果で判断する。

| `status` の結果 | 意味 | すること |
|---|---|---|
| core も react も `absent` | npm にこの版がない。公開されていないか、受け付けた版を npm が処理している | `npm publish` が受け付けられていれば、[処理を待つ](#受け付けの後npm-の処理を待つ)。受け付けられておらず、原因がログインの期限切れや通信の失敗なら、表示されたコマンドで再開する |
| core が `same`、react が `absent` | core は公開された。react は、公開されていないか、処理中である | react の `npm publish` が受け付けられていれば、処理を待つ。そうでなく、下の「再開してよい条件」をすべて満たせば、react の公開から再開する |
| core も react も `same` | 両方が公開された | [公開後の確認](#5-npm-から導入して確かめる)に進む |
| どちらかが `unknown` | npm の状態が分からない | 何も公開しない。[npm の稼働状況](https://status.npmjs.org/)を確かめ、答えが得られてから `status` をやり直す |
| どちらかが `different` | 承認したものと違う内容が公開されている | 中止する。誰が公開したかを npm のページとアカウントで調べる。覚えがなければ、npm のパスワードと 2FA を見直し、npm に連絡する |
| どちらかが `withdrawn` | その版は取り消された | 中止する。同じ番号は使えないので、次の版にする |
| react だけが `same` | 順序が逆になった | 中止する。react は導入できない状態なので、`npm deprecate` で警告を付け、原因を調べる |

`core` と `react` の状態が表示された後に `STOP:` で終わり、GitHub、タグ、作業ツリーについての理由が出た場合は、公開の状態は分かっているが、公開してよいことを確かめられていない。`gh` のログインや作業ツリーなど、示された原因を直してから `status` をやり直す。`Another commit than the approved one is checked out.` は、取り出しているコミットが違うだけなので、表示された `git switch` を実行してやり直す。`The tag ... on GitHub names ...` は、承認した後にタグが付け替えられたことを示すので、中止して原因を調べる。

core だけが公開されたときに、**再開してよい条件**は次のすべてである。

- `status` が core を `same` とし、react の公開コマンドを表示した。
- 止まった原因が、ログイン、2FA、通信、npm の障害など、ファイルの内容と関係のないものである。
- 公開済みの core にも、これから公開する react にも、直すべき不具合が見つかっていない。

`approval.json` のあるフォルダをなくした場合は、同じタグで `prepare` をやり直す。同じ環境で作ったファイルは同じハッシュになる。`status` が core を `different` としたら、作り直したファイルは公開済みの core と同じではないので、再開しない。

**中止すべき条件**は、上のどれか 1 つでも満たさない場合である。中止するときは次のようにする。

1. その版の react は公開しない。
2. 公開した core に、`npm deprecate @kurabe-charts/core@0.1.0 "Incomplete release. Use a later version."` で警告を付ける。誰も依存していなければ、公開から 72 時間以内は[取り消し](https://docs.npmjs.com/policies/unpublish)もできるが、その番号は再利用できず、すべての版を取り消すと 24 時間は新しい版を公開できない。
3. 直した内容を PR で `develop` に入れ、両方のパッケージを次の版（`0.1.1` など）に上げ、手順 2 からやり直す。core だけ、react だけの版は作らない。

両方を公開した後で不具合が見つかった場合も、2 つとも `npm deprecate` で警告を付け、次の版で直す。react が依存している core だけを先に取り消すことはしない。

## 5. npm から導入して確かめる

公開前の結果は、手元のファイルやリハーサル用のレジストリで得たものである。npm から実際に導入できることは、公開した後に次のコマンドで確かめる。

```sh
pnpm npm-release verify ../kurabe-charts-v0.1.0
```

リポジトリの外に新しいアプリを 2 つ作り、手元の pnpm の保管場所を使わずに、版だけを指定して npm から導入する。次のすべてを確かめ、`Both packages work in apps that installed them from https://registry.npmjs.org/` と表示されれば成功である。

- core だけのアプリに React が入らず、README の最小例が型チェックとビルドを通り、3 つのブラウザで表示される。
- React のアプリが、`overrides` などの依存の差し替えなしで導入でき、同じ版の core を 1 つだけ使う。
- React のアプリでも、README の最小例が型チェックとビルドを通り、3 つのブラウザで表示される。
- npm から届いた 2 つのパッケージの内容が、承認したファイルと同じである。

失敗したら、[案内の更新](#6-利用者向けの案内を更新する)には進まない。原因が npm の反映の遅れや通信なら時間を置いてやり直し、配布物の不具合なら「中止するとき」と同じように警告を付けて次の版で直す。

成功したら、2 つのパッケージの npm のページで、Settings の Publishing access を「Require two-factor authentication and disallow tokens」にする。最後に `npm logout` でセッションを終える。

## 6. 利用者向けの案内を更新する

ここで更新するのはリポジトリの文書である。配布物の README は公開した版に固定されていて、この手順では変わらない。直すときは次の版にする。

案内は、README に書く版や使い方が変わる場合だけ更新する。**両方のパッケージで手順 5 が成功した後**に、1 つの PR でまとめて直す。core だけが公開された段階や、`verify` が終わる前には変えない。

## GitHub Actions からの公開に移すとき

今は、どのワークフローにも npm へ公開する権限がない。[fork からの PR で動くワークフローには、秘密情報と書き込みの権限が渡らず](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)、`release/workflows.test.ts` が、権限の追加や外部の PR に権限を渡すイベントの使用を見つけて失敗する。

移すときは、次を満たす設計を別の PR で管理者が承認し、このテストと `docs/SECURITY.md` も同時に直す。根拠は npm の [Trusted publishing](https://docs.npmjs.com/trusted-publishers) の説明にある。

- 公開のワークフローはタグか手動でだけ起動し、`pull_request` では動かさない。`id-token: write` は公開するジョブだけに付ける。
- GitHub の Environment に管理者の承認を必須とし、Trusted Publisher にも同じ Environment とワークフローのファイル名を登録する。
- Trusted Publisher には staged publishing だけを許し、管理者が 2FA で承認した版だけが公開されるようにする。
- Trusted Publisher は、登録から 2 日以内に公開が成功しないと失効する。次の版を公開する直前に登録する。
