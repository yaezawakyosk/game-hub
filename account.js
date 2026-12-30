/* ゲーム置き場 アカウント＋ガチャ共通モジュール
   - Supabase Auth（名前→内部メール形式に変換）＋ profiles テーブル
   - ログインしなくても各ゲームは今まで通り遊べる（このファイルは任意読み込み）
   - 他ゲームからは window.GameHubAccount.avatarHTML(profile) / getCachedProfile() を利用可能
*/
(function () {
  'use strict';

  var SUPABASE_URL = 'https://gbqfaxmkbipgazbdgimn.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable__w-emIjm24sRKauwpG7J2A_3yNu_FBE';
  var GACHA_COST = 100;
  var DAILY_COINS = 100;
  var DUPLICATE_REFUND = 30;

  /* アイコン32種。画像（icons/iconXX.png）＋絵文字フォールバック。 */
  var ICONS = [
    { id: 'n01', emoji: '🍙', name: 'おにぎりくん', rarity: 'N', img: 'icons/icon01.png', c1: '#f8fafc', c2: '#cbd5e1' },
    { id: 'n02', emoji: '🐱', name: 'まるねこ', rarity: 'N', img: 'icons/icon02.png', c1: '#fef3c7', c2: '#f59e0b' },
    { id: 'r01', emoji: '⚡', name: 'でんきねずみ', rarity: 'R', img: 'icons/icon03.png', c1: '#fef08a', c2: '#facc15' },
    { id: 'r02', emoji: '🔥', name: 'ひのこトカゲ', rarity: 'R', img: 'icons/icon04.png', c1: '#fed7aa', c2: '#ea580c' },
    { id: 'r03', emoji: '💧', name: 'みずがめ', rarity: 'R', img: 'icons/icon05.png', c1: '#bae6fd', c2: '#0284c7' },
    { id: 'n03', emoji: '🐸', name: 'くさガエル', rarity: 'N', img: 'icons/icon06.png', c1: '#bbf7d0', c2: '#22c55e' },
    { id: 'n04', emoji: '🩷', name: 'ピンクまる', rarity: 'N', img: 'icons/icon07.png', c1: '#fbcfe8', c2: '#ec4899' },
    { id: 'r04', emoji: '🦊', name: 'きつね', rarity: 'R', img: 'icons/icon08.png', c1: '#ffedd5', c2: '#f97316' },
    { id: 'r05', emoji: '🦔', name: 'はりねずみ', rarity: 'R', img: 'icons/icon09.png', c1: '#fde68a', c2: '#b45309' },
    { id: 'r06', emoji: '🐧', name: 'ペンギン', rarity: 'R', img: 'icons/icon10.png', c1: '#dbeafe', c2: '#2563eb' },
    { id: 'n05', emoji: '🐼', name: 'パンダ', rarity: 'N', img: 'icons/icon11.png', c1: '#f8fafc', c2: '#64748b' },
    { id: 'n06', emoji: '🦉', name: 'ふくろう', rarity: 'N', img: 'icons/icon12.png', c1: '#fef3c7', c2: '#92400e' },
    { id: 'n07', emoji: '🍓', name: 'いちごちゃん', rarity: 'N', img: 'icons/icon13.png', c1: '#fecdd3', c2: '#f43f5e' },
    { id: 'n08', emoji: '🍄', name: 'きのこぼうや', rarity: 'N', img: 'icons/icon14.png', c1: '#fecaca', c2: '#dc2626' },
    { id: 'sr01', emoji: '👻', name: 'いたずらゴースト', rarity: 'SR', img: 'icons/icon15.png', c1: '#ede9fe', c2: '#7c3aed' },
    { id: 'sr02', emoji: '🐲', name: 'ちびドラゴン', rarity: 'SR', img: 'icons/icon16.png', c1: '#bbf7d0', c2: '#059669' },
    { id: 'ssr01', emoji: '🦄', name: 'ゆめユニコーン', rarity: 'SSR', img: 'icons/icon17.png', c1: '#f5d0fe', c2: '#c026d3' },
    { id: 'ssr02', emoji: '👑', name: 'スライム王', rarity: 'SSR', img: 'icons/icon18.png', c1: '#fef08a', c2: '#ca8a04' },
    { id: 'n09', emoji: '⭐', name: 'ほしくん', rarity: 'N', img: 'icons/icon19.png', c1: '#e0e7ff', c2: '#6366f1' },
    { id: 'ssr03', emoji: '🔥', name: 'フェニックス', rarity: 'SSR', img: 'icons/icon20.png', c1: '#fed7aa', c2: '#dc2626' },
    { id: 'ssr04', emoji: '💎', name: 'クリスタルゴーレム', rarity: 'SSR', img: 'icons/icon21.png', c1: '#a5f3fc', c2: '#2563eb' },
    { id: 'sr03', emoji: '🐰', name: 'つきうさぎ', rarity: 'SR', img: 'icons/icon22.png', c1: '#e0e7ff', c2: '#6366f1' },
    { id: 'sr04', emoji: '🐱', name: 'さむらいねこ', rarity: 'SR', img: 'icons/icon23.png', c1: '#fed7aa', c2: '#b45309' },
    { id: 'r07', emoji: '🐸', name: 'まほうガエル', rarity: 'R', img: 'icons/icon24.png', c1: '#e9d5ff', c2: '#9333ea' },
    { id: 'sr05', emoji: '🤖', name: 'ロボうさぎ', rarity: 'SR', img: 'icons/icon25.png', c1: '#cffafe', c2: '#0891b2' },
    { id: 'sr06', emoji: '🧜', name: 'にんぎょ', rarity: 'SR', img: 'icons/icon26.png', c1: '#a5f3fc', c2: '#0ea5e9' },
    { id: 'r08', emoji: '🦖', name: 'かざん恐竜', rarity: 'R', img: 'icons/icon27.png', c1: '#fecaca', c2: '#ea580c' },
    { id: 'r09', emoji: '🦊', name: 'ゆきぎつね', rarity: 'R', img: 'icons/icon28.png', c1: '#e0f2fe', c2: '#38bdf8' },
    { id: 'n10', emoji: '🐝', name: 'みつばち', rarity: 'N', img: 'icons/icon29.png', c1: '#fef9c3', c2: '#eab308' },
    { id: 'n11', emoji: '🐙', name: 'たこ', rarity: 'N', img: 'icons/icon30.png', c1: '#f5d0fe', c2: '#a855f7' },
    { id: 'n12', emoji: '🐨', name: 'コアラ', rarity: 'N', img: 'icons/icon31.png', c1: '#e7e5e4', c2: '#78716c' },
    { id: 'r10', emoji: '🦝', name: 'レッサーパンダ', rarity: 'R', img: 'icons/icon32.png', c1: '#ffedd5', c2: '#c2410c' }
  ];
  var RARITY_RATE = { N: 60, R: 28, SR: 10, SSR: 2 };
  var iconById = {};
  ICONS.forEach(function (icon) {
    if (!icon.image) icon.image = 'icons/' + icon.id + '.png';
    iconById[icon.id] = icon;
  });

  /* account.js の置き場所を基準に画像パスを解決する（他ゲームのサブフォルダから読み込んでも崩れない） */
  var SCRIPT_BASE = (function () {
    try {
      var src = (document.currentScript && document.currentScript.src) || '';
      return src.replace(/[^/]*$/, '');
    } catch (e) { return ''; }
  })();
  function iconImageURL(icon) {
    var path = icon && (icon.img || icon.image);
    if (!path) return '';
    if (/^(https?:|data:|\/)/.test(path)) return path;
    return SCRIPT_BASE + path;
  }
  /* 丸い顔の中身。画像があれば画像、無ければ（読み込み失敗時も）絵文字が見える */
  function iconFaceInnerHTML(icon) {
    return '<span aria-hidden="true">' + icon.emoji + '</span>' +
      '<img class="gh-icon-img" src="' + escapeHtml(iconImageURL(icon)) + '" alt="" loading="lazy" onerror="this.remove()">';
  }

  /* 画像パスは account.js の置き場所基準（トップは icons/、各ゲームは ../icons/）。 */
  var ICON_BASE = (function () {
    try {
      var src = (document.currentScript && document.currentScript.src) || '';
      return src ? src.replace(/account\.js.*$/, '') : '';
    } catch (e) { return ''; }
  })();
  function iconFaceHTML(icon) {
    if (!icon || !icon.img) return icon ? icon.emoji : '';
    return '<img src="' + ICON_BASE + icon.img + '" alt="' + escapeHtml(icon.name) + '" draggable="false" ' +
      'style="width:100%;height:100%;object-fit:contain;display:block" ' +
      'onerror="this.outerHTML=\'' + icon.emoji + '\'">';
  }

  /* 確認用デモログイン: ?demo=1 のときだけ仮プロフィールでログイン状態を再現する。
     Supabaseには接続せず、localStorageにも保存しない。 */
  var DEMO_LOGIN = (function () {
    try { return new URLSearchParams(location.search).get('demo') === '1'; } catch (e) { return false; }
  })();
  function demoProfile() {
    return { id: 'demo', name: 'デモ', coins: 1000, icons: [], selected_icon: null, last_daily_claim: null, demo: true };
  }

  var client = null;
  var state = { user: null, profile: null, loading: true, busy: false, sessionKnown: false };
  var listeners = [];

  function emit() {
    listeners.forEach(function (fn) { try { fn(state); } catch (e) { /* noop */ } });
    renderPanel();
    try { syncPresenceHeartbeat(); } catch (e) { /* noop */ }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 日本語名も扱えるよう、UTF-8バイト列をhex化して内部メールアドレスにする。
     例: ハリネズミ -> u<hex>@game-hub.local （確認メールは届かないのでダッシュボードでメール確認をオフにする） */
  function nameToEmail(name) {
    var normalized = String(name || '').trim().normalize('NFKC').toLowerCase();
    var bytes = new TextEncoder().encode(normalized);
    var hex = Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    return 'u' + hex + '@game-hub.local';
  }


  /* ログイン中プレイヤーの記録（本人だけ見るオンライン一覧用）。
     ページを開いたとき・表示に戻ったとき・ログインしたときに即記録し、
     あとは1分ごと。タブが裏の間は止める。Supabase側の列
     （last_seen_at / current_page）が無い間は静かに失敗し、ゲームは壊さない。
     ゲストとデモログインは記録しない。 */
  var PRESENCE_INTERVAL_MS = 60000;
  var presenceTimer = null;
  var presenceUid = null;
  var presenceDisabled = false;
  var presenceInFlight = false;
  function currentPageName() {
    var seg = [];
    try {
      seg = location.pathname.split('/').map(function (x) {
        try { return decodeURIComponent(x); } catch (e) { return x; }
      }).filter(Boolean);
    } catch (e) { seg = []; }
    var names = {
      poketap: 'PokeTap', poketen: 'PokeHunt', dasen: '打線組んだ',
      hilo: 'PokeHi-Lo', hitokotoba: 'ヒトコトバ', esiritori: '絵しりとり',
      fivebomber: 'ファイブボンバー', tasuketsu: 'あつまれ 多数決の森',
      chickenranker: 'ChickenRanker', gacha: 'ガチャ',
      admin: 'オンライン一覧', 'design-mock': 'デザイン見本'
    };
    for (var i = 0; i < seg.length; i++) {
      if (names[seg[i]]) return names[seg[i]];
      if (seg[i] === 'colortile.html') return 'カラータイル';
    }
    if (seg.indexOf('production-top') >= 0) return '確認用トップ';
    return 'ゲーム置き場トップ';
  }
  function presenceBeat() {
    if (DEMO_LOGIN || presenceDisabled || presenceInFlight) return;
    if (!state.user || !state.profile) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    var uid = state.user.id;
    presenceInFlight = true;
    loadSupabase().then(function () {
      return getClient().from('profiles')
        .update({ last_seen_at: new Date().toISOString(), current_page: currentPageName() })
        .eq('id', uid);
    }).then(function (res) {
      presenceInFlight = false;
      if (res && res.error) {
        var msg = String((res.error && res.error.message) || '');
        var code = String((res.error && res.error.code) || '');
        /* 列がまだ無い（SQL未実行）なら、このページではもう試さない */
        if (code === 'PGRST204' || code === '42703' ||
            (/last_seen_at|current_page/.test(msg) && /column|schema cache/i.test(msg))) {
          presenceDisabled = true;
          stopPresence();
        }
      }
    }).catch(function () { presenceInFlight = false; /* 次の1分で再試行 */ });
  }
  function startPresence() {
    if (presenceTimer || presenceDisabled) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    presenceBeat();
    presenceTimer = setInterval(presenceBeat, PRESENCE_INTERVAL_MS);
  }
  function stopPresence() {
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
  }
  function syncPresenceHeartbeat() {
    var uid = (!DEMO_LOGIN && state.user && state.profile) ? state.user.id : null;
    if (uid !== presenceUid) {
      presenceUid = uid;
      presenceDisabled = false;
      stopPresence();
      if (uid) startPresence();
    } else if (uid && !presenceTimer) {
      startPresence();
    }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopPresence();
      else if (presenceUid) startPresence();
    });
  }
  /* オンライン一覧の取得。本人（くえすと）以外はここでも止めるが、
     本当の制限はSupabase側のビュー（online_players）でかける。 */
  function fetchOnlinePlayers() {
    var name = state.profile && state.profile.name;
    var normalized = String(name || '').trim().normalize('NFKC').toLowerCase();
    if (!state.user || normalized !== 'くえすと') {
      return Promise.reject(new Error('この一覧は表示できません'));
    }
    return loadSupabase().then(function () {
      return getClient().from('online_players')
        .select('name,selected_icon,equip_state,last_seen_at,current_page')
        .order('last_seen_at', { ascending: false, nullsFirst: false });
    }).then(function (res) {
      if (res.error) {
        var msg = String((res.error && res.error.message) || '');
        if (/online_players/.test(msg) && /schema cache|does not exist|not find/i.test(msg)) {
          throw new Error('Supabase側の設定（SQL）がまだ実行されていません');
        }
        throw res.error;
      }
      return res.data || [];
    });
  }

  var supabaseLoadPromise = null;
  function loadSupabaseOnce(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { s.remove(); } catch (e) {}
        reject(new Error('Supabaseライブラリの読み込みがタイムアウトしました'));
      }, 10000);
      s.src = src;
      s.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (window.supabase && window.supabase.createClient) resolve();
        else reject(new Error('Supabaseライブラリを読み込めませんでした'));
      };
      s.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error('Supabaseライブラリを読み込めませんでした'));
      };
      document.head.appendChild(s);
    });
  }
  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    if (supabaseLoadPromise) return supabaseLoadPromise;
    supabaseLoadPromise = loadSupabaseOnce('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1')
      .catch(function () {
        return loadSupabaseOnce('https://unpkg.com/@supabase/supabase-js@2.120.1/dist/umd/supabase.js');
      })
      .catch(function (e) {
        supabaseLoadPromise = null; /* 次回押したときに再試行できるようにする */
        throw new Error('通信に失敗しました。接続を確認して、もう一度押してください');
      });
    return supabaseLoadPromise;
  }
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        var err = new Error('通信がタイムアウトしました。接続を確認して、もう一度押してください');
        err.isTimeout = true;
        reject(err);
      }, ms);
      Promise.resolve(promise).then(function (v) { clearTimeout(timer); resolve(v); },
        function (e) { clearTimeout(timer); reject(e); });
    });
  }

  function getClient() {
    if (!client) client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    return client;
  }

  function cacheProfile() {
    if (DEMO_LOGIN) return; /* デモ状態を通常利用へ持ち越さない */
    try {
      if (state.profile) {
        localStorage.setItem('gamehub_profile_cache', JSON.stringify({
          id: state.profile.id || (state.user && state.user.id) || null,
          name: state.profile.name,
          selected_icon: state.profile.selected_icon || null
        }));
      } else {
        localStorage.removeItem('gamehub_profile_cache');
      }
    } catch (e) { /* noop */ }
  }

  function getCachedProfile() {
    if (DEMO_LOGIN) return { id: 'demo', name: 'デモ', selected_icon: null, demo: true };
    try { return JSON.parse(localStorage.getItem('gamehub_profile_cache') || 'null'); }
    catch (e) { return null; }
  }

  function friendlyError(error) {
    var msg = (error && error.message) || String(error || '');
    if (/Invalid login credentials/i.test(msg)) return '名前かパスワードが違います';
    if (/already registered|already exists|User already/i.test(msg)) return 'その名前はもう使われています。ログインしてみてください';
    if (/Password should be at least/i.test(msg)) return 'パスワードは6文字以上にしてください';
    if (/Email not confirmed/i.test(msg)) return 'メール確認が有効になっています。Supabaseダッシュボードで「Confirm email」をオフにしてください';
    if (/relation .*profiles.* does not exist|Could not find the table/i.test(msg)) return 'profilesテーブルがまだありません。セットアップSQLを実行してください';
    if (/Failed to fetch|NetworkError/i.test(msg)) return '通信に失敗しました。接続を確認してください';
    return msg || 'エラーが発生しました';
  }


  /* ---------- ユーザーごとのガチャ／装備データ ----------
     有効ユーザーの分だけを deco-gacha-v1 / deco-equip-v1（既存コードが読むキー）へ
     展開し、実体は deco-gacha-v1:<userId> / deco-equip-v1:<userId> に分けて保存する。
     ログイン時は profiles.gacha_state / equip_state と同期する（列が無い間はローカルのみ）。 */
  var GACHA_KEY = 'deco-gacha-v1';
  var EQUIP_KEY = 'deco-equip-v1';
  var OWNER_KEY = 'deco-gacha-owner-v1'; /* 展開中データの所有者（別ユーザーへ引き継がないため） */
  var activeDataUser = null;
  function dataUserId() {
    if (DEMO_LOGIN) return 'demo';
    if (state.user && state.user.id) return state.user.id;
    var c = getCachedProfile();
    return (c && c.id) || null; /* 名前キーで保存すると本ログイン時に孤立する */
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function parseObj(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    try {
      var o = JSON.parse(raw || 'null');
      if (typeof o === 'string') o = JSON.parse(o || 'null'); /* 二重エンコードされた旧データ */
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
    } catch (e) { return null; }
  }
  function cloneObj(o) { return o ? JSON.parse(JSON.stringify(o)) : o; }
  function normalizeCode(code) { return String(code == null ? '' : code).trim().toUpperCase(); }

  /* サイト更新・別端末・別タブとの同期で状態を巻き戻さないためのマージ。
     updatedAt が状態全体の版番号で、消費も増える gems/tickets/pity/shards は
     「新しい版」の値を採用する（古い版の値で上書きして消費を復活させない／
     古い base を保存しても新しい other の残高へ戻る）。単調に増えるだけの
     own（所持数）・total（累計）は版によらず大きい方、usedCodes（旧コードの
     使用済み記録も消さない）・coinAwards は和集合、loginBonus / lastFreeDate は
     日付が新しい方（同日なら連続日数が大きい方）を取る。base に無い・壊れている
     項目は other から補う（旧形式データの移行で初期値へ戻さない）。
     戻り値は base を書き換えたかどうか。 */
  /* 未来日付が保存されていると、無料分・ログボが毎日復活してしまう。
     端末時計が進んでいた／別端末の未来日付がマージで勝つ場合に備え、
     日付キーは当日までに丸める（不正な形式は null）。 */
  function clampDateKey(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    var today = todayKey();
    return v > today ? today : v;
  }
  function numOrNull(v) {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function ownCounts(own) {
    var out = {};
    if (Array.isArray(own)) { /* 旧形式: id の配列 */
      own.forEach(function (id) { if (typeof id === 'string' && id) out[id] = (out[id] || 0) + 1; });
    } else if (own && typeof own === 'object') {
      Object.keys(own).forEach(function (id) {
        if (id === '__proto__' || id === 'constructor' || id === 'prototype') return;
        var n = Math.floor(numOrNull(own[id]) || 0);
        if (n > 0) out[id] = n;
      });
    }
    return out;
  }
  function mergeProtectedGacha(base, other) {
    if (!base || typeof base !== 'object' || Array.isArray(base)) return false;
    if (!other || typeof other !== 'object' || Array.isArray(other)) other = null;
    var changed = false;
    function set(key, value) {
      if (JSON.stringify(base[key] === undefined ? null : base[key]) !== JSON.stringify(value === undefined ? null : value)) {
        base[key] = value; changed = true;
      }
    }
    function unionList(key, normalize) {
      var cur = Array.isArray(base[key]) ? base[key] : [];
      var seen = Object.create(null), out = [];
      cur.concat(other && Array.isArray(other[key]) ? other[key] : []).forEach(function (v) {
        var n = normalize ? normalize(v) : String(v == null ? '' : v);
        if (!n || seen[n]) return;
        seen[n] = true; out.push(n);
      });
      set(key, out);
    }
    unionList('usedCodes', normalizeCode);
    unionList('coinAwards', null);
    /* 所持数は減る操作が無いので、どちらの版にあっても大きい方を残す */
    var bOwn = ownCounts(base.own), oOwn = ownCounts(other && other.own);
    Object.keys(oOwn).forEach(function (id) { if ((bOwn[id] || 0) < oOwn[id]) bOwn[id] = oOwn[id]; });
    set('own', bOwn);
    var bTotal = numOrNull(base.total), oTotal = other ? numOrNull(other.total) : null;
    if (bTotal != null || oTotal != null) {
      set('total', Math.max(0, Math.floor(Math.max(bTotal || 0, oTotal || 0))));
    }
    function normBonus(lb) {
      if (!lb || typeof lb !== 'object') return null;
      var streak = Math.floor(Number(lb.streak)) || 0;
      return { lastDate: clampDateKey(lb.lastDate),
               streak: (streak >= 1 && streak <= 7) ? streak : 0 };
    }
    var bLb = normBonus(base.loginBonus), oLb = normBonus(other && other.loginBonus);
    var winLb = bLb;
    if (oLb && (!bLb || String(oLb.lastDate || '') > String(bLb.lastDate || '') ||
        (oLb.lastDate === bLb.lastDate && oLb.streak > bLb.streak))) winLb = oLb;
    if (winLb) set('loginBonus', winLb);
    var bFree = clampDateKey(base.lastFreeDate);
    var oFree = other ? clampDateKey(other.lastFreeDate) : null;
    if (oFree && String(oFree) > String(bFree || '')) set('lastFreeDate', oFree);
    else if (base.lastFreeDate !== undefined && base.lastFreeDate !== bFree) set('lastFreeDate', bFree);
    /* 残高・天井など消費で減る項目は、新しい版の値を正とする。
       base が古い版なら other の値へ進み、base が新しい版なら古い other で戻らない。 */
    var bAt = numOrNull(base.updatedAt) || 0;
    var oAt = other ? (numOrNull(other.updatedAt) || 0) : 0;
    var otherNewer = !!other && oAt > bAt;
    ['gems', 'tickets', 'pity', 'shards'].forEach(function (key) {
      var bv = numOrNull(base[key]);
      var ov = other ? numOrNull(other[key]) : null;
      if (ov != null && (otherNewer || bv == null)) {
        set(key, key === 'gems' ? ov : Math.max(0, Math.floor(ov)));
      } else if (bv != null && base[key] !== bv) {
        set(key, key === 'gems' ? bv : Math.max(0, Math.floor(bv)));
      } else if (bv == null && ov == null && base[key] !== undefined) {
        set(key, 0); /* 壊れた値を残して計算を壊さない（無い項目は旧形式として補完待ち） */
      }
    });
    if (other && typeof other.mute === 'boolean' && (otherNewer || typeof base.mute !== 'boolean')) {
      set('mute', other.mute);
    }
    if (other && Array.isArray(other.log) && (otherNewer || !Array.isArray(base.log))) {
      set('log', other.log.slice(0, 100));
    } else if (!Array.isArray(base.log) && base.log !== undefined) {
      set('log', []);
    }
    /* 将来追加される項目を、古い版の保存で消さない */
    if (other) {
      var handled = { usedCodes: 1, coinAwards: 1, own: 1, total: 1, loginBonus: 1,
                      lastFreeDate: 1, gems: 1, tickets: 1, pity: 1, shards: 1,
                      mute: 1, log: 1, updatedAt: 1 };
      Object.keys(other).forEach(function (key) {
        if (handled[key] || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
        if (!(key in base) || otherNewer) set(key, cloneObj(other[key]));
      });
    }
    if (otherNewer) set('updatedAt', oAt);
    else if (base.updatedAt !== undefined && numOrNull(base.updatedAt) == null) set('updatedAt', 0);
    return changed;
  }

  /* 共通の祖先 snapshot から local と latest が別々に進んだ場合の三方向マージ。
     残高などは「latest に local の増減分を足す」ので、片方で使ったコードの
     チケットや受け取ったログボのコインが、もう片方の新しい版に消されない。
     local が snapshot の子孫でない（別ユーザー・初期状態など）場合は null を返し、
     呼び出し側は mergeProtectedGacha の新しい版優先へ落とす。 */
  function isDescendant(local, snapshot) {
    if (!local || !snapshot) return false;
    function superset(key, normalize) {
      var have = Object.create(null);
      (Array.isArray(local[key]) ? local[key] : []).forEach(function (v) {
        have[normalize ? normalize(v) : String(v == null ? '' : v)] = true;
      });
      return (Array.isArray(snapshot[key]) ? snapshot[key] : []).every(function (v) {
        return have[normalize ? normalize(v) : String(v == null ? '' : v)];
      });
    }
    if (!superset('usedCodes', normalizeCode) || !superset('coinAwards', null)) return false;
    if ((numOrNull(local.total) || 0) < (numOrNull(snapshot.total) || 0)) return false;
    var lOwn = ownCounts(local.own), sOwn = ownCounts(snapshot.own);
    var ownOk = Object.keys(sOwn).every(function (id) { return (lOwn[id] || 0) >= sOwn[id]; });
    if (!ownOk) return false;
    var lLb = local.loginBonus && typeof local.loginBonus.lastDate === 'string' ? local.loginBonus.lastDate : '';
    var sLb = snapshot.loginBonus && typeof snapshot.loginBonus.lastDate === 'string' ? snapshot.loginBonus.lastDate : '';
    if (lLb < sLb) return false;
    if (String(local.lastFreeDate || '') < String(snapshot.lastFreeDate || '')) return false;
    return true;
  }
  function mergeGachaDelta(latest, local, snapshot) {
    latest = parseObj(latest); local = parseObj(local); snapshot = parseObj(snapshot);
    if (!latest || !local || !snapshot || !isDescendant(local, snapshot)) return null;
    var merged = cloneObj(latest);
    ['gems', 'tickets', 'shards'].forEach(function (key) {
      var lv = numOrNull(local[key]), sv = numOrNull(snapshot[key]), tv = numOrNull(latest[key]);
      if (lv == null || sv == null || tv == null) return;
      var v = tv + (lv - sv);
      merged[key] = key === 'gems' ? Math.max(0, v) : Math.max(0, Math.floor(v));
    });
    var totalDelta = Math.max(0, Math.floor((numOrNull(local.total) || 0) - (numOrNull(snapshot.total) || 0)));
    merged.total = Math.max(0, Math.floor(numOrNull(latest.total) || 0)) + totalDelta;
    if (totalDelta > 0 && numOrNull(latest.pity) != null) {
      /* 天井は70回で0へ戻るので、増えた抽選回数分だけ latest の天井を進める */
      merged.pity = (Math.max(0, Math.floor(numOrNull(latest.pity))) + totalDelta) % 70;
      if (Array.isArray(local.log)) {
        merged.log = local.log.slice(0, totalDelta)
          .concat(Array.isArray(latest.log) ? latest.log : []).slice(0, 100);
      }
    }
    var mOwn = ownCounts(latest.own), lOwn = ownCounts(local.own), sOwn = ownCounts(snapshot.own);
    Object.keys(lOwn).forEach(function (id) {
      var d = lOwn[id] - (sOwn[id] || 0);
      if (d > 0) mOwn[id] = (mOwn[id] || 0) + d;
    });
    merged.own = mOwn;
    if (typeof local.mute === 'boolean' && local.mute !== snapshot.mute) merged.mute = local.mute;
    var handled = { usedCodes: 1, coinAwards: 1, own: 1, total: 1, loginBonus: 1,
                    lastFreeDate: 1, gems: 1, tickets: 1, pity: 1, shards: 1,
                    mute: 1, log: 1, updatedAt: 1 };
    Object.keys(local).forEach(function (key) {
      if (handled[key] || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
      if (JSON.stringify(local[key]) !== JSON.stringify(snapshot[key])) merged[key] = cloneObj(local[key]);
    });
    /* mergeProtectedGacha の版比較で残高を上書きされないよう、先に版を揃える */
    merged.updatedAt = Math.max(numOrNull(latest.updatedAt) || 0, numOrNull(local.updatedAt) || 0);
    mergeProtectedGacha(merged, local);
    return merged;
  }

  /* 現在のコイン残高（ガチャの gems）。未ログインなら null。
     右上バー等の表示用。ローカル展開分を最優先し、無ければサーバー値を返す。 */
  function getCoinBalance() {
    var uid = dataUserId();
    if (!DEMO_LOGIN && !state.user && !getCachedProfile()) return null;
    var owner = lsGet(OWNER_KEY);
    var candidates = [];
    if (!owner || !uid || owner === uid || DEMO_LOGIN) candidates.push(parseObj(lsGet(GACHA_KEY)));
    if (uid) candidates.push(parseObj(lsGet(GACHA_KEY + ':' + uid)));
    if (state.profile) candidates.push(parseObj(state.profile.gacha_state));
    var best = null;
    candidates.forEach(function (c) {
      if (!c || numOrNull(c.gems) == null) return;
      /* 古いローカル表示で新しいサーバー残高を隠さない（同版なら先の候補を優先） */
      if (!best || (numOrNull(c.updatedAt) || 0) > (numOrNull(best.updatedAt) || 0)) best = c;
    });
    if (best) return numOrNull(best.gems);
    if (state.profile && typeof state.profile.coins === 'number') return state.profile.coins;
    return 1000; /* ログイン済みでまだデータが無い＝初期コイン */
  }
  function notifyCoinsChanged() {
    try {
      window.dispatchEvent(new CustomEvent('hub-coins-changed', { detail: { coins: getCoinBalance() } }));
    } catch (e) { /* noop */ }
  }

  /* 現在展開中のデータを、指定ユーザーの保存先へ退避する */
  function stashActiveDataAs(ownerId) {
    if (!ownerId) return;
    var g = lsGet(GACHA_KEY), eq = lsGet(EQUIP_KEY);
    if (g != null) lsSet(GACHA_KEY + ':' + ownerId, g);
    if (eq != null) lsSet(EQUIP_KEY + ':' + ownerId, eq);
  }
  function stashActiveData() {
    var owner = lsGet(OWNER_KEY);
    /* 別タブで別ユーザーへ切り替わっていたら、展開中データはその人のもの。
       自分の保存先へ退避して他人のコイン・所持を混ぜない。 */
    if (activeDataUser && owner && owner !== activeDataUser) return;
    stashActiveDataAs(activeDataUser || owner);
  }
  /* 指定ユーザーのデータを展開する。serverState があれば新しい方を採用しつつ、
     使用済みコード・ログボ等は両方からマージして巻き戻らないようにする。 */
  function activateLocalData(userId, serverGacha, serverEquip, snapshotGacha, snapshotEquip) {
    userId = userId || dataUserId();
    if (!userId) return null;
    var owner = lsGet(OWNER_KEY);
    /* 旧キャッシュでは所有者が名前で記録されていることがある。本人なら引き継ぐ */
    var ownerIsSelf = owner === userId ||
      !!(owner && state.user && state.user.id === userId && state.profile && owner === state.profile.name);
    if (activeDataUser && activeDataUser !== userId) stashActiveData();
    else if (owner && !ownerIsSelf) stashActiveDataAs(owner);
    var localG = lsGet(GACHA_KEY + ':' + userId);
    var localEq = lsGet(EQUIP_KEY + ':' + userId);
    if (localG == null && ownerIsSelf && owner !== userId) localG = lsGet(GACHA_KEY + ':' + owner);
    if (localEq == null && ownerIsSelf && owner !== userId) localEq = lsGet(EQUIP_KEY + ':' + owner);
    /* 初回ログイン時は、既存のローカルデータをそのユーザーのものとして引き継ぐ。
       ただし展開中データの所有者が別人だと分かっている場合は引き継がない
       （前ユーザーのコイン・使用済みコードが次ユーザーへ移るのを防ぐ）。 */
    /* デモは実データ（所有者不明の旧データ含む）を引き継がない */
    var canInherit = userId !== 'demo' &&
      (!activeDataUser || activeDataUser === userId) && (!owner || ownerIsSelf);
    if (localG == null && canInherit) localG = lsGet(GACHA_KEY);
    if (localEq == null && canInherit) localEq = lsGet(EQUIP_KEY);
    serverGacha = parseObj(serverGacha);
    serverEquip = parseObj(serverEquip);
    /* 初期化前のサーバーデータは復活させない */
    if (serverGacha && (numOrNull(serverGacha.updatedAt) || 0) < (window.__HUB_RESET_AT || 0)) { serverGacha = null; serverEquip = null; }
    var localObj = parseObj(localG);
    var serverObj = serverGacha;
    var snapshotObj = parseObj(snapshotGacha);
    var chosenObj = null, otherObj = null, choseServer = false, deltaMerged = false;
    /* 前回知っていたサーバー状態から、ローカルとサーバーの両方が進んでいたら
       増減分を両方反映する（片方の残高・チケットをもう片方で消さない） */
    if (localObj && serverObj && snapshotObj &&
        JSON.stringify(localObj) !== JSON.stringify(snapshotObj) &&
        JSON.stringify(serverObj) !== JSON.stringify(snapshotObj)) {
      chosenObj = mergeGachaDelta(serverObj, localObj, snapshotObj);
      if (chosenObj) { deltaMerged = true; choseServer = true; }
    }
    if (!chosenObj) {
      chosenObj = localObj; otherObj = serverObj;
      if (serverObj && (!localObj || (numOrNull(serverObj.updatedAt) || 0) >= (numOrNull(localObj.updatedAt) || 0))) {
        chosenObj = cloneObj(serverObj); otherObj = localObj; choseServer = true;
      } else if (localObj) {
        chosenObj = cloneObj(localObj);
      }
    }
    var merged = deltaMerged;
    if (chosenObj && otherObj) {
      if (mergeProtectedGacha(chosenObj, otherObj)) merged = true;
    } else if (chosenObj) {
      if (mergeProtectedGacha(chosenObj, null)) merged = true;
    }
    if (chosenObj && merged) {
      /* マージ結果が次回同期でサーバーへ渡るよう、両者より少しだけ新しくする */
      chosenObj.updatedAt = Math.max(numOrNull(chosenObj.updatedAt) || 0,
        (otherObj && numOrNull(otherObj.updatedAt)) || 0,
        (serverObj && numOrNull(serverObj.updatedAt)) || 0,
        (localObj && numOrNull(localObj.updatedAt)) || 0) + 1;
    }
    var chosenG = chosenObj ? JSON.stringify(chosenObj) : localG;
    var chosenEq = localEq;
    if (serverEquip && (choseServer || chosenEq == null)) {
      /* 装備は版番号を持たない。ローカルに無ければサーバー装備を消さずに使う。
         三方向マージ時は、ローカル装備が前回から変わっていなければサーバー側を取る */
      var localEqObj = parseObj(localEq), snapEqObj = parseObj(snapshotEquip);
      if (!deltaMerged || !localEqObj || JSON.stringify(localEqObj) === JSON.stringify(snapEqObj)) {
        chosenEq = JSON.stringify(serverEquip);
      }
    }
    lsSet(GACHA_KEY, chosenG);
    lsSet(EQUIP_KEY, chosenEq);
    if (chosenG != null) lsSet(GACHA_KEY + ':' + userId, chosenG);
    if (chosenEq != null) lsSet(EQUIP_KEY + ':' + userId, chosenEq);
    lsSet(OWNER_KEY, userId);
    activeDataUser = userId;
    notifyCoinsChanged();
    /* 前回の同期失敗でサーバーへ届いていないローカル進捗も、ここで送り直す */
    var localAhead = !!(localObj && (!serverObj ||
      (numOrNull(localObj.updatedAt) || 0) > (numOrNull(serverObj.updatedAt) || 0)));
    if ((merged || localAhead) && state.user && state.user.id === userId && state.profile) {
      setTimeout(function () { queueSyncGachaState(); }, 0);
    }
    return userId;
  }
  function clearActiveData() {
    stashActiveData();
    var owner = lsGet(OWNER_KEY);
    /* 別タブで別ユーザーが展開中なら、その人の展開中データを消さない */
    if (!owner || !activeDataUser || owner === activeDataUser) {
      lsSet(GACHA_KEY, null);
      lsSet(EQUIP_KEY, null);
      lsSet(OWNER_KEY, null);
    }
    activeDataUser = null;
    notifyCoinsChanged();
  }
  var syncTimer = null;
  var syncDirty = false;   /* サーバーへ未送信の変更があるか（ログアウト時の待ち判定） */
  var syncInFlight = 0;
  var syncChain = Promise.resolve(true); /* 同期を直列化し、古い送信が後から上書きしないようにする */
  var syncRetryTimer = null, syncRetryCount = 0;
  var pendingSyncState = null, pendingSyncUid = null; /* localStorage 保存に失敗した状態をメモリから送るための控え（所有者付き） */
  function scheduleSyncRetry(uid) {
    if (syncRetryTimer || syncRetryCount >= 5) return;
    var delay = Math.min(30000, 2000 * Math.pow(2, syncRetryCount));
    syncRetryCount++;
    syncRetryTimer = setTimeout(function () {
      syncRetryTimer = null;
      if (state.user && state.user.id === uid && state.profile) syncGachaState();
    }, delay);
  }
  /* ガチャ／装備の現在状態を profiles へ保存。
     送信直前にサーバーの最新状態を取り直してマージしてから送るので、別端末・別タブで
     進んだ残高・チケット・天井・所持・使用済みコード・ログボを、古いローカル状態で
     巻き戻すことはない。取得に失敗した場合は送らず、ローカルを残して再試行する。 */
  function syncGachaState() {
    if (DEMO_LOGIN || !state.user || !state.profile) return Promise.resolve(false);
    var uid = state.user.id;
    syncInFlight++;
    var run = syncChain.then(function () { return syncGachaStateOnce(uid); });
    syncChain = run.catch(function () { return false; });
    return run.then(function (ok) {
      syncInFlight--;
      if (ok && !syncTimer) syncDirty = false;
      return ok;
    }, function () { syncInFlight--; return false; });
  }
  function syncGachaStateOnce(uid) {
    if (DEMO_LOGIN || !state.user || state.user.id !== uid || !state.profile) return Promise.resolve(false);
    var knownGacha = parseObj(state.profile.gacha_state);
    var knownEquip = parseObj(state.profile.equip_state);
    var owner = lsGet(OWNER_KEY);
    var ownsActive = !owner || owner === uid;
    if (ownsActive) stashActiveData();
    /* 展開中データが別ユーザーのものなら、自分の退避分だけを読む */
    var g = parseObj(lsGet(ownsActive ? GACHA_KEY : GACHA_KEY + ':' + uid));
    var eq = parseObj(lsGet(ownsActive ? EQUIP_KEY : EQUIP_KEY + ':' + uid));
    if (pendingSyncState && pendingSyncUid === uid && (numOrNull(pendingSyncState.updatedAt) || 0) > ((g && numOrNull(g.updatedAt)) || 0)) {
      g = cloneObj(pendingSyncState);
    }
    /* ガチャ状態が無く装備だけ変わった場合も、既知／最新サーバー状態を土台に同期する */
    if (!g) g = knownGacha ? cloneObj(knownGacha) : { updatedAt: 0 };
    var gemsBefore = numOrNull(g.gems);
    return getClient().from('profiles')
      .select('gacha_state,equip_state,coins,last_free_gacha').eq('id', uid).maybeSingle()
      .then(function (res) {
        if (res.error || !res.data) throw (res.error || new Error('profile not found'));
        var row = res.data;
        var latest = parseObj(row.gacha_state);
        var latestEquip = parseObj(row.equip_state);
        if (latest && (numOrNull(latest.updatedAt) || 0) < (window.__HUB_RESET_AT || 0)) latest = null;
        if (latest) {
          var delta = null;
          if (knownGacha &&
              JSON.stringify(latest) !== JSON.stringify(knownGacha) &&
              JSON.stringify(g) !== JSON.stringify(knownGacha)) {
            delta = mergeGachaDelta(latest, g, knownGacha);
          }
          if (delta) g = delta;
          else mergeProtectedGacha(g, latest);
        } else if ((numOrNull(g.updatedAt) || 0) === 0 && numOrNull(row.coins) != null) {
          /* gacha_state が無い旧形式: coins 列を初期値1000で上書きしない */
          g.gems = numOrNull(row.coins);
        }
        if (typeof row.last_free_gacha === 'string') {
          mergeProtectedGacha(g, { lastFreeDate: row.last_free_gacha });
        }
        /* 装備: ローカルで変えていなければサーバーの新しい装備を採用し、
           ローカルで変えた場合だけそれを送る（無変更の古い装備で上書きしない） */
        if (latestEquip && (!eq || JSON.stringify(eq) === JSON.stringify(knownEquip))) {
          eq = latestEquip;
        }
        if (latest && JSON.stringify(g) !== JSON.stringify(latest)) {
          g.updatedAt = Math.max(numOrNull(g.updatedAt) || 0, (numOrNull(latest.updatedAt) || 0) + 1);
        }
        /* マージ結果をローカルへ戻す（別ユーザーの展開中データには触らない） */
        if (ownsActive) { lsSet(GACHA_KEY, JSON.stringify(g)); if (eq) lsSet(EQUIP_KEY, JSON.stringify(eq)); }
        lsSet(GACHA_KEY + ':' + uid, JSON.stringify(g));
        if (eq) lsSet(EQUIP_KEY + ':' + uid, JSON.stringify(eq));
        if (numOrNull(g.gems) !== gemsBefore) notifyCoinsChanged();
        var patch = { gacha_state: g, equip_state: eq, last_free_gacha: g.lastFreeDate || null };
        if (numOrNull(g.gems) != null) patch.coins = numOrNull(g.gems);
        var unchanged = latest &&
          JSON.stringify(g) === JSON.stringify(latest) &&
          JSON.stringify(eq || null) === JSON.stringify(latestEquip || null) &&
          (patch.coins === undefined || patch.coins === row.coins) &&
          patch.last_free_gacha === (row.last_free_gacha || null);
        if (unchanged) {
          if (state.user && state.user.id === uid && state.profile) {
            state.profile = Object.assign({}, state.profile, patch);
          }
          syncRetryCount = 0;
          if (pendingSyncState && pendingSyncUid === uid && (numOrNull(pendingSyncState.updatedAt) || 0) <= (numOrNull(g.updatedAt) || 0)) { pendingSyncState = null; pendingSyncUid = null; }
          return true;
        }
        return getClient().from('profiles').update(patch).eq('id', uid)
          .then(function (res2) {
            if (res2.error) throw res2.error;
            syncRetryCount = 0;
            if (pendingSyncState && pendingSyncUid === uid && (numOrNull(pendingSyncState.updatedAt) || 0) <= (numOrNull(g.updatedAt) || 0)) { pendingSyncState = null; pendingSyncUid = null; }
            if (state.user && state.user.id === uid && state.profile) {
              state.profile = Object.assign({}, state.profile, patch);
            }
            notifyCoinsChanged();
            return true;
          });
      })
      .catch(function () { scheduleSyncRetry(uid); return false; });
  }
  function queueSyncGachaState(stateObj) {
    syncDirty = true;
    if (stateObj && typeof stateObj === 'object' && !Array.isArray(stateObj)) {
      pendingSyncState = cloneObj(stateObj);
      pendingSyncUid = activeDataUser || lsGet(OWNER_KEY) || dataUserId();
    }
    stashActiveData();
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncTimer = null; syncGachaState(); }, 800);
  }

  function fetchProfile() {
    if (!state.user) { state.profile = null; cacheProfile(); return Promise.resolve(null); }
    var uid = state.user.id;
    /* 前回知っていたサーバー状態を控え、ローカルとサーバーが両方進んでいたら
       activateLocalData の三方向マージで増減分を両方反映できるようにする */
    var prevGacha = (state.profile && state.profile.id === uid) ? parseObj(state.profile.gacha_state) : null;
    var prevEquip = (state.profile && state.profile.id === uid) ? parseObj(state.profile.equip_state) : null;
    return getClient().from('profiles').select('*').eq('id', uid).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        if (res.data) {
          state.profile = res.data; cacheProfile();
          var serverGacha = parseObj(res.data.gacha_state);
          if (!serverGacha && (numOrNull(res.data.coins) != null || res.data.last_free_gacha)) {
            /* gacha_state が無い旧形式アカウント: coins／無料日を引き継ぐ */
            serverGacha = { gems: numOrNull(res.data.coins) != null ? numOrNull(res.data.coins) : 1000,
                            lastFreeDate: typeof res.data.last_free_gacha === 'string' ? res.data.last_free_gacha : null,
                            updatedAt: 0 };
          }
          activateLocalData(uid, serverGacha, res.data.equip_state, prevGacha, prevEquip);
          return res.data;
        }
        // トリガーが未設定でも動くよう、無ければクライアント側で作る
        var name = (state.user.user_metadata && state.user.user_metadata.name) || 'プレイヤー';
        return getClient().from('profiles')
          .insert({ id: state.user.id, name: name, coins: 1000, icons: [], selected_icon: null })
          .select().single()
          .then(function (res2) {
            if (res2.error) throw res2.error;
            state.profile = res2.data; cacheProfile(); activateLocalData(state.user.id, null, null); return res2.data;
          });
      });
  }

  function saveProfile(patch) {
    if (DEMO_LOGIN && state.profile) {
      state.profile = Object.assign({}, state.profile, patch);
      emit();
      return Promise.resolve(state.profile);
    }
    if (!state.user || !state.profile) return Promise.reject(new Error('ログインしていません'));
    return getClient().from('profiles').update(patch).eq('id', state.user.id).select().single()
      .then(function (res) {
        if (res.error) throw res.error;
        state.profile = res.data; cacheProfile(); emit();
        return res.data;
      });
  }

  function validate(name, password) {
    name = String(name || '').trim();
    if (!name) throw new Error('名前を入力してください');
    if (name.length > 20) throw new Error('名前は20文字までにしてください');
    if (!password || password.length < 6) throw new Error('パスワードは6文字以上にしてください');
    return name;
  }

  /* validate の例外も含め、必ず Promise の reject として返す
     （同期例外だと呼び出し側の .catch に届かず、ボタンが無反応に見える）。
     タイムアウトで呼び出し側へ失敗を返した後も裏の処理は監視し続け、
     後から成功したら成功として扱う（表示更新＋結果通知＋
     hub-auth-success イベントでモーダル／コインバナー側も追従させる）。 */
  function notifyAuthSuccess(late) {
    emit();
    try {
      window.dispatchEvent(new CustomEvent('hub-auth-success', { detail: { late: !!late } }));
    } catch (e) { /* noop */ }
    if (late) {
      panelMessage = 'ログインしました';
      renderPanel();
      try { if (window.HubAvatar && HubAvatar.toast) HubAvatar.toast('ログインしました'); } catch (e) { /* noop */ }
    }
  }
  function runAuth(opFn) {
    var timedOut = false;
    var op = Promise.resolve().then(opFn).then(function () { return state; });
    op.then(function () { notifyAuthSuccess(timedOut); }, function () { /* 失敗は呼び出し側へ */ });
    return withTimeout(op, 25000).catch(function (e) {
      if (e && e.isTimeout) timedOut = true;
      throw new Error(friendlyError(e));
    });
  }
  function signUp(name, password) {
    return runAuth(function () {
      name = validate(name, password);
      return loadSupabase().then(function () {
        return getClient().auth.signUp({
          email: nameToEmail(name),
          password: password,
          options: { data: { name: name } }
        });
      }).then(function (res) {
        if (res.error) throw res.error;
        if (!res.data.session) {
          throw new Error('アカウントは作られましたが、メール確認が有効なためログインできません。Supabaseダッシュボードで「Confirm email」をオフにしてください');
        }
        state.user = res.data.user;
        state.sessionKnown = true;
        return fetchProfile().catch(function () { state.profile = null; activateLocalData(state.user.id, null, null); });
      });
    });
  }

  function signIn(name, password) {
    return runAuth(function () {
      name = validate(name, password);
      return loadSupabase().then(function () {
        return getClient().auth.signInWithPassword({ email: nameToEmail(name), password: password });
      }).then(function (res) {
        if (res.error) throw res.error;
        state.user = res.data.user;
        state.sessionKnown = true;
        return fetchProfile().catch(function () { state.profile = null; activateLocalData(state.user.id, null, null); });
      });
    });
  }

  function clearSessionLocal() {
    if (syncRetryTimer) { clearTimeout(syncRetryTimer); syncRetryTimer = null; }
    syncRetryCount = 0;
    clearActiveData();
    state.user = null; state.profile = null; state.sessionKnown = true;
    cacheProfile(); emit();
  }
  function signOut() {
    if (DEMO_LOGIN) {
      /* デモ終了: demoパラメータを外して通常状態に戻す */
      try {
        var url = new URL(location.href);
        url.searchParams.delete('demo');
        location.href = url.toString();
      } catch (e) { state.user = null; state.profile = null; emit(); }
      return Promise.resolve();
    }
    /* 未送信の同期を流さない: 予約済み・送信中の同期があれば完了を待つ。
       同期に失敗してもログアウト自体は進めるが、理由を呼び出し側へ返して
       表示させる。データはユーザー別ローカル保存に残るので次回ログインで
       マージされる（pendingSyncState も所有者付きで残す）。 */
    var syncFailed = false;
    var flush = Promise.resolve(true);
    if (state.user && state.profile && (syncDirty || syncInFlight > 0 || pendingSyncState)) {
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
      flush = withTimeout(syncGachaState(), 10000).catch(function () { return false; });
    }
    return flush.then(function (ok) {
      syncFailed = !ok;
      var timedOut = false;
      var op = loadSupabase().then(function () { return getClient().auth.signOut(); })
        .then(function (res) { if (res && res.error) throw res.error; });
      /* タイムアウト後に裏でログアウトが完了したら、その時点で表示も合わせる */
      op.then(function () {
        if (timedOut && state.user) {
          clearSessionLocal();
          try { if (window.HubAvatar && HubAvatar.toast) HubAvatar.toast('ログアウトしました'); } catch (e) { /* noop */ }
        }
      }, function () { /* noop */ });
      return withTimeout(op, 15000).catch(function (e) {
        if (e && e.isTimeout) timedOut = true;
        throw new Error(friendlyError(e));
      });
    }).then(function () {
      if (!syncFailed) { pendingSyncState = null; pendingSyncUid = null; syncDirty = false; }
      clearSessionLocal();
      if (syncFailed) {
        throw new Error('ログアウトしましたが、データの同期に失敗しました。データはこの端末に残っているので、次回ログイン時に同期されます');
      }
    });
  }

  var initPromise = null;
  var authListenerRegistered = false;
  /* 認証変化の監視は初期化の成否によらず一度だけ登録する。
     別タブでのログアウト／ユーザー切替や、開いたままのセッション失効を
     onChange 経由で各画面（ガチャのガード等）へ伝えるため。 */
  function ensureAuthListener() {
    if (DEMO_LOGIN || authListenerRegistered) return;
    loadSupabase().then(function () {
      if (authListenerRegistered) return;
      authListenerRegistered = true;
      getClient().auth.onAuthStateChange(function (_event, session) {
        var nextUser = (session && session.user) || null;
        if (!nextUser && _event === 'SIGNED_OUT' && !state.user) {
          state.sessionKnown = true; emit(); return;
        }
        if ((nextUser && nextUser.id) !== (state.user && state.user.id)) {
          state.user = nextUser;
          state.sessionKnown = true;
          if (!nextUser) {
            /* ログアウト／失効: 展開中データを退避してから未ログイン表示へ */
            clearActiveData();
            state.profile = null; cacheProfile(); emit();
            return;
          }
          withTimeout(fetchProfile(), 8000)
            .catch(function () { state.profile = null; if (state.user) activateLocalData(state.user.id, null, null); })
            .then(emit);
        }
      });
    }).catch(function () { /* 次回 init で再試行 */ });
  }
  function init() {
    if (initPromise) {
      /* 別タブでユーザーが切り替わっていたら、古い結果を使い回さず再確認する */
      var cached = getCachedProfile();
      var cachedId = DEMO_LOGIN ? 'demo' : (cached && cached.id) || null;
      var knownId = (state.user && state.user.id) || null;
      if (state.loading || cachedId === knownId) return initPromise;
      initPromise = null;
    }
    initPromise = initOnce();
    return initPromise;
  }
  function initOnce() {
    if (DEMO_LOGIN) {
      state.user = { id: 'demo', user_metadata: { name: 'デモ' } };
      state.profile = demoProfile();
      state.sessionKnown = true;
      activateLocalData('demo', null, null);
      state.loading = false;
      emit();
      return Promise.resolve(state);
    }
    ensureAuthListener();
    /* セッション確認やプロフィール取得が返ってこないと、呼び出し側が
       「ログインを確認中」のまま固まるため、必ず時間切れで終わらせる。
       ただしタイムアウトは「未ログイン確定」ではないので、その場合は
       initPromise を破棄して次回 init() で再確認できるようにする
       （sessionKnown=false のまま返す。ガチャ側の確認待ち10秒と合わせ、
       セッション確認は9秒で打ち切る）。 */
    var sessionChecked = false;
    return withTimeout(loadSupabase().then(function () {
      return getClient().auth.getSession();
    }), 9000).then(function (res) {
      sessionChecked = true;
      state.sessionKnown = true;
      state.user = (res.data && res.data.session && res.data.session.user) || null;
      if (!state.user) {
        /* セッション失効・別タブログアウト後: キャッシュ表示を残さない */
        clearActiveData();
        state.profile = null; cacheProfile();
        return null;
      }
      return withTimeout(fetchProfile(), 8000).catch(function () { state.profile = null; if (state.user) activateLocalData(state.user.id, null, null); });
    }).then(function () {
      state.loading = false; emit();
      if (!sessionChecked || (state.user && !state.profile)) initPromise = null;
      return state;
    }).catch(function () {
      state.loading = false; emit();
      initPromise = null; /* タイムアウト後は再確認できるようにする */
      return state;
    });
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* オンラインゲーム終了時のコイン配布。ガチャのコイン（gems）へ加算しSupabaseへ同期する。
     awardId で二重加算を防ぐ。未ログイン時は加算しない。 */
  /* 現在ユーザーのガチャ状態を読み書きする。展開中データが別ユーザーのものなら
     自分の退避分だけを触り、他人の状態へ加算・上書きしない。 */
  function readOwnGacha() {
    var uid = DEMO_LOGIN ? 'demo' : (state.user && state.user.id) || activeDataUser || dataUserId();
    var owner = lsGet(OWNER_KEY);
    var ownsActive = !owner || owner === uid;
    var g = parseObj(lsGet(ownsActive ? GACHA_KEY : GACHA_KEY + ':' + uid));
    if (!g && uid) g = parseObj(lsGet(GACHA_KEY + ':' + uid));
    return { uid: uid, ownsActive: ownsActive, g: g };
  }
  function writeOwnGacha(ctx, g) {
    if (ctx.ownsActive) lsSet(GACHA_KEY, JSON.stringify(g));
    if (ctx.uid) lsSet(GACHA_KEY + ':' + ctx.uid, JSON.stringify(g));
    notifyCoinsChanged();
  }
  function applyCoinAward(amount, awardId) {
    var ctx = readOwnGacha();
    var g = ctx.g;
    if (!g) g = { gems: 1000, pity: 0, shards: 0, tickets: 0, usedCodes: [], own: {}, log: [], total: 0, mute: false, lastFreeDate: null, loginBonus: { lastDate: null, streak: 0 }, coinAwards: [], updatedAt: 0 };
    /* 既知のサーバー状態を先に取り込む（別端末で配布済みなら二重加算しない。
       古いローカル残高へ加算して新しいサーバー残高を巻き戻すことも防ぐ） */
    if (state.profile) {
      mergeProtectedGacha(g, parseObj(state.profile.gacha_state));
      if (typeof state.profile.last_free_gacha === 'string') {
        mergeProtectedGacha(g, { lastFreeDate: state.profile.last_free_gacha });
      }
    }
    /* 旧初期値30000の強制リセットは撤去（正当に貯めたコインを更新で減らさない） */
    if (numOrNull(g.gems) == null) g.gems = 1000;
    if (!Array.isArray(g.coinAwards)) g.coinAwards = [];
    if (awardId && g.coinAwards.indexOf(awardId) >= 0) return 'already';
    g.gems = numOrNull(g.gems) + amount;
    if (awardId) g.coinAwards.push(awardId); /* 切り捨てると古い配布が再加算されうるので残す */
    g.updatedAt = Math.max(Date.now(), (numOrNull(g.updatedAt) || 0) + 1);
    mergeProtectedGacha(g, null);
    writeOwnGacha(ctx, g);
    return true;
  }
  /* profiles.coins 側で増減した分（デイリー・旧アイコンガチャ）を gems へも反映する。
     反映しないと次回同期で coins が gems へ戻り、増減が巻き戻ってしまう。 */
  function applyGemsDelta(delta) {
    if (!delta) return;
    var ctx = readOwnGacha();
    var g = ctx.g;
    if (!g) g = { gems: (state.profile && numOrNull(state.profile.coins)) || 1000, pity: 0, shards: 0, tickets: 0, usedCodes: [], own: {}, log: [], total: 0, mute: false, lastFreeDate: null, loginBonus: { lastDate: null, streak: 0 }, coinAwards: [], updatedAt: 0 };
    if (state.profile) mergeProtectedGacha(g, parseObj(state.profile.gacha_state));
    if (numOrNull(g.gems) == null) g.gems = (state.profile && numOrNull(state.profile.coins)) || 1000;
    g.gems = Math.max(0, numOrNull(g.gems) + delta);
    g.updatedAt = Math.max(Date.now(), (numOrNull(g.updatedAt) || 0) + 1);
    mergeProtectedGacha(g, null);
    writeOwnGacha(ctx, g);
    if (!DEMO_LOGIN) queueSyncGachaState(g);
  }
  function addCoins(amount, awardId) {
    amount = Number(amount);
    if ([10, 50, 100, 150, 200, 250].indexOf(amount) < 0) /* 10はファイブボンバー失敗時 */ return Promise.resolve(false);
    return init().then(function () {
      if (DEMO_LOGIN) { activateLocalData('demo', null, null); return !!applyCoinAward(amount, awardId); }
      if (!state.user) return false; /* 未ログインは対象外 */
      var ready = state.profile ? Promise.resolve() : fetchProfile().catch(function () { return null; });
      return ready.then(function () {
        if (!state.profile) return false;
        var applied = applyCoinAward(amount, awardId);
        if (!applied) return false;
        if (applied === 'already') return true; /* 配布済み＝受取成功として扱う */
        /* ローカル加算が済めば受取成功。サーバー同期が失敗しても
           再試行タイマーと次回ログイン時のマージで送られるため、
           ここで失敗扱いにして二重加算の余地を作らない。 */
        return syncGachaState().then(function () { return true; });
      });
    }).catch(function () { return false; });
  }

  function claimDaily() {
    if (!state.profile) return Promise.reject(new Error('ログインしてください'));
    /* 別端末で受け取り済み・残高が進んでいたら、古い表示で二重に受け取らない */
    var ready = DEMO_LOGIN ? Promise.resolve() : fetchProfile();
    return ready.then(function () {
      if (!state.profile) throw new Error('ログインしてください');
      if (clampDateKey(state.profile.last_daily_claim) === todayKey()) {
        throw new Error('今日のデイリーコインはもう受け取り済みです');
      }
      var balance = getCoinBalance();
      if (balance == null) balance = state.profile.coins || 0;
      return saveProfile({
        coins: balance + DAILY_COINS,
        last_daily_claim: todayKey()
      }).then(function (profile) {
        applyGemsDelta(DAILY_COINS);
        return profile;
      });
    });
  }

  function rollIcon(forcedRarity) {
    var roll = Math.random() * 100;
    var rarity = 'N', acc = 0;
    ['SSR', 'SR', 'R', 'N'].forEach(function (r) {
      if (rarity === 'N' && roll >= acc && roll < acc + RARITY_RATE[r]) rarity = r;
      acc += RARITY_RATE[r];
    });
    if (forcedRarity && RARITY_RATE[forcedRarity]) rarity = forcedRarity;
    // 上の判定でNに落ちた場合も含め、rarityで絞ってランダムに1つ
    var pool = ICONS.filter(function (i) { return i.rarity === rarity; });
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function drawGacha() {
    if (!state.profile) return Promise.reject(new Error('ログインしてください'));
    /* 最新の残高・所持アイコンで判定し、古い一覧で上書きしない */
    var ready = DEMO_LOGIN ? Promise.resolve() : fetchProfile();
    return ready.then(function () {
      if (!state.profile) throw new Error('ログインしてください');
      var balance = getCoinBalance();
      if (balance == null) balance = state.profile.coins || 0;
      if (balance < GACHA_COST) {
        throw new Error('コインが足りません（1回' + GACHA_COST + 'コイン）');
      }
      var icon = rollIcon();
      var owned = Array.isArray(state.profile.icons) ? state.profile.icons.slice() : [];
      var isNew = owned.indexOf(icon.id) === -1;
      if (isNew) owned.push(icon.id);
      var delta = -GACHA_COST + (isNew ? 0 : DUPLICATE_REFUND);
      var patch = { coins: balance + delta, icons: owned };
      if (!state.profile.selected_icon && isNew) patch.selected_icon = icon.id;
      return saveProfile(patch).then(function () {
        applyGemsDelta(delta);
        return { icon: icon, isNew: isNew, refund: isNew ? 0 : DUPLICATE_REFUND };
      });
    });
  }

  /* 演出デモ用。ログイン不要で、コイン消費・所持追加はしない。 */
  function demoGacha(forcedRarity) {
    return { icon: rollIcon(forcedRarity), isNew: false, refund: 0, demo: true };
  }

  function selectIcon(iconId) {
    if (!state.profile) return Promise.reject(new Error('ログインしてください'));
    var owned = state.profile.icons || [];
    if (iconId && owned.indexOf(iconId) === -1) return Promise.reject(new Error('持っていないアイコンです'));
    return saveProfile({ selected_icon: iconId || null });
  }

  /* 丸アバター表示。選択中アイコンがあればキャラ、無ければ名前の頭文字。 */
  function avatarHTML(profile, size) {
    size = size || 48;
    var icon = profile && profile.selected_icon ? iconById[profile.selected_icon] : null;
    if (icon) {
      return '<span class="gh-avatar" title="' + escapeHtml(icon.name) + '" style="display:inline-grid;place-items:center;' +
        'width:' + size + 'px;height:' + size + 'px;border-radius:50%;font-size:' + Math.round(size * 0.58) + 'px;line-height:1;' +
        'background:linear-gradient(160deg,' + icon.c1 + ',' + icon.c2 + ');' +
        'border:2px solid rgba(255,255,255,.75);box-shadow:0 4px 10px rgba(0,0,0,.35);overflow:hidden">' + iconFaceHTML(icon) + '</span>';
    }
    var initial = profile && profile.name ? Array.from(profile.name)[0] : '?';
    return '<span class="gh-avatar" style="display:inline-grid;place-items:center;' +
      'width:' + size + 'px;height:' + size + 'px;border-radius:50%;font-size:' + Math.round(size * 0.46) + 'px;font-weight:800;color:#fff;line-height:1;box-sizing:border-box;padding-bottom:.06em;' +
      'background:#4361ee;border:2px solid rgba(255,255,255,.75);' +
      'box-shadow:0 4px 10px rgba(0,0,0,.35)">' + escapeHtml(initial) + '</span>';
  }

  /* ---------- ガチャSE（WebAudio） ---------- */
  var audioCtx = null;
  function ensureAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function tone(freq, delay, duration, volume, type, slideTo) {
    var ctx = ensureAudio(); if (!ctx) return;
    try {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var t = ctx.currentTime + (delay || 0);
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume || 0.14, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + duration + 0.05);
    } catch (e) { /* 音が出なくても進行する */ }
  }
  function noiseBurst(delay, duration, volume, filterFreq) {
    var ctx = ensureAudio(); if (!ctx) return;
    try {
      var len = Math.max(1, Math.floor(ctx.sampleRate * duration));
      var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource(); src.buffer = buffer;
      var filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = filterFreq || 1800; filter.Q.value = 0.7;
      var gain = ctx.createGain();
      var t = ctx.currentTime + (delay || 0);
      gain.gain.setValueAtTime(volume || 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(t);
    } catch (e) { /* noop */ }
  }
  function playCrankSE() {
    // ハンドルを回すカチカチ音＋マシン内のカプセルが転がる音
    for (var i = 0; i < 9; i++) {
      noiseBurst(i * 0.105, 0.045, 0.1, 1500 + (i % 3) * 500);
      tone(340 + (i % 4) * 70, i * 0.105, 0.06, 0.05, 'square');
    }
    [0.15, 0.38, 0.62, 0.84].forEach(function (d) { noiseBurst(d, 0.16, 0.06, 700); });
    tone(190, 0.92, 0.16, 0.12, 'sine', 110); // 排出口に落ちる音
  }
  function playRollSE() {
    tone(520, 0, 0.55, 0.04, 'sine', 240);
    [0.42, 0.66, 0.84].forEach(function (d, i) {
      tone(105 - i * 12, d, 0.18, 0.2 - i * 0.05, 'sine', 52);
      noiseBurst(d, 0.1, 0.07, 480);
    });
  }
  function playChargeSE() {
    // 溜め：低い唸りから高音へ上がっていく
    tone(140, 0, 0.9, 0.07, 'sawtooth', 880);
    tone(280, 0.1, 0.8, 0.04, 'triangle', 1320);
    [0.3, 0.5, 0.68, 0.82].forEach(function (d, i) {
      noiseBurst(d, 0.06, 0.05 + i * 0.02, 3000 + i * 700);
    });
  }
  function playPromoteSE() {
    // 昇格：きらめく上昇アルペジオ（SRかSSRかは区別しない）
    noiseBurst(0, 0.4, 0.12, 3800);
    [784, 988, 1175, 1568, 1976, 2637].forEach(function (f, i) {
      tone(f, i * 0.075, 0.42, 0.11, 'triangle');
      tone(f * 2, i * 0.075 + 0.03, 0.26, 0.035, 'sine');
    });
    tone(1568, 0.48, 0.55, 0.1, 'sine');
  }
  function playSE(rarity) {
    var notes = {
      N: [523, 659, 784],
      R: [523, 659, 784, 1047],
      SR: [523, 659, 784, 1047, 1319, 1568],
      SSR: [392, 523, 659, 784, 1047, 1319, 1568, 2093]
    }[rarity] || [523];
    noiseBurst(0, rarity === 'SSR' ? 0.72 : 0.42, rarity === 'N' ? 0.08 : 0.16, rarity === 'SSR' ? 3200 : 2100);
    tone(rarity === 'SSR' ? 72 : 96, 0, 0.55, rarity === 'N' ? 0.13 : 0.24, 'sine', 42);
    notes.forEach(function (freq, i) {
      tone(freq, 0.04 + i * (rarity === 'SSR' ? 0.085 : 0.1), 0.48, 0.15, rarity === 'N' ? 'sine' : 'triangle');
      if (rarity === 'SR' || rarity === 'SSR') tone(freq * 2, 0.08 + i * 0.085, 0.3, 0.045, 'sine');
    });
    if (rarity === 'SSR') {
      [0.72, 0.86, 1.0].forEach(function (d) { noiseBurst(d, 0.16, 0.1, 4200); });
      [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(f, 0.76 + i * 0.09, 0.65, 0.12, 'triangle'); });
    }
  }

  /* ---------- ガチャ全画面演出（動画方式） ----------
     レア度に応じた動画（N/R=normal、SR=sr、SSR=ssr）を全画面再生し、
     終了（またはタップスキップ）後にキャラ・レア度・名前を大きく表示する。
     動画が読み込めない場合は従来のCSS演出（マシン→排出→溜め→昇格→開封）にフォールバック。
     キャラ名やレア度クラスは表示の瞬間に初めてDOMへ入れる。 */
  var moviePlaying = false;
  /* 動画はトップページ表示後に先読みしておき、同じ要素を使い回す。
     初回クリックで読み込み待ちになっても、CSS演出へ勝手に確定しないための土台。 */
  var gachaVideoPool = {};
  function pooledGachaVideo(videoFile) {
    var v = gachaVideoPool[videoFile];
    if (!v) {
      v = document.createElement('video');
      v.className = 'gh-movie-video';
      v.src = SCRIPT_BASE + videoFile;
      v.playsInline = true;
      v.muted = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.preload = 'auto';
      gachaVideoPool[videoFile] = v;
    }
    return v;
  }
  var gachaPreloadStarted = false;
  function preloadGachaVideos() {
    if (gachaPreloadStarted) return;
    gachaPreloadStarted = true;
    var start = function () {
      ['gacha/normal.mp4', 'gacha/sr.mp4', 'gacha/ssr.mp4'].forEach(function (f) {
        var v = pooledGachaVideo(f);
        v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
        v.setAttribute('aria-hidden', 'true');
        if (!v.parentNode) document.body.appendChild(v);
        try { v.load(); } catch (e) {}
      });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 2500 });
    else setTimeout(start, 800);
  }
  function playGachaMovie(result) {
    if (moviePlaying) return Promise.resolve();
    moviePlaying = true;
    ensureAudio();
    return new Promise(function (resolve) {
      var icon = result.icon;
      var rarity = icon.rarity;
      var isHigh = rarity === 'SR' || rarity === 'SSR';
      var lights = '';
      for (var li = 0; li < 7; li++) lights += '<i></i>';
      var overlay = document.createElement('div');
      overlay.className = 'gh-movie';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', 'ガチャ演出');
      overlay.innerHTML =
        '<div class="gh-movie-stage">' +
          '<div class="gh-movie-rays"></div><div class="gh-movie-pillar"></div><div class="gh-movie-ring"></div>' +
          '<div class="gh-movie-floor"></div>' +
          '<div class="gh-machine">' +
            '<div class="gh-machine-sign"><span class="gh-machine-lights">' + lights + '</span>GACHA</div>' +
            '<div class="gh-machine-dome"></div>' +
            '<div class="gh-machine-body">' +
              '<div class="gh-machine-row"><div class="gh-coin-slot"></div>' +
              '<div class="gh-knob"><i></i></div></div>' +
              '<div class="gh-machine-chute"></div>' +
            '</div>' +
          '</div>' +
          '<div class="gh-aura"></div>' +
          '<div class="gh-movie-capsule"><span class="bottom"></span><span class="top"></span><span class="seam"></span><span class="shine"></span></div>' +
          '<div class="gh-promote-text">なにか起きてる…！？</div>' +
          '<div class="gh-movie-reveal"></div>' +
        '</div>' +
        '<div class="gh-movie-particles"></div><div class="gh-movie-confetti"></div>' +
        '<div class="gh-movie-flash"></div><div class="gh-movie-skip">タップでスキップ</div>';
      /* CSSやrequestAnimationFrameに依存せず、押した瞬間に必ず全画面表示する */
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:hidden;display:grid;place-items:center;color:#fff;opacity:1;background:radial-gradient(1000px 640px at 50% 40%,rgba(67,97,238,.40),transparent 62%),linear-gradient(180deg,rgba(2,5,16,.97),rgba(5,8,24,.99));cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation';
      overlay.classList.add('show');
      /* 動画が始まるまでCSSマシンは出さない（旧演出に見える／先バレになるため）。
         読み込み中はレア度が分からない中立の溜め表示だけを出す。 */
      var stage = overlay.querySelector('.gh-movie-stage');
      stage.style.visibility = 'hidden';
      var loading = document.createElement('div');
      loading.setAttribute('aria-hidden', 'true');
      loading.style.cssText = 'position:absolute;left:50%;top:50%;width:74px;height:74px;margin:-37px 0 0 -37px;border-radius:50%;z-index:3;background:linear-gradient(180deg,#e3350d 0 46%,#1c1c28 46% 54%,#f5f5f5 54% 100%);box-shadow:0 18px 44px rgba(0,0,0,.55),0 0 44px rgba(255,255,255,.20)';
      overlay.appendChild(loading);
      if (loading.animate) {
        loading.animate(
          [{ transform: 'scale(1) rotate(-4deg)' }, { transform: 'scale(1.14) rotate(4deg)' }, { transform: 'scale(1) rotate(-4deg)' }],
          { duration: 900, iterations: Infinity, easing: 'ease-in-out' }
        );
      }
      document.body.appendChild(overlay);
      var videoFile = rarity === 'SSR' ? 'gacha/ssr.mp4' : rarity === 'SR' ? 'gacha/sr.mp4' : 'gacha/normal.mp4';
      var video = pooledGachaVideo(videoFile);
      video.removeAttribute('aria-hidden');
      video.muted = true; /* iframe内でも確実に始まるよう、まずミュートで開始 */
      video.setAttribute('muted', '');
      try { video.currentTime = 0; } catch (e) {}
      /* contain: 縦画面でも左右が切れない（余白は背景グラデーション） */
      video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:4;background:transparent;opacity:0;transition:opacity .3s ease';
      overlay.appendChild(video);
      var previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      var timers = [];
      var revealed = false;
      var finished = false;
      function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
      function clearTimers() { timers.forEach(clearTimeout); timers = []; }
      function finish() {
        if (finished) return;
        finished = true;
        clearTimers();
        try { video.pause(); } catch (e) {}
        overlay.classList.remove('show');
        setTimeout(function () {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          document.body.style.overflow = previousOverflow;
          moviePlaying = false;
          resolve();
        }, 260);
      }
      function buildParticles() {
        var counts = { N: 26, R: 44, SR: 72, SSR: 118 };
        var palettes = {
          N: ['#ffffff', '#cbd5e1', '#93c5fd'],
          R: ['#ffffff', '#38bdf8', '#7dd3fc', '#2563eb'],
          SR: ['#ffffff', '#f0abfc', '#e879f9', '#a855f7', '#fda4af'],
          SSR: ['#ffffff', '#ffd23f', '#ff9f1c', '#f0abfc', '#38bdf8', '#6ee7a8']
        };
        var colors = palettes[rarity] || palettes.N;
        var particleBox = overlay.querySelector('.gh-movie-particles');
        for (var i = 0; i < (counts[rarity] || 26); i++) {
          var p = document.createElement('span');
          var angle = Math.random() * Math.PI * 2;
          var dist = 130 + Math.random() * (rarity === 'SSR' ? 560 : rarity === 'SR' ? 460 : 340);
          p.className = 'gh-particle';
          p.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
          p.style.setProperty('--dy', Math.sin(angle) * dist * 0.78 + 'px');
          p.style.setProperty('--s', (5 + Math.random() * (rarity === 'SSR' ? 13 : 9)) + 'px');
          p.style.setProperty('--c', colors[i % colors.length]);
          p.style.setProperty('--d', (Math.random() * 0.18) + 's');
          particleBox.appendChild(p);
        }
        var confettiCounts = { N: 0, R: 18, SR: 42, SSR: 86 };
        var confettiBox = overlay.querySelector('.gh-movie-confetti');
        for (var j = 0; j < (confettiCounts[rarity] || 0); j++) {
          var c = document.createElement('span');
          c.className = 'gh-confetti';
          c.style.setProperty('--x', Math.random() * 100 + 'vw');
          c.style.setProperty('--c', colors[j % colors.length]);
          c.style.setProperty('--d', (Math.random() * 0.55) + 's');
          confettiBox.appendChild(c);
        }
      }
      function reveal() {
        if (revealed || finished) return;
        revealed = true;
        clearTimers();
        detachVideoHandlers();
        if (loading.parentNode) loading.parentNode.removeChild(loading);
        stage.style.visibility = 'visible';
        try { video.pause(); } catch (e) {}
        video.style.opacity = '0';
        setTimeout(function () { if (video.parentNode) video.parentNode.removeChild(video); }, 350);
        var sub = result.demo ? '演出デモ（所持には追加されません）' :
          result.isNew ? 'NEW! コレクションに追加されたよ' :
          'かぶったので ' + result.refund + 'コイン返却';
        overlay.querySelector('.gh-movie-reveal').innerHTML =
          '<div class="gh-movie-face" style="background:linear-gradient(160deg,' + icon.c1 + ',' + icon.c2 + ')">' +
            iconFaceInnerHTML(icon) + '</div>' +
          '<div class="gh-movie-rarity">' + rarity + (result.isNew ? ' NEW!' : '') + '</div>' +
          '<div class="gh-movie-name">' + escapeHtml(icon.name) + '</div>' +
          '<div class="gh-movie-sub">' + escapeHtml(sub) + '</div>';
        buildParticles();
        overlay.classList.remove('machine-in', 'crank', 'capsule-out', 'charge', 'promote');
        overlay.classList.add('open', rarityClass(rarity));
        overlay.querySelector('.gh-movie-skip').textContent = 'タップで閉じる';
        playSE(rarity);
        later(finish, rarity === 'SSR' ? 2400 : 2000);
      }
      overlay.addEventListener('click', function () {
        if (!revealed) reveal();
        else finish();
      });

      /* 従来CSS演出のタイムライン（動画が使えない場合のフォールバック。合計約4.5〜5.2秒） */
      var cssStarted = false;
      function startCssTimeline() {
        if (cssStarted || revealed || finished) return;
        cssStarted = true;
        detachVideoHandlers();
        if (loading.parentNode) loading.parentNode.removeChild(loading);
        stage.style.visibility = 'visible';
        try { video.pause(); } catch (e) {}
        if (video.parentNode) video.parentNode.removeChild(video);
        overlay.classList.remove('machine-in');
        void overlay.offsetWidth;
        overlay.classList.add('machine-in');
        later(function () {
          overlay.classList.add('crank');
          playCrankSE();
        }, 520);
        later(function () {
          overlay.classList.remove('machine-in', 'crank');
          overlay.classList.add('capsule-out');
          playRollSE();
        }, 1500);
        later(function () {
          overlay.classList.remove('capsule-out');
          overlay.classList.add('charge');
          playChargeSE();
        }, 2520);
        if (isHigh) {
          later(function () {
            overlay.classList.remove('charge');
            overlay.classList.add('promote');
            playPromoteSE();
          }, 3420);
          later(reveal, 4280);
        } else {
          later(reveal, 3440);
        }
      }
      /* 動画再生を試みる。再生できなければCSS演出へ。
         先読み済み要素を使い回すので、ハンドラは必ず外してから次回に回す。 */
      overlay.classList.add('show');
      var videoStarted = false;
      function onPlaying() {
        videoStarted = true;
        if (loading.parentNode) loading.parentNode.removeChild(loading);
        video.style.opacity = '1';
        /* ユーザー操作起点なので、再生が始まったら音声を戻す（拒否されても再生は続く） */
        try { video.muted = false; video.volume = (window.HubVolume ? HubVolume.get() : 1); } catch (e) {}
      }
      function onLoadedData() {
        if (!videoStarted) { var pp = null; try { pp = video.play(); } catch (e) {} if (pp && pp.catch) pp.catch(function () {}); }
      }
      function detachVideoHandlers() {
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('loadeddata', onLoadedData);
        video.removeEventListener('ended', reveal);
        video.removeEventListener('error', startCssTimeline, true);
      }
      video.addEventListener('playing', onPlaying);
      video.addEventListener('loadeddata', onLoadedData);
      video.addEventListener('ended', reveal);
      video.addEventListener('error', startCssTimeline, true);
      var playPromise = null;
      try { playPromise = video.play(); } catch (e) { playPromise = null; }
      if (playPromise && playPromise.catch) playPromise.catch(function () {
        /* 再生が拒否されたらミュートで再試行、それもダメならCSS演出 */
        video.muted = true;
        video.setAttribute('muted', '');
        var retry = null;
        try { retry = video.play(); } catch (e) { retry = null; }
        if (retry && retry.catch) retry.catch(startCssTimeline);
        else if (!retry) startCssTimeline();
      });
      /* 読み込みが遅くてもすぐには諦めない。8秒待っても始まらず、
         エラーも出ていない場合だけCSS演出へ（読み込み中は中立の溜め表示）。
         タップすればいつでも結果へスキップできる。 */
      later(function () { if (!videoStarted) startCssTimeline(); }, 8000);
      /* 動画が終わらなくても、開始から最大14秒で表示へ */
      later(reveal, 14000);
    });
  }

  /* ---------- トップページ用パネル描画 ---------- */
  var panelMessage = '';
  var lastResult = null;
  var capsulePhase = 'idle'; // idle | drop | open
  var demoRarity = 'random'; // random | N | R | SR | SSR

  function rarityClass(r) { return 'rarity-' + r.toLowerCase(); }

  function collectionHTML() {
    var owned = (state.profile && state.profile.icons) || [];
    var selected = state.profile && state.profile.selected_icon;
    return ICONS.map(function (icon) {
      var has = owned.indexOf(icon.id) !== -1;
      var isSel = selected === icon.id;
      return '<button type="button" class="gh-icon ' + rarityClass(icon.rarity) + (has ? '' : ' locked') + (isSel ? ' selected' : '') + '"' +
        (has ? ' data-select-icon="' + icon.id + '"' : ' disabled') +
        ' title="' + escapeHtml(has ? icon.name + '（' + icon.rarity + '）' : '？？？（' + icon.rarity + '）') + '">' +
        '<span class="gh-icon-face" style="background:linear-gradient(160deg,' + icon.c1 + ',' + icon.c2 + ')">' +
        (has ? iconFaceHTML(icon) : '？') + '</span>' +
        '<span class="gh-icon-name">' + escapeHtml(has ? icon.name : '？？？') + '</span>' +
        '<span class="gh-icon-rarity">' + icon.rarity + '</span></button>';
    }).join('');
  }

  function renderPanel() {
    var root = document.getElementById('account-panel');
    if (!root) return;
    var p = state.profile;
    var ownedCount = p && Array.isArray(p.icons) ? p.icons.length : 0;

    var accountHTML;
    if (state.loading) {
      accountHTML = '<p class="gh-note">アカウントを確認中…</p>';
    } else if (p) {
      accountHTML =
        '<div class="gh-me">' + avatarHTML(p, 56) +
          '<div><div class="gh-myname">' + escapeHtml(p.name) + '</div>' +
          '<div class="gh-note">所持アイコン ' + ownedCount + ' / ' + ICONS.length + '</div></div>' +
          '<div class="gh-coins"><span aria-hidden="true" style="display:inline-block;width:.85em;height:.85em;border-radius:50%;margin-right:.4em;vertical-align:-.1em;background:radial-gradient(circle at 35% 30%,#fff7c4,#ffc83d 55%,#b87510);box-shadow:0 0 0 1px #7a4a00"></span>' + (p.coins || 0) + '</div></div>' +
        '<div class="gh-actions">' +
          '<button type="button" class="gh-btn sub" id="gh-daily"' + (state.busy ? ' disabled' : '') + '>デイリー +' + DAILY_COINS + 'コイン</button>' +
          '<button type="button" class="gh-btn ghost" id="gh-logout"' + (state.busy ? ' disabled' : '') + '>ログアウト</button>' +
        '</div>' +
        '<p class="gh-note">アイコンを選ぶと、丸アバターがそのキャラになります。</p>';
    } else if (state.user) {
      accountHTML = '<p class="gh-note">ログイン中ですが、プロフィールを取得できませんでした。セットアップSQLが実行済みか確認してください。</p>' +
        '<div class="gh-actions"><button type="button" class="gh-btn ghost" id="gh-logout">ログアウト</button></div>';
    } else {
      accountHTML =
        '<div class="gh-form">' +
          '<input id="gh-name" type="text" maxlength="20" placeholder="名前" autocomplete="username">' +
          '<input id="gh-password" type="password" placeholder="パスワード（6文字以上）" autocomplete="current-password">' +
        '</div>' +
        '<div class="gh-actions">' +
          '<button type="button" class="gh-btn main" id="gh-login"' + (state.busy ? ' disabled' : '') + '>ログイン</button>' +
          '<button type="button" class="gh-btn sub" id="gh-signup"' + (state.busy ? ' disabled' : '') + '>アカウント作成</button>' +
        '</div>' +
        '<p class="gh-note">ログインしなくても今まで通り遊べます。アカウントを作ると初回' + 300 + 'コインもらえます。</p>';
    }

    var resultHTML = '';
    if (lastResult) {
      var icon = lastResult.icon;
      resultHTML = '<div class="gh-result ' + rarityClass(icon.rarity) + '">' +
        '<span class="gh-result-face" style="background:linear-gradient(160deg,' + icon.c1 + ',' + icon.c2 + ')">' + iconFaceHTML(icon) + '</span>' +
        '<div><div class="gh-result-rarity">' + icon.rarity + (lastResult.isNew ? ' NEW!' : '') + (lastResult.demo ? ' 演出デモ' : '') + '</div>' +
        '<div class="gh-result-name">' + escapeHtml(icon.name) + '</div>' +
        (lastResult.demo ? '<div class="gh-note">デモなので所持には追加されません</div>' :
          lastResult.isNew ? '' : '<div class="gh-note">かぶったので ' + lastResult.refund + 'コイン返却</div>') +
        '</div></div>';
    }

    root.innerHTML =
      '<div class="gh-grid">' +
        '<div class="gh-box"><h3>アカウント</h3>' + accountHTML + '</div>' +
        '<div class="gh-box gh-gacha-box"><h3>キャラガチャ</h3>' +
          '<div class="gh-stage ' + capsulePhase + (lastResult && capsulePhase !== 'drop' ? ' ' + rarityClass(lastResult.icon.rarity) : '') + '">' +
            '<div class="gh-capsule"><span class="gh-capsule-top"></span><span class="gh-capsule-bottom"></span></div>' +
            (capsulePhase === 'idle' && !lastResult ? '<div class="gh-stage-note">カプセルからキャラアイコンが出るよ</div>' : '') +
          '</div>' +
          resultHTML +
          '<button type="button" class="gh-btn gacha" id="gh-gacha"' + (!p || state.busy || capsulePhase !== 'idle' ? ' disabled' : '') + '>' +
            'ガチャを回す（' + GACHA_COST + 'コイン）</button>' +
          '<p class="gh-note">排出率 N ' + RARITY_RATE.N + '% / R ' + RARITY_RATE.R + '% / SR ' + RARITY_RATE.SR + '% / SSR ' + RARITY_RATE.SSR + '%</p>' +
          '<div class="gh-demo">' +
            '<div class="gh-demo-row"><span class="gh-demo-label">演出デモ</span>' +
              [['random', 'ランダム'], ['N', 'N'], ['R', 'R'], ['SR', 'SR'], ['SSR', 'SSR']].map(function (opt) {
                return '<button type="button" class="gh-demo-pill' + (demoRarity === opt[0] ? ' selected' : '') + '"' +
                  ' data-demo-rarity="' + opt[0] + '"' + (capsulePhase !== 'idle' ? ' disabled' : '') + '>' + opt[1] + '</button>';
              }).join('') +
            '</div>' +
            '<button type="button" class="gh-btn demo" id="gh-gacha-demo"' + (capsulePhase !== 'idle' ? ' disabled' : '') + '>演出デモを見る（ログイン不要）</button>' +
            '<p class="gh-note">コインは減らず、アイコンも追加されません。レア度ごとの光とSEを確認できます。</p>' +
          '</div>' +
        '</div>' +
      '</div>' +
      (panelMessage ? '<p class="gh-message">' + escapeHtml(panelMessage) + '</p>' : '') +
      '<div class="gh-box gh-collection"><h3>コレクション</h3><div class="gh-icons">' + collectionHTML() + '</div></div>';

    bindPanel(root);
  }

  function setBusy(busy, message) {
    state.busy = busy;
    if (message !== undefined) panelMessage = message;
    renderPanel();
  }

  function bindPanel(root) {
    function on(id, fn) {
      var el = root.querySelector('#' + id);
      if (el) el.addEventListener('click', fn);
    }
    function credentials() {
      return {
        name: root.querySelector('#gh-name').value,
        password: root.querySelector('#gh-password').value
      };
    }
    on('gh-login', function () {
      var c = credentials(); setBusy(true, '');
      signIn(c.name, c.password)
        .then(function () { setBusy(false, 'ログインしました'); })
        .catch(function (e) { setBusy(false, friendlyError(e)); });
    });
    on('gh-signup', function () {
      var c = credentials(); setBusy(true, '');
      signUp(c.name, c.password)
        .then(function () { setBusy(false, 'アカウントを作成しました。初回300コインでガチャが回せます'); })
        .catch(function (e) { setBusy(false, friendlyError(e)); });
    });
    on('gh-logout', function () {
      setBusy(true, 'ログアウト中…');
      signOut().then(function () { lastResult = null; setBusy(false, 'ログアウトしました'); })
        .catch(function (e) { lastResult = null; setBusy(false, friendlyError(e)); });
    });
    on('gh-daily', function () {
      setBusy(true, '');
      claimDaily()
        .then(function () { setBusy(false, 'デイリーコインを受け取りました'); })
        .catch(function (e) { setBusy(false, friendlyError(e)); });
    });
    on('gh-gacha', function () {
      if (capsulePhase !== 'idle' || moviePlaying) return;
      setBusy(true, '');
      lastResult = null;
      capsulePhase = 'drop';
      renderPanel();
      drawGacha().then(function (result) {
        return playGachaMovie(result).then(function () { return result; });
      }).then(function (result) {
        capsulePhase = 'idle';
        lastResult = result;
        setBusy(false, '');
      }).catch(function (e) {
        capsulePhase = 'idle';
        setBusy(false, friendlyError(e));
      });
    });
    root.querySelectorAll('[data-demo-rarity]').forEach(function (el) {
      el.addEventListener('click', function () {
        demoRarity = el.getAttribute('data-demo-rarity');
        renderPanel();
      });
    });
    on('gh-gacha-demo', function () {
      if (capsulePhase !== 'idle' || moviePlaying) return;
      panelMessage = '';
      lastResult = null;
      capsulePhase = 'drop';
      renderPanel();
      var result = demoGacha(demoRarity === 'random' ? null : demoRarity);
      playGachaMovie(result).then(function () {
        capsulePhase = 'idle';
        lastResult = result;
        renderPanel();
      });
    });
    root.querySelectorAll('[data-select-icon]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-select-icon');
        var next = state.profile && state.profile.selected_icon === id ? null : id;
        setBusy(true, '');
        selectIcon(next)
          .then(function () { setBusy(false, next ? 'アバターを変更しました' : 'アバターを頭文字に戻しました'); })
          .catch(function (e) { setBusy(false, friendlyError(e)); });
      });
    });
  }

  window.GameHubAccount = {
    ICONS: ICONS,
    GACHA_COST: GACHA_COST,
    init: init,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    claimDaily: claimDaily,
    addCoins: addCoins,
    drawGacha: drawGacha,
    demoGacha: demoGacha,
    selectIcon: selectIcon,
    avatarHTML: avatarHTML,
    iconImageURL: iconImageURL,
    iconFaceInnerHTML: iconFaceInnerHTML,
    getCachedProfile: getCachedProfile,
    isDemoLogin: function () { return DEMO_LOGIN; },
    getState: function () { return state; },
    saveProfile: saveProfile,
    friendlyError: friendlyError,
    todayKey: todayKey,
    activateLocalData: activateLocalData,
    stashActiveData: stashActiveData,
    syncGachaState: syncGachaState,
    queueSyncGachaState: queueSyncGachaState,
    getCoinBalance: getCoinBalance,
    mergeProtectedGacha: mergeProtectedGacha,
    mergeGachaDelta: mergeGachaDelta,
    normalizeCode: normalizeCode,
    fetchOnlinePlayers: fetchOnlinePlayers,
    currentPageName: currentPageName,
    onChange: function (fn) { listeners.push(fn); }
  };

  if (document.getElementById('account-panel')) {
    renderPanel();
    init();
    preloadGachaVideos();
  }
})();
