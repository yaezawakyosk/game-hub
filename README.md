# ゲーム置き場

作ったブラウザゲームをまとめて公開する場所です。

## 構成

- `index.html` … トップページ（ゲーム一覧）
- `poketap/index.html` … PokeTap（ポケモン早押しクイズ）
- `poketen/index.html` … POKETEN（10個の質問でポケモンを当てるオンライン対戦）
- `dasen/index.html` … 打線組んだ（お題のワード9つで打線を組み、一致を競うオンライン対戦）

新しいゲームを追加する時は、フォルダを作って `index.html` を置き、トップページにカードを追加してください。

## 公開（Netlify）

ビルドは不要です。GitHubリポジトリをNetlifyに接続し、Publish directory はルート（`.`）のままにしてください。
