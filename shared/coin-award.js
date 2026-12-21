/* ゲーム置き場 コイン配布（オンラインゲーム共通）
   - 1ゲーム終了ごとに、ホストが50〜250（50刻み）から1つ決めて全員に同じ額を配る
   - 原則、勝敗で差は付けない。1日の上限もない（ファイブボンバー失敗時は10コイン固定）
   - 加算はログイン中のユーザーだけ（未ログインは表示のみで加算なし）
   - award.id で二重加算を防ぐ（再描画・再接続・ホスト移行でも1回だけ） */
window.HubCoins = (function () {
  var claimed = {};
  var pending = {};  /* 未ログインで未受取の配布（ログイン後に加算する） */
  function makeAward(game, fixedAmount) {
    var amount = fixedAmount || 50 * (1 + Math.floor(Math.random() * 5)); /* 50/100/150/200/250 */
    var rand = Math.random().toString(36).slice(2, 10);
    return { id: game + ":" + Date.now().toString(36) + ":" + rand, amount: amount };
  }
  /* ホスト側: 最終フェーズに入ったら配布額を1回だけ決める。ロビーに戻ったら消す */
  function ensureAward(state, game, isFinal, fixedAmount) {
    if (!state) return null;
    if (state.phase === "lobby") { state.coinAward = null; return null; }
    if (isFinal && !state.coinAward) state.coinAward = makeAward(game, fixedAmount);
    return state.coinAward || null;
  }
  function loggedIn() {
    try { return !!(window.HubAvatar && HubAvatar.accountName()); } catch (e) { return false; }
  }
  /* 自分の分を加算する（ログイン中のみ）。何度呼んでも1回だけ */
  function claim(award) {
    if (!award || !award.id || !award.amount) return false;
    if (claimed[award.id]) return true;
    if (!loggedIn()) { pending[award.id] = award; return false; }
    claimed[award.id] = true;
    delete pending[award.id];
    try {
      if (window.GameHubAccount && GameHubAccount.addCoins) {
        GameHubAccount.addCoins(award.amount, award.id).catch(function () {});
      }
    } catch (e) { /* 加算に失敗してもゲーム進行は止めない */ }
    return true;
  }
  /* コインのマークはガチャページ（#gems::before）と同じ金色の丸に統一 */
  var COIN_MARK = '<span aria-hidden="true" style="display:inline-block;width:.85em;height:.85em;border-radius:50%;margin-right:.4em;vertical-align:-.1em;background:radial-gradient(circle at 35% 30%,#fff7c4,#ffc83d 55%,#b87510);box-shadow:0 0 0 1px #7a4a00"></span>';
  function markReceived(el, award) {
    el.innerHTML = COIN_MARK + "コイン +" + award.amount;
    el.removeAttribute("data-hub-coin-login");
    el.removeAttribute("title");
    el.style.cursor = "default";
  }
  /* 未ログイン用バナーのクリックでログイン／アカウント作成モーダルを開き、
     ログインできたらその場でコインを加算してバナー表示も切り替える */
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-hub-coin-login]") : null;
    if (!el) return;
    var id = el.getAttribute("data-hub-coin-login");
    var award = pending[id] || { id: id, amount: Number(el.getAttribute("data-hub-coin-amount")) };
    if (loggedIn()) { if (claim(award)) markReceived(el, award); return; }
    if (window.HubAvatar && HubAvatar.openLoginModal) {
      HubAvatar.openLoginModal({ onSuccess: function () {
        if (claim(award)) {
          var els = document.querySelectorAll("[data-hub-coin-login]");
          for (var i = 0; i < els.length; i++) {
            if (els[i].getAttribute("data-hub-coin-login") === award.id) markReceived(els[i], award);
          }
        }
      }});
    }
  });
  /* 結果画面用バナー。表示と同時に自分の分を加算する */
  function html(award) {
    if (!award || !award.amount) return "";
    claim(award);
    var style = 'margin:16px auto 4px;width:fit-content;max-width:100%;padding:10px 22px;border-radius:999px;' +
      'background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);color:#2b1d00;font-weight:900;font-size:17px;' +
      'box-shadow:0 6px 18px rgba(0,0,0,.35);text-align:center';
    if (loggedIn()) return '<div style="' + style + '">' + COIN_MARK + "コイン +" + award.amount + "</div>";
    /* 未ログイン: クリックでログイン／アカウント作成モーダルを開くボタンにする */
    return '<button type="button" data-hub-coin-login="' + award.id + '" data-hub-coin-amount="' + award.amount + '"' +
      ' title="ログイン／アカウント作成" style="display:block;border:0;font-family:inherit;cursor:pointer;' + style + '">' +
      COIN_MARK + "ログインするとコイン +" + award.amount + " もらえます</button>";
  }
  return { makeAward: makeAward, ensureAward: ensureAward, claim: claim, html: html };
})();
