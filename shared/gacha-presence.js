/* ガチャページ用: 開いている間、localStorage にハートビートを書く。
   ゲーム側はこれを見て「ガチャを開いている」状態を参加者全員に同期する。 */
(function(){
  function beat(){ try { if(document.getElementById("loginGuard")){ localStorage.removeItem("hub-gacha-presence"); return; } localStorage.setItem("hub-gacha-presence", String(Date.now())); } catch(e){} }
  beat();
  setInterval(beat, 1500);
  window.addEventListener("beforeunload", function(){ try { localStorage.removeItem("hub-gacha-presence"); } catch(e){} });
})();
