/* ゲーム置き場 共通アバター（きせかえガチャ連携）
   - 自分の装備: localStorage deco-equip-v1（ガチャページと共有）
   - HubAvatar.html(player, size): player.deco があればきせかえ表示、なければ名前の頭文字
   - HubAvatar.myDeco(): 自分の装備を同期用に取得（未所持アイテムは除外済み）
   - HubAvatar.myName(): ゲーム側で使っている名前（poketap-name 等）から推定
*/
/* ゲーム置き場 共通音量（全ゲーム共通）
   - 各ゲームは個別に AudioContext を作り destination へ直接つなぐため、
     AudioNode.connect が destination へ向かう場合だけ共通マスターゲインを
     挟んで音量を一括調整する（ゲーム本体のSE実装は変更しない）。
   - 音量は localStorage "hub-se-volume"（0〜1）に保存し、全ゲームで共有。
   - スピーカー（.sound-toggle / #seBtn / .mute-btn 等）にカーソルを合わせる
     かフォーカスすると音量スライダーが出る。タッチでは長押しで開く
     （通常タップのオン・オフは従来通り）。スピーカー上で矢印キーでも調整可。 */
window.HubVolume = window.HubVolume || (function(){
  var KEY = "hub-se-volume";
  var volume = 1;
  try {
    var saved = parseFloat(localStorage.getItem(KEY));
    if (isFinite(saved)) volume = Math.min(1, Math.max(0, saved));
  } catch(e){}
  var listeners = [];
  var masters = [];                 /* [{ctx, gain}] */
  var masterByCtx = (typeof WeakMap !== "undefined") ? new WeakMap() : null;

  function applyToMasters(){
    masters = masters.filter(function(m){ return m.ctx && m.ctx.state !== "closed"; });
    masters.forEach(function(m){
      try {
        if (m.gain.gain.setTargetAtTime) m.gain.gain.setTargetAtTime(volume, m.ctx.currentTime, 0.015);
        else m.gain.gain.value = volume;
      } catch(e){ try { m.gain.gain.value = volume; } catch(e2){} }
    });
  }
  function set(v, opts){
    v = Number(v);
    if (!isFinite(v)) return volume;
    volume = Math.min(1, Math.max(0, v));
    try { localStorage.setItem(KEY, String(volume)); } catch(e){}
    applyToMasters();
    listeners.slice().forEach(function(fn){ try { fn(volume); } catch(e){} });
    try { window.dispatchEvent(new CustomEvent("hub-volume-changed", { detail:{ volume:volume } })); } catch(e){}
    if (opts && opts.preview) preview();
    return volume;
  }
  function get(){ return volume; }

  /* destination への接続だけマスターゲイン経由にする */
  try {
    if (window.AudioNode && AudioNode.prototype.connect && !AudioNode.prototype.connect.__hubVolume) {
      var origConnect = AudioNode.prototype.connect;
      var patched = function(dest){
        var ctx = this.context;
        var isRealtime = ctx && ((window.AudioContext && ctx instanceof window.AudioContext) ||
                                 (window.webkitAudioContext && ctx instanceof window.webkitAudioContext));
        if (isRealtime && dest && window.AudioDestinationNode && dest instanceof window.AudioDestinationNode) {
          var master = masterByCtx ? masterByCtx.get(ctx) : null;
          if (!master) {
            master = ctx.createGain();
            master.gain.value = volume;
            origConnect.call(master, ctx.destination);
            if (masterByCtx) masterByCtx.set(ctx, master);
            masters.push({ ctx:ctx, gain:master });
          }
          origConnect.call(this, master, arguments[1] || 0, 0);
          return dest; /* 従来の connect の戻り値（接続先）を返す */
        }
        return origConnect.apply(this, arguments);
      };
      patched.__hubVolume = true;
      AudioNode.prototype.connect = patched;
    }
  } catch(e){ /* 挟めなくても従来通り音は出る */ }

  var previewCtx = null;
  function preview(){
    if (volume <= 0) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      previewCtx = previewCtx || new Ctx();
      if (previewCtx.state === "suspended") previewCtx.resume();
      var o = previewCtx.createOscillator(), g = previewCtx.createGain();
      var t = previewCtx.currentTime;
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g); g.connect(previewCtx.destination);
      o.start(t); o.stop(t + 0.2);
    } catch(e){}
  }

  /* ---- スライダーのポップオーバー ---- */
  var SELECTOR = ".sound-toggle,#seBtn,#seToggle,#btn-sound,#soundBtn,.mute-btn,#mute";
  var pop = null, slider = null, pct = null, hideTimer = null, currentBtn = null;
  function ensurePop(){
    if (pop) return pop;
    var style = document.createElement("style");
    style.textContent =
      "#hubVolPop{position:fixed;z-index:420;display:flex;align-items:center;gap:8px;" +
      "background:rgba(11,18,34,.94);border:1px solid rgba(255,255,255,.3);border-radius:999px;" +
      "padding:8px 14px;color:#f5f7ff;font-weight:800;font-size:12.5px;box-shadow:0 10px 28px rgba(0,0,0,.5);" +
      "opacity:0;pointer-events:none;transform:translateY(-4px);transition:opacity .15s,transform .15s}" +
      "#hubVolPop.show{opacity:1;pointer-events:auto;transform:none}" +
      "#hubVolPop input[type=range]{width:120px;accent-color:#ffc21f;cursor:pointer;touch-action:pan-x}" +
      "#hubVolPop .pct{min-width:38px;text-align:right;font-variant-numeric:tabular-nums}";
    document.head.appendChild(style);
    pop = document.createElement("div");
    pop.id = "hubVolPop";
    pop.innerHTML = '<span aria-hidden="true">音量</span>' +
      '<input type="range" min="0" max="100" step="1" aria-label="効果音の音量">' +
      '<span class="pct"></span>';
    document.body.appendChild(pop);
    slider = pop.querySelector("input");
    pct = pop.querySelector(".pct");
    slider.addEventListener("input", function(){ set(Number(slider.value) / 100); syncPop(); });
    slider.addEventListener("change", function(){ preview(); });
    pop.addEventListener("mouseenter", cancelHide);
    pop.addEventListener("mouseleave", scheduleHide);
    pop.addEventListener("focusin", cancelHide);
    pop.addEventListener("focusout", scheduleHide);
    return pop;
  }
  function syncPop(){
    if (!pop) return;
    slider.value = String(Math.round(volume * 100));
    pct.textContent = Math.round(volume * 100) + "%";
  }
  function show(btn){
    if (!btn || !document.body) return;
    var r = btn.getBoundingClientRect();
    if (!r.width && !r.height) return; /* 非表示のスピーカーには出さない */
    ensurePop();
    currentBtn = btn;
    cancelHide();
    syncPop();
    pop.style.top = Math.min(window.innerHeight - 56, r.bottom + 8) + "px";
    pop.style.right = Math.max(8, window.innerWidth - r.right) + "px";
    pop.style.left = "auto";
    pop.classList.add("show");
  }
  function hide(){
    if (pop) pop.classList.remove("show");
    currentBtn = null;
  }
  function scheduleHide(){
    cancelHide();
    hideTimer = setTimeout(hide, 300);
  }
  function cancelHide(){ if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } }
  function speakerOf(el){
    return (el && el.closest) ? el.closest(SELECTOR) : null;
  }
  document.addEventListener("mouseover", function(e){
    var b = speakerOf(e.target);
    if (b) show(b);
  });
  document.addEventListener("mouseout", function(e){
    var b = speakerOf(e.target);
    if (!b) return;
    var to = e.relatedTarget;
    if (to && (speakerOf(to) === b || (pop && pop.contains(to)))) return;
    scheduleHide();
  });
  document.addEventListener("focusin", function(e){
    var b = speakerOf(e.target);
    if (b) show(b);
    else if (pop && pop.contains(e.target)) cancelHide();
  });
  document.addEventListener("focusout", function(e){
    if (speakerOf(e.target) || (pop && pop.contains(e.target))) scheduleHide();
  });
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape") { hide(); return; }
    var b = speakerOf(e.target);
    if (!b) return;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); set(volume + 0.05); show(b); }
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); set(volume - 0.05); show(b); }
  });
  /* タッチ: 長押しでスライダーを開き、その後のクリック（オン・オフ切替）は止める */
  var pressTimer = null, suppressClickUntil = 0;
  document.addEventListener("touchstart", function(e){
    var b = speakerOf(e.target);
    if (!b) return;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(function(){
      suppressClickUntil = Date.now() + 700;
      show(b);
    }, 450);
  }, { passive:true });
  ["touchend", "touchcancel", "touchmove"].forEach(function(type){
    document.addEventListener(type, function(){ clearTimeout(pressTimer); }, { passive:true });
  });
  document.addEventListener("click", function(e){
    if (Date.now() < suppressClickUntil && speakerOf(e.target)) {
      e.preventDefault(); e.stopPropagation();
      suppressClickUntil = 0;
    }
  }, true);
  window.addEventListener("storage", function(e){
    if (e.key !== KEY) return;
    var v = parseFloat(e.newValue);
    if (isFinite(v)) { volume = Math.min(1, Math.max(0, v)); applyToMasters(); syncPop(); }
  });

  return {
    get: get,
    set: set,
    onChange: function(fn){ listeners.push(fn); },
    showFor: show,
    hide: hide
  };
})();

window.HubAvatar = (function(){
  var NAME_KEYS = ["poketap-name","poketen-name","dasen-name","hitokotoba-name","hilo-name"];
  var currentName = null;   /* このページで使っている名前（入力欄・室内プレイヤーと一致させる） */
  var currentColor = "#4361ee";  /* ゲストアイコン色はガチャ初期アイコンと同じ青で統一 */
  var loginInputs = [];     /* applyLoginName 済みの入力欄（ログイン状態が後から変わっても追従） */
  function myDeco(){
    try { return (window.Deco && Deco.getEquip) ? Deco.getEquip() : null; } catch(e){ return null; }
  }
  /* 確認用デモログイン: URLに ?demo=1 が付いたときだけ「デモ」としてログイン扱い。
     localStorageには保存しないので、パラメータなしの通常利用には影響しない。 */
  function isDemoLogin(){
    try { return new URLSearchParams(location.search).get("demo") === "1"; } catch(e){ return false; }
  }
  function accountName(){
    if (isDemoLogin()) return "デモ";
    try { var c = JSON.parse(localStorage.getItem("gamehub_profile_cache") || "null"); return c && c.name ? c.name : null; }
    catch(e){ return null; }
  }
  /* 所持コイン（ログイン中のみ、未ログインは null）。account.js があればその値を、
     無いページ（hilo等）では展開中のガチャ保存データから読む。 */
  function coinBalance(){
    if (!accountName()) return null;
    try {
      if (window.GameHubAccount && GameHubAccount.getCoinBalance) return GameHubAccount.getCoinBalance();
    } catch(e){}
    try {
      var cache = JSON.parse(localStorage.getItem("gamehub_profile_cache") || "null");
      var owner = localStorage.getItem("deco-gacha-owner-v1");
      var keys = [];
      if (!owner || !cache || !cache.id || owner === cache.id) keys.push("deco-gacha-v1");
      if (cache && cache.id) keys.push("deco-gacha-v1:" + cache.id);
      for (var i = 0; i < keys.length; i++) {
        var g = JSON.parse(localStorage.getItem(keys[i]) || "null");
        if (g && typeof g.gems === "number") return g.gems;
      }
    } catch(e){}
    return 1000; /* ログイン済みでデータ未作成＝初期コイン */
  }
  function myName(){
    var an = accountName(); if (an) return an;
    if (currentName) return currentName;
    try {
      var unified = localStorage.getItem("gamehub-name");
      if (unified) return unified;
      for (var i=0;i<NAME_KEYS.length;i++){ var v = localStorage.getItem(NAME_KEYS[i]); if (v) return v; }
    } catch(e){}
    return "ゲスト";
  }
  /* 名前を全ゲーム共通で保存し、右上バーにも即反映する */
  function setName(name, color){
    name = String(name == null ? "" : name).trim().slice(0, 20);
    currentColor = "#4361ee"; /* 色指定があっても統一色を使う */
    if (!name) return;
    currentName = name;
    try {
      localStorage.setItem("gamehub-name", name);
      for (var i=0;i<NAME_KEYS.length;i++) localStorage.setItem(NAME_KEYS[i], name);
    } catch(e){}
  }
  function setSelf(name, color){ setName(name, color); }
  /* ログイン中は名前入力欄にアカウント名を入れて変更不可にし、ログイン中表示を出す。
     未ログインでも全ゲーム共通の名前を入れておき、入力したら右上バーと同期する */
  /* ログイン中の名前欄: フォーカス時の枠ハイライトを消し、欄を暗くする（全ゲーム共通） */
  function ensureNameLockStyle(){
    if (document.getElementById("hubNameLockStyle")) return;
    var st = document.createElement("style");
    st.id = "hubNameLockStyle";
    st.textContent =
      ".hub-name-locked{opacity:.45 !important;filter:brightness(.65) saturate(.55) !important}" +
      ".hub-name-locked:focus{outline:none !important;border-color:rgba(140,155,190,.35) !important;box-shadow:none !important}";
    document.head.appendChild(st);
  }
  function applyLoginName(inputId){
    var input = document.getElementById(inputId); if (!input) return false;
    if (loginInputs.indexOf(inputId) < 0) loginInputs.push(inputId);
    if (!input.dataset.hubNameSync){
      input.dataset.hubNameSync = "1";
      input.addEventListener("input", function(){
        if (!accountName()) setName(input.value);
      });
      input.addEventListener("focus", function(){
        if (accountName()) input.blur();
      });
    }
    var name = accountName();
    var oldNote = document.getElementById("hubLoginNote-" + inputId);
    if (!name){
      if (oldNote) oldNote.remove();
      var label0 = document.querySelector('label[for="' + inputId + '"]') || input.closest("label");
      if (label0) label0.style.display = "";
      input.style.display = "";
      input.readOnly = false;
      input.removeAttribute("aria-readonly");
      input.removeAttribute("title");
      input.classList.remove("hub-name-locked");
      input.removeAttribute("tabindex");
      input.style.opacity = "";
      input.style.cursor = "";
      /* 共通名で上書きする（ゲームごとに古い名前が残って右上と食い違うのを防ぐ） */
      var saved = myName();
      if (saved && saved !== "ゲスト") input.value = saved;
      if (input.value.trim()) currentName = input.value.trim();
      return false;
    }
    input.value = name;
    /* ログイン中は名前入力欄を変更不可にする（アカウント名で固定） */
    input.readOnly = true;
    input.setAttribute("aria-readonly", "true");
    input.title = "ログイン中は名前を変更できません";
    /* ログイン中はクリックしてもフォーカス・ハイライトが付かず、欄自体も暗く見せる */
    ensureNameLockStyle();
    input.classList.add("hub-name-locked");
    input.setAttribute("tabindex", "-1");
    if (document.activeElement === input) input.blur();
    input.style.opacity = "";
    input.style.cursor = "not-allowed";
    currentName = name;
    var label = document.querySelector('label[for="' + inputId + '"]') || input.closest("label");
    if (oldNote){
      /* 毎秒呼ばれるため、名前・装備が変わったときだけ作り直す
         （作り直すとアイコンのアニメーションが最初から再生されてしまう） */
      var sig = name + "|" + JSON.stringify(myDeco() || {});
      if (oldNote.dataset.hubSig !== sig){
        oldNote.dataset.hubSig = sig;
        oldNote.innerHTML = html({ name: name, deco: myDeco() }, 40, currentColor) + "<span>" + String(name).replace(/[<>&]/g,"") + "（ログイン中）</span>";
      }
      return true;
    }
    var note = document.createElement("div");
    note.id = "hubLoginNote-" + inputId;
    note.style.cssText = "display:flex;align-items:center;gap:8px;font-weight:800;margin:6px 0";
    note.innerHTML = html({ name: name, deco: myDeco() }, 40, currentColor) + "<span>" + String(name).replace(/[<>&]/g,"") + "（ログイン中）</span>";
    if (label) { label.style.display = "none"; label.parentNode.insertBefore(note, label); }
    else { input.style.display = "none"; input.parentNode.insertBefore(note, input); }
    return true;
  }
  function html(player, size, fallbackColor){
    size = size || 56;
    var name = (player && player.name) || "?";
    if (window.Deco && Deco.avatarHTML) return Deco.avatarHTML((player && player.deco) || {}, size, name, fallbackColor);
    return '<span style="display:inline-grid;place-items:center;box-sizing:border-box;line-height:1;padding-bottom:.06em;font-size:'+Math.round(size*0.4)+'px;width:'+size+'px;height:'+size+'px;border-radius:50%;background:#4361ee;color:#fff;font-weight:900">'+String(name).charAt(0)+'</span>';
  }
  function selfHTML(size, fallbackColor){
    return html({ name: myName(), deco: myDeco() }, size, "#4361ee");
  }

  /* ゲームページ右上の共通バー: アカウント情報 + ガチャボタン + ゲーム置き場へ戻る
     opts.isStarted(): ゲーム開始中なら true（ガチャボタン無効化）
     opts.confirmUnload: ゲーム中に閉じる／戻る／再読み込みしたら
       ブラウザ標準の確認ダイアログを出す（オンラインゲーム用）
     opts.onPresence(open): 自分がガチャを開いた/閉じた時に呼ばれる
     opts.onLeave(): ゲーム置き場へ戻る直前に呼ばれる（退出処理）
     opts.getSelf(): 室内の自分 {name, color}（右上バーとリンク） */

  function toast(msg){
    var el=document.getElementById('hubToast');
    if(!el){ el=document.createElement('div'); el.id='hubToast';
      el.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:200;background:rgba(20,14,40,.95);color:#ffe9a8;border:1px solid #c9a24a;border-radius:12px;padding:12px 20px;font-weight:800;font-size:15px;box-shadow:0 8px 24px rgba(0,0,0,.5);opacity:0;transition:opacity .25s;pointer-events:none';
      document.body.appendChild(el); }
    el.textContent=msg; el.style.opacity='1';
    clearTimeout(el._t); el._t=setTimeout(function(){ el.style.opacity='0'; },2600);
  }

  /* ログイン / アカウント作成モーダル（全ゲーム共通）。
     結果画面のコインバナー等から開く。opts.onSuccess: ログイン成功時に呼ばれる */
  function openLoginModal(opts){
    opts = opts || {};
    if (accountName()){ if (opts.onSuccess) opts.onSuccess(); return; }
    var old = document.getElementById("hubLoginModal");
    if (old) old.remove();
    var ov = document.createElement("div");
    ov.id = "hubLoginModal";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-label", "ログイン / アカウント作成");
    ov.style.cssText = "position:fixed;inset:0;z-index:320;display:grid;place-items:center;padding:20px;background:rgba(4,8,20,.72);font-family:inherit";
    ov.innerHTML =
      '<div style="width:min(92vw,360px);background:linear-gradient(160deg,#24365e,#131f3a);color:#f5f7ff;border:1px solid rgba(255,255,255,.25);border-radius:22px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,.5)">' +
        '<h3 style="margin:0 0 14px;font-size:20px">ログイン / アカウント作成</h3>' +
        '<p style="margin:0;color:#c9d4f2;font-size:13px;font-weight:700;line-height:1.7">アカウントを作成すると、ガチャページへアクセス出来ます。<br>毎日無料で1回ガチャを引けます。</p>' +
        '<label for="hubLoginName" style="display:block;font-weight:800;font-size:13px;margin:10px 0 4px;color:#c9d4f2">名前（アカウント名）</label>' +
        '<input type="text" id="hubLoginName" maxlength="20" autocomplete="username" style="width:100%;box-sizing:border-box;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.3);color:#fff;font-size:16px;font-family:inherit">' +
        '<label for="hubLoginPass" style="display:flex;align-items:baseline;gap:8px;font-weight:800;font-size:13px;margin:10px 0 4px;color:#c9d4f2">パスワード<span style="font-size:11.5px;color:#ffd7dd">6文字以上必須</span></label>' +
        '<input type="password" id="hubLoginPass" autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.3);color:#fff;font-size:16px;font-family:inherit">' +
        '<div style="display:flex;gap:10px;margin-top:18px;align-items:center">' +
          '<button type="button" id="hubDoLogin" style="flex:1;height:46px;margin:0;padding:0 12px;border-radius:999px;font-weight:800;font-size:15px;border:0;background:rgba(255,255,255,.12);color:#eaf0ff;font-family:inherit">ログイン</button>' +
          '<button type="button" id="hubDoSignup" style="flex:1;height:46px;margin:0;padding:0 12px;border-radius:999px;font-weight:800;font-size:15px;border:0;background:rgba(255,255,255,.12);color:#eaf0ff;font-family:inherit">アカウント作成</button>' +
        '</div>' +
        '<div id="hubLoginMsg" style="min-height:20px;margin-top:12px;font-weight:700;font-size:13px;color:#ffd7dd"></div>' +
        '<button type="button" id="hubLoginClose" style="margin-top:10px;width:100%;background:transparent;border:0;color:#c9d4f2;font-weight:800;cursor:pointer;font-family:inherit">閉じる</button>' +
      '</div>';
    document.body.appendChild(ov);
    var nameEl = ov.querySelector("#hubLoginName"), passEl = ov.querySelector("#hubLoginPass");
    var loginBtn = ov.querySelector("#hubDoLogin"), signupBtn = ov.querySelector("#hubDoSignup");
    var msg = ov.querySelector("#hubLoginMsg");
    var busy = false;
    function syncButtons(){
      /* 名前・パスワードのどちらか未入力ならボタンを暗く無効化する */
      var ready = !busy && nameEl.value.trim() !== "" && passEl.value !== "";
      [loginBtn, signupBtn].forEach(function(b){
        b.disabled = !ready;
        b.style.opacity = ready ? "" : ".35";
        b.style.filter = ready ? "" : "grayscale(.7)";
        b.style.cursor = busy ? "wait" : (ready ? "pointer" : "not-allowed");
      });
    }
    var successFired = false;
    function succeed(){
      if (successFired) return;
      successFired = true;
      busy = false; close();
      for (var li=0; li<loginInputs.length; li++) applyLoginName(loginInputs[li]);
      toast("ログインしました");
      if (opts.onSuccess) opts.onSuccess();
    }
    function onLateSuccess(){ if (document.body.contains(ov)) succeed(); }
    window.addEventListener("hub-auth-success", onLateSuccess);
    function close(){ ov.remove(); document.removeEventListener("keydown", onKey); window.removeEventListener("hub-auth-success", onLateSuccess); }
    function onKey(e){ if (e.key === "Escape" && !busy) close(); }
    document.addEventListener("keydown", onKey);
    nameEl.addEventListener("input", syncButtons);
    passEl.addEventListener("input", syncButtons);
    passEl.addEventListener("keydown", function(e){
      if (e.key === "Enter" && !loginBtn.disabled) auth("signIn", "ログイン中…", "ログインに失敗しました");
    });
    ov.querySelector("#hubLoginClose").addEventListener("click", function(){ if (!busy) close(); });
    ov.addEventListener("click", function(e){ if (e.target === ov && !busy) close(); });
    function auth(action, doing, failed){
      if (busy) return;
      busy = true; syncButtons();
      msg.style.color = "#c9d4f2"; msg.textContent = doing + "（終わるまで閉じられません）";
      Promise.resolve().then(function(){
        if (!window.GameHubAccount) throw new Error("アカウント機能を読み込めませんでした。再読み込みしてください");
        return GameHubAccount[action](nameEl.value.trim(), passEl.value);
      }).then(function(){
        succeed();
      }).catch(function(e){
        busy = false; syncButtons();
        msg.style.color = "#ffd7dd";
        msg.textContent = (e && e.message) || failed;
      });
    }
    loginBtn.addEventListener("click", function(){ auth("signIn", "ログイン中…", "ログインに失敗しました"); });
    signupBtn.addEventListener("click", function(){ auth("signUp", "アカウント作成中…", "アカウント作成に失敗しました"); });
    syncButtons();
    nameEl.focus();
  }
  function mountBar(opts){
    opts = opts || {};
    if (document.getElementById("hubBar")) return;
    var style = document.createElement("style");
    style.textContent =
      "#hubBar{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));right:72px;z-index:80;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 88px);background:rgba(11,18,34,.78);border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:4px 5px 4px 8px;backdrop-filter:blur(6px);color:#f5f7ff;font-family:inherit}" +
      "#hubBar .self{display:flex;align-items:center;gap:5px;font-weight:800;font-size:12.5px;line-height:1;min-width:0}" +
      "#hubBar .self .nm{max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      "#hubBar .gbtn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;height:32px;min-height:32px;margin:0;padding:0 14px;border:0;border-radius:999px;font-family:inherit;font-weight:800;font-size:13px;line-height:1;letter-spacing:0;color:#2b1d00;background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);box-shadow:none;cursor:pointer;white-space:nowrap;text-decoration:none}" +
      "#hubBar .gbtn:disabled{opacity:.55;cursor:not-allowed;color:#8b93a7;background:linear-gradient(180deg,#3a4152,#252b38);filter:grayscale(1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}" +
      "#hubTopLeft{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));left:12px;z-index:81;display:flex;align-items:center;gap:8px;height:40px;max-width:calc(100vw - 24px)}" +
      /* 左上ロゴ: 各ゲームのタイトルロゴそのものを複製して縮小した完成形の静止表示。
         ただのタイトル文字ピルにはしない。枠・背景は付けず、ロゴの絵柄だけを出す。
         高さは右上バー（32pxボタン＋上下パディング＝40px）と揃え、コインはその右。 */
      "#hubGameLogo{position:relative;flex:none;display:flex;align-items:center;height:40px;pointer-events:none}" +
      "#hubGameLogo.hub-logo-hidden{visibility:hidden}" + /* 隠しても枠は残し、コインの位置を動かさない */
      "#hubGameLogo .hub-logo-scale{position:relative;flex:none}" +
      "#hubGameLogo .hub-logo-clone{position:absolute;left:0;top:0;margin:0!important;transform-origin:0 0;width:max-content!important;max-width:none!important}" +
      "#hubGameLogo *{animation:none!important;transition:none!important}" +
      /* 複製側は画面幅に連動させず本来の大きさで測ってから縮小する。
         アニメーションの途中・開始状態ではなく完成形になるよう各ゲーム分を固定する */
      "#hubGameLogo[data-game=poketap] .pt-logo-wrap{width:620px!important}" +
      "#hubGameLogo[data-game=poketen] .pten-logo{--pten-size:118px;--pten-mag:164px}" +
      "#hubGameLogo[data-game=poketen] .pten-ghost{display:none!important}" + /* 薄い「？」は背景の飾りでロゴではない */
      "#hubGameLogo[data-game=poketen] .pten-word .pten-l{transform:none!important;opacity:1!important}" +
      "#hubGameLogo[data-game=poketen] .pten-zoom-num{transform:scale(1)!important;opacity:1!important}" +
      "#hubGameLogo[data-game=dasen] .dasen-logo{width:760px!important;max-width:none!important}" +
      "#hubGameLogo[data-game=dasen] .dl-catch{display:none!important}" + /* タイルと同じくキャッチコピーは出さない */
      "#hubGameLogo[data-game=hitokotoba] .hero{padding:0!important}" +
      "#hubGameLogo[data-game=hitokotoba] .hero h1{gap:10px!important}" +
      "#hubGameLogo[data-game=hitokotoba] .hero h1 .ch{width:86px!important;height:76px!important;font-size:54px!important;border-radius:30px!important;transform:rotate(var(--r)) translateY(var(--y))!important}" +
      "#hubGameLogo[data-game=esiritori] .esiri-logo{width:470px!important}" +
      "#hubGameLogo[data-game=esiritori] .esi-chain{stroke-dashoffset:0!important}" +
      "#hubGameLogo[data-game=esiritori] .esi-pencil{opacity:1!important;transform:translate(312px,60px)!important}" +
      "#hubGameLogo[data-game=fivebomber] .game-title{width:800px!important}" +
      "#hubGameLogo[data-game=hilo] .logo{font-size:48px!important;margin:0!important}" +
      "#hubGameLogo[data-game=chickenranker] .logo-svg{width:680px!important;height:auto!important;display:block}" +
      "#hubGameLogo[data-game=chickenranker] .lt{font-family:\"BalooEmbed\",sans-serif;font-size:84px;font-weight:800}" +
      "#hubGameLogo[data-game=tasuketsu] .logo{font-size:84px!important}" +
      "#hubBarCoins{display:inline-flex;align-items:center;box-sizing:border-box;height:32px;min-height:32px;gap:6px;padding:0 12px;border-radius:999px;border:1px solid rgba(201,162,74,.55);font-weight:900;font-size:13px;line-height:1;color:#ffe08a;background:linear-gradient(#2c1650,#1a0c34);box-shadow:inset 0 1px 0 rgba(255,255,255,.13),0 6px 18px rgba(0,0,0,.35);white-space:nowrap;font-variant-numeric:tabular-nums}" +
      "#hubBarCoins::before{content:\"\";flex:none;width:.85em;height:.85em;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff7c4,#ffc83d 55%,#b87510);box-shadow:0 0 0 1px #7a4a00}" +
      "#hubBarCoins[hidden]{display:none}" +
      "#hubBar .bbtn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;height:32px;min-height:32px;margin:0;padding:0 12px;border-radius:999px;font-family:inherit;font-weight:800;font-size:13px;line-height:1;letter-spacing:0;color:#eaf0ff;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);box-shadow:none;cursor:pointer;white-space:nowrap}" +
      /* ゲーム中は名前だけ畳んで小さくし、ガチャボタンは見えたまま暗く無効化する */
      "#hubBar.started .self .nm{display:none}" +
      /* スマホ幅（B案）: 大きさはそのまま、コインだけロゴの下（2段目）へ。
         横並びだとコインが右上バーの左端に被るため。ただし本来の大きな
         ロゴと2段目のコインが重なるタイトル画面では、左上ロゴを畳んで
         コインを1段目に戻し、大きなロゴを隠さない（hub-logo-overlap）。 */
      /* 中間幅: 左上ロゴ＋コインと右上バーが重ならないよう名前を畳んで各部を少し縮める */
      "@media(min-width:641px) and (max-width:760px){#hubTopLeft{gap:6px}#hubBarCoins{height:30px;min-height:30px;padding:0 10px;font-size:12.5px}#hubBar{right:64px;gap:5px;padding:3px 4px 3px 6px}#hubBar .self .nm{display:none}#hubBar .gbtn{height:30px;min-height:30px;padding:0 10px;font-size:12px}#hubBar .bbtn{height:30px;min-height:30px;padding:0 9px;font-size:12px}}" +
      "@media(max-width:640px){#hubTopLeft{left:10px;flex-direction:column;align-items:flex-start;gap:6px;height:auto}#hubTopLeft.hub-logo-overlap{flex-direction:row}#hubTopLeft.hub-logo-overlap #hubGameLogo{display:none}body.hub-coin-second-row{margin-top:36px}#hubGameLogo{height:38px}#hubBarCoins{height:30px;min-height:30px;padding:0 10px;font-size:12.5px}#hubBar{right:68px;gap:5px;padding:3px 4px 3px 6px}#hubBar .self .nm{display:none}#hubBar .gbtn{height:30px;min-height:30px;padding:0 10px;font-size:12px}#hubBar .bbtn{height:30px;min-height:30px;padding:0 9px;font-size:12px}}";
    document.head.appendChild(style);
    var bar = document.createElement("div");
    bar.id = "hubBar";
    bar.innerHTML = '<span class="self" id="hubBarSelf"></span>' +
      '<button class="gbtn" id="hubBarGacha" type="button">ガチャ</button>' +
      '<button class="bbtn" id="hubBarBack" type="button">ゲーム置き場へ</button>';
    document.body.appendChild(bar);
    /* コインは左上に固定する。#hubBar の backdrop-filter が position:fixed の
       基準になってしまうため、バーの中に入れると左上ではなくバーの左端
       （アイコン・名前の上）に重なってしまう。必ずバーの外（body直下）に置く。 */
    /* 左上: 現在のゲームのロゴ、その右に所持コイン（被らないよう横並び。
       スマホ幅ではB案としてコインだけロゴの下＝2段目に置く）。
       ロゴはタイトル画面／トップタイルと同じ実物（各ページのタイトルロゴ要素）を
       複製して完成形のまま縮小表示する。文字だけのピルにはしない。
       本来のロゴと重なる配置になったときだけ左上ロゴを隠す（枠は残すので
       コインの位置は動かない）。タイトル画面の中央ロゴは左上より下にあるため
       通常は重ならず、狭い・低い画面で近づいた場合だけ自動で退く。 */
    var topLeft = document.createElement("div");
    topLeft.id = "hubTopLeft";
    var LOGO_DEFS = {
      poketap:    { name: "PokeTap!",       sel: ".pt-logo-wrap" },
      poketen:    { name: "PokeHunt",        sel: ".pten-logo" },
      dasen:      { name: "打線組んだ",     sel: ".dasen-logo",
                    prepare: function(clone){
                      /* 完成形は本体JSがインラインスタイルで作るため、複製側にも同じ値を入れる
                         （素のCSSだけだとバットが消えた状態になる） */
                      function q(s){ return clone.querySelector(s); }
                      function qa(s){ return clone.querySelectorAll(s); }
                      var bat = q(".dl-bat-main");
                      if (bat){ bat.style.transform = "translate(58px,192px) rotate(-72deg) scale(1,1)"; bat.style.opacity = "1"; }
                      [".dl-bat-ghost1", ".dl-bat-ghost2", ".dl-impact"].forEach(function(s){
                        var el = q(s); if (el) el.style.opacity = "0";
                      });
                      var shadow = q(".dl-bat-rest-shadow"); if (shadow) shadow.style.opacity = "1";
                      [".dl-ball-move", ".dl-ball-spin", ".dl-ball-shadow"].forEach(function(s){
                        var el = q(s); if (el){ el.style.transform = ""; el.style.opacity = "1"; }
                      });
                      qa(".dl-flip-back").forEach(function(el){ el.style.transform = "scaleX(0)"; });
                      qa(".dl-flip-front").forEach(function(el){ el.style.transform = "scaleX(1)"; });
                    } },
      hitokotoba: { name: "ヒトコトバ",     sel: ".hero h1", wrapClass: "hero" },
      esiritori:  { name: "絵しりとり",     sel: ".esiri-logo" },
      fivebomber: { name: "ファイブボンバー", sel: ".game-title" },
      hilo:       { name: "PokeHi-Lo",      sel: ".logo" },
      chickenranker: { name: "ChickenRanker", sel: "#heroLogo .logo-svg" },
      tasuketsu:  { name: "あつまれ 多数決の森", sel: "#logo" }
    };
    var seg = (location.pathname || "").split("/").filter(Boolean);
    var gameKey = opts.game || seg[seg.length - 1] || "";
    if (!LOGO_DEFS[gameKey] && seg.length > 1) gameKey = seg[seg.length - 2];
    var logoDef = LOGO_DEFS[gameKey] || null;
    var logoEl = null, logoScaleEl = null, logoCloneEl = null, logoOriginalEl = null;
    var logoFitKey = "", logoScale = 1, logoOverlap = false;
    /* スマホ幅でコインが2段目にある間、ロビー等の見出しにコインが
       乗らないよう本文を36px下げる。ゲーム中は画面レイアウトを
       崩さないよう下げない（ゲーム画面上部はコインと重ならない）。 */
    function syncCoinPad(){
      var on = window.innerWidth <= 640 && !isStartedNow() &&
               typeof coinsEl !== "undefined" && coinsEl && !coinsEl.hidden;
      document.body.classList.toggle("hub-coin-second-row", !!on);
    }
    function buildMiniLogo(){
      if (!logoDef || logoCloneEl) return;
      var original = document.querySelector(logoDef.sel);
      if (!original || topLeft.contains(original)) return; /* まだ無ければ tick で再試行 */
      logoOriginalEl = original;
      var clone = original.cloneNode(true);
      /* 複製内のidは元と重複させず、url(#…)/href="#…" の参照も複製側へ付け替える */
      var idMap = {};
      [clone].concat(Array.prototype.slice.call(clone.querySelectorAll("[id]"))).forEach(function(el){
        if (el.id){ idMap[el.id] = el.id + "-hubmini"; el.id = idMap[el.id]; }
      });
      [clone].concat(Array.prototype.slice.call(clone.querySelectorAll("*"))).forEach(function(el){
        if (!el.attributes) return;
        for (var i = 0; i < el.attributes.length; i++){
          var attr = el.attributes[i];
          var v = attr.value;
          Object.keys(idMap).forEach(function(oldId){
            v = v.split("url(#" + oldId + ")").join("url(#" + idMap[oldId] + ")");
            if (v === "#" + oldId) v = "#" + idMap[oldId];
          });
          if (v !== attr.value) el.setAttribute(attr.name, v);
        }
      });
      /* 入場アニメーションは再生しない（完成形の静止表示） */
      clone.classList.remove("play", "esi-play");
      if (gameKey === "fivebomber") clone.classList.add("logo-done");
      if (logoDef.prepare) logoDef.prepare(clone);
      clone.classList.add("hub-logo-clone");
      clone.setAttribute("aria-hidden", "true");
      var inner = clone;
      if (logoDef.wrapClass){
        /* 元のCSSが祖先クラス前提（.hero h1 等）のゲームは同じ祖先で包む */
        inner = document.createElement("div");
        inner.className = logoDef.wrapClass + " hub-logo-clone";
        inner.setAttribute("aria-hidden", "true");
        clone.classList.remove("hub-logo-clone");
        inner.appendChild(clone);
      }
      logoCloneEl = inner;
      logoScaleEl.appendChild(inner);
      logoFitKey = ""; logoScale = 1;
      fitMiniLogo();
    }
    function fitMiniLogo(){
      if (!logoCloneEl || !logoScaleEl) return;
      /* SVG要素には offsetWidth が無いため、現在の縮小率で割り戻して本来の大きさを測る */
      var r = logoCloneEl.getBoundingClientRect();
      var w = r.width / logoScale, h = r.height / logoScale;
      if (!w || !h) return;
      var narrow = window.innerWidth <= 640;
      var mid = !narrow && window.innerWidth <= 760;
      var maxH = narrow ? 30 : mid ? 36 : 40;   /* 右上バーと揃えた高さ */
      var maxW = narrow ? 80 : mid ? 120 : 176;  /* 狭い画面では従来のピルと同程度の幅に抑え、コインを右上バーへ寄せすぎない */
      var key = Math.round(w) + "x" + Math.round(h) + "/" + maxW + "x" + maxH;
      if (key === logoFitKey) return;
      logoFitKey = key;
      var scale = Math.min(maxH / h, maxW / w);
      logoScale = scale;
      logoScaleEl.style.width = (w * scale) + "px";
      logoScaleEl.style.height = (h * scale) + "px";
      logoCloneEl.style.transform = "scale(" + scale + ")";
    }
    function updateMiniLogo(){
      if (!logoEl) return;
      buildMiniLogo();
      fitMiniLogo();
      if (!logoCloneEl){ logoEl.classList.add("hub-logo-hidden"); syncCoinPad(); return; }
      /* 本来のロゴ（と絵しりとりの部屋ヘッダーの小ロゴ）が左上ロゴの枠と
         重なる配置なら、元のロゴを隠さないよう左上側を退かせる。
         スクロールで中央ロゴが下を通るたびに出たり消えたりしないよう、
         判定はドキュメント上の位置（スクロール量を足した座標）で行う。 */
      var slot = logoEl.getBoundingClientRect();
      /* スマホ幅はB案でコインがロゴの下（2段目）に来るため、判定範囲も
         2段目まで広げる（ロゴ38px＋間隔6px＋コイン30px＝74px）。
         左上ロゴを畳んだ後も判定が揺れないよう、基準は枠の大きさに
         左右されない #hubTopLeft の左上位置にする。 */
      var narrow = window.innerWidth <= 640;
      var base = topLeft.getBoundingClientRect();
      var guard = narrow
        ? { left: base.left, top: base.top,
            right: base.left + Math.max(86, (coinsEl && !coinsEl.hidden) ? coinsEl.offsetWidth : 0),
            bottom: base.top + ((coinsEl && !coinsEl.hidden) ? 74 : 38) }
        : slot;
      var overlap = false;
      var guards = [];
      if (logoOriginalEl) guards.push(logoOriginalEl);
      document.querySelectorAll(".room-head .mini-logo").forEach(function(el){
        if (!topLeft.contains(el)) guards.push(el);
      });
      guards.forEach(function(el){
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return; /* 非表示の画面では重ならない */
        var docTop = r.top + window.scrollY, docLeft = r.left + window.scrollX;
        if (docLeft < guard.right + 4 && docLeft + r.width > guard.left - 4 &&
            docTop < guard.bottom + 4 && docTop + r.height > guard.top - 4) overlap = true;
      });
      logoOverlap = overlap;
      logoEl.classList.toggle("hub-logo-hidden", overlap);
      topLeft.classList.toggle("hub-logo-overlap", overlap);
      syncCoinPad();
    }
    if (logoDef){
      logoEl = document.createElement("span");
      logoEl.id = "hubGameLogo";
      logoEl.dataset.game = gameKey;
      logoEl.setAttribute("role", "img");
      logoEl.setAttribute("aria-label", logoDef.name);
      logoScaleEl = document.createElement("span");
      logoScaleEl.className = "hub-logo-scale";
      logoEl.appendChild(logoScaleEl);
      topLeft.appendChild(logoEl);
    }
    var coinsEl = document.createElement("span");
    coinsEl.id = "hubBarCoins";
    coinsEl.hidden = true;
    coinsEl.title = "所持コイン";
    topLeft.appendChild(coinsEl);
    document.body.appendChild(topLeft);
    if (logoEl && typeof MutationObserver !== "undefined"){
      var logoObserver = new MutationObserver(function(){
        topLeft.querySelectorAll("#hubGameLogo").forEach(function(el){
          if (el !== logoEl) el.remove();
        });
      });
      logoObserver.observe(topLeft, { childList:true });
    }
    /* ゲーム中の離脱確認（オンラインゲーム用）。
       動作ごとにメッセージを分ける:
       - 「ゲーム置き場へ」ボタン: 自前ポップアップ
         「ゲーム置き場へ戻りますか？」
       - ブラウザの「戻る」: 履歴に罠を1つ仕掛けて捕まえ、自前
         ポップアップ「前のページへ戻りますか？」を出す
       - ブラウザを閉じる／再読み込み: beforeunload のブラウザ標準
         ダイアログしか出せず、文言指定も閉じる／再読み込みの判別も
         できない（returnValue の文言は多くのブラウザで無視される）。
       キャンセルして留まった場合は何も切断しないよう、退室通知は
       room-peer.js 側で pagehide（実際に離れることが決まった後）に行う。
       確認済みの遷移では標準ダイアログを二重に出さない。 */
    var allowUnload = false;
    var trapArmed = false;      /* 「戻る」捕捉用の履歴を仕掛け済みか */
    var trapRemoving = false;   /* ゲーム終了時に罠を外すための戻る操作中 */
    var backConfirmOpen = false;
    function isStartedNow(){
      try { return !!(opts.isStarted && opts.isStarted()); } catch(e){ return false; }
    }
    function showLeaveConfirm(title, body, okLabel, onOk, onCancel){
      var old = document.getElementById("hubLeaveConfirm");
      if (old) old.remove();
      var ov = document.createElement("div");
      ov.id = "hubLeaveConfirm";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      ov.setAttribute("aria-label", title);
      ov.style.cssText = "position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:20px;background:rgba(5,8,18,.62);backdrop-filter:blur(3px)";
      ov.innerHTML =
        '<div style="width:min(360px,100%);background:#16213d;color:#f5f7ff;border:1px solid rgba(255,255,255,.28);border-radius:18px;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.55);text-align:center;font-family:inherit">' +
          '<div style="font-size:18px;font-weight:900;margin-bottom:8px">' + title + '</div>' +
          '<div style="font-size:13.5px;line-height:1.6;color:#cbd6f5;margin-bottom:18px">' + body + '</div>' +
          '<div style="display:flex;gap:10px;justify-content:center">' +
            '<button type="button" id="hubLeaveOk" style="flex:1;padding:11px 14px;border-radius:999px;border:0;background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);color:#2b1d00;font-weight:900;cursor:pointer">' + okLabel + '</button>' +
            '<button type="button" id="hubLeaveCancel" style="flex:1;padding:11px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);color:#eaf0ff;font-weight:800;cursor:pointer">キャンセル</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(ov);
      var done = false;
      function close(){ ov.remove(); document.removeEventListener("keydown", onKey); }
      function cancel(){ if (done) return; done = true; close(); if (onCancel) onCancel(); }
      function onKey(e){ if (e.key === "Escape") cancel(); }
      document.addEventListener("keydown", onKey);
      ov.addEventListener("click", function(e){ if (e.target === ov) cancel(); });
      ov.querySelector("#hubLeaveCancel").addEventListener("click", cancel);
      ov.querySelector("#hubLeaveOk").addEventListener("click", function(){
        if (done) return; done = true; close(); onOk();
      });
      ov.querySelector("#hubLeaveCancel").focus();
    }
    function armBackTrap(){
      if (trapArmed) return;
      try { history.pushState({ hubLeaveTrap: true }, "", location.href); trapArmed = true; } catch(e){}
    }
    function disarmBackTrap(){
      if (!trapArmed) return;
      trapArmed = false;
      /* 罠の履歴に今いる場合だけ、黙って1つ戻って罠を外す
         （結果画面やロビーで「戻る」が1回空振りしないように） */
      try {
        if (history.state && history.state.hubLeaveTrap){ trapRemoving = true; history.back(); }
      } catch(e){}
    }
    if (opts.confirmUnload){
      window.addEventListener("beforeunload", function(ev){
        if (allowUnload || !isStartedNow()) return;
        ev.preventDefault();
        ev.returnValue = "ゲーム中です。閉じると部屋やゲームから退出します。";
      });
      window.addEventListener("popstate", function(){
        if (trapRemoving){ trapRemoving = false; return; }
        if (allowUnload || backConfirmOpen) return;
        trapArmed = false; /* 罠を踏んで戻ってきた */
        if (!isStartedNow()) return;
        backConfirmOpen = true;
        showLeaveConfirm(
          "前のページへ戻りますか？",
          "ゲーム中です。<br>戻ると部屋やゲームから退出します。",
          "戻る",
          function(){
            backConfirmOpen = false;
            allowUnload = true;
            try { if (opts.onLeave) opts.onLeave(); } catch(e){}
            if (history.length > 2){
              history.back();
              /* 戻り先が無くて留まった場合は確認を再び有効にする */
              setTimeout(function(){ if (!isStartedNow()) return; allowUnload = false; armBackTrap(); }, 800);
            } else {
              location.href = "../" + (isDemoLogin() ? "?demo=1" : "");
            }
          },
          function(){
            backConfirmOpen = false;
            if (isStartedNow()) armBackTrap(); /* 留まるので罠を仕掛け直す */
          }
        );
      });
    }
    var gbtn = bar.querySelector("#hubBarGacha");
    gbtn.addEventListener("click", function(){
      if (gbtn.disabled) return;
      if (!accountName()){ toast("ログインしてください"); return; }
      window.open("../gacha/" + (isDemoLogin() ? "?demo=1" : ""), "_blank");
    });
    bar.querySelector("#hubBarBack").addEventListener("click", function(){
      showLeaveConfirm(
        "ゲーム置き場へ戻りますか？",
        "部屋やゲームから退出します。",
        "戻る",
        function(){
          allowUnload = true;
          try { if (opts.onLeave) opts.onLeave(); } catch(e){}
          location.href = "../" + (isDemoLogin() ? "?demo=1" : "");
        },
        null
      );
    });
    var lastOpen = false;
    var wasStarted = false;
    var lastDecoSig = null;
    window.addEventListener("resize", updateMiniLogo);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateMiniLogo).catch(function(){});
    function tick(){
      updateMiniLogo();
      var loggedIn = !!accountName();
      var started = false;
      try { started = !!(opts.isStarted && opts.isStarted()); } catch(e){}
      if (opts.confirmUnload){
        /* 一度離脱確認を通っても、ゲームが再開したら確認を戻す
           （遷移せず留まった／ロビーから次のゲームが始まった場合） */
        if (started && !wasStarted) allowUnload = false;
        if (started && !backConfirmOpen && !allowUnload) armBackTrap();
        else if (!started) disarmBackTrap();
      }
      wasStarted = started;
      gbtn.disabled = started;
      gbtn.setAttribute("aria-disabled", started ? "true" : "false");
      gbtn.title = started ? "ゲーム中は開けません" : "";
      bar.classList.toggle("started", started);
      syncCoinPad();
      /* 室内プレイヤー（名前・色）を右上バーにリンクさせる */
      var self = null;
      try { self = (opts.getSelf && opts.getSelf()) || null; } catch(e){}
      if (self && self.name) setName(self.name, self.color);
      
      /* ログイン状態が後から変わったら名前欄も追従させる */
      for (var li=0; li<loginInputs.length; li++) applyLoginName(loginInputs[li]);
      var dispName = (self && self.name) || myName();
      /* 1秒ごとにアイコンDOMを作り直すと装備アニメーションが毎回
         最初から再生され、ループが短く・動作が変に見える。
         名前・装備が変わったときだけ作り直す。 */
      var selfSig = dispName + "|" + JSON.stringify(myDeco() || {});
      var selfEl = bar.querySelector("#hubBarSelf");
      if (selfEl.dataset.hubSig !== selfSig){
        selfEl.dataset.hubSig = selfSig;
        selfEl.innerHTML = html({ name: dispName, deco: myDeco() }, 32, "#4361ee") + "<span class=\"nm\">" + String(dispName).replace(/[<>&]/g,"") + "</span>";
      }
      var ts = 0;
      try { ts = +localStorage.getItem("hub-gacha-presence") || 0; } catch(e){}
      var open = Date.now() - ts < 4000;
      if (open !== lastOpen){ lastOpen = open; try { if (opts.onPresence) opts.onPresence(open); } catch(e){} }
      /* 装備変更はガチャを閉じた時だけでなく、その場で他の参加者へ送り直す。
         ガチャタブでの変更は storage イベントでも拾うが、tick の署名比較でも
         漏れなく検知する（onPresence は現在の開閉状態のまま deco を再送する）。 */
      var decoSig = JSON.stringify(myDeco() || {});
      if (lastDecoSig === null) lastDecoSig = decoSig;
      else if (decoSig !== lastDecoSig){
        lastDecoSig = decoSig;
        try {
          if (opts.onDecoChange) opts.onDecoChange();
          else if (opts.onPresence) opts.onPresence(lastOpen);
        } catch(e){}
      }
    }
    function updateCoins(){
      var el = document.getElementById("hubBarCoins");
      if (!el) return;
      var coins = coinBalance();
      if (coins == null) { el.hidden = true; el.textContent = ""; syncCoinPad(); return; }
      el.hidden = false;
      el.textContent = Number(coins).toLocaleString("ja-JP"); /* マークはCSSの金色の丸（ガチャページと共通） */
      el.setAttribute("aria-label", "所持コイン " + coins);
      syncCoinPad();
    }
    window.addEventListener("hub-coins-changed", updateCoins);
    window.addEventListener("storage", function(e){
      if (!e.key) return;
      if (e.key.indexOf("deco-gacha-v1") === 0) updateCoins();
      if (e.key === "deco-equip-v1" || e.key === "gamehub_profile_cache" ||
          e.key === "deco-gacha-owner-v1"){
        tick(); updateCoins();
      }
    });
    /* ログイン済みなら一度だけサーバー状態を取り直してコイン表示を最新にする */
    if (accountName() && window.GameHubAccount && GameHubAccount.init) {
      try { GameHubAccount.init().then(function(){ tick(); }).catch(function(){}); } catch(e){}
    }
    tick();
    updateCoins();
    setInterval(function(){ tick(); updateCoins(); }, 1000);
  }
  return { coinBalance: coinBalance, openLoginModal: openLoginModal, isDemoLogin: isDemoLogin, myDeco: myDeco, myName: myName, setName: setName, setSelf: setSelf, accountName: accountName, applyLoginName: applyLoginName, mountBar: mountBar, html: html, selfHTML: selfHTML, toast: toast };
})();
