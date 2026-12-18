/* ゲーム置き場 共通アバター（きせかえガチャ連携）
   - 自分の装備: localStorage deco-equip-v1（ガチャページと共有）
   - HubAvatar.html(player, size): player.deco があればきせかえ表示、なければ名前の頭文字
   - HubAvatar.myDeco(): 自分の装備を同期用に取得（未所持アイテムは除外済み）
   - HubAvatar.myName(): ゲーム側で使っている名前（poketap-name 等）から推定
*/
window.HubAvatar = (function(){
  function myDeco(){
    try { return (window.Deco && Deco.getEquip) ? Deco.getEquip() : null; } catch(e){ return null; }
  }
  function accountName(){
    try { var c = JSON.parse(localStorage.getItem("gamehub_profile_cache") || "null"); return c && c.name ? c.name : null; }
    catch(e){ return null; }
  }
  function myName(){
    var an = accountName(); if (an) return an;
    var keys = ["poketap-name","poketen-name","dasen-name","hitokotoba-name","hilo-name"];
    try { for (var i=0;i<keys.length;i++){ var v = localStorage.getItem(keys[i]); if (v) return v; } } catch(e){}
    return "ゲスト";
  }
  /* ログイン中は名前入力をスキップ: 入力欄にアカウント名を入れて隠し、ログイン中表示に置き換える */
  function applyLoginName(inputId){
    var input = document.getElementById(inputId); if (!input) return false;
    var name = accountName();
    if (!name){
      /* 未ログインでも、他のゲームで使った名前があれば入れておく（空欄のまま
         「部屋を作る」を押して無反応に見えるのを防ぐ） */
      var saved = myName();
      if (saved && saved !== "ゲスト" && !input.value) input.value = saved;
      return false;
    }
    input.value = name;
    var label = document.querySelector('label[for="' + inputId + '"]') || input.closest("label");
    var note = document.createElement("div");
    note.style.cssText = "display:flex;align-items:center;gap:8px;font-weight:800;margin:6px 0";
    note.innerHTML = html({ name: name, deco: myDeco() }, 40) + "<span>" + String(name).replace(/[<>&]/g,"") + "（ログイン中）</span>";
    if (label && label !== input) { label.style.display = "none"; label.parentNode.insertBefore(note, label); }
    else if (label) { label.style.display = "none"; label.parentNode.insertBefore(note, label); }
    else { input.style.display = "none"; input.parentNode.insertBefore(note, input); }
    return true;
  }
  function html(player, size, fallbackColor){
    size = size || 56;
    var name = (player && player.name) || "?";
    if (window.Deco && Deco.avatarHTML) return Deco.avatarHTML((player && player.deco) || {}, size, name, fallbackColor);
    return '<span style="display:inline-grid;place-items:center;width:'+size+'px;height:'+size+'px;border-radius:50%;background:'+(fallbackColor||"#4361ee")+';color:#fff;font-weight:900">'+String(name).charAt(0)+'</span>';
  }
  function selfHTML(size, fallbackColor){
    return html({ name: myName(), deco: myDeco() }, size, fallbackColor);
  }

  /* ゲームページ右上の共通バー: アカウント情報 + ガチャボタン + ゲーム置き場へ戻る
     opts.isStarted(): ゲーム開始中なら true（ガチャボタン無効化）
     opts.onPresence(open): 自分がガチャを開いた/閉じた時に呼ばれる
     opts.onLeave(): ゲーム置き場へ戻る直前に呼ばれる（退出処理） */

  function toast(msg){
    var el=document.getElementById('hubToast');
    if(!el){ el=document.createElement('div'); el.id='hubToast';
      el.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:200;background:rgba(20,14,40,.95);color:#ffe9a8;border:1px solid #c9a24a;border-radius:12px;padding:12px 20px;font-weight:800;font-size:15px;box-shadow:0 8px 24px rgba(0,0,0,.5);opacity:0;transition:opacity .25s;pointer-events:none';
      document.body.appendChild(el); }
    el.textContent=msg; el.style.opacity='1';
    clearTimeout(el._t); el._t=setTimeout(function(){ el.style.opacity='0'; },2600);
  }
  function mountBar(opts){
    opts = opts || {};
    if (document.getElementById("hubBar")) return;
    var style = document.createElement("style");
    style.textContent =
      "#hubBar{position:fixed;top:10px;right:78px;z-index:80;display:flex;align-items:center;gap:8px;background:rgba(11,18,34,.78);border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:5px 6px 5px 10px;backdrop-filter:blur(6px);color:#f5f7ff;font-family:inherit}" +
      "#hubBar .self{display:flex;align-items:center;gap:6px;font-weight:800;font-size:13px}" +
      "#hubBar .gbtn{padding:8px 14px;border-radius:999px;font-weight:800;font-size:13px;color:#2b1d00;background:linear-gradient(180deg,#ffe873,#ffc21f 55%,#ff9f1c);border:0;cursor:pointer}" +
      "#hubBar .gbtn:disabled{opacity:.4;cursor:default}" +
      "#hubBar .bbtn{padding:8px 12px;border-radius:999px;font-weight:800;font-size:13px;color:#eaf0ff;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);cursor:pointer}";
    document.head.appendChild(style);
    var bar = document.createElement("div");
    bar.id = "hubBar";
    bar.innerHTML = '<span class="self" id="hubBarSelf"></span>' +
      '<button class="gbtn" id="hubBarGacha" type="button">ガチャ</button>' +
      '<button class="bbtn" id="hubBarBack" type="button">ゲーム置き場へ</button>';
    document.body.appendChild(bar);
    var gbtn = bar.querySelector("#hubBarGacha");
    gbtn.addEventListener("click", function(){
      if (gbtn.disabled) return;
      if (!accountName()){ toast("ログインしてください"); return; }
      window.open("../gacha/", "_blank");
    });
    bar.querySelector("#hubBarBack").addEventListener("click", function(){
      try { if (opts.onLeave) opts.onLeave(); } catch(e){}
      location.href = "../";
    });
    var lastOpen = false;
    function tick(){
      var loggedIn = !!accountName();
      var started = false;
      try { started = !!(opts.isStarted && opts.isStarted()); } catch(e){}
      gbtn.disabled = started;
      gbtn.title = started ? "ゲーム中は開けません" : "";
      bar.querySelector("#hubBarSelf").innerHTML = selfHTML(40) + "<span>" + String(myName()).replace(/[<>&]/g,"") + "</span>";
      var ts = 0;
      try { ts = +localStorage.getItem("hub-gacha-presence") || 0; } catch(e){}
      var open = Date.now() - ts < 4000;
      if (open !== lastOpen){ lastOpen = open; try { if (opts.onPresence) opts.onPresence(open); } catch(e){} }
    }
    tick();
    setInterval(tick, 1000);
  }
  return { myDeco: myDeco, myName: myName, accountName: accountName, applyLoginName: applyLoginName, mountBar: mountBar, html: html, selfHTML: selfHTML, toast: toast };
})();
