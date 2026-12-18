/* ゲーム置き場 コイン配布（オンラインゲーム共通）
   - 1ゲーム終了ごとに、ホストが50〜250（50刻み）から1つ決めて全員に同じ額を配る
   - 勝敗で差は付けない。1日の上限もない
   - 加算はログイン中のユーザーだけ（未ログインは表示のみで加算なし）
   - award.id で二重加算を防ぐ（再描画・再接続・ホスト移行でも1回だけ） */
window.HubCoins = (function () {
  var claimed = {};
  function makeAward(game) {
    var amount = 50 * (1 + Math.floor(Math.random() * 5)); /* 50/100/150/200/250 */
    var rand = Math.random().toString(36).slice(2, 10);
    return { id: game + ":" + Date.now().toString(36) + ":" + rand, amount: amount };
  }
  /* ホスト側: 最終フェーズに入ったら配布額を1回だけ決める。ロビーに戻ったら消す */
  function ensureAward(state, game, isFinal) {
    if (!state) return null;
    if (state.phase === "lobby") { state.coinAward = null; return null; }
    if (isFinal && !state.coinAward) state.coinAward = makeAward(game);
    return state.coinAward || null;
  }
  function loggedIn() {
    try { return !!(window.HubAvatar && HubAvatar.accountName()); } catch (e) { return false; }
  }
  /* 自分の分を加算する（ログイン中のみ）。何度呼んでも1回だけ */
  function claim(award) {
    if (!award || !award.id || !award.amount) return;
    if (claimed[award.id]) return;
    claimed[award.id] = true;
    if (!loggedIn()) return;
    try {
      if (window.GameHubAccount && GameHubAccount.addCoins) {
        GameHubAccount.addCoins(award.amount, award.id).catch(function () {});
      }
    } catch (e) { /* 加算に失敗してもゲーム進行は止めない */ }
  }
  /* 結果画面用バナー。表示と同時に自分の分を加算する */
  function html(award) {
    if (!award || !award.amount) return "";
    claim(award);
    var text = loggedIn()
      ? "🪙 コイン +" + award.amount
      : "🪙 ログインするとコイン +" + award.amount + " もらえます";
    return '<div style="margin:16px auto 4px;width:fit-content;max-width:100%;padding:10px 22px;border-radius:999px;' +
      'background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);color:#2b1d00;font-weight:900;font-size:17px;' +
      'box-shadow:0 6px 18px rgba(0,0,0,.35);text-align:center">' + text + "</div>";
  }
  return { makeAward: makeAward, ensureAward: ensureAward, claim: claim, html: html };
})();
