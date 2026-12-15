# ゲーム置き場 修正のしかた

1. Museに「PokeTapの○○を直して」と伝える。更新したファイルを受け取る。
2. GitHubの `game-hub` リポジトリを開く。
3. 直したいファイルがある場所まで進む。
   - トップページ: 一番上の階層の `index.html`
   - PokeTap: `poketap` フォルダの中の `index.html`
   - POKETEN: `poketen` フォルダの中の `index.html`
   - 打線組んだ: `dasen` フォルダの中の `index.html`（初回は `dasen` フォルダごとアップロードするとフォルダが作られます）
4. 「Add file」→「Upload files」で、新しい `index.html` をドラッグ＆ドロップする。同名ファイルは上書きされる。
5. 「Commit changes」を押す。
6. Netlifyが自動で再デプロイする。1分ほど待てばサイトに反映される。

サイト: https://tgmr-game-hub.netlify.app/
