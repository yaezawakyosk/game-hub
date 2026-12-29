/* ゲーム置き場 コイン配布（オンラインゲーム共通）
   - 1ゲーム終了ごとに、ホストが50〜250（50刻み）から1つ決めて全員に同じ額を配る
   - 原則、勝敗で差は付けない。1日の上限もない（ファイブボンバー失敗時は10コイン固定）
   - 加算はログイン中のユーザーだけ（未ログインは表示のみで加算なし）
   - award.id で二重加算を防ぐ（再描画・再接続・ホスト移行でも1回だけ）
   - 配布情報はホストから届くため、id・金額は検証してからHTMLへ入れる
   - 受取済み表示は加算成功を確認してから。失敗したら理由付きの
     再試行ボタンに切り替え、claimed にしない */
window.HubCoins = (function () {
  var claimed = {};   /* 加算成功を確認済みの配布 */
  var inFlight = {};  /* 加算処理中（id -> Promise） */
  var failed = {};    /* 加算失敗（id -> 理由）。手動再試行まで自動再送しない */
  var pending = {};   /* 未ログインで未受取の配布（ログイン後に加算する） */
  var AMOUNTS = [10, 50, 100, 150, 200, 250];
  function validAward(award) {
    if (!award || typeof award.id !== "string") return null;
    if (!/^[A-Za-z0-9:_-]{1,80}$/.test(award.id)) return null;
    var amount = Number(award.amount);
    if (AMOUNTS.indexOf(amount) < 0) return null;
    return { id: award.id, amount: amount };
  }
  function escAttr(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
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
  /* コインのマークはガチャページ（#gems::before）と同じ金色の丸に統一 */
  var COIN_MARK = '<span aria-hidden="true" style="display:inline-block;width:.85em;height:.85em;border-radius:50%;margin-right:.4em;vertical-align:-.1em;background:radial-gradient(circle at 35% 30%,#fff7c4,#ffc83d 55%,#b87510);box-shadow:0 0 0 1px #7a4a00"></span>';
  var BANNER_STYLE = 'margin:16px auto 4px;width:fit-content;max-width:100%;padding:10px 22px;border-radius:999px;' +
    'background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);color:#2b1d00;font-weight:900;font-size:17px;' +
    'box-shadow:0 6px 18px rgba(0,0,0,.35);text-align:center';
  function bannerEls(id) {
    var out = [];
    var els = document.querySelectorAll("[data-hub-coin-award]");
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute("data-hub-coin-award") === id) out.push(els[i]);
    }
    return out;
  }
  function markReceivedEl(el, award) {
    el.innerHTML = COIN_MARK + "コイン +" + award.amount;
    el.removeAttribute("data-hub-coin-login");
    el.removeAttribute("data-hub-coin-retry");
    el.removeAttribute("title");
    el.style.cursor = "default";
  }
  function markFailedEl(el, award, reason) {
    /* div のままでは押せないので、再試行できるボタン表示に切り替える */
    el.innerHTML = COIN_MARK + "コイン +" + award.amount + " の加算に失敗しました（" + escAttr(reason) + "）タップで再試行";
    el.removeAttribute("data-hub-coin-login");
    el.setAttribute("data-hub-coin-retry", award.id);
    el.setAttribute("data-hub-coin-amount", String(award.amount));
    el.title = "再試行";
    el.style.cursor = "pointer";
    if (el.tagName !== "BUTTON") { el.setAttribute("role", "button"); el.setAttribute("tabindex", "0"); }
  }
  function updateBanners(award, ok, reason) {
    /* html() 生成直後でまだDOMへ入っていない場合に備え、少し遅らせてもう一度当てる */
    [0, 300].forEach(function (ms) {
      setTimeout(function () {
        bannerEls(award.id).forEach(function (el) {
          if (ok) markReceivedEl(el, award); else markFailedEl(el, award, reason);
        });
      }, ms);
    });
  }
  /* 自分の分を加算する（ログイン中のみ）。成功確認後にだけ claimed にする。
     戻り値は Promise<boolean>。何度呼んでも加算は1回だけ。 */
  function claim(rawAward) {
    var award = validAward(rawAward);
    if (!award) return Promise.resolve(false);
    if (claimed[award.id]) return Promise.resolve(true);
    if (inFlight[award.id]) return inFlight[award.id];
    if (!loggedIn()) { pending[award.id] = award; return Promise.resolve(false); }
    delete pending[award.id];
    delete failed[award.id];
    var p = Promise.resolve().then(function () {
      if (!window.GameHubAccount || !GameHubAccount.addCoins) {
        throw new Error("アカウント機能を読み込めませんでした");
      }
      return GameHubAccount.addCoins(award.amount, award.id);
    }).then(function (ok) {
      delete inFlight[award.id];
      if (ok) {
        claimed[award.id] = true;
        updateBanners(award, true);
        return true;
      }
      var reason = "ログイン状態を確認できませんでした";
      failed[award.id] = reason;
      pending[award.id] = award; /* 再試行・再ログインで受け取れるように残す */
      updateBanners(award, false, reason);
      return false;
    }).catch(function (e) {
      delete inFlight[award.id];
      var reason = (e && e.message) || "通信に失敗しました";
      failed[award.id] = reason;
      pending[award.id] = award;
      updateBanners(award, false, reason);
      return false;
    });
    inFlight[award.id] = p;
    return p;
  }
  /* ログイン成功（タイムアウト後の遅延成功含む）で未受取分を加算する */
  window.addEventListener("hub-auth-success", function () {
    Object.keys(pending).slice().forEach(function (id) {
      if (!failed[id]) claim(pending[id]);
    });
  });
  /* 未ログイン用バナーのクリックでログイン／アカウント作成モーダルを開き、
     ログインできたらその場でコインを加算してバナー表示も切り替える。
     失敗バナーのクリックは再試行。 */
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest
      ? e.target.closest("[data-hub-coin-login],[data-hub-coin-retry]") : null;
    if (!el) return;
    var id = el.getAttribute("data-hub-coin-login") || el.getAttribute("data-hub-coin-retry");
    var award = validAward(pending[id] || { id: id, amount: Number(el.getAttribute("data-hub-coin-amount")) });
    if (!award) return;
    if (loggedIn()) { claim(award); return; }
    if (window.HubAvatar && HubAvatar.openLoginModal) {
      HubAvatar.openLoginModal({ onSuccess: function () { claim(award); } });
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var el = e.target && e.target.closest ? e.target.closest("[data-hub-coin-retry]") : null;
    if (el && el.tagName !== "BUTTON") { e.preventDefault(); el.click(); }
  });
  /* 結果画面用バナー。表示と同時に自分の分を加算する */
  function html(rawAward) {
    var award = validAward(rawAward);
    if (!award) return "";
    var idAttr = ' data-hub-coin-award="' + escAttr(award.id) + '"';
    if (claimed[award.id]) {
      return '<div' + idAttr + ' style="' + BANNER_STYLE + '">' + COIN_MARK + "コイン +" + award.amount + "</div>";
    }
    if (failed[award.id]) {
      return '<button type="button"' + idAttr + ' data-hub-coin-retry="' + escAttr(award.id) + '"' +
        ' data-hub-coin-amount="' + award.amount + '" title="再試行"' +
        ' style="display:block;border:0;font-family:inherit;cursor:pointer;' + BANNER_STYLE + '">' +
        COIN_MARK + "コイン +" + award.amount + " の加算に失敗しました（" + escAttr(failed[award.id]) + "）タップで再試行</button>";
    }
    claim(award);
    if (loggedIn()) {
      return '<div' + idAttr + ' style="' + BANNER_STYLE + '">' + COIN_MARK + "コイン +" + award.amount + "</div>";
    }
    /* 未ログイン: クリックでログイン／アカウント作成モーダルを開くボタンにする */
    return '<button type="button"' + idAttr + ' data-hub-coin-login="' + escAttr(award.id) + '"' +
      ' data-hub-coin-amount="' + award.amount + '"' +
      ' title="ログイン／アカウント作成" style="display:block;border:0;font-family:inherit;cursor:pointer;' + BANNER_STYLE + '">' +
      COIN_MARK + "ログインするとコイン +" + award.amount + " もらえます</button>";
  }
  return { makeAward: makeAward, ensureAward: ensureAward, claim: claim, html: html };
})();
