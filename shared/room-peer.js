/* ゲーム置き場 共通ルーム通信（PeerJS + Supabase Realtime + ローカル 三重化）
 *
 * 部屋立て・入室が PeerJS のシグナリングサーバー（0.peerjs.com）1本に
 * 依存していると、プレビューやダウンロードしたHTMLを開いた環境などで
 * そちらへの WebSocket が応答しない場合に「部屋を作成しています…」の
 * まま止まってしまう。そこで、PeerJS と Supabase Realtime（broadcast）
 * の両方に同時に部屋を登録し、どちらか通った方で通信する。
 * ホストは両経路で待ち受けるので、ゲストがどちらの経路で来てもつながる。
 *
 * さらに、プレビューのように外部への WebSocket 自体が塞がれている環境
 * では上記2経路とも通らないため、同じオリジンの別タブ／別ウィンドウと
 * BroadcastChannel で直接つながるローカル経路も並行して待ち受ける。
 * ただしサンドボックス iframe（不透明オリジン）では BroadcastChannel
 * 自体が例外になる環境もあり、その場合は3経路とも開かない。そこで
 * 最後の砦として、どの経路も開かなくても一定時間で部屋自体は開く
 * （ロビーへ進める）。経路は裏で再接続を続けるので、後から通れば
 * そのままゲストが入ってこられる。「部屋を作成しています…」のまま
 * 止まる状態にはしない。
 *
 * 各ゲームからは今まで通り `new Peer(id)` / `peer.on(...)` /
 * `peer.connect(...)` / `conn.send(...)` の形で使える（PeerJS互換の
 * サブセット）。このファイルは peerjs.min.js の後に読み込むこと。
 *
 * 時刻同期（全体的な同期ズレ対策）:
 * 死活pingに送信時刻を載せ、相手がpongで受信／返信時刻を返すことで、
 * 相手（ホスト）との時計オフセットを推定する。ゲーム側は
 *   conn.clockOffset()  … 相手時刻 - 自分時刻（ms、未推定なら null）
 *   conn.peerNow()      … 推定した相手側の現在時刻（ms、未推定なら Date.now()）
 *   conn.clockRtt()     … 直近サンプルの往復時間（ms）
 *   conn.syncClock()    … 追加のpingを送って推定を更新する
 *   conn.syncLeadMs(cap) / peer.syncLeadMs(cap) / HubClock.leadMs(cap)
 *     … 同時開始までに必要な待ち時間（ms）。接続ごとの直近RTTの
 *       悪い側（90パーセンタイル）から、配信が届くまでの片道＋
 *       描画の余裕を見積もる。速い部屋では短く（下限120ms）、
 *       遅い相手がいる部屋ではその分だけ長くする（上限は cap）。
 *       サンプルが無い／古い接続は cap まで待つ（従来動作）。
 *   peer.hostNow(conn) / peer.clockOffset(conn) … 上記のラッパー
 *   window.HubClock.sample(t0,t1,t2,t3) / HubClock.createEstimator()
 *     … ゲーム側で独自にpingする場合の純粋な計算ヘルパー
 * 旧版相手は時刻付きpingを無視し、こちらも旧版ping（時刻なし）には
 * pongを返さないので、混在しても通常データへ漏れない。
 */
(function(){
  "use strict";
  var RealPeer = (typeof window.Peer !== "undefined") ? window.Peer : null;

  /* アカウント機能と同じ Supabase プロジェクト。Realtime の公開
     broadcast チャンネルだけを使うので、ログインもテーブルも不要。 */
  var SB_WS_URL = "wss://gbqfaxmkbipgazbdgimn.supabase.co/realtime/v1/websocket" +
    "?apikey=sb_publishable__w-emIjm24sRKauwpG7J2A_3yNu_FBE&vsn=1.0.0";

  var TIMING = {
    hostCollisionWaitMs: 1200, /* 部屋コード衝突（unavailable-id）確認待ち */
    openFallbackMs: 1600,      /* どの経路も開かなくても部屋自体は開くまでの待ち（ホスト） */
    guestOpenFallbackMs: 1200, /* 同上（ゲスト） */
    sbAcceptMs: 3000,          /* Supabase経路でホストの応答を待つ時間 */
    localAcceptMs: 1500,       /* ローカル経路でホストの応答を待つ時間 */
    realConnectMs: 3500,       /* PeerJS経路で接続完了を待つ時間 */
    pingMs: 2000,             /* 死活＋時刻同期ping。推定を新鮮に保つため短め */
    deadMs: 20000,            /* ping/data が20秒途絶えたら切断とみなす（全経路共通）。
                                 pongはイベント駆動で相手タブが裏でも返るため、
                                 10回連続無応答は実質「相手が消えた／回線断」。
                                 旧120秒ではホスト消失の検知に約2分かかった */
    presenceSuspectMs: 6000,  /* Presence leave後、応答が無ければ切断とみなすまでの確認時間 */
    wakeGraceMs: 6000         /* 自分のタイマー停止から復帰後、無音を許す時間 */
  };

  function rand(n){
    var s = "";
    var chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    for (var i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  function topicOf(peerId){ return "realtime:gh1-" + peerId; }

  /* ---- 時刻同期ヘルパー ----
     t0: 自分の送信時刻 / t1: 相手の受信時刻 / t2: 相手の返信時刻 / t3: 自分の受信時刻
     offset = ((t1-t0)+(t2-t3))/2 （相手時刻 - 自分時刻の推定）
     rtt    = (t3-t0)-(t2-t1)                                    */
  function clockSample(t0, t1, t2, t3){
    t0 = Number(t0); t1 = Number(t1); t2 = Number(t2); t3 = Number(t3);
    if (!isFinite(t0) || !isFinite(t1) || !isFinite(t2) || !isFinite(t3)) return null;
    var rtt = (t3 - t0) - (t2 - t1);
    if (rtt < 0 || rtt > 10000) return null; /* 明らかに壊れたサンプルは捨てる */
    return { offset: ((t1 - t0) + (t2 - t3)) / 2, rtt: rtt, at: t3 };
  }
  function createClockEstimator(maxSamples){
    var samples = [];
    var limit = maxSamples || 16;
    var applied = null; /* 実際に使うオフセット（急な跳ねをならしたもの） */
    function bestOf(list){
      var b = null;
      list.forEach(function(smp){ if (!b || smp.rtt < b.rtt) b = smp; });
      return b;
    }
    return {
      add: function(t0, t1, t2, t3){
        var smp = clockSample(t0, t1, t2, t3);
        if (!smp) return null;
        samples.push(smp);
        if (samples.length > limit) samples = samples.slice(-limit);
        var target = bestOf(samples).offset;
        if (applied == null || Math.abs(target - applied) > 1000){
          applied = target; /* 初回／端末時計が大きく直った場合は即合わせる */
        } else {
          /* 最小RTTサンプルの入れ替わりで推定時刻が前後に跳ねると、
             開始・締切・爆発の表示がガタつく。1サンプルあたりの補正を
             抑えて滑らかに追従する（pingは2秒間隔＋接続直後バースト）。 */
          var delta = target - applied;
          var step = Math.max(-40, Math.min(40, delta));
          applied += step;
        }
        return smp;
      },
      /* 直近サンプルのうち往復時間が最小のもの（片道の揺れが一番小さい） */
      best: function(){ return bestOf(samples); },
      offset: function(){ return applied; },
      rtt: function(){ var b = this.best(); return b ? b.rtt : null; },
      /* 同時開始のリード見積もり。直近サンプルのRTTの90パーセンタイル
         （揺れの悪い側）を基準に、片道ぶん（RTT/2）へ揺れと描画の
         余裕を足す。最小RTTだけで決めると、たまに遅れる配信で
         開始を見逃す端末が出るため悪い側で見る。 */
      leadMs: function(cap){
        cap = (typeof cap === "number" && isFinite(cap) && cap > 0) ? cap : 700;
        var now = Date.now();
        var recent = samples.filter(function(smp){ return now - smp.at <= 20000; })
                            .map(function(smp){ return smp.rtt; })
                            .sort(function(a, b){ return a - b; });
        if (!recent.length) return cap; /* 未測定・古い推定は従来どおり待つ */
        var p90 = recent[Math.max(0, Math.ceil(recent.length * 0.9) - 1)];
        var need = 90 + p90 * 0.75;
        need = Math.ceil(need / 10) * 10;
        return Math.max(Math.min(120, cap), Math.min(cap, need));
      },
      now: function(){ return Date.now() + (applied == null ? 0 : applied); },
      reset: function(){ samples = []; applied = null; }
    };
  }
  window.HubClock = {
    sample: clockSample,
    createEstimator: createClockEstimator,
    offsetOf: function(conn){ return (conn && conn.clockOffset) ? conn.clockOffset() : null; },
    nowOn: function(conn){ return (conn && conn.peerNow) ? conn.peerNow() : Date.now(); },
    /* 開いている全接続の中で一番遅い相手に合わせたリード。
       相手がいなければ待つ必要がないので 0。 */
    leadMs: function(cap){
      cap = (typeof cap === "number" && isFinite(cap) && cap > 0) ? cap : 700;
      var lead = 0, found = false;
      (typeof livePeers !== "undefined" ? livePeers : []).slice().forEach(function(peer){
        if (!peer || peer.destroyed || !peer._allConns) return;
        peer._allConns.forEach(function(conn){
          if (!conn || conn._closed || !conn.open) return;
          found = true;
          var need = conn.syncLeadMs ? conn.syncLeadMs(cap) : cap;
          if (need > lead) lead = need;
        });
      });
      return found ? lead : 0;
    }
  };

  /* ================= Supabase Realtime（Phoenix）最小クライアント ================= */
  var sb = {
    ws: null,
    connecting: false,
    channels: {},      /* topic -> {joined, listeners:[], queue:[], joinCbs:[]} */
    refSeq: 0,
    heartbeatTimer: null,
    reconnectTimer: null,
    backoffMs: 1000,
    stateListeners: []
  };

  function sbNotifyState(){
    var up = !!(sb.ws && sb.ws.readyState === 1);
    sb.stateListeners.slice().forEach(function(fn){ try { fn(up); } catch(e){} });
  }
  function sbChannel(topic){
    if (!sb.channels[topic])
      sb.channels[topic] = { joined:false, joining:false, listeners:[], queue:[], joinCbs:[], trackId:null, presenceListeners:[], joinRef:null, localSeen:{}, localSeenOrder:[] };
    return sb.channels[topic];
  }
  function sbRaw(obj){
    if (sb.ws && sb.ws.readyState === 1){
      try { sb.ws.send(JSON.stringify(obj)); return true; } catch(e){ return false; }
    }
    return false;
  }
  function sbJoinSend(topic){
    var ch = sbChannel(topic);
    if (ch.joined || ch.joining) return;
    if (!sb.ws || sb.ws.readyState !== 1) return;
    ch.joining = true;
    ch.joinRef = String(++sb.refSeq);
    sbRaw({
      topic: topic, event: "phx_join",
      payload: { config: { broadcast: { ack:false, self:false },
        presence: { enabled:true, key: ch.trackId || "" }, private:false } },
      ref: ch.joinRef, join_ref: ch.joinRef
    });
  }
  /* Presence: 自分のIDをtrackし、相手のソケット消失をサーバー側検知で知る。
     pagehideの退室フレームがフラッシュされなくても、TCP切断をサーバーが
     掴んだ時点で presence_diff leaves が飛ぶ。 */
  function sbTrack(topic){
    var ch = sbChannel(topic);
    if (!ch.joined || !ch.trackId) return;
    sbRaw({ topic:topic, event:"presence",
      payload:{ type:"presence", event:"track", payload:{ id: ch.trackId } },
      ref:String(++sb.refSeq), join_ref: ch.joinRef });
  }
  function presenceIds(obj){
    var ids = [];
    if (!obj) return ids;
    Object.keys(obj).forEach(function(key){
      var metas = (obj[key] && obj[key].metas) || [];
      var found = false;
      metas.forEach(function(m){ if (m && m.id){ ids.push(m.id); found = true; } });
      if (!found && key) ids.push(key);
    });
    return ids;
  }
  function sbEnsure(){
    if (sb.ws && (sb.ws.readyState === 0 || sb.ws.readyState === 1)) return;
    if (typeof WebSocket === "undefined") return;
    sb.connecting = true;
    var ws;
    try { ws = new WebSocket(SB_WS_URL); } catch(e){ sbScheduleReconnect(); return; }
    sb.ws = ws;
    ws.onopen = function(){
      sb.connecting = false;
      sb.backoffMs = 1000;
      Object.keys(sb.channels).forEach(function(topic){
        var ch = sb.channels[topic];
        ch.joined = false; ch.joining = false;
        if (ch.listeners.length) sbJoinSend(topic);
      });
      clearInterval(sb.heartbeatTimer);
      sb.heartbeatTimer = setInterval(function(){
        sbRaw({ topic:"phoenix", event:"heartbeat", payload:{}, ref:String(++sb.refSeq) });
      }, 25000);
      sbNotifyState();
    };
    ws.onmessage = function(ev){
      var msg;
      try { msg = JSON.parse(ev.data); } catch(e){ return; }
      if (!msg || !msg.topic) return;
      var ch = sb.channels[msg.topic];
      if (msg.event === "phx_reply" && msg.payload && msg.payload.status === "ok"){
        if (ch && !ch.joined){
          ch.joined = true; ch.joining = false;
          sbTrack(msg.topic);
          var q = ch.queue; ch.queue = [];
          q.forEach(function(payload){ sbSend(msg.topic, payload); });
          var cbs = ch.joinCbs; ch.joinCbs = [];
          cbs.forEach(function(cb){ try { cb(); } catch(e){} });
          sbNotifyState();
        }
        return;
      }
      if (msg.event === "phx_error" || msg.event === "phx_close"){
        if (ch){
          ch.joined = false; ch.joining = false;
          if (ch.listeners.length) setTimeout(function(){ sbJoinSend(msg.topic); }, 800);
        }
        sbNotifyState();
        return;
      }
      if ((msg.event === "presence_state" || msg.event === "presence_diff") && ch){
        var ev = msg.event === "presence_state"
          ? { joins:[], leaves:[], state: presenceIds(msg.payload) }
          : { joins: presenceIds(msg.payload && msg.payload.joins),
              leaves: presenceIds(msg.payload && msg.payload.leaves), state:null };
        ch.presenceListeners.slice().forEach(function(fn){ try { fn(ev); } catch(e){} });
        return;
      }
      if (msg.event === "broadcast" && msg.payload && msg.payload.event === "gh" && ch){
        var data = msg.payload.payload;
        ch.listeners.slice().forEach(function(fn){ try { fn(data); } catch(e){} });
      }
    };
    ws.onclose = function(){
      if (sb.ws === ws) sb.ws = null;
      sb.connecting = false;
      clearInterval(sb.heartbeatTimer);
      Object.keys(sb.channels).forEach(function(topic){
        sb.channels[topic].joined = false;
        sb.channels[topic].joining = false;
      });
      sbNotifyState();
      sbScheduleReconnect();
    };
    ws.onerror = function(){ try { ws.close(); } catch(e){} };
  }
  function sbScheduleReconnect(){
    if (sb.reconnectTimer) return;
    if (!Object.keys(sb.channels).some(function(t){ return sb.channels[t].listeners.length; })) return;
    sb.reconnectTimer = setTimeout(function(){
      sb.reconnectTimer = null;
      sbEnsure();
    }, sb.backoffMs);
    sb.backoffMs = Math.min(sb.backoffMs * 2, 10000);
  }
  /* チャンネルに参加する。listener は broadcast 受信時に呼ばれる。
     戻り値は離脱用関数。onJoined は参加完了時（再接続時も）に呼ばれる。 */
  function sbJoin(topic, listener, onJoined, opts){
    var ch = sbChannel(topic);
    ch.listeners.push(listener);
    if (onJoined) ch.joinCbs.push(onJoined);
    if (opts && opts.trackId) ch.trackId = opts.trackId;
    if (opts && opts.onPresence) ch.presenceListeners.push(opts.onPresence);
    if (ch.joined && opts && opts.trackId) sbTrack(topic);
    sbEnsure();
    if (ch.joined){
      if (onJoined) setTimeout(function(){ try { onJoined(); } catch(e){} }, 0);
    } else {
      sbJoinSend(topic);
    }
    var left = false;
    return function leave(){
      if (left) return; left = true;
      var c = sb.channels[topic];
      if (!c) return;
      var i = c.listeners.indexOf(listener);
      if (i >= 0) c.listeners.splice(i, 1);
      if (opts && opts.onPresence){
        var j = c.presenceListeners.indexOf(opts.onPresence);
        if (j >= 0) c.presenceListeners.splice(j, 1);
      }
      if (!c.listeners.length){
        sbRaw({ topic:topic, event:"phx_leave", payload:{}, ref:String(++sb.refSeq) });
        delete sb.channels[topic];
      }
    };
  }
  function sbBroadcastNow(topic, payload){
    return sbRaw({
      topic: topic, event: "broadcast",
      payload: { event:"gh", payload:payload, type:"broadcast" },
      ref: String(++sb.refSeq)
    });
  }
  var sbMidSeq = 0;
  function sbSend(topic, payload){
    var ch = sbChannel(topic);
    /* キュー再送時に同一ページ内へ二重配送しないよう、送信ごとにIDを振り
       ローカル配送済みのIDは落とす（ワイヤー送信自体は再送時も行う）。 */
    if (payload && typeof payload === "object" && !payload.__ghMid)
      payload.__ghMid = localInstanceId + "-" + (++sbMidSeq);
    var sent = false;
    if (ch.joined && sb.ws && sb.ws.readyState === 1) sent = sbBroadcastNow(topic, payload);
    else {
      /* 参加完了後に送る（ホストへの accept 返信など） */
      if (ch.queue.length < 200) ch.queue.push(payload);
      sbEnsure();
      sbJoinSend(topic);
    }
    /* 同じページ内に相手の Peer がいる場合（ホスト引き継ぎ時など）は
       同じソケットを共有するためサーバーから戻ってこない。ローカルでも届ける。 */
    var mid = payload && payload.__ghMid;
    if (mid){
      if (ch.localSeen[mid]) return sent;
      ch.localSeen[mid] = true;
      ch.localSeenOrder.push(mid);
      if (ch.localSeenOrder.length > 500){
        var oldMid = ch.localSeenOrder.shift();
        delete ch.localSeen[oldMid];
      }
    }
    var listeners = ch.listeners.slice();
    if (listeners.length){
      setTimeout(function(){
        listeners.forEach(function(fn){ try { fn(payload); } catch(e){} });
      }, 0);
    }
    return sent;
  }
  function sbTopicJoined(topic){
    var ch = sb.channels[topic];
    return !!(ch && ch.joined);
  }

  /* ================= ローカル経路（BroadcastChannel） =================
     同じオリジンの別タブ／別ウィンドウ同士で直接つながる経路。
     外部ネットワークを一切使わないので、プレビューのように WebSocket が
     塞がれた環境でも部屋立て・入室ができる。ホストは localStorage に
     部屋コードの生存登録（ハートビート）を置き、ゲストはそれを見て
     ローカル経路を優先するかどうか決める。 */
  var localSupported = (typeof BroadcastChannel !== "undefined");
  var localInstanceId = rand(10);   /* このタブ／ページの識別子 */
  var LOCAL_FRESH_MS = 6000;        /* 生存登録が新しいとみなす時間 */
  var LOCAL_STALE_MS = 10 * 60 * 1000; /* 最終手段で試す登録の上限 */
  function localChanName(peerId){ return "gh1-" + peerId; }
  function localRegKey(peerId){ return "gh-room-" + peerId; }
  function localReadReg(peerId){
    try {
      var raw = localStorage.getItem(localRegKey(peerId));
      return raw ? JSON.parse(raw) : null;
    } catch(e){ return null; }
  }
  function localRegAge(peerId){
    var entry = localReadReg(peerId);
    if (!entry || !entry.ts) return Infinity;
    return Date.now() - entry.ts;
  }
  /* 別タブのホストが同じ部屋コードで生きているか */
  function localCollision(peerId){
    var entry = localReadReg(peerId);
    return !!(entry && entry.inst !== localInstanceId &&
              Date.now() - entry.ts < LOCAL_FRESH_MS);
  }

  /* ================= 接続（DataConnection互換） ================= */
  var lastTransportByTarget = {}; /* targetId -> "sb" | "real" */

  function Conn(owner, remoteId){
    this._owner = owner;
    this.peer = remoteId;       /* 相手のID（ゲーム側がキーに使う） */
    this.open = false;
    this._closed = false;
    this._h = {};
    this._queue = [];
    this._transport = null;     /* "sb" | "real" | "local" */
    this._real = null;
    this._connId = "c-" + rand(10);
    this._lastSeen = Date.now();
    this._sbTimer = null;
    this._realTimer = null;
    this._localTimer = null;
    this._sbActive = false;
    this._realActive = false;
    this._localActive = false;
    this._wasOpen = false;
    this._resendTimer = null;
    this._triedSb = false;
    this._triedReal = false;
    this._triedLocal = false;
    this._pingSeen = false;     /* PeerJS経路で相手のpingを受けたか（旧版互換の判定用） */
    this._clock = createClockEstimator(16); /* 相手との時計オフセット推定 */
    this._clockBurstTimers = [];
    this._iceTimer = null;
    this._localPost = null;     /* ローカル: 相手チャンネルへの送信専用 */
    this._leaveTarget = null;   /* Supabase: 相手チャンネル離脱関数 */
    this._suspectTimer = null;  /* Presence leave後の確認タイマー */
  }
  Conn.prototype.on = function(ev, fn){
    (this._h[ev] = this._h[ev] || []).push(fn);
    return this;
  };
  Conn.prototype._emit = function(ev, arg){
    (this._h[ev] || []).slice().forEach(function(fn){ try { fn(arg); } catch(e){} });
  };
  Conn.prototype.send = function(data){
    if (this._closed) return;
    if (!this.open){ this._queue.push(data); return; }
    this._deliver(data);
  };
  Conn.prototype._localSend = function(payload){
    if (!localSupported) return;
    if (!this._localPost){
      try { this._localPost = new BroadcastChannel(localChanName(this.peer)); }
      catch(e){ return; }
    }
    try { this._localPost.postMessage(payload); } catch(e){}
  };
  Conn.prototype._deliver = function(data){
    if (this._transport === "real" && this._real){
      try { this._real.send(data); } catch(e){}
    } else if (this._transport === "sb"){
      sbSend(topicOf(this.peer), {
        kind:"data", from:this._owner.sbId, connId:this._connId, data:data
      });
    } else if (this._transport === "local"){
      this._localSend({
        kind:"data", from:this._owner.sbId, connId:this._connId, data:data
      });
    }
  };
  /* 相手（ホスト）との時計オフセット推定。未推定なら null。 */
  Conn.prototype.clockOffset = function(){ return this._clock.offset(); };
  Conn.prototype.clockRtt = function(){ return this._clock.rtt(); };
  Conn.prototype.syncLeadMs = function(cap){ return this._clock.leadMs(cap); };
  /* 推定した相手側の現在時刻。ホスト基準の開始時刻・締切判定に使う。
     未推定の間は自分の時刻を返す（従来動作）。 */
  Conn.prototype.peerNow = function(){ return this._clock.now(); };
  Conn.prototype.hostNow = Conn.prototype.peerNow;
  Conn.prototype._sendPing = function(){
    if (this._closed || !this.open) return;
    var t0 = Date.now();
    if (this._transport === "sb")
      sbSend(topicOf(this.peer), { kind:"ping", from:this._owner.sbId, connId:this._connId, t0:t0 });
    else if (this._transport === "local")
      this._localSend({ kind:"ping", from:this._owner.sbId, connId:this._connId, t0:t0 });
    else if (this._transport === "real" && this._real){
      try { this._real.send({ __ghPing:1, t0:t0 }); } catch(e){}
    }
  };
  Conn.prototype._sendPong = function(t0, t1){
    if (this._closed || !this.open) return;
    var t2 = Date.now();
    if (this._transport === "sb")
      sbSend(topicOf(this.peer), { kind:"pong", from:this._owner.sbId, connId:this._connId, t0:t0, t1:t1, t2:t2 });
    else if (this._transport === "local")
      this._localSend({ kind:"pong", from:this._owner.sbId, connId:this._connId, t0:t0, t1:t1, t2:t2 });
    else if (this._transport === "real" && this._real){
      try { this._real.send({ __ghPong:1, t0:t0, t1:t1, t2:t2 }); } catch(e){}
    }
  };
  /* 追加pingで推定を更新する。接続直後にも自動で数回送る。 */
  Conn.prototype.syncClock = function(){
    this._sendPing();
    return this.clockOffset();
  };
  Conn.prototype._startClockBurst = function(){
    var self = this;
    [0, 300, 900, 2000].forEach(function(ms){
      self._clockBurstTimers.push(setTimeout(function(){ self._sendPing(); }, ms));
    });
  };
  Conn.prototype._setOpen = function(transport){
    if (this._closed || this.open) return;
    this.open = true;
    this._wasOpen = true;
    this._transport = transport;
    this._lastSeen = Date.now();
    this._sbActive = false;
    this._realActive = false;
    this._localActive = false;
    clearTimeout(this._sbTimer);
    clearTimeout(this._realTimer);
    clearTimeout(this._localTimer);
    var pi = this._owner._pending.indexOf(this);
    if (pi >= 0) this._owner._pending.splice(pi, 1);
    clearInterval(this._resendTimer);
    if (this._targetId) lastTransportByTarget[this._targetId] = transport;
    /* 使わなかった経路は閉じて二重配送を防ぐ */
    if (transport !== "real" && this._real){
      var r = this._real; this._real = null;
      try { r.close(); } catch(e){}
    }
    var q = this._queue; this._queue = [];
    var self = this;
    q.forEach(function(d){ self._deliver(d); });
    this._emit("open");
    this._startClockBurst();
  };
  Conn.prototype._receive = function(data){
    if (this._closed) return;
    this._lastSeen = Date.now();
    this._clearSuspect();
    this._emit("data", data);
  };
  /* Presence leave = 相手ソケット消失の疑い。生きていればpingにpongが
     返って解除される。presenceSuspectMs 無応答なら切断とみなす。 */
  Conn.prototype._markSuspect = function(){
    if (this._closed || !this.open || this._suspectTimer) return;
    var self = this;
    this._sendPing();
    this._suspectTimer = setTimeout(function(){
      self._suspectTimer = null;
      if (!self._closed && self.open) self._remoteClose();
    }, TIMING.presenceSuspectMs);
  };
  Conn.prototype._clearSuspect = function(){
    if (this._suspectTimer){ clearTimeout(this._suspectTimer); this._suspectTimer = null; }
  };
  Conn.prototype._cleanup = function(){
    clearTimeout(this._sbTimer);
    clearTimeout(this._realTimer);
    clearTimeout(this._localTimer);
    this._sbActive = false;
    this._realActive = false;
    this._localActive = false;
    clearInterval(this._resendTimer);
    (this._clockBurstTimers || []).forEach(clearTimeout); this._clockBurstTimers = [];
    clearTimeout(this._iceTimer); this._iceTimer = null;
    this._clearSuspect();
    if (this._localPost){ try { this._localPost.close(); } catch(e){} this._localPost = null; }
    if (this._leaveTarget){ try { this._leaveTarget(); } catch(e){} this._leaveTarget = null; }
    var owner = this._owner;
    if (owner){
      if (owner._sbConns[this._connId] === this) delete owner._sbConns[this._connId];
      var i = owner._allConns.indexOf(this);
      if (i >= 0) owner._allConns.splice(i, 1);
    }
  };
  Conn.prototype._remoteClose = function(){
    if (this._closed) return;
    this._closed = true;
    this.open = false;
    this._cleanup();
    if (this._wasOpen) this._emit("close");
  };
  Conn.prototype.close = function(){
    if (this._closed) return;
    this._closed = true;
    var wasOpen = this.open;
    this.open = false;
    if (this._transport === "sb" || this._triedSb){
      sbSend(topicOf(this.peer), {
        kind:"close", from:this._owner.sbId, connId:this._connId
      });
    }
    if (this._transport === "local" || this._triedLocal){
      this._localSend({
        kind:"close", from:this._owner.sbId, connId:this._connId
      });
    }
    if (this._real){
      /* PeerJS経路は close だけだと相手に届くまで時間がかかることがあるため、
         先に退室通知を送って即座に切断扱いにしてもらう */
      try { this._real.send({ __ghLeave:1 }); } catch(e){}
      try { this._real.close(); } catch(e){} this._real = null;
    }
    this._cleanup();
    /* 退室通知中は自分側の close ハンドラ（再接続・ホスト引き継ぎ）を動かさない */
    if (wasOpen && !this._leaving) this._emit("close");
  };

  /* PeerJS経路の受信データ。ping／退室通知は通信層で処理し、
     ゲーム側へは渡さない。戻り値 true なら通常データとして渡す。 */
  function handleRealData(conn, data){
    if (data && data.__ghPing){
      conn._pingSeen = true; conn._lastSeen = Date.now(); conn._clearSuspect();
      /* 時刻付きping（新版相手）にだけpongを返す。旧版相手へ未知データを送らない。 */
      if (typeof data.t0 === "number") conn._sendPong(data.t0, Date.now());
      return false;
    }
    if (data && data.__ghPong){
      conn._pingSeen = true; conn._lastSeen = Date.now(); conn._clearSuspect();
      conn._clock.add(data.t0, data.t1, data.t2, Date.now());
      return false;
    }
    if (data && data.__ghLeave){ conn._remoteClose(); return false; }
    return true;
  }
  /* ICE が切れたら、close イベントを待たずに切断扱いにする。
     disconnected は一時的な揺れでも出るため、少し待って回復しなければ切る。 */
  function watchIce(conn, realConn){
    var pc = realConn && realConn.peerConnection;
    if (!pc || typeof pc.addEventListener !== "function") return;
    pc.addEventListener("iceconnectionstatechange", function(){
      if (conn._closed || !conn.open || conn._transport !== "real") return;
      var st = pc.iceConnectionState;
      if (st === "failed" || st === "closed"){
        conn._remoteClose();
      } else if (st === "disconnected"){
        clearTimeout(conn._iceTimer);
        conn._iceTimer = setTimeout(function(){
          if (!conn._closed && conn.open && conn._transport === "real" &&
              (pc.iceConnectionState === "disconnected" ||
               pc.iceConnectionState === "failed" ||
               pc.iceConnectionState === "closed"))
            conn._remoteClose();
        }, 8000);
      } else {
        clearTimeout(conn._iceTimer); conn._iceTimer = null;
      }
    });
  }

  /* ================= Peer（PeerJS互換） ================= */
  function RoomPeer(id){
    this._isHost = !!id;
    this.sbId = id || ("g-" + rand(12));
    this.id = this.sbId;
    this.destroyed = false;
    this.disconnected = true;
    this._h = {};
    this._openEmitted = false;
    this._openFailed = false;
    this._disconnectedEmitted = false;
    this._real = null;
    this._realOpen = false;
    this._realDead = !RealPeer;   /* PeerJSが使えない/諦めた */
    this._sbJoined = false;
    this._localReady = false;     /* ローカル経路で待ち受け中 */
    this._localChan = null;
    this._localRegTimer = null;
    this._sbConns = {};           /* connId -> Conn（Supabase経路） */
    this._allConns = [];
    this._pending = [];           /* 接続先決定待ちのゲスト側Conn */
    this._createdAt = Date.now();
    this._leaveOwn = null;
    this._failTimer = null;
    this._collisionTimer = null;
    this._pingTimer = null;

    var self = this;

    /* --- ローカル経路: 自分のチャンネルで待ち受ける --- */
    if (localSupported){
      if (this._isHost && localCollision(this.sbId)){
        /* 別タブで同じ部屋コードのホストが生きている。
           ゲーム側に新しいコードで作り直させる（unavailable-id）。 */
        this._openFailed = true;
        setTimeout(function(){
          if (!self.destroyed)
            self._emit("error", { type:"unavailable-id", message:"部屋コードが使用中です" });
        }, 0);
      } else {
        try {
          this._localChan = new BroadcastChannel(localChanName(this.sbId));
          this._localChan.onmessage = function(ev){ self._onBusMessage(ev.data, "local"); };
          this._localReady = true;
        } catch(e){ this._localChan = null; this._localReady = false; }
        if (this._isHost && this._localReady) this._registerLocal();
      }
    }

    /* --- Supabase経路: 自分のチャンネルで待ち受ける --- */
    this._leaveOwn = this._openFailed ? null :
      sbJoin(topicOf(this.sbId), function(msg){ self._onBusMessage(msg, "sb"); }, function(){
      if (self.destroyed) return;
      self._sbJoined = true;
      self._updateDisconnected();
      self._maybeOpen();
    }, { trackId: this.sbId, onPresence: function(ev){ self._onPresence(ev); } });
    this._sbStateListener = function(){
      if (self.destroyed) return;
      self._sbJoined = sbTopicJoined(topicOf(self.sbId));
      self._updateDisconnected();
      if (self._sbJoined) self._maybeOpen();
    };
    sb.stateListeners.push(this._sbStateListener);

    /* --- PeerJS経路 --- */
    if (RealPeer && !this._openFailed){
      try {
        this._real = id ? new RealPeer(id) : new RealPeer();
      } catch(e){
        this._real = null;
        this._realDead = true;
      }
    }
    if (this._real){
      var real = this._real;
      real.on("open", function(realId){
        if (self.destroyed) return;
        self._realOpen = true;
        if (!self._isHost && realId) self.id = realId;
        self._updateDisconnected();
        self._maybeOpen();
        /* PeerJS待ちだった接続があれば進める */
        self._pending.slice().forEach(function(conn){
          if (conn._realWaiting){
            conn._realWaiting = false;
            conn._realActive = false;
            conn._triedReal = false;
            clearTimeout(conn._realTimer);
          }
          self._advanceConnect(conn);
        });
      });
      real.on("connection", function(realConn){
        if (self.destroyed){ try { realConn.close(); } catch(e){} return; }
        var conn = new Conn(self, realConn.peer);
        conn._transport = "real";
        conn._real = realConn;
        conn._triedReal = true;
        self._allConns.push(conn);
        realConn.on("open", function(){
          conn._lastSeen = Date.now();
          if (!conn.open){ conn.open = true; conn._wasOpen = true; var q = conn._queue; conn._queue = [];
            q.forEach(function(d){ conn._deliver(d); }); conn._emit("open"); conn._startClockBurst(); }
        });
        watchIce(conn, realConn);
        realConn.on("data", function(data){
          if (!handleRealData(conn, data)) return;
          if (!conn.open){ conn.open = true; conn._wasOpen = true; }
          conn._receive(data);
        });
        realConn.on("close", function(){ conn._remoteClose(); });
        realConn.on("error", function(err){
          if (!conn.open) conn._remoteClose();
          else conn._emit("error", err);
        });
        self._emit("connection", conn);
      });
      real.on("disconnected", function(){
        self._realOpen = false;
        self._updateDisconnected();
        /* Supabase経路が生きていても、PeerJS側は裏で登録し直す */
        setTimeout(function(){
          if (!self.destroyed && self._real && self._real.disconnected){
            try { self._real.reconnect(); } catch(e){}
          }
        }, 800);
      });
      real.on("error", function(err){ self._onRealError(err); });
    }

    /* ホスト: Supabaseだけ先に開いた場合、部屋コード衝突の確認のため少し待つ */
    if (this._isHost && RealPeer){
      this._collisionTimer = setTimeout(function(){ self._maybeOpen(); }, TIMING.hostCollisionWaitMs + 50);
    }
    /* どの経路も開かない環境（プレビューのサンドボックスで WebSocket が
       塞がれ、BroadcastChannel も例外になる等）でも、部屋自体は開いて
       ロビーへ進める。経路は裏で再接続を続ける（_heartbeat / reconnect）。
       部屋コード衝突（unavailable-id）がこの前に来れば従来通りエラーに
       して、ゲーム側に新しいコードで作り直させる。 */
    this._failTimer = setTimeout(function(){
      if (self.destroyed || self._openEmitted || self._openFailed) return;
      self._emitOpen();
    }, this._isHost ? TIMING.openFallbackMs : TIMING.guestOpenFallbackMs);

    /* Supabase／ローカル経路の死活確認 */
    this._pingTimer = setInterval(function(){ self._heartbeat(); }, TIMING.pingMs);
    livePeers.push(this);

    /* ローカル経路は即座に待ち受け開始できる。衝突確認の猶予を置いて
       open する（_maybeOpen 内でタイマー待ちになる）。 */
    if (this._localReady) this._maybeOpen();
  }

  /* ホストの生存登録（ゲストがローカル経路を選ぶ材料＋衝突検知） */
  RoomPeer.prototype._registerLocal = function(){
    var self = this;
    function write(){
      if (self.destroyed) return;
      try {
        localStorage.setItem(localRegKey(self.sbId),
          JSON.stringify({ inst: localInstanceId, ts: Date.now() }));
      } catch(e){}
    }
    write();
    clearInterval(this._localRegTimer);
    this._localRegTimer = setInterval(write, 1500);
  };
  RoomPeer.prototype._unregisterLocal = function(){
    clearInterval(this._localRegTimer);
    this._localRegTimer = null;
    try {
      var entry = localReadReg(this.sbId);
      if (entry && entry.inst === localInstanceId)
        localStorage.removeItem(localRegKey(this.sbId));
    } catch(e){}
  };
  RoomPeer.prototype._anyPath = function(){
    return !!(this._realOpen || this._sbJoined || this._localReady);
  };

  RoomPeer.prototype.on = function(ev, fn){
    (this._h[ev] = this._h[ev] || []).push(fn);
    return this;
  };
  RoomPeer.prototype._emit = function(ev, arg){
    (this._h[ev] || []).slice().forEach(function(fn){ try { fn(arg); } catch(e){} });
  };
  RoomPeer.prototype._maybeOpen = function(){
    if (this.destroyed || this._openEmitted || this._openFailed) return;
    if (this._realOpen){ this._emitOpen(); return; }
    if (this._sbJoined || this._localReady){
      /* ローカル経路は同期で待ち受け開始するため、生成直後に open を
         発火するとゲーム側のハンドラ登録前に流れてしまう。衝突確認も
         兼ねて、ホストは一定時間待ってから open する。 */
      var waitMs = this._isHost ? TIMING.hostCollisionWaitMs : 600;
      if (Date.now() - this._createdAt >= waitMs){
        this._emitOpen();
      } else if (!this._graceTimer){
        /* PeerJS側が開くのを少しだけ待つ（開けばそちらを優先できる） */
        var self = this;
        this._graceTimer = setTimeout(function(){
          self._graceTimer = null;
          self._maybeOpen();
        }, Math.max(0, waitMs - (Date.now() - this._createdAt)) + 30);
      }
    }
  };
  RoomPeer.prototype._emitOpen = function(){
    if (this._openEmitted || this._openFailed) return;
    this._openEmitted = true;
    clearTimeout(this._failTimer);
    clearTimeout(this._collisionTimer);
    /* 経路が1つも開いていないまま開いた場合（フォールバック）は
       disconnected のままにして、ゲーム側の再接続ウォッチドッグと
       自前の再試行（_heartbeat）が経路の復旧を続ける。復旧したら
       _updateDisconnected が open を再発火する（各ゲームは再発火を
       ガード済み）。 */
    this.disconnected = !this._anyPath();
    this._disconnectedEmitted = false;
    this._emit("open", this.id);
    if (this.disconnected && !this.destroyed){
      this._disconnectedEmitted = true;
      this._emit("disconnected");
    }
  };
  RoomPeer.prototype._updateDisconnected = function(){
    var down = !this._anyPath();
    this.disconnected = down;
    if (!this._openEmitted || this.destroyed) return;
    if (down && !this._disconnectedEmitted){
      this._disconnectedEmitted = true;
      this._emit("disconnected");
    } else if (!down && this._disconnectedEmitted){
      this._disconnectedEmitted = false;
      this._emit("open", this.id);
    }
  };
  RoomPeer.prototype._onRealError = function(err){
    if (this.destroyed) return;
    var type = err && err.type;
    if (type === "unavailable-id"){
      /* 部屋コードがPeerJS側で使用中。開く前ならゲーム側に新しいコードで
         作り直させる。開いた後ならPeerJS経路だけ諦める。 */
      this._realDead = true;
      this._realOpen = false;
      if (this._real){ try { this._real.destroy(); } catch(e){} this._real = null; }
      this._updateDisconnected();
      if (!this._openEmitted){
        this._openFailed = true;
        clearTimeout(this._failTimer);
        this._emit("error", err);
      }
      return;
    }
    if (type === "peer-unavailable"){
      /* 接続先がPeerJS側にいない。Supabase経路へ切り替える。 */
      var handled = false;
      var self = this;
      this._pending.slice().forEach(function(conn){
        if (!conn.open && !conn._closed && (conn._sbActive || conn._localActive)){
          handled = true; /* Supabase／ローカル経路の応答待ち。そちらに任せる */
        } else if (!conn.open && !conn._closed && conn._triedReal && !conn._triedSb){
          handled = true;
          conn._realActive = false;
          clearTimeout(conn._realTimer);
          self._startSbAttempt(conn);
        }
      });
      if (!handled && !this._openEmitted) this._emit("error", err);
      else if (!handled){
        /* 両経路とも試して駄目だった接続先。ゲーム側の再試行に回す。 */
        var anyPending = this._pending.some(function(c){ return !c.open && !c._closed; });
        if (anyPending) this._emit("error", err);
      }
      return;
    }
    if (type === "network" || type === "socket-closed" || type === "socket-error" || type === "server-error"){
      this._realOpen = false;
      this._updateDisconnected();
      /* ゲーム側には知らせない。他の経路が開いていればそちらで通信でき、
         どれも開いていなければフォールバックで部屋自体は開き、経路は
         裏で再接続を続ける。ここでエラーにすると部屋作成が再試行ループ
         になって「作成中…」のまま止まって見える。 */
      return;
    }
    if (!this._openEmitted && !this._anyPath()) this._emit("error", err);
  };

  /* Presence通知: leavesは疑い→ping確認、joins/stateは疑い解除 */
  RoomPeer.prototype._onPresence = function(ev){
    if (this.destroyed || !ev) return;
    var self = this;
    (ev.leaves || []).forEach(function(id){
      if (id === self.sbId) return;
      self._allConns.forEach(function(conn){
        if (conn.peer === id && conn._transport === "sb") conn._markSuspect();
      });
    });
    (ev.joins || []).concat(ev.state || []).forEach(function(id){
      self._allConns.forEach(function(conn){
        if (conn.peer === id) conn._clearSuspect();
      });
    });
  };

  /* --- Supabase／ローカル経路の受信（transport: "sb" | "local"） --- */
  RoomPeer.prototype._onBusMessage = function(msg, transport){
    if (this.destroyed || !msg || !msg.kind) return;
    var self = this;
    var conn;
    /* pagehide時の最小退室通知（connIdなし・ホストが自トピックへ1フレーム） */
    if (msg.kind === "close" && !msg.connId && msg.from && msg.from !== this.sbId){
      this._allConns.slice().forEach(function(c){
        if (c.peer === msg.from) c._remoteClose();
      });
      return;
    }
    if (msg.kind === "connect"){
      conn = this._sbConns[msg.connId];
      if (!conn){
        conn = new Conn(this, msg.from);
        conn._connId = msg.connId;
        conn._transport = transport;
        if (transport === "sb") conn._triedSb = true; else conn._triedLocal = true;
        conn.open = true;
        conn._wasOpen = true;
        this._sbConns[msg.connId] = conn;
        this._allConns.push(conn);
        if (transport === "sb"){
          /* 相手チャンネルに参加してから accept を返す */
          conn._leaveTarget = sbJoin(topicOf(msg.from), function(){}, null,
            { trackId: this.sbId, onPresence: function(ev){ self._onPresence(ev); } });
          sbSend(topicOf(msg.from), { kind:"accept", from:this.sbId, connId:msg.connId });
        } else {
          conn._localSend({ kind:"accept", from:this.sbId, connId:msg.connId });
        }
        this._emit("connection", conn);
        conn._startClockBurst();
      } else if (conn._transport === transport) {
        conn._lastSeen = Date.now();
        if (transport === "sb")
          sbSend(topicOf(msg.from), { kind:"accept", from:this.sbId, connId:msg.connId });
        else
          conn._localSend({ kind:"accept", from:this.sbId, connId:msg.connId });
      }
      return;
    }
    conn = this._sbConns[msg.connId] ||
      this._pending.filter(function(c){ return c._connId === msg.connId; })[0];
    if (!conn) return;
    /* 別経路で開通済みの接続へ、使わなかった経路から届いた分は捨てる */
    if (conn.open && conn._transport !== transport) return;
    conn._lastSeen = Date.now();
    conn._clearSuspect();
    if (msg.kind === "accept"){
      if (!conn.open) conn._setOpen(transport);
    } else if (msg.kind === "data"){
      if (!conn.open) conn._setOpen(transport);
      conn._receive(msg.data);
    } else if (msg.kind === "close"){
      conn._remoteClose();
    } else if (msg.kind === "ping"){
      /* lastSeen 更新＋時刻付きならpongで返す（旧版pingには返さない） */
      if (typeof msg.t0 === "number") conn._sendPong(msg.t0, Date.now());
    } else if (msg.kind === "pong"){
      conn._clock.add(msg.t0, msg.t1, msg.t2, Date.now());
    }
  };

  RoomPeer.prototype._heartbeat = function(){
    if (this.destroyed) return;
    /* 経路が1つも開いていない間は、裏で再接続を続ける。後から通れば
       _updateDisconnected 経由で open が再発火し、ゲストを受け付けられる。 */
    if (!this._anyPath() && !this._openFailed){
      sbEnsure();
      if (this._real && this._real.disconnected && !this._real.destroyed){
        try { this._real.reconnect(); } catch(e){}
      }
      if (this._isHost && this._localReady) this._registerLocal();
    }
    var now = Date.now();
    var self = this;
    /* 自分のタイマー自体が止まっていた（スリープ／タブの絞り込み）場合は、
       その間の無音を相手の切断と誤判定しないよう猶予を置き直す。
       本当に死んでいれば、次の周期以降で改めて検知する。 */
    var timerGap = this._lastHeartbeatAt ? now - this._lastHeartbeatAt : 0;
    this._lastHeartbeatAt = now;
    if (timerGap > TIMING.pingMs * 3){
      /* スリープ／間引きからの復帰。無音を全免除すると、検知側が裏タブの
         間は永久に検知できず、復帰後もさらにdeadMs待つことになる。
         「復帰後 wakeGraceMs 以内に何か届かなければ切断」まで巻き戻す。 */
      var floor = now - (TIMING.deadMs - TIMING.wakeGraceMs);
      this._allConns.forEach(function(conn){
        if (conn.open && conn._lastSeen < floor) conn._lastSeen = floor;
      });
    }
    /* 自分のSupabase経路が落ちている間の無音は相手のせいにしない
       （自分の回線断で全員切断扱いになるのを防ぐ） */
    var sbDown = !(sb.ws && sb.ws.readyState === 1 && sbTopicJoined(topicOf(self.sbId)));
    this._allConns.slice().forEach(function(conn){
      if (conn._closed || !conn.open) return;
      conn._sendPing(); /* 死活確認＋時刻同期（pongでオフセット更新） */
      /* PeerJS経路は、相手がpingを送る版だと確認できてから死活判定する
         （キャッシュで旧版のままの相手を無音だけで切らないため）。
         ブラウザを閉じた場合は退室通知・ICE切断・closeで検知する。 */
      if (conn._transport === "real" && !conn._pingSeen) return;
      if (conn._transport === "sb" && sbDown){
        conn._lastSeen = Math.max(conn._lastSeen, now - TIMING.pingMs);
        return;
      }
      if (now - conn._lastSeen > TIMING.deadMs) conn._remoteClose();
    });
  };

  /* --- 時刻同期のラッパー（conn を渡す。省略時は開いている接続の先頭） --- */
  RoomPeer.prototype._clockConn = function(conn){
    if (conn) return conn;
    return this._allConns.filter(function(c){ return c.open && !c._closed; })[0] || null;
  };
  RoomPeer.prototype.clockOffset = function(conn){
    var c = this._clockConn(conn);
    return c ? c.clockOffset() : null;
  };
  RoomPeer.prototype.hostNow = function(conn){
    var c = this._clockConn(conn);
    return c ? c.peerNow() : Date.now();
  };
  RoomPeer.prototype.syncClock = function(conn){
    var c = this._clockConn(conn);
    return c ? c.syncClock() : null;
  };
  /* この部屋の全接続に合わせた同時開始リード（上限 cap）。
     相手がいなければ 0。 */
  RoomPeer.prototype.syncLeadMs = function(cap){
    cap = (typeof cap === "number" && isFinite(cap) && cap > 0) ? cap : 700;
    var lead = 0, found = false;
    this._allConns.forEach(function(conn){
      if (!conn || conn._closed || !conn.open) return;
      found = true;
      var need = conn.syncLeadMs(cap);
      if (need > lead) lead = need;
    });
    return found ? lead : 0;
  };

  /* --- ゲスト側: ホストへ接続 --- */
  RoomPeer.prototype.connect = function(targetId, opts){
    var conn = new Conn(this, targetId);
    conn._targetId = targetId;
    this._allConns.push(conn);
    this._pending.push(conn);
    this._advanceConnect(conn);
    return conn;
  };
  RoomPeer.prototype._advanceConnect = function(conn){
    if (conn.open || conn._closed || this.destroyed) return;
    if (conn._sbActive || conn._realActive || conn._localActive) return;
    /* 同じオリジンでホストが生きていればローカル経路が最速・確実 */
    if (!conn._triedLocal && localSupported &&
        (lastTransportByTarget[conn._targetId] === "local" ||
         localRegAge(conn._targetId) < LOCAL_FRESH_MS)){
      this._startLocalAttempt(conn); return;
    }
    var preferSb = lastTransportByTarget[conn._targetId] === "sb" || !this._realOpen;
    if (preferSb && !conn._triedSb){ this._startSbAttempt(conn); return; }
    if (this._realOpen && !conn._triedReal){ this._startRealAttempt(conn); return; }
    if (!conn._triedSb){ this._startSbAttempt(conn); return; }
    if (!conn._triedReal && !this._realDead){
      /* PeerJSが開くのを少し待つ。開いたら open ハンドラが進める。
         試行済みにしておかないと、タイマー後に同じ分岐へ戻って
         無限に待ち続けてしまう。 */
      var self = this;
      conn._triedReal = true;
      conn._realWaiting = true;
      conn._realActive = true;
      clearTimeout(conn._realTimer);
      conn._realTimer = setTimeout(function(){
        conn._realWaiting = false;
        conn._realActive = false;
        self._advanceConnect(conn);
      }, TIMING.realConnectMs);
      return;
    }
    /* 最終手段: 生存登録が古くても、同じオリジンにホストがいる痕跡が
       あればローカル経路を試す（ホストのタブが裏でタイマーを絞られて
       いて登録が更新されていない場合など）。 */
    if (!conn._triedLocal && localSupported &&
        localRegAge(conn._targetId) < LOCAL_STALE_MS){
      this._startLocalAttempt(conn); return;
    }
    this._failConnect(conn);
  };
  RoomPeer.prototype._startLocalAttempt = function(conn){
    if (conn.open || conn._closed) return;
    conn._triedLocal = true;
    conn._localActive = true;
    this._sbConns[conn._connId] = conn;
    var self = this;
    function sendConnect(){
      if (conn.open || conn._closed) return;
      conn._localSend({ kind:"connect", from:self.sbId, connId:conn._connId });
    }
    sendConnect();
    clearInterval(conn._resendTimer);
    conn._resendTimer = setInterval(sendConnect, 400);
    clearTimeout(conn._localTimer);
    conn._localTimer = setTimeout(function(){
      clearInterval(conn._resendTimer);
      conn._localActive = false;
      if (conn.open || conn._closed) return;
      self._advanceConnect(conn);
    }, TIMING.localAcceptMs);
  };
  RoomPeer.prototype._startSbAttempt = function(conn){
    if (conn.open || conn._closed) return;
    conn._triedSb = true;
    conn._sbActive = true;
    this._sbConns[conn._connId] = conn;
    var self = this;
    /* 相手（ホスト）チャンネルに参加して connect を送る。
       ホストがまだいない場合に備えて accept が来るまで再送する。 */
    if (!conn._leaveTarget)
      conn._leaveTarget = sbJoin(topicOf(conn._targetId), function(){}, null,
        { trackId: self.sbId, onPresence: function(ev){ self._onPresence(ev); } });
    function sendConnect(){
      if (conn.open || conn._closed) return;
      sbSend(topicOf(conn._targetId), {
        kind:"connect", from:self.sbId, connId:conn._connId
      });
    }
    sendConnect();
    clearInterval(conn._resendTimer);
    conn._resendTimer = setInterval(sendConnect, 1200);
    clearTimeout(conn._sbTimer);
    conn._sbTimer = setTimeout(function(){
      clearInterval(conn._resendTimer);
      conn._sbActive = false;
      if (conn.open || conn._closed) return;
      /* Supabase経路にホストがいない。PeerJS経路を試す。 */
      self._advanceConnect(conn);
    }, TIMING.sbAcceptMs);
  };
  RoomPeer.prototype._startRealAttempt = function(conn){
    if (conn.open || conn._closed || !this._real) { this._advanceConnect(conn); return; }
    conn._triedReal = true;
    conn._realActive = true;
    var self = this;
    var realConn;
    try {
      realConn = this._real.connect(conn._targetId, { reliable:true });
    } catch(e){
      this._advanceConnect(conn);
      return;
    }
    conn._real = realConn;
    realConn.on("open", function(){
      if (conn.open || conn._closed){ try { realConn.close(); } catch(e){} return; }
      conn._setOpen("real");
    });
    watchIce(conn, realConn);
    realConn.on("data", function(data){
      if (conn._closed) return;
      if (!handleRealData(conn, data)) return;
      if (!conn.open) conn._setOpen("real");
      if (conn._transport === "real") conn._receive(data);
    });
    realConn.on("close", function(){
      if (conn.open && conn._transport === "real") conn._remoteClose();
      else if (!conn.open && !conn._closed && conn._realActive){
        conn._realActive = false;
        clearTimeout(conn._realTimer);
        self._advanceConnect(conn);
      }
    });
    realConn.on("error", function(){
      if (!conn.open && !conn._closed && conn._realActive){
        conn._realActive = false;
        clearTimeout(conn._realTimer);
        self._advanceConnect(conn);
      }
    });
    clearTimeout(conn._realTimer);
    conn._realTimer = setTimeout(function(){
      conn._realActive = false;
      if (conn.open || conn._closed) return;
      /* PeerJS経路が応答しない。Supabase経路へ。 */
      self._advanceConnect(conn);
    }, TIMING.realConnectMs);
  };
  RoomPeer.prototype._failConnect = function(conn){
    if (conn.open || conn._closed) return;
    var i = this._pending.indexOf(conn);
    if (i >= 0) this._pending.splice(i, 1);
    conn._emit("error", { type:"peer-unavailable" });
    /* ゲーム側の再試行ロジック（peer の error）に回す */
    this._emit("error", { type:"peer-unavailable", message:"部屋が見つかりませんでした" });
    conn._remoteClose();
  };

  RoomPeer.prototype.reconnect = function(){
    if (this.destroyed) return;
    sbEnsure();
    if (this._real && this._real.disconnected){
      try { this._real.reconnect(); } catch(e){}
    }
    this._sbJoined = sbTopicJoined(topicOf(this.sbId));
    if (this._isHost && this._localReady) this._registerLocal();
    this._updateDisconnected();
  };
  RoomPeer.prototype.destroy = function(){
    if (this.destroyed) return;
    this.destroyed = true;
    var li = livePeers.indexOf(this);
    if (li >= 0) livePeers.splice(li, 1);
    clearTimeout(this._failTimer);
    clearTimeout(this._collisionTimer);
    clearInterval(this._pingTimer);
    var i = sb.stateListeners.indexOf(this._sbStateListener);
    if (i >= 0) sb.stateListeners.splice(i, 1);
    this._allConns.slice().forEach(function(conn){
      conn._leaving = true;
      try { conn.close(); } catch(e){}
    });
    this._pending = [];
    if (this._leaveOwn){ try { this._leaveOwn(); } catch(e){} this._leaveOwn = null; }
    if (this._localChan){ try { this._localChan.close(); } catch(e){} this._localChan = null; }
    if (this._isHost) this._unregisterLocal();
    if (this._real){ try { this._real.destroy(); } catch(e){} this._real = null; }
    this._realOpen = false;
    this._sbJoined = false;
    this._localReady = false;
    this.disconnected = true;
    this._emit("disconnected");
    this._emit("close");
  };

  /* ブラウザを閉じる／タブを閉じる／ページを離れるときに、相手へ
     即座に退室を通知する。これが無いと、切断検知（ping途絶・ICE切断）
     まで幽霊プレイヤーが残る。通知は pagehide で行う。beforeunload は
     ゲーム中の離脱確認ダイアログ（hub-avatar.js）が出る段階で、まだ
     離れるかどうか決まっていないため、ここで通知・切断してしまうと
     キャンセルして留まっても接続が壊れてしまう。pagehide は実際に
     離れることが決まった後に発火する。bfcache に入る場合（persisted）
     は戻ってくる可能性があるため通知しない。 */
  var livePeers = [];
  RoomPeer.prototype._notifyLeave = function(){
    if (this.destroyed || this._leaveNotified) return;
    this._leaveNotified = true;
    /* pagehide直後は送信バッファのフラッシュ保証が無いため、退室フレーム
       だけを最小限送って終わりにする（phx_leave連打・destroyで競合させない）。
       届かなくても Presence leave＋ping途絶20秒で検知できる。 */
    var self = this;
    if (this._isHost){
      /* 全ゲストがホストトピックにjoin済みなので1フレームで全員に届く */
      sbBroadcastNow(topicOf(this.sbId), { kind:"close", from:this.sbId, connId:null });
    }
    this._allConns.slice().forEach(function(conn){
      conn._leaving = true;
      if (!self._isHost && (conn._transport === "sb" || conn._triedSb))
        sbBroadcastNow(topicOf(conn.peer), { kind:"close", from:self.sbId, connId:conn._connId });
      if (conn._transport === "local" || conn._triedLocal)
        conn._localSend({ kind:"close", from:self.sbId, connId:conn._connId });
      if (conn._real){ try { conn._real.send({ __ghLeave:1 }); } catch(e){} }
    });
    if (this._isHost) this._unregisterLocal();
  };
  function notifyAllLeave(){
    livePeers.slice().forEach(function(peer){
      try { peer._notifyLeave(); } catch(e){}
    });
  }
  /* bfcache復帰: 凍結中にソケットが切れていても接続中だと思い込み、
     相手側に幽霊参加者が残る／こちらは再入室できない状態を防ぐ。
     経路を張り直し、全接続へpingして応答が無ければ切断扱いにして
     ゲーム側の再接続・再入室フローへ回す。 */
  RoomPeer.prototype._bfcacheResume = function(){
    if (this.destroyed) return;
    this._leaveNotified = false;
    sbEnsure();
    var topic = topicOf(this.sbId);
    var ch = sb.channels[topic];
    if (ch && ch.listeners.length){
      ch.joined = false; ch.joining = false;
      this._sbJoined = false;
      sbJoinSend(topic);
    }
    if (this._real && this._real.disconnected && !this._real.destroyed){
      try { this._real.reconnect(); } catch(e){}
    }
    if (this._isHost && this._localReady) this._registerLocal();
    this._lastHeartbeatAt = 0;
    this._allConns.slice().forEach(function(conn){
      if (!conn || conn._closed || !conn.open) return;
      conn._lastSeen = Date.now();
      conn._markSuspect(); /* pong/dataが返れば解除、無ければ数秒で切断扱い */
    });
    this._updateDisconnected();
    this._heartbeat();
  };
  if (typeof window.addEventListener === "function"){
    window.addEventListener("pagehide", function(ev){
      if (ev && ev.persisted) return;
      notifyAllLeave();
    });
    window.addEventListener("pageshow", function(ev){
      if (!ev || !ev.persisted) return;
      livePeers.slice().forEach(function(peer){
        try { peer._bfcacheResume(); } catch(e){}
      });
    });
    if (typeof document !== "undefined" && document.addEventListener){
      document.addEventListener("visibilitychange", function(){
        if (document.visibilityState !== "visible") return;
        livePeers.slice().forEach(function(peer){
          try { peer._heartbeat(); } catch(e){}
        });
      });
    }
  }

  window.RoomPeer = RoomPeer;
  window.Peer = RoomPeer;
})();
