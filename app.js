/*!
 * 모카 갤러리 PWA (Mocha Gallery PWA) v2.0.0
 * - Zero personal data in the app shell: the private index lives in Google Drive (`모카/앱인덱스`)
 *   and is read only with the user's own OAuth token (scope: drive.readonly; optional drive.file
 *   only when the user taps the Drive hearts backup).
 * - Direct Drive API v3 access: thumbnails via files.list(thumbnailLink), originals via files.get?alt=media.
 * - Chrome Android friendly: individual original downloads to Download/, real GIF/WebP/MP4 playback,
 *   back-swipe guard, IndexedDB cache for index chunks + thumbnail URLs.
 * - v1.4: Home landing screen, one-tap reconnect banner with login_hint, service worker auto-update.
 * - v1.5: MD5 incremental index cache, real pinch-zoom/pan/double-tap lightbox, hearts JSON/Drive
 *   backup-restore, random viewing feed, batch hearts in multi-select, big-shard progress + swipe stability.
 * - v1.6: direct-made shorts (모카/직접제작 [v2]·[단독]) fully separated from the collected archive
 *   (scope switch, separate home section/collections/stats, dedicated search & random pools, badges),
 *   archive-wide newest-first search with top-400 heap, search kind restriction fix + race guard,
 *   lightbox scroll lock / swipe-while-loading / real neighbor image preload, active chip auto-center,
 *   precomputed sources + sort skip, shard fetch auto-retry, download progress rAF throttle.
 * - v1.7: two-row selection panel (count + total size, select-loaded-all / clear, keeps loaded tiles & scroll),
 *   smart quick filters (hearts-only · 24h/7d/30d · 4K·high-size) + visible active-filter chip bar with one-tap reset,
 *   group/member insights sheet (kind ratio, original bytes, latest date — on-demand cached scan),
 *   velocity swipe + direction lock + trackpad wheel + Home/End/PageUp/PageDown in the lightbox, tile keyboard activation,
 *   scroll position restore across tabs, offline banner, actionable empty states, heart search inside the hearts tab,
 *   cached heart lookup (no per-tile localStorage JSON.parse), lightbox sync after unhearting in the hearts tab,
 *   member strip zero-count fix, random feed hero label fix, pagehide cleanup.
 * - v1.7.1: new source tag 네이버블로그 (agency official Naver Blog originals — files carrying the `네이버블로그`
 *   token move out of 기타, 4,355 items). classifySource() MUST stay identical to classify_source() in
 *   work/pwa_export_gallery.py.
 * - v1.7.2: new source tag kastden (selca.kastden.org official platform originals — b.stage / Berriz / Weverse;
 *   files carrying the `kastden` token move out of 기타, 1,980 items). classifySource() MUST stay identical to
 *   classify_source() in work/pwa_export_gallery.py.
 * - v1.8.0: 단체(group) multi-member face tags — t_group_tags.json (manifest.tags, 28,700 files · 55,310 tags ·
 *   9 groups, pilot:false) loaded lazily in the background after first paint, cached in IndexedDB (meta.groupTagsCache)
 *   + memory; any failure leaves the gallery untouched. UI: ① member view '단체 사진 포함' toggle adds the group's
 *   단체 photos tagged with that member (separate count badge), ② 단체 view / group view multi-select '▾ 멤버 태그'
 *   picker (✓ checks, 모두 포함 AND / 하나라도 OR), ③ lightbox member tag chips (얼굴 수 + names) that jump to that member's view.
 * - v1.9.0: design · UI · legibility overhaul (Samsung Gallery × Apple Photos) — semantic CSS tokens with a full
 *   light theme (prefers-color-scheme) beside the OLED dark one; WCAG-AA contrast (≥4.5:1) for body, captions and
 *   counts; compact topbar (44px icon targets) + low cover hero; secondary filters (출처·버전·빠른) fold into one
 *   '필터 더보기 ▾' row on mobile (expanded on desktop); duplicated section title removed (count merged into hero);
 *   quiet photo tiles (hover-only source + save on desktop, kind/heart badges only); 정리된 lightbox (solid black,
 *   one meta line, 44px member tag chips); 단체 사진 포함 switch + ✓ tag sheet with live result count; 3-col uniform
 *   home quick cards + slim random banner; consistent radius/spacing/stroke tokens; 320px dock never clips.
 * - v2.0.0: native-gallery upgrade — collapsing glass header (54→44px on scroll), 4-tab dock (홈·포토·앨범·검색,
 *   앨범 has 그룹 앨범 ↔ 컬렉션 segment, hearts via ♥ button/home card), month divider + day header timeline, right-edge
 *   date scrubber (drag with month bubble, keyboard), unified 검색 tab (query + 그룹·멤버·출처·종류·기간·화질 ▾ menus,
 *   condition-only archive scan, recent searches), 고화질 2K·4K + media-date period filters, virtual tile window
 *   (.tile.vph placeholders bound <img>/loader nodes on long timelines), card→lightbox FLIP + swipe-down fade,
 *   O(1) reverse-index tag sets, PWA one-tap update banner (waiting worker + SKIP_WAITING, sw mg-pwa-v2.0.0).
 * - v1.9.1: thumbnail quality & loading overhaul — DPR-aware thumbnail URLs (exact tile box × devicePixelRatio,
 *   capped 3x, quantised, smart face-crop `=w-h-p-nu` with centre-crop/box-fit/size fallbacks), robust link
 *   rewriter that handles both `=s220` and `=w506-h285-p-k-nu-iv1` Drive tails (query strings preserved),
 *   one bounded image loader (6–8 concurrent, visible-first queue, cancel on grid swap, adaptive cool-down) with
 *   exponential-backoff retries and a single-file link refresh + drive.google.com thumbnail fallback, smooth
 *   decode-then-fade tile reveal, `object-position: center 20%`, skeleton tiles while a shard loads, lightbox
 *   instant low-res preview → hi-res crossfade, ±1 hi / ±2 preview neighbour prefetch, refined load bar.
 */
(function () {
  'use strict';

  /* ───────────────────────────── helpers ───────────────────────────── */
  const $ = (id) => document.getElementById(id);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const enc = encodeURIComponent;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function fmtNum(n) { return (Number(n) || 0).toLocaleString('ko-KR'); }
  function fmtSize(b) {
    b = Number(b) || 0;
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  }
  function fmtMonth(dt) {
    if (!dt || dt.length < 7) return '기타';
    const y = dt.slice(0, 4), m = parseInt(dt.slice(5, 7), 10);
    return isNaN(m) ? dt.slice(0, 7) : `${y}년 ${m}월`;
  }
  function extOf(name) {
    const m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

  /* v1.7: date-only quick filters — dt strings in the index are YYYY-MM-DD (local calendar day) */
  const BIG_BYTES = 20 * 1024 * 1024;
  function ymdLocal(d) {
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function timeCutoffFor(tr) {
    const days = tr === '24h' ? 1 : tr === '7d' ? 7 : tr === '30d' ? 30 : 0;
    if (!days) return '';
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1));
    return ymdLocal(d);
  }
  function is4KName(name) {
    return /(?:^|[_\-\s.])(4k|uhd|2160p?|3840)(?:[_\-\s.]|$)/i.test(String(name || ''));
  }
  function is2KName(name) {
    return /(?:^|[_\-\s.])(2k|qhd|wqhd|1440p?|2560)(?:[_\-\s.]|$)/i.test(String(name || ''));
  }
  // v2.0: quality filter — '4k' (4K 표기) · '2k' (2K·QHD 이상: 2K 또는 4K 표기) · '' (전체)
  function matchQuality(it, q) {
    if (!q) return true;
    if (q === '4k') return is4KName(it && it.name);
    if (q === '2k') return is2KName(it && it.name) || is4KName(it && it.name);
    return true;
  }
  // v2.0: 고화질 2K·4K — 파일명의 2K·QHD·4K 표기 또는 20MB 이상 원본
  function isBigItem(it) {
    return (Number(it && it.size) || 0) >= BIG_BYTES || is4KName(it && it.name) || is2KName(it && it.name);
  }
  // v2.0: media-date period filter (미디어 날짜 기준 최근 N개월) — independent of the collection-date timeRange
  function mediaCutoffFor(range) {
    const months = range === '1m' ? 1 : range === '3m' ? 3 : range === '6m' ? 6 : range === '1y' ? 12 : 0;
    if (!months) return '';
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() - months);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return ymdLocal(d);
  }
  function mediaRangeLabel(r) { return r === '1m' ? '최근 1개월' : r === '3m' ? '최근 3개월' : r === '6m' ? '최근 6개월' : r === '1y' ? '최근 1년' : ''; }
  function qualityLabel(q) { return q === '4k' ? '4K만' : q === '2k' ? '2K·QHD 이상' : ''; }

  /* v1.7: media date — the index `dt` field is the Drive upload/collection date (items uploaded 2026-12-29
   * carry filenames dated 261225), so sorting & the month jump bar use the REAL media date parsed from the
   * filename: YYYYMMDD / YYMMDD tokens or YYYY-MM-DD / YY.MM.DD separated dates. Unknown → '' (sorted last). */
  const MD_SEP_RE = /(?<!\d)(20\d{2}|[0-3]\d)[-._/](0?[1-9]|1[0-2])[-._/](0?[1-9]|[12]\d|3[01])(?!\d)/;
  const MD_MAX_TS = Date.now() + 2 * 86400000; // a media date cannot be in the future (e.g. junk token 270409)
  function pad2(n) { return String(n).padStart(2, '0'); }
  function validYmd(y, mo, da) {
    if (!(y >= 2008 && y <= 2035 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31)) return false;
    const d = new Date(Date.UTC(y, mo - 1, da));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return false;
    return d.getTime() <= MD_MAX_TS;
  }
  function mediaDateOf(name) {
    const nm = String(name || '');
    const dot = nm.lastIndexOf('.');
    const stem = dot > 0 ? nm.slice(0, dot) : nm;
    const m = MD_SEP_RE.exec(stem);
    if (m) {
      let y = parseInt(m[1], 10); if (y < 100) y += 2000;
      const mo = parseInt(m[2], 10), da = parseInt(m[3], 10);
      if (validYmd(y, mo, da)) return y + '-' + pad2(mo) + '-' + pad2(da);
    }
    const toks = stem.split(/[_\-\s.()\[\]]+/);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (/^20\d{6}$/.test(t)) {
        const y = parseInt(t.slice(0, 4), 10), mo = parseInt(t.slice(4, 6), 10), da = parseInt(t.slice(6, 8), 10);
        if (validYmd(y, mo, da)) return y + '-' + pad2(mo) + '-' + pad2(da);
      } else if (/^\d{6}$/.test(t)) {
        const y = parseInt(t.slice(0, 2), 10) + 2000, mo = parseInt(t.slice(2, 4), 10), da = parseInt(t.slice(4, 6), 10);
        if (validYmd(y, mo, da)) return y + '-' + pad2(mo) + '-' + pad2(da);
      }
    }
    return '';
  }
  function itemMediaDate(it) {
    if (!it) return '';
    if (it.md === undefined) it.md = mediaDateOf(it.name);
    return it.md;
  }
  function fmtMonthMd(md) {
    if (!md || md.length < 7) return '날짜 없음';
    const y = md.slice(0, 4), m = parseInt(md.slice(5, 7), 10);
    return isNaN(m) ? md.slice(0, 7) : `${y}년 ${m}월`;
  }
  function ymShort(md) { return md ? md.slice(2, 4) + '.' + md.slice(5, 7) : ''; }
  function fmtTileSize(b) {
    b = Number(b) || 0;
    if (b >= 1073741824) return (b / 1073741824).toFixed(1) + 'GB';
    if (b >= 1048576) return (b / 1048576 >= 100 ? Math.round(b / 1048576) : (b / 1048576).toFixed(1)) + 'MB';
    if (b >= 1024) return Math.round(b / 1024) + 'KB';
    return b + 'B';
  }
  // decimal GB (same unit as the home hero · archive totalGB) for insights figures
  function fmtSizeDec(b) {
    b = Number(b) || 0;
    if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB';
    return fmtSize(b);
  }

  const APP_VERSION = '2.0.0';
  const DRIVE_API = 'https://www.googleapis.com/drive/v3';
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  // v1.5: additional scope requested ONLY when the user taps '드라이브에 하트 백업' (create/update favs_backup.json)
  const SCOPE_WRITE = SCOPE + ' https://www.googleapis.com/auth/drive.file';
  const FAVS_BACKUP_NAME = 'favs_backup.json';
  const MAX_INLINE_BYTES = 80 * 1024 * 1024; // videos larger than 80MB open in Drive instead of in-app blob
  const PAGE = 60;
  // v1.6: directly-made shorts live in 모카/직접제작 ([v2] made_v2 · [단독] made_solo). They are kept
  // out of every collected-archive (수집) view/stat/search and shown in their own 🎬 직접제작 scope.
  const MADE_KEYS = ['made_v2', 'made_solo'];
  const MADE_VER_OF_KEY = { made_v2: 'v2', made_solo: 'solo' };
  const MADE_KEY_OF_VER = { v2: 'made_v2', solo: 'made_solo' };
  const IDX_FOLDER_NAME = '앱인덱스';
  const LS = {
    clientId: 'mocha.clientId',
    folderId: 'mocha.indexFolderId',
    autoFolderId: 'mocha.autoFolderId',
    indexMode: 'mocha.indexMode',
    prefs: 'mocha.prefs.v1',
    favs: 'mocha.favs.v1',
    hero: 'mocha.hero.v1',
    token: 'mocha.token.v1',
    loginHint: 'mocha.loginHint.v1',
    favsBackupAt: 'mocha.favsBackupAt.v1',
    recent: 'mocha.recentSearch.v1',
  };

  /* ───────────────────────────── storage (localStorage) ───────────────────────────── */
  const CFG = {
    get clientId() { try { return localStorage.getItem(LS.clientId) || ''; } catch (_) { return ''; } },
    set clientId(v) { try { v ? localStorage.setItem(LS.clientId, v) : localStorage.removeItem(LS.clientId); } catch (_) {} },
    get folderId() { try { return localStorage.getItem(LS.folderId) || ''; } catch (_) { return ''; } },
    set folderId(v) { try { v ? localStorage.setItem(LS.folderId, v) : localStorage.removeItem(LS.folderId); } catch (_) {} },
    get autoFolderId() { try { return localStorage.getItem(LS.autoFolderId) || ''; } catch (_) { return ''; } },
    set autoFolderId(v) { try { v ? localStorage.setItem(LS.autoFolderId, v) : localStorage.removeItem(LS.autoFolderId); } catch (_) {} },
    get indexMode() { try { return localStorage.getItem(LS.indexMode) === 'local' ? 'local' : 'drive'; } catch (_) { return 'drive'; } },
    set indexMode(v) { try { localStorage.setItem(LS.indexMode, v === 'local' ? 'local' : 'drive'); } catch (_) {} },
    get loginHint() { try { return localStorage.getItem(LS.loginHint) || ''; } catch (_) { return ''; } },
    set loginHint(v) { try { v ? localStorage.setItem(LS.loginHint, v) : localStorage.removeItem(LS.loginHint); } catch (_) {} },
  };

  function loadPrefs() {
    const def = { cols: 3, square: false, hd: false, hideV1: true };
    try { return Object.assign(def, JSON.parse(localStorage.getItem(LS.prefs) || '{}')); } catch (_) { return def; }
  }
  function savePrefs() {
    try { localStorage.setItem(LS.prefs, JSON.stringify({ cols: state.cols, square: state.square, hd: state.hd, hideV1: state.hideV1 })); } catch (_) {}
  }

  /* ───────────────────────────── IndexedDB ───────────────────────────── */
  const IDB = (function () {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) { reject(new Error('no_indexeddb')); return; }
        let req;
        try { req = indexedDB.open('mocha-gallery-pwa', 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          ['chunks', 'thumbs', 'folders', 'meta'].forEach((s) => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('idb_open_error'));
        req.onblocked = () => reject(new Error('idb_blocked'));
      });
      return dbp;
    }
    function tx(store, mode, fn) {
      return open().then((db) => new Promise((resolve, reject) => {
        let t;
        try { t = db.transaction(store, mode); } catch (e) { reject(e); return; }
        const os = t.objectStore(store);
        let out;
        try { out = fn(os); } catch (e) { reject(e); return; }
        t.oncomplete = () => resolve(out && out.__val !== undefined ? out.__val : out);
        t.onerror = () => reject(t.error || new Error('idb_tx_error'));
        t.onabort = () => reject(t.error || new Error('idb_abort'));
      }));
    }
    function get(store, key) {
      return open().then((db) => new Promise((resolve, reject) => {
        try {
          const t = db.transaction(store, 'readonly');
          const r = t.objectStore(store).get(key);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        } catch (e) { reject(e); }
      }));
    }
    function put(store, key, val) { return tx(store, 'readwrite', (os) => { os.put(val, key); }); }
    function del(store, key) { return tx(store, 'readwrite', (os) => { os.delete(key); }); }
    function clear(store) { return tx(store, 'readwrite', (os) => { os.clear(); }); }
    function keys(store) {
      return open().then((db) => new Promise((resolve, reject) => {
        try {
          const t = db.transaction(store, 'readonly');
          const r = t.objectStore(store).getAllKeys();
          r.onsuccess = () => resolve(r.result || []);
          r.onerror = () => reject(r.error);
        } catch (e) { reject(e); }
      }));
    }
    function bulkPut(store, entries) {
      if (!entries || !entries.length) return Promise.resolve();
      return tx(store, 'readwrite', (os) => { for (let i = 0; i < entries.length; i++) os.put(entries[i][1], entries[i][0]); });
    }
    function delMany(store, keysArr) {
      if (!keysArr || !keysArr.length) return Promise.resolve();
      return tx(store, 'readwrite', (os) => { for (let i = 0; i < keysArr.length; i++) os.delete(keysArr[i]); });
    }
    return { get, put, del, clear, keys, bulkPut, delMany };
  })();

  /* ───────────────────────────── Auth (Google Identity Services token client) ───────────────────────────── */
  class AuthError extends Error {
    constructor(msg) { super(msg || '로그인이 필요해요'); this.name = 'AuthError'; }
  }
  const Auth = {
    token: '', exp: 0, email: '', pending: null, writeScope: false,
    restore() {
      try {
        const s = JSON.parse(localStorage.getItem(LS.token) || sessionStorage.getItem(LS.token) || 'null');
        if (s && s.token && s.exp && s.exp > Date.now() + 5000) { this.token = s.token; this.exp = s.exp; this.writeScope = !!s.w; }
      } catch (_) {}
      this.email = CFG.loginHint || '';
    },
    persist() {
      try {
        localStorage.setItem(LS.token, JSON.stringify({ token: this.token, exp: this.exp, w: this.writeScope ? 1 : 0 }));
        sessionStorage.removeItem(LS.token);
      } catch (_) {}
    },
    invalidate() {
      this.token = ''; this.exp = 0; this.email = ''; this.writeScope = false;
      try { localStorage.removeItem(LS.token); sessionStorage.removeItem(LS.token); } catch (_) {}
    },
    valid() { return !!this.token && Date.now() < this.exp - 20000; },
    async ensure() { if (!this.valid()) throw new AuthError('로그인이 필요해요'); return this.token; },
    waitGis(timeout) {
      timeout = timeout || 12000;
      return new Promise((resolve, reject) => {
        const t0 = Date.now();
        (function chk() {
          if (window.google && window.google.accounts && window.google.accounts.oauth2) return resolve();
          if (Date.now() - t0 > timeout) return reject(new Error('gis_load_failed'));
          setTimeout(chk, 140);
        })();
      });
    },
    async login(prompt, scopeStr) {
      const cid = CFG.clientId;
      if (!cid) throw new Error('client_id_missing');
      if (this.pending) return this.pending;
      const useScope = scopeStr || SCOPE;
      const wantsWrite = useScope.indexOf('drive.file') >= 0;
      const run = () => new Promise((resolve, reject) => {
        let settled = false;
        const done = (fn, v) => { if (settled) return; settled = true; Auth.pending = null; fn(v); };
        try {
          const client = window.google.accounts.oauth2.initTokenClient({
            client_id: cid,
            scope: useScope,
            callback: (resp) => {
              if (!resp || resp.error) { done(reject, new Error((resp && (resp.error_description || resp.error)) || 'token_error')); return; }
              Auth.token = resp.access_token;
              Auth.exp = Date.now() + ((parseInt(resp.expires_in, 10) || 3600) * 1000) - 60000;
              Auth.writeScope = wantsWrite;
              Auth.persist();
              done(resolve, Auth.token);
            },
            error_callback: (err) => { done(reject, new Error((err && (err.message || err.type)) || 'gis_error')); },
          });
          // v1.4: pass the remembered account as login_hint so GIS skips the account chooser (one-tap reconnect)
          const reqCfg = { prompt: prompt || '' };
          const hint = CFG.loginHint;
          if (hint) reqCfg.login_hint = hint;
          client.requestAccessToken(reqCfg);
        } catch (e) { done(reject, e); }
      });
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        this.pending = run();
        return this.pending;
      }
      await this.waitGis();
      this.pending = run();
      return this.pending;
    },
  };

  /* ───────────────────────────── Drive API ───────────────────────────── */
  async function authFetch(url, opts) {
    const token = await Auth.ensure();
    const headers = Object.assign({}, (opts && opts.headers) || {}, { Authorization: 'Bearer ' + token });
    const res = await fetch(url, Object.assign({}, opts || {}, { headers }));
    if (res.status === 401) {
      Auth.invalidate();
      throw new AuthError('세션이 만료됐어요. 다시 로그인해 주세요.');
    }
    return res;
  }

  function driveParams(q, extra) {
    extra = extra || {};
    const params = new URLSearchParams();
    params.set('q', q);
    params.set('fields', extra.fields || 'nextPageToken,files(id,name,mimeType,size,md5Checksum,thumbnailLink)');
    params.set('pageSize', String(extra.pageSize || 1000));
    params.set('supportsAllDrives', 'true');
    params.set('includeItemsFromAllDrives', 'true');
    params.set('corpora', 'allDrives');
    if (extra.pageToken) params.set('pageToken', extra.pageToken);
    if (extra.orderBy) params.set('orderBy', extra.orderBy);
    return params;
  }

  async function driveList(q, extra) {
    const res = await authFetch(`${DRIVE_API}/files?${driveParams(q, extra).toString()}`);
    if (!res.ok) {
      let t = ''; try { t = await res.text(); } catch (_) {}
      throw new Error('drive_list_' + res.status + (t ? ' ' + t.slice(0, 180) : ''));
    }
    return res.json();
  }

  async function driveListAll(q, extra) {
    extra = extra || {};
    const maxPages = extra.maxPages || 20;
    let out = [];
    let pageToken = '';
    for (let page = 0; page < maxPages; page++) {
      const d = await driveList(q, Object.assign({}, extra, { pageToken }));
      if (d.files && d.files.length) out = out.concat(d.files);
      if (!d.nextPageToken) break;
      pageToken = d.nextPageToken;
    }
    return out;
  }

  // v1.5: shared streaming reader — Drive media and local data/ both report byte progress as the body arrives
  async function readBlobFromResponse(res, opts) {
    opts = opts || {};
    const len = parseInt(res.headers.get('content-length') || '0', 10) || Number(opts.expectedSize) || 0;
    if (!res.body || typeof res.body.getReader !== 'function') {
      const b = await res.blob();
      if (opts.onProgress) opts.onProgress(b.size, len || b.size);
      return b;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        chunks.push(step.value);
        got += step.value.length;
        if (opts.onProgress) opts.onProgress(got, len);
      }
    } catch (e) {
      try { reader.cancel(); } catch (_) {}
      throw e;
    }
    if (opts.onProgress) opts.onProgress(got, len || got);
    const type = res.headers.get('content-type') || 'application/octet-stream';
    return new Blob(chunks, { type });
  }

  async function driveFetchBlob(fileId, opts) {
    opts = opts || {};
    const res = await authFetch(`${DRIVE_API}/files/${enc(fileId)}?alt=media&supportsAllDrives=true`, { signal: opts.signal });
    if (!res.ok) { const err = new Error('drive_media_' + res.status); err.status = res.status; throw err; }
    return readBlobFromResponse(res, opts);
  }

  async function driveAbout() {
    const res = await authFetch(`${DRIVE_API}/about?fields=user(emailAddress)`);
    if (!res.ok) return null;
    const d = await res.json();
    return (d && d.user) || null;
  }

  /* ───────────────────────────── Index service (v1.5: MD5 incremental cache) ───────────────────────────── */
  function fmtMB(b) {
    b = Number(b) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return Math.round(b) + ' B';
  }
  function lsHash(s) { let h = 5381; s = String(s || ''); for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

  const Index = {
    manifest: null, manifestMd5: '', manifestReused: false, folderId: '', mode: 'drive', source: '',
    files: new Map(), version: '', mem: new Map(), MEM_MAX: 1,
    indexFileName: 'manifest.json',
    expected: new Map(),   // chunk name -> { md5, size, b, n }
    chunkMd5s: {},         // cached chunk name -> md5 (persisted in IDB meta)
    syncStats: null,       // last incremental sync result
    made: null,            // v1.6: direct-made stats { n, bytes, kinds, groups, groupKinds, mems, sources, keys }
    madeItems: null,       // v1.6: direct-made items (newest first) loaded from made collection chunks

    async init(onStatus) {
      this.mode = CFG.indexMode;
      this.mem.clear();
      this.files.clear();
      this.expected.clear();
      this.manifestMd5 = '';
      this.manifestReused = false;
      if (this.mode === 'local') {
        const res = await fetch('data/manifest.json', { cache: 'no-store' });
        if (!res.ok) throw new Error('local_index_missing');
        const txt = await res.text();
        this.manifest = JSON.parse(txt);
        this.manifestMd5 = 'local:' + txt.length + ':' + lsHash(txt);
        this.folderId = 'local'; this.source = 'local';
      } else {
        let triedAutoReset = false;
        for (;;) {
          try {
            await this.resolveDriveFolder(onStatus);
            const list = await driveListAll(`'${this.folderId}' in parents and trashed=false`, { fields: 'nextPageToken,files(id,name,size,md5Checksum)' });
            this.files.clear();
            for (const f of list) if (f && f.name) this.files.set(f.name, f);
            const mf = this.files.get(this.indexFileName);
            if (!mf) throw new Error('manifest_missing_in_folder');
            // v1.5: manifest reuse — if the folder's md5Checksum still matches the cached copy, skip downloading it
            let cached = null;
            try { cached = await IDB.get('meta', 'manifestCache'); } catch (_) {}
            if (cached && cached.manifest && mf.md5Checksum && cached.md5 === mf.md5Checksum) {
              this.manifest = cached.manifest; this.manifestMd5 = mf.md5Checksum; this.manifestReused = true;
              if (onStatus) onStatus('manifest-cached');
            } else {
              if (onStatus) onStatus('manifest');
              const blob = await driveFetchBlob(mf.id, { expectedSize: parseInt(mf.size || '0', 10) || 0, onProgress: (got, total) => { if (onStatus) onStatus('manifest-progress', got, total); } });
              const txt = await blob.text();
              this.manifest = JSON.parse(txt);
              this.manifestMd5 = mf.md5Checksum || ('size:' + txt.length + ':' + lsHash(txt));
              try { await IDB.put('meta', 'manifestCache', { md5: this.manifestMd5, manifest: this.manifest, ts: Date.now() }); } catch (_) {}
            }
            break;
          } catch (e) {
            if (!triedAutoReset && CFG.autoFolderId && !CFG.folderId && e && String(e.message).indexOf('manifest_missing') >= 0) {
              triedAutoReset = true; CFG.autoFolderId = ''; continue;
            }
            throw e;
          }
        }
      }
      if (!this.manifest || !Array.isArray(this.manifest.groups)) throw new Error('manifest_invalid');
      this.version = String(this.manifest.version || this.manifest.generatedAt || '1');
      this.buildExpected();
      await this.reconcileCache();
    },

    // Every chunk file the manifest points at, with the fingerprint (Drive md5Checksum) used for incremental reuse.
    buildExpected() {
      const m = this.manifest;
      this.expected.clear();
      const add = (name, b, n) => {
        if (!name) return;
        const f = this.mode === 'drive' ? this.files.get(name) : null;
        let md5 = (f && f.md5Checksum) || '';
        // Drive files always carry md5Checksum; local/data & fallback files fingerprint with size+count+manifest version
        if (!md5) md5 = this.mode === 'local' ? ('local:' + (b || 0) + ':' + (n || 0) + ':' + this.version) : ('v:' + (b || 0) + ':' + (n || 0) + ':' + this.version);
        const size = (f && parseInt(f.size || '0', 10)) || b || 0;
        this.expected.set(name, { md5, size, b: b || 0, n: n || 0 });
      };
      for (const g of m.groups) {
        const parts = (g.parts && g.parts.length) ? g.parts : [{ f: 'g_' + g.slug + '.json', n: g.n, b: 0 }];
        for (const p of parts) add(p.f, p.b || 0, p.n || 0);
      }
      for (const c of (m.collections || [])) add(c.f, 0, c.n || 0);
    },

    // Reconcile the IndexedDB chunk cache against the expected md5 map:
    //   same md5 → reuse · changed md5 → drop & count as 갱신 · new → 신규 · no longer referenced → purge
    async reconcileCache() {
      const stats = { reused: 0, updated: 0, fresh: 0, removed: 0, bytesReused: 0, bytesUpdated: 0, bytesFresh: 0, total: this.expected.size, sameVersion: false, manifestReused: !!this.manifestReused };
      let keys = [];
      try { keys = await IDB.keys('chunks'); } catch (_) {}
      const keySet = new Set(keys.map((k) => String(k)));
      let prevMap = {};
      try { const mm = await IDB.get('meta', 'chunkMd5s'); if (mm && typeof mm === 'object') prevMap = mm; } catch (_) {}
      prevMap = Object.assign({}, prevMap);
      let prevInfo = null;
      try { prevInfo = await IDB.get('meta', 'indexInfo'); } catch (_) {}
      stats.sameVersion = !!(prevInfo && prevInfo.version === this.version && prevInfo.mode === this.mode);
      // 1) v1.4 legacy keys were `${version}:${name}` — migrate (only when the version prefix still matches the current version)
      const legacy = new Set();
      const legacyDel = [];
      for (const k of Array.from(keySet)) {
        if (k.indexOf(':') < 0) continue;
        const cut = k.indexOf(':');
        const verPrefix = k.slice(0, cut);
        const name = k.slice(cut + 1);
        keySet.delete(k); legacyDel.push(k);
        const exp = this.expected.get(name);
        if (!exp) continue;
        legacy.add(name);
        if (verPrefix !== this.version) continue;
        if (!keySet.has(name)) {
          try {
            const rec = await IDB.get('chunks', k);
            if (rec && rec.blob) {
              await IDB.put('chunks', name, { blob: rec.blob, md5: exp.md5, ts: rec.ts || Date.now(), size: rec.blob.size || 0 });
              keySet.add(name);
              prevMap[name] = exp.md5;
            }
          } catch (_) {}
        }
      }
      try { await IDB.delMany('chunks', legacyDel); } catch (_) {}
      // 2) classify & purge stale / vanished chunks (never keep a blob whose md5 no longer matches)
      const nextMap = {};
      const del = [];
      for (const k of Array.from(keySet)) {
        const exp = this.expected.get(k);
        if (!exp) { del.push(k); stats.removed++; continue; }
        if (prevMap[k] === exp.md5) nextMap[k] = exp.md5;
        else del.push(k);
      }
      if (del.length) { try { await IDB.delMany('chunks', del); } catch (_) {} }
      for (const [name, exp] of this.expected) {
        if (nextMap[name] === exp.md5) { stats.reused++; stats.bytesReused += exp.size || 0; }
        else if (Object.prototype.hasOwnProperty.call(prevMap, name) || legacy.has(name)) { stats.updated++; stats.bytesUpdated += exp.size || 0; }
        else { stats.fresh++; stats.bytesFresh += exp.size || 0; }
      }
      this.chunkMd5s = nextMap;
      this.syncStats = stats;
      try {
        await IDB.put('meta', 'chunkMd5s', nextMap);
        await IDB.put('meta', 'indexInfo', { version: this.version, folderId: this.folderId, mode: this.mode, ts: Date.now(), sync: stats });
      } catch (_) {}
      return stats;
    },

    syncSummaryText() {
      const s = this.syncStats;
      if (!s) return '—';
      const parts = [`재사용 ${s.reused}개`];
      if (s.updated) parts.push(`갱신 ${s.updated}개`);
      if (s.fresh) parts.push(`신규 ${s.fresh}개`);
      if (s.removed) parts.push(`정리 ${s.removed}개`);
      return parts.join(' · ');
    },
    syncSavingsText() {
      const s = this.syncStats;
      if (!s) return '';
      const saved = s.bytesReused || 0;
      return `재사용 ${s.reused}개${saved ? ' (' + fmtMB(saved) + ' 절약)' : ''}` + ((s.updated + s.fresh) ? ` · 갱신 ${s.updated + s.fresh}개` : '');
    },

    async resolveDriveFolder(onStatus) {
      if (CFG.folderId) { this.folderId = CFG.folderId; this.source = 'manual'; return; }
      const auto = CFG.autoFolderId;
      if (auto) { this.folderId = auto; this.source = 'auto'; return; }
      if (onStatus) onStatus('discover');
      const folders = await driveListAll(`name = '${IDX_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, { fields: 'nextPageToken,files(id,name,parents,driveId)', maxPages: 4 });
      let found = '';
      for (const f of folders) {
        try {
          const chk = await driveList(`'${f.id}' in parents and name='${this.indexFileName}' and trashed=false`, { fields: 'files(id,name)', pageSize: 5 });
          if (chk.files && chk.files.length) { found = f.id; break; }
        } catch (e) { if (e instanceof AuthError) throw e; }
      }
      if (!found) throw new Error('index_folder_not_found');
      this.folderId = found; this.source = 'auto';
      CFG.autoFolderId = found;
    },

    async getChunk(name, onProgress) {
      const exp = this.expected.get(name) || null;
      const md5 = exp ? exp.md5 : '';
      const memKey = name + '@' + md5;
      if (this.mem.has(memKey)) {
        const v = this.mem.get(memKey); this.mem.delete(memKey); this.mem.set(memKey, v);
        if (onProgress) onProgress(0, 0, 'mem');
        return v;
      }
      let blob = null, fromCache = false;
      try {
        const rec = await IDB.get('chunks', name);
        if (rec && rec.blob && (!md5 || rec.md5 === md5)) { blob = rec.blob; fromCache = true; }
      } catch (_) {}
      if (!blob) {
        // v1.6: transient network / Drive 5xx errors are retried up to 2 times (0.5s → 2s backoff)
        // before giving up, so one flaky mobile request no longer breaks the whole group screen.
        const attempts = 3;
        let lastErr = null;
        for (let attempt = 1; attempt <= attempts; attempt++) {
          try {
            if (this.mode === 'local') {
              const res = await fetch('data/' + name, { cache: 'no-store' });
              if (!res.ok) { const err = new Error('chunk_http_' + res.status + ' ' + name); err.status = res.status; throw err; }
              blob = await readBlobFromResponse(res, { expectedSize: exp ? exp.size : 0, onProgress: (got, total) => { if (onProgress) onProgress(got, total, 'download', attempt); } });
            } else {
              const f = this.files.get(name);
              if (!f) throw new Error('chunk_missing ' + name);
              const expectedSize = parseInt(f.size || '0', 10) || (exp ? exp.size : 0) || 0;
              blob = await driveFetchBlob(f.id, { onProgress: (got, total) => { if (onProgress) onProgress(got, total, 'download', attempt); }, expectedSize });
            }
            lastErr = null;
            break;
          } catch (e) {
            lastErr = e; blob = null;
            if (e instanceof AuthError || (e && e.name === 'AbortError')) throw e;
            const st = Number(e && e.status) || 0;
            if (st && st >= 400 && st < 500 && st !== 429) throw e; // permanent client error: no retry
            if (attempt >= attempts) break;
            if (onProgress) onProgress(0, 0, 'retry', attempt);
            await sleep(500 * attempt * attempt);
          }
        }
        if (!blob && lastErr) throw lastErr;
        // persist with its md5 (fire-and-forget so JSON parsing can start immediately)
        const rec = { blob, md5, ts: Date.now(), size: blob.size || 0 };
        const self = this;
        IDB.put('chunks', name, rec)
          .then(() => { self.chunkMd5s[name] = md5; return IDB.put('meta', 'chunkMd5s', Object.assign({}, self.chunkMd5s)); })
          .catch(() => {});
      } else if (onProgress) {
        onProgress(blob.size || 0, blob.size || 0, 'cache');
      }
      if (onProgress) onProgress(blob.size || 0, blob.size || 0, 'parse');
      // let one frame paint the '해석 중…' state before JSON.parse blocks the main thread (big shards like g_ive.json)
      await new Promise((resolve) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0)); else setTimeout(resolve, 0); });
      const json = JSON.parse(await blob.text());
      this.mem.set(memKey, json);
      while (this.mem.size > this.MEM_MAX) { const first = this.mem.keys().next().value; this.mem.delete(first); }
      return json;
    },

    async clearChunkCache() {
      await IDB.clear('chunks').catch(() => {});
      this.chunkMd5s = {};
      this.madeItems = null;
      try { await IDB.put('meta', 'chunkMd5s', {}); await IDB.del('meta', 'manifestCache'); } catch (_) {}
      this.mem.clear();
    },

    /* v1.6: 🎬 직접제작 쇼츠 data (made_v2 · made_solo) — kept apart from the collected archive.
     * Stats come from the small made collection chunks (2.2 MB), or from manifest.made when a future
     * export build provides the summary directly. Items are sorted newest-first once and reused. */
    buildMadeStats(items) {
      const stats = { n: items.length, bytes: 0, kinds: {}, groups: {}, groupKinds: {}, mems: {}, sources: {}, keys: MADE_KEYS.slice() };
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        stats.bytes += Number(it.size) || 0;
        stats.kinds[it.kind] = (stats.kinds[it.kind] || 0) + 1;
        stats.groups[it.grp] = (stats.groups[it.grp] || 0) + 1;
        const gk = stats.groupKinds[it.grp] || (stats.groupKinds[it.grp] = {});
        gk[it.kind] = (gk[it.kind] || 0) + 1;
        const mm = stats.mems[it.grp] || (stats.mems[it.grp] = {});
        mm[it.mem] = (mm[it.mem] || 0) + 1;
        const s = it.src || classifySource(it.name);
        stats.sources[s] = (stats.sources[s] || 0) + 1;
      }
      return stats;
    },

    async loadMadeItems(onStatus) {
      const m = this.manifest;
      if (!m) return [];
      const cols = (m.collections || []).filter((c) => isMadeCol(c.k));
      if (!cols.length) { this.madeItems = []; return this.madeItems; }
      const items = [];
      for (const c of cols) {
        const d = await this.getChunk(c.f, (got, total, phase) => { if (onStatus) onStatus('made', got, total, phase, c); });
        const arr = (d && d.items) || [];
        for (let j = 0; j < arr.length; j++) {
          const it = tupleToItem(arr[j], arr[j][9] || '');
          if (!it.col) it.col = c.k;
          items.push(it);
        }
      }
      items.sort(cmpNewest);
      this.madeItems = items;
      if (!this.made) this.made = this.buildMadeStats(items);
      return items;
    },

    async loadMadeData(onStatus) {
      const m = this.manifest;
      if (!m) return null;
      if (m.made && typeof m.made === 'object' && m.made.n != null && m.made.groups) {
        // future export builds carry the made summary in manifest.json — no chunk download needed for counts
        this.made = {
          n: Number(m.made.n) || 0, bytes: Number(m.made.bytes) || 0, kinds: m.made.kinds || {},
          groups: m.made.groups || {}, groupKinds: m.made.groupKinds || {}, mems: m.made.mems || {},
          sources: m.made.sources || {}, keys: m.made.keys || MADE_KEYS.slice(),
        };
        return this.made;
      }
      await this.loadMadeItems(onStatus);
      return this.made;
    },
  };

  /* ───────────────────────────── v1.8: 단체(group) multi-member face tags ───────────────────────────── */
  // t_group_tags.json (manifest.tags) = { v:1, kind:'group-members', pilot:false, n, members:{fileId:[멤버,…]}, nfaces:{fileId:N} }
  // Loaded lazily in the background AFTER the first screen paints, cached in IndexedDB (meta.groupTagsCache, keyed by
  // the Drive md5Checksum) and kept in memory (fileId -> [members]). Any failure (offline / missing file / auth)
  // leaves every existing gallery feature working — tag UI simply hides or shows a retry chip.
  const TAGS_CACHE_KEY = 'groupTagsCache';
  const Tags = {
    ready: false, loading: null, members: null, nfaces: null, md5: '', n: 0, error: '', fromCache: false, rev: null,
    meta() { const m = Index.manifest; const t = m && m.tags; return (t && t.f) ? t : null; },
    declaredN() { const t = this.meta(); return (t && Number(t.n)) || 0; },
    available() { return !!this.meta(); },
    has(id) { return !!(this.members && Object.prototype.hasOwnProperty.call(this.members, id)); },
    get(id) { return (this.members && this.members[id]) || null; },
    faces(id) { return (this.nfaces && this.nfaces[id]) || 0; },
    count() { return this.members ? Object.keys(this.members).length : 0; },
    reset() { this.ready = false; this.loading = null; this.members = null; this.nfaces = null; this.md5 = ''; this.n = 0; this.error = ''; this.fromCache = false; this.rev = null; },
    // v2.0: member → Set(fileId) reverse index built once per load so tag filters are O(1) hash lookups
    // instead of scanning every photo's tag array (단체 ▾ 멤버 태그 AND/OR · 단체 사진 포함).
    _buildRev() {
      if (this.rev) return this.rev;
      const rev = new Map(); const mem = this.members || {};
      for (const id in mem) {
        const arr = mem[id];
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const n = arr[i];
          let st = rev.get(n); if (!st) { st = new Set(); rev.set(n, st); }
          st.add(id);
        }
      }
      this.rev = rev; return rev;
    },
    idsForMember(name) { return this._buildRev().get(name) || null; },
    matchSet(names, mode) {
      if (!names || !names.length) return null;
      const rev = this._buildRev();
      const sets = names.map((n) => rev.get(n) || null);
      if (mode === 'or') {
        const out = new Set();
        for (const st of sets) if (st) for (const id of st) out.add(id);
        return out;
      }
      const first = sets[0]; if (!first) return new Set();
      const out = new Set();
      for (const id of first) {
        let ok = true;
        for (let k = 1; k < sets.length; k++) { const st = sets[k]; if (!st || !st.has(id)) { ok = false; break; } }
        if (ok) out.add(id);
      }
      return out;
    },
    retry() { this.error = ''; this.loading = null; return this.ensure(); },
    ensure() {
      if (this.ready) return Promise.resolve(this);
      if (this.loading) return this.loading;
      const self = this;
      this.loading = this._load().catch((e) => {
        self.error = (e && e.message) || String(e);
        self.loading = null;
        return self;
      });
      return this.loading;
    },
    async _load() {
      const meta = this.meta();
      if (!meta) { this.error = 'no_tags_meta'; return this; }
      let md5 = '';
      if (Index.mode === 'local') md5 = 'local:' + (Index.version || '') + ':' + (meta.n || 0) + ':' + (meta.f || '');
      else {
        const f = Index.files.get(meta.f);
        if (!f) throw new Error('tags_file_missing');
        md5 = f.md5Checksum || ('v:' + (Index.manifestMd5 || '') + ':' + meta.f + ':' + (meta.n || 0));
      }
      try {
        const c = await IDB.get('meta', TAGS_CACHE_KEY);
        if (c && c.members && c.md5 === md5) { this._apply(c.members, c.nfaces || {}, c.md5, c.n || 0, true); return this; }
      } catch (_) {}
      let json;
      if (Index.mode === 'local') {
        const res = await fetch('data/' + meta.f, { cache: 'no-store' });
        if (!res.ok) throw new Error('tags_http_' + res.status);
        json = await res.json();
      } else {
        const f = Index.files.get(meta.f);
        const blob = await driveFetchBlob(f.id, { expectedSize: parseInt(f.size || '0', 10) || 0 });
        json = JSON.parse(await blob.text());
      }
      if (!json || !json.members || typeof json.members !== 'object') throw new Error('tags_invalid');
      this._apply(json.members, json.nfaces || {}, md5, Number(json.n) || Object.keys(json.members).length, false);
      try { await IDB.put('meta', TAGS_CACHE_KEY, { md5: this.md5, ts: Date.now(), v: json.v || 1, n: this.n, members: this.members, nfaces: this.nfaces }); } catch (_) {}
      return this;
    },
    _apply(members, nfaces, md5, n, fromCache) {
      this.members = members; this.nfaces = nfaces; this.md5 = md5; this.n = n; this.fromCache = !!fromCache;
      this.ready = true; this.error = '';
      try { onTagsReady(); } catch (_) {}
    },
  };

  // v1.5: upload/update a small JSON file in the index folder (used only for the user-tapped Drive hearts backup).
  // Never deletes: an existing favs_backup.json is updated in place (same file id), or a new one is created.
  async function driveUploadJson(fileName, parentId, obj) {
    let existing = null;
    try {
      const q = `'${parentId}' in parents and name='${fileName}' and trashed=false`;
      const d = await driveList(q, { fields: 'files(id,name,md5Checksum,size)', pageSize: 5 });
      existing = (d.files && d.files[0]) || null;
    } catch (e) { if (e instanceof AuthError) throw e; }
    const boundary = 'mocha_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const meta = existing ? { name: fileName, mimeType: 'application/json' } : { name: fileName, mimeType: 'application/json', parents: [parentId] };
    const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta)
      + '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify(obj)
      + '\r\n--' + boundary + '--';
    const base = 'https://www.googleapis.com/upload/drive/v3/files';
    const url = existing ? `${base}/${enc(existing.id)}?uploadType=multipart&supportsAllDrives=true` : `${base}?uploadType=multipart&supportsAllDrives=true`;
    const res = await authFetch(url, { method: existing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
    let text = ''; try { text = await res.text(); } catch (_) {}
    let data = null; try { data = JSON.parse(text); } catch (_) {}
    return { ok: res.ok, status: res.status, data, text: text.slice(0, 200), updated: !!existing };
  }

  /* ───────────────────────────── Thumbnail URL service (IndexedDB cached) ───────────────────────────── */
  const THUMB_TTL = 6 * 3600 * 1000;
  const Thumb = {
    urlMem: new Map(), pend: new Map(), folderMem: new Map(), folderPend: new Map(), loaded: new Map(),
    queue: [], active: 0, MAX_FETCH: 4,
    url(fid) { return this.urlMem.get(fid) || ''; },
    reset() { this.urlMem.clear(); this.pend.clear(); this.folderMem.clear(); this.folderPend.clear(); this.loaded.clear(); this.queue.length = 0; },
    // v1.9.1: session-memory of thumbnails already painted once — re-rendered tiles reuse them without a fade/shimmer flash
    noteLoaded(fid, url) {
      if (!fid || !url) return;
      this.loaded.set(fid, url);
      if (this.loaded.size > 6000) { const k = this.loaded.keys().next().value; this.loaded.delete(k); }
    },
    wasLoaded(fid, url) { return !!url && this.loaded.get(fid) === url; },

    async get(fid, parent, force) {
      if (!force && this.urlMem.has(fid)) return this.urlMem.get(fid);
      if (this.pend.has(fid)) return this.pend.get(fid);
      const p = (async () => {
        try {
          if (force) {
            // v1.9.1: refresh ONE expired/broken link with a single files.get instead of re-listing the whole folder
            const fresh = await this.refreshOne(fid).catch((e) => { if (e instanceof AuthError) throw e; return ''; });
            if (fresh) return fresh;
            if (parent) {
              const err = await this.ensureFolder(parent, true);
              if (err instanceof AuthError) throw err;
            }
            const rec2 = await IDB.get('thumbs', fid).catch(() => null);
            if (rec2 && rec2.u) { this.urlMem.set(fid, rec2.u); return rec2.u; }
            return '';
          }
          let rec = null;
          try { rec = await IDB.get('thumbs', fid); } catch (_) {}
          if (rec && rec.u && (Date.now() - (rec.t || 0)) < THUMB_TTL) { this.urlMem.set(fid, rec.u); return rec.u; }
          if (parent) {
            const err = await this.ensureFolder(parent, !!rec);
            if (err instanceof AuthError) throw err;
          }
          rec = await IDB.get('thumbs', fid).catch(() => null);
          if (rec && rec.u) { this.urlMem.set(fid, rec.u); return rec.u; }
          return '';
        } finally { this.pend.delete(fid); }
      })();
      this.pend.set(fid, p);
      return p;
    },

    async refreshOne(fid) {
      if (!fid) return '';
      const res = await authFetch(`${DRIVE_API}/files/${enc(fid)}?fields=id,thumbnailLink&supportsAllDrives=true`);
      if (!res.ok) { const err = new Error('drive_thumb_refresh_' + res.status); err.status = res.status; throw err; }
      const d = await res.json();
      if (!d || !d.thumbnailLink) return '';
      this.urlMem.set(fid, d.thumbnailLink);
      try { await IDB.put('thumbs', fid, { u: d.thumbnailLink, t: Date.now() }); } catch (_) {}
      return d.thumbnailLink;
    },

    ensureFolder(parent, force) {
      if (!parent) return Promise.resolve(null);
      const fm = this.folderMem.get(parent);
      if (!force && fm && (Date.now() - fm) < THUMB_TTL) return Promise.resolve(null);
      if (this.folderPend.has(parent)) return this.folderPend.get(parent);
      const p = new Promise((resolve) => {
        this.queue.push({ parent, resolve });
        this.pump();
      });
      this.folderPend.set(parent, p);
      return p;
    },

    pump() {
      while (this.active < this.MAX_FETCH && this.queue.length) {
        const job = this.queue.shift();
        this.active++;
        this.fetchFolder(job.parent).then((err) => {
          if (!err) this.folderMem.set(job.parent, Date.now());
          job.resolve(err || null);
        }).catch((e) => job.resolve(e)).finally(() => {
          this.active--; this.folderPend.delete(job.parent); this.pump();
        });
      }
    },

    async fetchFolder(parent) {
      try {
        const ts = await IDB.get('folders', parent);
        if (ts && (Date.now() - ts) < THUMB_TTL) return null;
      } catch (_) {}
      // v1.9.1: folder listing retries transient network / Drive 5xx / 429 errors with backoff (0.5s → 2s)
      let files = null, lastErr = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          files = await driveListAll(`'${parent}' in parents and trashed=false`, { fields: 'nextPageToken,files(id,thumbnailLink)', pageSize: 1000, maxPages: 25 });
          lastErr = null; break;
        } catch (e) {
          lastErr = e;
          if (e instanceof AuthError) throw e;
          const m = /drive_list_(\d+)/.exec(String((e && e.message) || ''));
          const code = Number(e && e.status) || (m ? Number(m[1]) : 0);
          if (code >= 400 && code < 500 && code !== 429) break; // permanent client error: no retry
          if (attempt < 3) await sleep(500 * attempt * attempt);
        }
      }
      if (!files) throw lastErr || new Error('drive_list_failed');
      const now = Date.now();
      const entries = [];
      for (const f of files) {
        if (f && f.id && f.thumbnailLink) {
          entries.push([f.id, { u: f.thumbnailLink, t: now }]);
          this.urlMem.set(f.id, f.thumbnailLink);
        }
      }
      for (let i = 0; i < entries.length; i += 400) {
        try { await IDB.bulkPut('thumbs', entries.slice(i, i + 400)); } catch (_) {}
      }
      try { await IDB.put('folders', parent, now); } catch (_) {}
      return null;
    },
  };

  /* ───────────────────────────── v1.9.1: responsive thumbnail URLs ───────────────────────────── */
  // Drive v3 `thumbnailLink` comes in two shapes: `…/<id>=s220` (old) and `…/drive-storage/<tok>=w506-h285-p-k-nu-iv1`
  // (new). We rewrite ONLY the trailing `=…` parameter segment and keep any `?resourcekey=…` query intact.
  // (The old sizedThumb only matched `=s\d+` and appended a second `=s360` to the new shape → broken image.)
  const THUMB_CROP_MIN = 180, THUMB_TILE_MAX = 480, THUMB_DPR_CAP = 3;
  function thumbBase(link) {
    if (!link) return null;
    const q = String(link).indexOf('?');
    const path = q >= 0 ? link.slice(0, q) : String(link);
    const query = q >= 0 ? link.slice(q) : '';
    if (/[?&]sz=/.test(query)) return { kind: 'sz', path: path, query: query };
    const m = /^(.*=)(?:s\d+|w\d+|h\d+)(?:-[a-z0-9]+)*$/i.exec(path);
    if (m) return { kind: 'path', base: m[1], query: query };
    if (/=$/.test(path)) return { kind: 'path', base: path, query: query };
    return { kind: 'path', base: path + '=', query: query };
  }
  function thumbWith(link, tokens) {
    const b = thumbBase(link);
    if (!b) return '';
    const param = tokens.join('-');
    if (b.kind === 'sz') {
      if (/[?&]sz=/.test(b.query)) return b.path + b.query.replace(/([?&]sz=)[^&]*/, '$1' + param);
      return b.path + b.query + (b.query ? '&' : '?') + 'sz=' + param;
    }
    return b.base + param + b.query;
  }
  // Legacy-compatible size cap (`=s{size}`) — kept as the last fallback / for callers that only need the longest side.
  function sizedThumb(link, size) {
    if (!link) return '';
    const s = Math.max(1, Math.round(Number(size) || 360));
    return thumbWith(link, ['s' + s]);
  }
  // Fit inside width, aspect preserved, never upscaled — hero covers, lightbox hi-res, previews
  function thumbFitUrl(link, w) {
    if (!link) return '';
    return thumbWith(link, ['w' + Math.max(1, Math.round(Number(w) || 480)), 'nu']);
  }
  // Fill an exact w×h box: face-aware smart crop ('p') or centre crop ('c') — matches the 3:4 tile with no wasted pixels
  function thumbCropUrl(link, w, h, mode) {
    if (!link) return '';
    const m = mode === 'c' ? 'c' : 'p';
    return thumbWith(link, ['w' + Math.max(1, Math.round(Number(w) || 360)), 'h' + Math.max(1, Math.round(Number(h) || 480)), m, 'nu']);
  }
  function thumbUrlCandidates(link, opt) {
    opt = opt || {};
    if (!link) return [];
    const w = Math.max(1, Math.round(Number(opt.w) || 360));
    const out = [];
    if (opt.h) {
      const h = Math.max(1, Math.round(Number(opt.h) || Math.round(w * 4 / 3)));
      out.push(thumbCropUrl(link, w, h, 'p'));                     // 1. face-aware fill crop (tiles & cards)
      out.push(thumbCropUrl(link, w, h, 'c'));                     // 2. centre fill crop
      out.push(thumbWith(link, ['w' + w, 'h' + h, 'nu']));         // 3. box fit — CSS object-fit + object-position handle it
      out.push(sizedThumb(link, Math.max(w, h)));                  // 4. legacy longest-side size
    } else {
      out.push(thumbFitUrl(link, w));                              // 1. fit width, no upscaling
      out.push(thumbWith(link, ['w' + w]));                        // 2. bare width
      out.push(sizedThumb(link, w));                               // 3. legacy longest-side size
    }
    return out.filter((u, i) => u && out.indexOf(u) === i);
  }
  // Last resort: Drive's public thumbnail endpoint — answered with the browser's own Google session cookie when present.
  function driveThumbFallback(fid, w) {
    if (!fid) return '';
    return 'https://drive.google.com/thumbnail?id=' + enc(fid) + '&sz=w' + Math.max(120, Math.round(Number(w) || 360));
  }
  function thumbDpr() { return clamp(Number(window.devicePixelRatio) || 1, 1, THUMB_DPR_CAP); }
  function quantizeThumbPx(px, step) {
    step = step || 60;
    return clamp(Math.ceil((Number(px) || 0) / step) * step, THUMB_CROP_MIN, THUMB_TILE_MAX);
  }
  // Actual rendered tile width × DPR → quantised request box (3:4 portrait, or square when 1:1 mode is on).
  function tileThumbBox(tile) {
    const dpr = thumbDpr();
    let cw = 0;
    try { cw = tile ? tile.getBoundingClientRect().width : 0; } catch (_) {}
    if (!(cw > 40)) cw = (window.innerWidth || 390) / (state.cols || 3);
    const w = quantizeThumbPx(cw * dpr, 60);
    let square = false;
    try { const g = tile && tile.closest('.grid'); square = !!(g && g.classList.contains('square')); } catch (_) {}
    return { w: w, h: square ? w : Math.min(640, Math.round(w * 4 / 3)), dpr: dpr, square: square };
  }
  function coverThumbBox(img, aspect) {
    const dpr = thumbDpr();
    let cw = 0;
    try { const host = img && img.parentElement; cw = host ? host.getBoundingClientRect().width : 0; } catch (_) {}
    if (!(cw > 40)) cw = 180;
    let w = Math.ceil(clamp(cw * dpr * 1.08, 360, 960) / 120) * 120;
    w = clamp(w, 360, 960);
    return { w: w, h: Math.round(w / (aspect || (4 / 3))), dpr: dpr };
  }

  /* ───────────────────────────── v1.9.1: bounded image loader (queue · retry · fallback) ───────────────────────────── */
  // One queue for every Drive thumbnail: 4–8 concurrent depending on screen/network, near-viewport images jump
  // ahead of far preloads, jobs are cancelled when a grid is discarded or the lightbox moves on, and each image
  // walks a fallback chain with exponential backoff (backoff 0.3s → 0.8s → 1.5s → 2.6s).
  const ImgLoader = {
    max: 8, active: 0, hi: [], lo: [], seq: 0, throttleUntil: 0, _throttleTimer: 0, recentFails: [], jobSet: new Set(), _configured: false,
    byImg: (typeof WeakMap !== 'undefined') ? new WeakMap() : null,
    stats: { queued: 0, started: 0, ok: 0, retried: 0, fallbacks: 0, failed: 0, cancelled: 0 },
    defaultMax() {
      let n = 8;
      try {
        if ((window.innerWidth || 1024) < 720) n = 6;
        const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (c && c.saveData) n = 4;
        else if (c && /(^|-)2g$/.test(c.effectiveType || '')) n = 4;
        else if (c && c.effectiveType === '3g') n = 5;
      } catch (_) {}
      return n;
    },
    configure() { this._configured = true; this.max = this.defaultMax(); return this.max; },
    setMax(n) { this._configured = true; this.max = clamp(Number(n) || 8, 1, 16); this.pump(); return this.max; },
    resetStats() { this.stats = { queued: 0, started: 0, ok: 0, retried: 0, fallbacks: 0, failed: 0, cancelled: 0 }; this.recentFails = []; this.throttleUntil = 0; },
    load(img, spec) {
      if (!img || !spec) return Promise.resolve({ cancelled: true });
      if (!this._configured) this.configure();
      this.cancel(img);
      const job = { img: img, spec: spec || {}, cancelled: false, started: false, attempts: 0, _res: null, _rej: null, _abort: null };
      const p = new Promise((res, rej) => { job._res = res; job._rej = rej; });
      if (this.byImg) this.byImg.set(img, job);
      this.jobSet.add(job);
      this.stats.queued++;
      if (spec.urgent) {
        // lightbox preview / hi-res jump ahead of grid preloads, preserving call order (preview before hi-res)
        job.urgent = true;
        let i = 0; while (i < this.hi.length && this.hi[i].urgent) i++;
        this.hi.splice(i, 0, job);
      } else (spec.priority === 'lo' ? this.lo : this.hi).push(job);
      this.pump();
      return p;
    },
    cancel(img) {
      const job = this.byImg ? this.byImg.get(img) : null;
      if (!job) return false;
      job.cancelled = true;
      if (this.byImg) this.byImg.delete(img);
      this.jobSet.delete(job);
      if (!job.started) {
        const arr = job.spec.priority === 'lo' ? this.lo : this.hi;
        const i = arr.indexOf(job);
        if (i >= 0) arr.splice(i, 1);
      }
      if (job._abort) { try { job._abort(); } catch (_) {} }
      this.stats.cancelled++;
      if (job._res) job._res({ cancelled: true });
      return true;
    },
    pump() {
      if (this.active >= this.max) return;
      if (this.throttleUntil && Date.now() < this.throttleUntil) {
        if (!this._throttleTimer) {
          this._throttleTimer = setTimeout(() => { this._throttleTimer = 0; this.pump(); }, Math.max(40, this.throttleUntil - Date.now()));
        }
        return;
      }
      while (this.active < this.max && (this.hi.length || this.lo.length)) {
        const job = this.hi.length ? this.hi.shift() : this.lo.shift();
        if (!job || job.cancelled) continue;
        job.started = true;
        this.active++;
        this.stats.started++;
        this.run(job);
      }
    },
    async run(job) {
      const s = job.spec;
      const maxAttempts = Math.max(1, Math.min(6, Number(s.maxAttempts) || 5));
      const refreshAt = Math.min(Number(s.refreshAt != null ? s.refreshAt : 3), maxAttempts - 1);
      const delays = (s.delays && s.delays.length) ? s.delays : [300, 800, 1500, 2600];
      let urls = (s.urls || []).filter(Boolean).slice();
      let cursor = 0, refreshed = false, lastErr = null;
      try {
        for (let a = 0; a < maxAttempts; a++) {
          if (job.cancelled) break;
          if (a > 0) {
            this.stats.retried++;
            if (s.onRetry) { try { s.onRetry(a); } catch (_) {} }
            const d = delays[Math.min(a - 1, delays.length - 1)];
            await sleep(d + Math.floor(Math.random() * 100));
            if (job.cancelled) break;
          }
          if (s.refresh && a === refreshAt && !refreshed) {
            refreshed = true;
            try {
              const link2 = await s.refresh();
              if (job.cancelled) break;
              if (link2) { urls = (s.urlsFor ? s.urlsFor(link2) : [link2]).filter(Boolean); cursor = 0; }
            } catch (e) { if (e instanceof AuthError && s.onAuth) s.onAuth(); }
          }
          let url = '';
          if (s.fallback && a === maxAttempts - 1) { url = s.fallback; if (url) this.stats.fallbacks++; }
          if (!url && urls.length) { url = urls[Math.min(cursor, urls.length - 1)]; if (cursor < urls.length) cursor++; }
          if (!url) { lastErr = new Error('no_thumb_url'); continue; }
          job.attempts = a + 1;
          if (s.onAttempt) { try { s.onAttempt(a, url, refreshed); } catch (_) {} }
          const ok = await this.tryLoad(job, url, Number(s.timeout) || 15000, s.decode !== false);
          if (job.cancelled) break;
          if (ok) {
            this.stats.ok++;
            if (this.byImg) this.byImg.delete(job.img);
            this.jobSet.delete(job);
            if (job._res) job._res({ url: url, attempts: a + 1, refreshed: refreshed });
            return;
          }
          lastErr = new Error('img_load_failed');
        }
        if (job.cancelled) { if (job._res) job._res({ cancelled: true }); return; }
        this.stats.failed++;
        this.noteFailure();
        if (this.byImg) this.byImg.delete(job.img);
        this.jobSet.delete(job);
        if (job._rej) job._rej(lastErr || new Error('img_load_failed'));
      } catch (e) {
        if (this.byImg) this.byImg.delete(job.img);
        this.jobSet.delete(job);
        if (job._rej) job._rej(e);
      } finally {
        this.active = Math.max(0, this.active - 1);
        this.pump();
      }
    },
    noteFailure() {
      const now = Date.now();
      this.recentFails.push(now);
      this.recentFails = this.recentFails.filter((t) => now - t < 5000);
      // several images failing at once usually means rate limiting (HTTP 429) — pause new starts briefly
      if (this.recentFails.length >= 4) { this.throttleUntil = Date.now() + 1400; this.recentFails.length = 0; }
    },
    tryLoad(job, url, timeoutMs, decode) {
      const img = job.img;
      return new Promise((resolve) => {
        let settled = false, timer = 0;
        const done = (ok) => {
          if (settled) return;
          settled = true; clearTimeout(timer);
          img.onload = null; img.onerror = null; job._abort = null;
          resolve(ok);
        };
        job._abort = () => {
          if (settled) return;
          try { img.onload = null; img.onerror = null; if (!img.isConnected) img.removeAttribute('src'); } catch (_) {}
          done(false);
        };
        img.onload = () => {
          if (settled) return;
          if (decode && typeof img.decode === 'function') {
            // wait (briefly) for the decode so the fade-in reveals a fully painted frame — no half-drawn thumbnails
            Promise.race([img.decode().catch(() => {}), sleep(1400)]).then(() => done(true));
          } else done(true);
        };
        img.onerror = () => done(false);
        timer = setTimeout(() => {
          try { img.onload = null; img.onerror = null; img.removeAttribute('src'); } catch (_) {}
          done(false);
        }, timeoutMs);
        try { img.src = url; } catch (_) { done(false); }
      });
    },
  };
  // Probe a thumbnail URL without touching a visible element (hero covers, lightbox previews, neighbours).
  function probeThumbUrl(link, fid, parent, w, opt) {
    opt = opt || {};
    const img = new Image();
    const spec = {
      priority: opt.priority || 'lo', decode: false, maxAttempts: opt.maxAttempts || 3, refreshAt: opt.refreshAt != null ? opt.refreshAt : 1,
      timeout: opt.timeout || 15000, urls: thumbUrlCandidates(link, { w: w }),
      urlsFor: (l) => thumbUrlCandidates(l, { w: w }),
      fallback: opt.fallback === false ? '' : driveThumbFallback(fid, w),
      refresh: (fid && opt.refresh !== false) ? () => Thumb.get(fid, parent, true) : null,
      onAuth: () => onAuthLost(),
    };
    return ImgLoader.load(img, spec).then((r) => (r && !r.cancelled ? r.url : '')).catch(() => '');
  }

  /* ───────────────────────────── item model ───────────────────────────── */
  // v1.6: direct-made short identification — made items carry col=made_v2|made_solo and ver=v2|solo
  function isMadeCol(c) { return c === 'made_v2' || c === 'made_solo'; }
  function isMadeTuple(t) { return isMadeCol(t && t[8]) || (t && (t[7] === 'v2' || t[7] === 'solo')); }
  function isMadeItem(it) { return !!it && (isMadeCol(it.col) || it.ver === 'v2' || it.ver === 'solo'); }
  function cmpNewest(a, b) { return a.dt > b.dt ? -1 : a.dt < b.dt ? 1 : (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); }
  // v1.7: media-date comparators — unknown dates ('' md) go LAST in both directions; ties by name ASC
  function cmpMediaNewest(a, b) {
    const da = itemMediaDate(a), db = itemMediaDate(b);
    if (da && db) { if (da !== db) return da > db ? -1 : 1; }
    else if (da) return -1; else if (db) return 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }
  function cmpMediaOldest(a, b) {
    const da = itemMediaDate(a), db = itemMediaDate(b);
    if (da && db) { if (da !== db) return da < db ? -1 : 1; }
    else if (da) return -1; else if (db) return 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }

  // tuple: [id, parent, mem, kind, name, size, dt, ver, col, (grp in collection chunks)]
  function tupleToItem(t, grp) {
    return {
      id: t[0], parent: t[1], mem: t[2], kind: t[3], name: t[4], size: t[5], dt: t[6], ver: t[7] || '', col: t[8] || '',
      grp: grp || t[9] || '', src: classifySource(t[4]), md: mediaDateOf(t[4]),
    };
  }
  function slimItem(it) {
    return { id: it.id, parent: it.parent, grp: it.grp, mem: it.mem, kind: it.kind, name: it.name, size: it.size, dt: it.dt, ver: it.ver || '', col: it.col || '', src: it.src || '', md: it.md !== undefined ? it.md : mediaDateOf(it.name) };
  }
  function mediaType(it) {
    const e = extOf(it.name);
    if (it.kind === '사진') return (e === 'mp4' || e === 'webm' || e === 'mov') ? 'video' : 'photo';
    if (it.kind === '움짤') return (e === 'mp4' || e === 'webm' || e === 'mov') ? 'video' : 'anim';
    // 영상
    if (e === 'webp' || e === 'gif' || e === 'apng') return 'anim';
    if (e === 'jpg' || e === 'jpeg' || e === 'png') return 'photo';
    return 'video';
  }
  // v1.6.1: refined source classifier — MUST stay identical to classify_source() in work/pwa_export_gallery.py
  const SRC_MAGAZINES = new Set(['코스모폴리탄', '코스모', '보그', '바자', '하퍼스바자', '마리끌레르', '엘르', 'W코리아', '얼루어', '알루어', '에스콰이어', '데이즈드', '싱글즈', 'GQ', '아레나', '멜론매거진', '위키미디어', '인기가요', '음악중심', '엠카운트다운', '매체', '보도사진', 'topstarnews', '이데일리']);
  const SRC_BLOGS = new Set(['aespa-storage', 'rkmsss', 'iwillit', 'chueok7', 'kissme2145', 'loboly16', 'anyujingif', 'encemoment', 'nevertheless11', 'xxpop', 'entermoa', 'whatsupcontents', 'igirls', 'kidol', 'rnxnews', 'mozimozing', 'youchan223']);
  function classifySource(name) {
    const nm = String(name || '');
    const stem = nm.indexOf('.') >= 0 ? nm.slice(0, nm.lastIndexOf('.')) : nm;
    const toks = stem.split('_');
    const n = toks.length;
    // direct-made v2 naming: "{member}_{YYMMDD}_{title}..." -> no external source
    if (n >= 3 && /^\d{6}$/.test(toks[1] || '')) return '기타';
    const slots = [];
    if (n > 1) slots.push(toks[1]);
    if (n > 2) slots.push(toks[2]);
    if (n > 3 && toks[2] && !/^\d+$/.test(toks[2])) slots.push(toks[3]);
    const anySlot = (fn) => { for (const t of slots) { if (fn(t)) return true; } return false; };
    if (anySlot((t) => t === '디시' || (t.length >= 2 && t.slice(-1) === '갤') || t.indexOf('디시') >= 0) || anySlot((t) => t.toLowerCase().indexOf('dcinside') >= 0)) return '디시';
    if (anySlot((t) => t.indexOf('케이걸즈') >= 0 || t.indexOf('케이걸') >= 0 || t.toLowerCase().indexOf('kgirls') >= 0)) return '케이걸즈';
    if (anySlot((t) => t.indexOf('인스타') >= 0 || t.toLowerCase().indexOf('instagram') >= 0)) return '인스타';
    if (anySlot((t) => t.indexOf('홈마') >= 0 || SRC_BLOGS.has(t))) return '홈마';
    if (anySlot((t) => t.indexOf('네이버블로그') >= 0 || t.toLowerCase().indexOf('naverblog') >= 0)) return '네이버블로그';
    if (anySlot((t) => t.toLowerCase().indexOf('kastden') >= 0)) return 'kastden';
    if (anySlot((t) => t === '공식X' || t === 'X' || t === 'X직캠' || t === 'X팬' || t === 'X공식' || t.toLowerCase().indexOf('twt') >= 0 || t.toLowerCase().indexOf('twitter') >= 0)) return 'X';
    if (anySlot((t) => t.indexOf('핀터') >= 0 || t.toLowerCase().indexOf('pinterest') >= 0)) return '핀터';
    if (anySlot((t) => t.indexOf('유튜브') >= 0 || t.indexOf('쇼츠') >= 0 || t.toLowerCase().indexOf('youtube') >= 0)) return '유튜브';
    if (anySlot((t) => t.toLowerCase().indexOf('kpopping') >= 0)) return 'kpopping';
    if (anySlot((t) => t.indexOf('틱톡') >= 0 || t.toLowerCase().indexOf('tiktok') >= 0)) return '틱톡';
    if (anySlot((t) => SRC_MAGAZINES.has(t))) return '매거진';
    // structural: {group}_{member}_{YYYYMMDD}_{11-char shortcode}_{seq} -> Instagram post
    if (n >= 5 && /^20\d{6}$/.test(toks[2])) {
      const mid = toks.slice(3, -1).join('_');
      if (/^[A-Za-z0-9_-]{11}$/.test(mid) && !/^\d+$/.test(mid) && /^\d+$/.test(toks[n - 1])) return '인스타';
    }
    // structural: 19-digit social ids — 1/2.. X(twitter), 3/4.. Instagram, 7.. TikTok; x+19-digit -> X
    for (let i = 1; i < n; i++) {
      const t = toks[i];
      if (/^\d{19}$/.test(t)) {
        const c = t[0];
        if (c === '1' || c === '2') return 'X';
        if (c === '3' || c === '4') return '인스타';
        if (c === '7') return '틱톡';
      }
      if (/^x\d{17,19}$/.test(t)) return 'X';
    }
    for (let i = 1; i < n; i++) {
      const t = toks[i];
      if (t.indexOf('직캠') >= 0 || t.indexOf('쇼츠') >= 0 || t.indexOf('페이스캠') >= 0) return '유튜브';
    }
    return '기타';
  }

  /* ───────────────────────────── state ───────────────────────────── */
  const SORTS = [
    { key: 'newest', label: '최신순', menu: '미디어 날짜 최신순', desc: '파일명의 실제 미디어 날짜(YYMMDD · YYYY-MM-DD) 기준 최신순 · 날짜 없는 파일은 맨 뒤', title: '파일명의 실제 미디어 날짜 기준 최신순 (날짜 없는 파일은 맨 뒤)' },
    { key: 'oldest', label: '오래된순', menu: '미디어 날짜 오래된순', desc: '파일명의 실제 미디어 날짜 기준 오래된순 · 날짜 없는 파일은 맨 뒤', title: '파일명의 실제 미디어 날짜 기준 오래된순 (날짜 없는 파일은 맨 뒤)' },
    { key: 'largest', label: '용량순', menu: '용량 큰 순', desc: '원본 파일 용량이 큰 순서', title: '원본 파일 용량 큰 순' },
    { key: 'random', label: '랜덤', menu: '랜덤', desc: '무작위로 섞어서 보기', title: '무작위로 섞기' },
  ];
  const VERS = [
    { key: '', label: '전체' },
    { key: 'v2', label: 'v2' },
    { key: 'solo', label: '단독' },
  ];

  const prefs = loadPrefs();
  const state = {
    tab: 'home',
    scope: 'archive', // v1.6: 'archive' (수집 아카이브) | 'made' (🎬 직접제작 쇼츠)
    grp: '', mem: '', kind: '사진', src: '', ver: '', col: '',
    hideV1: prefs.hideV1 !== false,
    sort: 'newest',
    cols: clamp(Number(prefs.cols) || 3, 3, 5),
    square: !!prefs.square,
    hd: !!prefs.hd,
    searchMode: false, q: '', searchRun: 0,
    // v1.7: smart quick filters (combined with group/member/source/version/kind) + same-day filter
    onlyFavs: false, timeRange: '', bigOnly: false, sameDay: '',
    // v2.0: unified quality (4K / 2K·QHD) + media-date period + albums segment + 검색 탭 form state
    quality: '', mediaRange: '', albumSeg: 'groups',
    sv: { grp: '', mem: '', src: '', kind: '', period: '', qual: '' }, svQuery: '',
    // v1.8: 단체 multi-member face tags — member view '단체 사진 포함' + 단체 view multi-select member filter
    includeGroup: false, incGrp: '', tagMembers: [], tagMode: 'and', tagGrp: '', tagExtra: 0, tagExtraAvail: 0,
    monthBuckets: [], gridStart: 0,
    base: [], list: [], total: 0, rendered: 0, baseOrder: '',
    contextKey: '', allLoaded: false, allItems: null,
    loadSeq: 0, initialized: false,
    allContextChosen: false, preSearch: null,
    selectMode: false, selected: new Set(),
    lbIdx: -1, slideTimer: null,
    ctxItem: null, ctxIdx: -1,
    // v1.5: random viewing feed (🎲 랜덤 감상)
    random: { active: false, source: '', grp: '', label: '', raw: null, pool: null, seen: null, busy: false, gen: 0 },
  };
  let slideSeq = 0;
  let lbAbort = null;
  let lbBlobUrl = '';
  let lbScrollY = 0;
  /* v1.7: per-view scroll memory + deferred restore (grid needs a batch rendered before we can scroll deep) */
  const scrollMem = new Map();
  let pendingScroll = null;

  /* ───────────────────────────── toast ───────────────────────────── */
  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }

  /* ───────────────────────────── load bar ───────────────────────────── */
  function showLoadBar(indet, txt) {
    const b = $('loadBar');
    b.classList.remove('hidden');
    $('loadFill').classList.toggle('indet', !!indet);
    if (!indet && $('loadFill').classList.contains('indet')) $('loadFill').style.width = '0%';
    if (txt != null) $('loadTxt').textContent = txt;
  }
  function setLoadFrac(f) {
    $('loadFill').classList.remove('indet');
    $('loadFill').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  function hideLoadBar() { const b = $('loadBar'); if (b) b.classList.add('hidden'); lbUi.gen++; lbUi.raf = 0; }
  // v1.5: rAF-coalesced load bar painting so big shard progress (MB · %) stays smooth instead of flooding the DOM
  const lbUi = { raf: 0, frac: 0, txt: '', gen: 0 };
  function paintLoad(frac, txt) {
    lbUi.frac = clamp(frac, 0, 1); lbUi.txt = txt == null ? lbUi.txt : txt;
    if (lbUi.raf) return;
    const gen = lbUi.gen;
    lbUi.raf = requestAnimationFrame(() => {
      if (gen !== lbUi.gen) return;
      lbUi.raf = 0;
      setLoadFrac(lbUi.frac);
      if (lbUi.txt != null && lbUi.txt !== '') $('loadTxt').textContent = lbUi.txt;
    });
  }

  /* ───────────────────────────── v1.7: per-view scroll memory ───────────────────────────── */
  function viewScrollKey() {
    if (state.tab === 'home') return 'home';
    if (state.tab === 'search') return 'search';
    if (state.tab === 'albums') return 'albums';
    if (state.tab === 'collections') return 'collections';
    if (state.tab === 'favs') return state.searchMode ? 'favs:q:' + state.q : 'favs';
    if (state.searchMode) return 'search:' + state.q;
    if (state.random.active) return 'random';
    return 'lib:' + (state.scope === 'made' ? 'made' : 'arc') + '|' + (state.contextKey || (state.grp ? 'g:' + state.grp : state.col ? 'c:' + state.col : 'all'));
  }
  function saveScrollNow() {
    try {
      const lb = $('lightbox');
      if (lb && lb.classList.contains('open')) return;
      const k = viewScrollKey();
      if (k) scrollMem.set(k, window.scrollY || 0);
    } catch (_) {}
  }
  function scrollToTop() { pendingScroll = null; try { window.scrollTo(0, 0); } catch (_) {} }
  function restoreScrollFor(key) {
    if (!key) { pendingScroll = null; return; }
    const y = scrollMem.get(key) || 0;
    if (y > 40) { pendingScroll = { key, y }; applyPendingScroll(); } else pendingScroll = null;
  }
  function applyPendingScroll() {
    if (!pendingScroll) return;
    const p = pendingScroll;
    if (p.key !== viewScrollKey()) { pendingScroll = null; return; }
    let tries = 0;
    const tick = () => {
      if (pendingScroll !== p) return;
      if (p.key !== viewScrollKey()) { pendingScroll = null; return; }
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      try { window.scrollTo(0, Math.min(p.y, maxY)); } catch (_) {}
      if (Math.abs((window.scrollY || 0) - p.y) > 2 && tries < 6 && state.rendered < state.list.length) {
        tries++;
        renderGrid(false, undefined, true);
        requestAnimationFrame(tick);
      } else pendingScroll = null;
    };
    requestAnimationFrame(tick);
  }

  /* ───────────────────────────── gate ───────────────────────────── */
  let gateState = { mode: 'setup', msg: '' };
  function showGate(mode, msg) {
    gateState = { mode, msg: msg || '' };
    hideReconnectBanner();
    const g = $('gate'), sub = $('gateSub'), primary = $('gatePrimary'), settings = $('gateSettings'), prog = $('gateProgress'), note = $('gateNote');
    g.classList.add('open');
    primary.classList.remove('hidden'); settings.classList.remove('hidden'); prog.classList.add('hidden');
    $('gateFill').style.width = '0%';
    $('gateFill').classList.add('indet');
    if (mode === 'setup') {
      sub.innerHTML = '처음 한 번만 설정하면 돼요.<br>OAuth 클라이언트 ID를 넣고 <b>Google 로그인</b>을 눌러 주세요.';
      primary.textContent = '설정 열기';
      settings.classList.add('hidden');
      note.textContent = '앱에는 개인 자료가 저장돼 있지 않아요. 내 Google 계정 권한(drive.readonly)으로만 내 드라이브를 읽어요.';
    } else if (mode === 'auth') {
      const hint = CFG.loginHint;
      if (msg) sub.innerHTML = escapeHtml(msg);
      else if (hint) sub.innerHTML = escapeHtml(hint) + ' 계정으로<br>한 번에 다시 연결할 수 있어요.';
      else sub.innerHTML = 'Google 계정으로 로그인하면<br>비공개 인덱스와 사진을 불러와요.';
      primary.textContent = hint && !msg ? '다시 연결' : 'Google 로그인';
      settings.textContent = '설정 · 클라이언트 ID 변경';
      note.textContent = '읽기 전용 권한만 요청해요. 앱을 껐다 켜도 최대 1시간(Google 토큰 한도) 동안 자동 유지되고, 만료되면 기억해 둔 계정으로 한 번에 다시 연결돼요.';
    } else if (mode === 'loading') {
      sub.innerHTML = escapeHtml(msg || '드라이브에서 비공개 인덱스를 불러오는 중…');
      primary.classList.add('hidden'); settings.classList.add('hidden'); prog.classList.remove('hidden');
      note.textContent = '처음 한 번은 목록을 내려받느라 시간이 걸려요. 받은 목록은 이 기기에 캐시돼요.';
    } else if (mode === 'error') {
      sub.innerHTML = escapeHtml(msg || '불러오지 못했어요.');
      primary.textContent = '다시 시도';
      settings.textContent = '설정 열기';
      note.textContent = '계속 실패하면 설정에서 인덱스 폴더 ID와 OAuth 클라이언트 ID를 확인해 주세요.';
    }
  }
  function hideGate() { $('gate').classList.remove('open'); }
  function setGateProgress(indet, txt) {
    const g = $('gateProgress'); g.classList.remove('hidden');
    $('gateFill').classList.toggle('indet', !!indet);
    if (!indet) $('gateFill').style.width = '0%';
    if (txt != null) $('gateLoadTxt').textContent = txt;
  }

  function gatePrimaryAction() {
    const mode = gateState.mode;
    if (mode === 'setup') { openSheet('settingsSheet'); return; }
    if (mode === 'auth') { doLogin(''); return; }
    if (mode === 'error') { startApp(); return; }
  }

  async function doLogin(prompt) {
    if (!CFG.clientId) {
      const inp = $('clientIdInput');
      if (inp && inp.value.trim()) {
        CFG.clientId = inp.value.trim();
        Auth.invalidate();
        updateAuthUI();
      } else {
        showGate('setup');
        openSheet('settingsSheet');
        toast('먼저 OAuth 클라이언트 ID를 붙여넣어 주세요!', 2800);
        if (inp) setTimeout(() => inp.focus(), 120);
        return;
      }
    }
    const wasGateOpen = $('gate').classList.contains('open');
    try {
      toast(prompt === 'select_account' ? 'Google 계정 선택 창 여는 중…' : 'Google 로그인 창 여는 중…', 1800);
      if (wasGateOpen && (gateState.mode === 'auth' || gateState.mode === 'error')) showGate('loading', 'Google 계정에 연결하는 중…');
      await Auth.login(prompt || '');
      await updateAuthUI();
      if (Index.manifest && state.initialized && !wasGateOpen) {
        // In-app re-auth (settings / banner): keep the current screen and just retry what failed.
        hideReconnectBanner();
        retryAfterReconnect();
      } else {
        await startApp();
      }
    } catch (e) {
      const m = e && e.message ? e.message : 'login_error';
      const inApp = !wasGateOpen && Index.manifest && state.initialized;
      if (m === 'access_denied' || m === 'popup_closed') { if (!inApp) showGate('auth', '로그인이 취소됐어요. 다시 시도해 주세요.'); toast('로그인이 취소됐어요'); }
      else if (m === 'popup_failed_to_open') { if (!inApp) showGate('auth', '브라우저가 로그인 팝업을 막았어요. 팝업 허용 후 다시 눌러 주세요.'); toast('팝업 차단됨 — 허용 후 다시 시도', 3500); }
      else if (m === 'gis_load_failed') { if (!inApp) showGate('error', 'Google 로그인 스크립트를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); else toast('Google 로그인 스크립트를 불러오지 못했어요', 3200); }
      else { if (!inApp) showGate('error', '로그인에 실패했어요: ' + m); toast('로그인 오류: ' + m, 3500); }
      updateAuthUI();
      if (inApp) checkSessionBanner();
    }
  }

  /* v1.4: updateAuthUI() remembers the signed-in account via Drive about.get → localStorage only (login_hint) */
  function onAuthLost() {
    Auth.invalidate();
    updateAuthUI();
    if (Index.manifest && state.initialized) {
      // v1.4: never wipe the screen the user is on — show the one-tap reconnect banner instead of the gate
      showReconnectBanner('expired');
    } else {
      showGate('auth', '세션이 만료됐어요 — 다시 로그인해 주세요.');
    }
  }

  /* ───────────────────────────── v1.4: one-tap reconnect banner ───────────────────────────── */
  let bannerMode = '';
  let reconnectBusy = false;
  function hideReconnectBanner() {
    bannerMode = '';
    const b = $('reconnectBanner');
    if (b) b.classList.remove('show', 'expired', 'soon');
    document.body.classList.remove('banner-on');
  }
  function showReconnectBanner(mode, mins) {
    const b = $('reconnectBanner');
    if (!b) return;
    if ($('gate').classList.contains('open')) { hideReconnectBanner(); return; }
    if (navigator.onLine === false) { hideReconnectBanner(); return; }
    bannerMode = mode;
    const txt = $('reconnectTxt');
    txt.textContent = mode === 'soon'
      ? `세션이 곧 만료돼요 · 약 ${Math.max(1, mins || 1)}분 남음`
      : '세션이 만료됐어요 — 이어서 보려면 다시 연결하세요';
    b.classList.toggle('expired', mode !== 'soon');
    b.classList.toggle('soon', mode === 'soon');
    if (!b.classList.contains('show')) {
      b.classList.add('show');
      document.body.classList.add('banner-on');
    }
  }
  function checkSessionBanner() {
    if (!Index.manifest || !state.initialized) return;
    if ($('gate').classList.contains('open')) { hideReconnectBanner(); return; }
    if (CFG.indexMode === 'local' && !Auth.token) { /* local index still needs Drive for media */ }
    const now = Date.now();
    if (!Auth.token) { showReconnectBanner('expired'); return; }
    const left = Auth.exp - now;
    if (left <= 0) showReconnectBanner('expired');
    else if (left <= 10 * 60 * 1000) showReconnectBanner('soon', Math.max(1, Math.ceil(left / 60000)));
    else hideReconnectBanner();
  }

  /* v1.7: offline banner — the cached index still browses; photos/originals need the network */
  function updateOnlineBanner() {
    const b = $('offlineBanner'); if (!b) return;
    const off = navigator.onLine === false;
    b.classList.toggle('show', off);
    document.body.classList.toggle('offline-on', off);
    if (off) hideReconnectBanner();
    else checkSessionBanner();
  }

  async function reconnectNow() {
    if (reconnectBusy) return;
    if (!CFG.clientId) { hideReconnectBanner(); showGate('setup'); openSheet('settingsSheet'); return; }
    reconnectBusy = true;
    const btn = $('reconnectBtn');
    const old = btn ? btn.textContent : '';
    if (btn) { btn.textContent = '연결 중…'; btn.disabled = true; }
    try {
      if (btn) btn.textContent = '연결 중…';
      await Auth.login('');
      await updateAuthUI();
      hideReconnectBanner();
      toast('다시 연결됐어요 — 보던 화면 그대로 이어서 봐요', 2200);
      retryAfterReconnect();
    } catch (e) {
      const m = e && e.message ? e.message : 'login_error';
      if (m === 'access_denied' || m === 'popup_closed') toast('다시 연결이 취소됐어요', 2400);
      else if (m === 'popup_failed_to_open') toast('브라우저가 로그인 팝업을 막았어요 — 허용 후 다시 눌러 주세요', 3200);
      else toast('다시 연결 실패: ' + m, 3000);
      updateAuthUI();
      checkSessionBanner();
    } finally {
      reconnectBusy = false;
      if (btn) { btn.textContent = old || '다시 연결'; btn.disabled = false; }
    }
  }

  function retryAfterReconnect() {
    // Clear failed pending lookups and repaint the current screen in place (no navigation, no reload)
    try { Thumb.pend.clear(); Thumb.folderPend.clear(); } catch (_) {}
    try {
      if ($('lightbox').classList.contains('open')) renderSlide();
      else if (state.tab === 'home') refreshHomeLive();
      else if (state.tab === 'albums') renderAlbums();
      else if (state.tab === 'collections') renderCollections();
      else if (state.tab === 'library') {
        if (state.searchMode) { /* keep search results as they are */ }
        else if (state.list && state.list.length) { renderGrid(true); updateHero(); }
        else { state.contextKey = ''; ensureContext(); }
      }
    } catch (_) {}
    updateSettingsStatus();
  }

  function errMessage(e) {
    const m = (e && e.message) || String(e || 'error');
    if (m === 'index_folder_not_found' || m === 'manifest_missing_in_folder') {
      return "드라이브에서 '앱인덱스' 폴더를 찾지 못했어요. 설정에서 인덱스 폴더 ID를 입력하거나, 로그인한 계정에 공유 드라이브 접근 권한이 있는지 확인해 주세요.";
    }
    if (m === 'local_index_missing') return "로컬 data/manifest.json 이 없어요. 설정에서 'Google Drive 앱인덱스' 모드를 선택해 주세요.";
    if (m === 'manifest_invalid') return '인덱스 파일 형식이 올바르지 않아요.';
    if (m === 'gis_load_failed') return 'Google 로그인 스크립트를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
    if (m.indexOf('drive_list_403') === 0) return '드라이브 접근이 거부됐어요 (403). OAuth 동의 화면의 테스트 사용자에 내 이메일이 있는지, 클라이언트 ID가 올바른지 확인해 주세요.';
    return '불러오지 못했어요: ' + m;
  }

  /* ───────────────────────────── boot ───────────────────────────── */
  async function boot() {
    bindStaticEvents();
    Auth.restore();
    $('originTxt').textContent = window.location.origin;
    $('clientIdInput').value = CFG.clientId;
    $('folderIdInput').value = CFG.folderId;
    $('modeDrive').checked = CFG.indexMode === 'drive';
    $('modeLocal').checked = CFG.indexMode === 'local';
    if (!CFG.clientId) { showGate('setup'); updateAuthUI(); return; }
    if (!Auth.valid()) { showGate('auth'); updateAuthUI(); return; }
    await startApp();
  }

  async function startApp() {
    showGate('loading', '인덱스 위치 확인 중…');
    try {
      if (!Index.manifest) {
        await Index.init((stage, got, total) => {
          if (stage === 'discover') setGateProgress(false, "'앱인덱스' 폴더를 찾는 중…");
          else if (stage === 'manifest') setGateProgress(true, '비공개 인덱스를 내려받는 중…');
          else if (stage === 'manifest-progress') {
            const f = total ? clamp(got / total, 0, 1) : 0;
            setGateProgress(!total, `비공개 인덱스를 내려받는 중… ${total ? Math.round(f * 100) + '% · ' : ''}${fmtMB(got)}${total ? ' / ' + fmtMB(total) : ''}`);
            if (total) { $('gateFill').classList.remove('indet'); $('gateFill').style.width = Math.round(f * 100) + '%'; }
          }
          else if (stage === 'manifest-cached') setGateProgress(false, '캐시된 인덱스 확인 중…');
        });
      }
      // v1.6: load the direct-made short (🎬 직접제작) statistics so the collected archive never counts them
      if (!Index.made) {
        setGateProgress(true, '🎬 직접제작 쇼츠 구분 준비 중…');
        try {
          await Index.loadMadeData((stage, got, total) => {
            if (total) {
              const f = clamp(got / total, 0, 1);
              setGateProgress(false, `🎬 직접제작 쇼츠 구분 준비 중… ${Math.round(f * 100)}%`);
              $('gateFill').style.width = Math.round(f * 100) + '%';
            }
          });
        } catch (e) { if (e instanceof AuthError) throw e; }
      }
      hideGate();
      initUIFromManifest();
      // v1.4: the app always opens on the Home screen (never a restored last view / featured member)
      goHome({ animate: !state.initializedOnce });
      state.initializedOnce = true;
      scheduleTagsLoad();
      updateOnlineBanner();
      updateAuthUI();
      updateSettingsStatus();
      checkSessionBanner();
      // v1.5: show what the incremental (MD5) sync did — reuse N · refresh M
      const st = Index.syncStats;
      if (st && !st.sameVersion && (st.reused || st.updated || st.fresh || st.removed)) {
        const saving = st.bytesReused ? ` (${fmtMB(st.bytesReused)} 절약)` : '';
        const changed = st.updated + st.fresh;
        setTimeout(() => toast(`⚡ 인덱스 증분 동기화 · 재사용 ${st.reused}개${saving} · 갱신 ${changed}개` + (st.removed ? ` · 정리 ${st.removed}개` : ''), 3600), 420);
      }
      if (!state.sessionTimer) state.sessionTimer = setInterval(checkSessionBanner, 20000);
    } catch (e) {
      if (e instanceof AuthError) { onAuthLost(); return; }
      showGate('error', errMessage(e));
    }
  }

  function initUIFromManifest() {
    const m = Index.manifest;
    const subEl = $('totalSub');
    const narrow = window.matchMedia && window.matchMedia('(max-width: 359px)').matches;
    subEl.textContent = narrow ? (`수집 ${fmtNum(archiveTotal())} · ${(archiveBytes() / 1e9).toFixed(1)}GB`) : (`수집 ${fmtNum(archiveTotal())} · 제작 ${fmtNum(madeTotal())}`);
    subEl.title = `수집 ${fmtNum(archiveTotal())} · 직접제작 ${fmtNum(madeTotal())} · ${(archiveBytes() / 1e9).toFixed(1)}GB`;
    // v1.4: do NOT restore lastView and do NOT auto-open featured[0]/groups[0].
    // The Home screen is the entry point and library context starts empty until the user picks a group/chip.
    state.initialized = true;
    syncKindSeg();
    renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); applyDeckScope();
    syncSortBtn(); syncAspectBtn(); syncDensityBtn(); syncV1Toggle();
    renderPresetStrip(); renderActiveFilters();
    try { syncAlbumSeg(); renderSearchView(); } catch (_) {}
  }

  async function updateAuthUI() {
    const st = $('authStatus'), txt = $('authStatusTxt'), dot = $('authDot');
    const ok = Auth.valid();
    dot.className = 'dot' + (ok ? ' ok' : '');
    st.className = 'set-status ' + (ok ? 'on' : 'off');
    txt.textContent = ok ? ('로그인됨' + (Auth.email ? ' · ' + Auth.email : '')) : '로그인 안 됨';
    $('loginBtn').textContent = ok ? 'Google 다시 로그인' : 'Google 로그인';
    const hintEl = $('loginHintTxt');
    if (hintEl) hintEl.textContent = CFG.loginHint || '—';
    if (ok && !Auth.email) {
      try {
        const u = await driveAbout();
        if (u && u.emailAddress) { Auth.email = u.emailAddress; CFG.loginHint = u.emailAddress; txt.textContent = '로그인됨 · ' + Auth.email; if (hintEl) hintEl.textContent = Auth.email; }
      } catch (e) { if (e instanceof AuthError) onAuthLost(); }
    }
  }

  function updateSettingsStatus() {
    const m = Index.manifest;
    $('idxState').textContent = m ? '준비됨' : (CFG.indexMode === 'local' ? '로컬 data/ 모드' : '대기');
    let folderTxt = '—';
    if (Index.source === 'local') folderTxt = '로컬 data/ 폴더';
    else if (Index.folderId) folderTxt = (Index.source === 'manual' ? '직접 지정 · ' : '자동 감지 · ') + Index.folderId.slice(0, 14) + (Index.folderId.length > 14 ? '…' : '');
    $('idxFolder').textContent = folderTxt;
    $('idxVersion').textContent = m ? (m.version || '—') : '—';
    const syncEl = $('idxSync');
    if (syncEl) syncEl.textContent = Index.syncStats ? Index.syncSummaryText() + (Index.syncStats.manifestReused ? ' · manifest 재사용' : '') : '—';
    updateFavsBackupStatus();
    const av = $('appVerTxt'); if (av) av.textContent = 'v' + APP_VERSION;
    const cacheEl = $('idxCache');
    cacheEl.textContent = '계산 중…';
    (async () => {
      let txt = '—';
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (est && est.usage != null) txt = fmtSize(est.usage);
        }
      } catch (_) {}
      try {
        const ks = await IDB.keys('chunks');
        txt += ` · 청크 ${ks.length}개`;
      } catch (_) {}
      const s = Index.syncStats;
      if (s) txt += ` · 재사용 ${s.reused}개 · 갱신 ${s.updated + s.fresh}개`;
      cacheEl.textContent = txt;
    })();
  }

  /* ───────────────────────────── context loading ───────────────────────────── */
  function manifestRef() { return Index.manifest; }
  function currentGroup() {
    const m = manifestRef(); if (!m) return null;
    return m.groups.find((g) => g.g === state.grp) || null;
  }
  function currentCollection() {
    const m = manifestRef(); if (!m || !state.col) return null;
    return m.collections.find((c) => c.k === state.col) || null;
  }

  /* v1.6: collected archive (수집) vs direct-made shorts (🎬 직접제작) counting helpers.
   * Made items stay out of every archive count; if Index.made failed to load we fall back to the
   * manifest's made collection totals so the archive total is still exact. */
  function madeTotal() {
    if (Index.made && Index.made.n != null) return Index.made.n;
    const m = manifestRef();
    if (!m) return 0;
    return (m.collections || []).filter((c) => isMadeCol(c.k)).reduce((a, c) => a + (c.n || 0), 0);
  }
  function madeBytes() { return (Index.made && Number(Index.made.bytes)) || 0; }
  function madeKinds() {
    if (Index.made && Index.made.kinds && Object.keys(Index.made.kinds).length) return Index.made.kinds;
    const n = madeTotal();
    return n ? { '움짤': n } : {}; // current index: every made short is a WebP 움짤
  }
  function archiveTotal() { const m = manifestRef(); return m ? Math.max(0, (m.total || 0) - madeTotal()) : 0; }
  function archiveBytes() { const m = manifestRef(); return m ? Math.max(0, (Number(m.totalBytes) || 0) - madeBytes()) : 0; }
  function archiveKinds() {
    const m = manifestRef(); const out = { '사진': 0, '움짤': 0, '영상': 0 }; if (!m) return out;
    const mk = madeKinds();
    for (const k of ['사진', '움짤', '영상']) out[k] = Math.max(0, ((m.kinds && m.kinds[k]) || 0) - (mk[k] || 0));
    return out;
  }
  function groupMadeCount(g) { return (Index.made && Index.made.groups && Index.made.groups[g.g]) || 0; }
  function groupArchiveCount(g) { return Math.max(0, (g.n || 0) - groupMadeCount(g)); }
  function groupMadeKinds(g) {
    if (Index.made && Index.made.groupKinds && Index.made.groupKinds[g.g]) return Index.made.groupKinds[g.g];
    const n = groupMadeCount(g); return n ? { '움짤': n } : {};
  }
  function groupArchiveKinds(g) {
    const out = { '사진': 0, '움짤': 0, '영상': 0 }; const mk = groupMadeKinds(g);
    for (const k of ['사진', '움짤', '영상']) out[k] = Math.max(0, ((g.k && g.k[k]) || 0) - (mk[k] || 0));
    return out;
  }
  function memMadeCount(g, mem) { return (Index.made && Index.made.mems && Index.made.mems[g.g] && Index.made.mems[g.g][mem]) || 0; }
  function memArchiveCount(g, mem, cnt) { return Math.max(0, (cnt || 0) - memMadeCount(g, mem)); }
  function archiveSources() {
    const m = manifestRef(); if (!m) return [];
    const ms = (Index.made && Index.made.sources) || {};
    return (m.sources || []).map((s) => ({ s: s.s, n: Math.max(0, (s.n || 0) - (ms[s.s] || 0)) })).filter((s) => s.n > 0);
  }
  function madeCollectionCard(k) {
    const m = manifestRef(); if (!m) return null;
    const cols = m.collections || [];
    const byK = cols.find((c) => c.k === k);
    if (byK) return byK;
    const ver = k === 'made_v2' ? 'v2' : 'solo';
    return { k, label: ver === 'v2' ? '직접제작 v2' : '단독 제작', sub: '', n: 0, f: 'c_' + k + '.json', ver };
  }
  function verLabelOf(colKey, ver) {
    const m = manifestRef();
    const c = m && (m.collections || []).find((x) => x.k === (colKey || MADE_KEY_OF_VER[ver] || ''));
    if (c) return c.label.replace(/^[^\w가-힣]+/u, '').trim() || c.label;
    return ver === 'solo' ? '단독' : (ver || '');
  }

  function partBytesOf(part) {
    const f = Index.files.get(part.f);
    return parseInt(part.b, 10) || (f ? parseInt(f.size || '0', 10) : 0) || 0;
  }
  function groupPartsOf(group) {
    return (group.parts && group.parts.length) ? group.parts : [{ f: 'g_' + group.slug + '.json', n: group.n, b: 0 }];
  }
  function loadBarText(pr, label) {
    const pct = Math.round(clamp(pr.frac, 0, 1) * 100);
    const mb = `${fmtMB(pr.got)} / ${fmtMB(pr.partTotal || pr.totalBytes || 0)}`;
    if (pr.phase === 'retry') return `${label} 연결이 흔들려 다시 시도 중… (${pr.attempt || 1}회)`;
    if (pr.phase === 'parse') return `${label} 인덱스 해석 중… ${fmtMB(pr.partTotal || pr.got)}`;
    if (pr.phase === 'cache') return `${label} 캐시에서 불러오는 중… ${fmtMB(pr.partTotal || pr.got)}`;
    if (pr.phase === 'mem') return `${label} 준비 중…`;
    return `${label} 불러오는 중… ${pct}% · ${mb}` + (pr.n > 1 ? ` (${pr.i + 1}/${pr.n})` : '');
  }

  // v1.5: byte-accurate progress for shards (big shards like g_ive.json 16.6MB show MB + % + phase)
  async function loadGroupItems(group, onProgress) {
    const items = [];
    const parts = groupPartsOf(group);
    const sizes = parts.map(partBytesOf);
    const totalBytes = sizes.reduce((a, b) => a + b, 0);
    let doneBytes = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], partBytes = sizes[i];
      const d = await Index.getChunk(part.f, (got, total, phase, attempt) => {
        if (!onProgress) return;
        const t = Math.max(partBytes, total || 0) || got || 0;
        const used = (phase === 'parse' || phase === 'cache' || phase === 'mem') ? t : Math.min(got, t);
        const frac = totalBytes ? (doneBytes + used) / totalBytes : (parts.length ? (i + (t ? clamp(got / t, 0, 1) : 0)) / parts.length : 0);
        onProgress({ i, n: parts.length, got: used, partTotal: t, doneBytes, totalBytes, frac, phase, attempt: attempt || 0, group: group.g });
      });
      for (let j = 0; j < d.items.length; j++) items.push(tupleToItem(d.items[j], group.g));
      doneBytes += partBytes;
    }
    return items;
  }

  // v1.5: raw tuples only (no item objects) — the random feed samples from this to keep memory low
  async function loadGroupRawTuples(group, onProgress) {
    const parts = groupPartsOf(group);
    const sizes = parts.map(partBytesOf);
    const totalBytes = sizes.reduce((a, b) => a + b, 0);
    let doneBytes = 0;
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], partBytes = sizes[i];
      const d = await Index.getChunk(part.f, (got, total, phase, attempt) => {
        if (!onProgress) return;
        const t = Math.max(partBytes, total || 0) || got || 0;
        const used = (phase === 'parse' || phase === 'cache' || phase === 'mem') ? t : Math.min(got, t);
        const frac = totalBytes ? (doneBytes + used) / totalBytes : 0;
        onProgress({ i, n: parts.length, got: used, partTotal: t, doneBytes, totalBytes, frac, phase, attempt: attempt || 0, group: group.g });
      });
      for (let j = 0; j < d.items.length; j++) out.push(d.items[j]);
      doneBytes += partBytes;
    }
    return out;
  }

  async function ensureContext() {
    const m = manifestRef();
    if (!m) return;
    const seq = ++state.loadSeq;

    if (state.tab === 'favs') {
      hideLoadBar();
      state.contextKey = 'favs';
      state.base = Object.values(getFavs()).reverse();
      state.baseOrder = '';
      recompute();
      return;
    }
    if (state.searchMode) { recompute(); return; }

    // v1.6: 🎬 직접제작 쇼츠 scope — reads only the two made collection chunks, never the full archive
    if (state.scope === 'made') {
      const key = 'made';
      if (state.contextKey !== key || !Index.madeItems) {
        state.contextKey = key;
        state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
        updateTitle(); renderGridEmptyLoading('🎬 직접제작 쇼츠를 불러오는 중…');
        showLoadBar(true, '🎬 직접제작 쇼츠 불러오는 중…');
        try {
          if (!Index.madeItems) {
            await Index.loadMadeItems((stage, got, total, phase, c) => {
              if (seq !== state.loadSeq) return;
              if (phase === 'retry') { paintLoad(0, '🎬 직접제작 쇼츠 연결이 흔들려 다시 시도 중…'); return; }
              const t = Math.max(total || 0, (Index.expected.get(c && c.f) || {}).size || 0) || got || 0;
              const lbl = '🎬 직접제작 쇼츠 불러오는 중…';
              if (phase === 'parse') paintLoad(1, `${lbl} 해석 중… ${fmtMB(t)}`);
              else if (phase === 'cache' || phase === 'mem') paintLoad(1, `${lbl} 캐시에서 불러오는 중…`);
              else paintLoad(t ? clamp(got / t, 0, 1) : 0, `${lbl} ${t ? Math.round(clamp(got / t, 0, 1) * 100) + '% · ' : ''}${fmtMB(got)} / ${fmtMB(t)}`);
            });
          }
          if (seq !== state.loadSeq) return;
          state.base = Index.madeItems || [];
          state.baseOrder = 'newest';
          if (!Index.made) Index.made = Index.buildMadeStats(state.base);
        } catch (e) {
          if (seq !== state.loadSeq) return;
          hideLoadBar();
          if (e instanceof AuthError) { onAuthLost(); return; }
          renderGridMessage('직접제작 쇼츠를 불러오지 못했어요: ' + escapeHtml(e.message || e), true);
          return;
        }
      }
      hideLoadBar();
      if (Index.madeItems) state.base = Index.madeItems;
      state.baseOrder = 'newest';
      recompute();
      return;
    }

    if (state.grp) {
      const g = currentGroup();
      if (!g) { state.grp = ''; return ensureContext(); }
      const key = 'g:' + g.slug;
      if (state.contextKey !== key) {
        state.contextKey = key;
        state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
        updateTitle(); renderGridEmptyLoading('인덱스를 불러오는 중…');
        showLoadBar(true, `‘${g.g}’ 인덱스 불러오는 중…`);
        try {
          const items = await loadGroupItems(g, (pr) => {
            if (seq !== state.loadSeq) return;
            paintLoad(pr.frac, loadBarText(pr, `‘${g.g}’`));
          });
          if (seq !== state.loadSeq) return;
          state.base = items;
          state.baseOrder = 'newest'; // group chunks are dt DESC, name ASC
        } catch (e) {
          if (seq !== state.loadSeq) return;
          hideLoadBar();
          if (e instanceof AuthError) { onAuthLost(); renderGridMessage('세션이 만료됐어요. 다시 로그인해 주세요.'); return; }
          renderGridMessage('인덱스를 불러오지 못했어요: ' + escapeHtml(e.message || e), true);
          return;
        }
      }
      hideLoadBar();
      recompute();
      return;
    }

    if (state.col) {
      const c = currentCollection();
      if (!c) { state.col = ''; return ensureContext(); }
      const key = 'c:' + c.k;
      if (state.contextKey !== key) {
        state.contextKey = key;
        state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
        updateTitle(); renderGridEmptyLoading('컬렉션을 불러오는 중…');
        showLoadBar(true, `컬렉션 ‘${c.label}’ 불러오는 중…`);
        try {
          const d = await Index.getChunk(c.f, (got, total, phase, attempt) => {
            if (seq !== state.loadSeq) return;
            if (phase === 'retry') { paintLoad(0, `컬렉션 ‘${c.label}’ 연결이 흔들려 다시 시도 중… (${attempt || 1}회)`); return; }
            const t = Math.max(total || 0, (Index.expected.get(c.f) || {}).size || 0) || got || 0;
            let txt;
            if (phase === 'parse') txt = `컬렉션 ‘${c.label}’ 해석 중… ${fmtMB(t)}`;
            else if (phase === 'cache' || phase === 'mem') txt = `컬렉션 ‘${c.label}’ 캐시에서 불러오는 중…`;
            else txt = `컬렉션 ‘${c.label}’ 불러오는 중… ${t ? Math.round(clamp(got / t, 0, 1) * 100) + '% · ' : ''}${fmtMB(got)} / ${fmtMB(t)}`;
            paintLoad(t ? clamp(got / t, 0, 1) : 0, txt);
          });
          if (seq !== state.loadSeq) return;
          state.base = d.items.map((t) => tupleToItem(t, t[9] || ''));
          state.baseOrder = 'newest'; // collection chunks are dt DESC, name ASC
        } catch (e) {
          if (seq !== state.loadSeq) return;
          hideLoadBar();
          if (e instanceof AuthError) { onAuthLost(); return; }
          renderGridMessage('컬렉션을 불러오지 못했어요: ' + escapeHtml(e.message || e), true);
          return;
        }
      }
      hideLoadBar();
      recompute();
      return;
    }

    // 전체
    if (state.allLoaded && state.allItems) {
      state.contextKey = 'all';
      state.base = state.allItems;
      state.baseOrder = '';
      hideLoadBar();
      recompute();
      return;
    }
    await loadAllItems(seq);
  }

  async function loadAllItems(seq) {
    const m = manifestRef();
    const all = [];
    const jobs = [];
    m.groups.forEach((g) => { for (const part of groupPartsOf(g)) jobs.push({ g, part }); });
    const sizes = jobs.map((j) => partBytesOf(j.part));
    const totalBytes = sizes.reduce((a, b) => a + b, 0);
    let doneBytes = 0;
    state.contextKey = 'all';
    state.base = []; state.list = []; state.total = 0; state.rendered = 0;
    updateTitle(); renderGridEmptyLoading('전체 인덱스를 불러오는 중…');
    showLoadBar(true, '전체 인덱스 불러오는 중…');
    try {
      for (let ji = 0; ji < jobs.length; ji++) {
        if (seq !== state.loadSeq) return;
        const g = jobs[ji].g, part = jobs[ji].part, partBytes = sizes[ji] || 0;
        const d = await Index.getChunk(part.f, (got, total, phase, attempt) => {
          if (seq !== state.loadSeq) return;
          const t = Math.max(partBytes, total || 0) || got || 0;
          const used = (phase === 'parse' || phase === 'cache' || phase === 'mem') ? t : Math.min(got, t);
          const frac = totalBytes ? (doneBytes + used) / totalBytes : (ji + (t ? clamp(got / t, 0, 1) : 0)) / jobs.length;
          let txt;
          if (phase === 'retry') txt = `전체 인덱스 연결이 흔들려 다시 시도 중… (${attempt || 1}회) (${g.g})`;
          else if (phase === 'parse') txt = `전체 인덱스 해석 중… ${fmtMB(t)} (${g.g})`;
          else if (phase === 'cache' || phase === 'mem') txt = `전체 인덱스 캐시에서 불러오는 중… (${g.g})`;
          else txt = `전체 인덱스 불러오는 중… ${Math.round(clamp(frac, 0, 1) * 100)}% · ${fmtMB(doneBytes + used)} / ${fmtMB(totalBytes)} (${g.g})`;
          paintLoad(frac, txt);
        });
        for (let j = 0; j < d.items.length; j++) all.push(tupleToItem(d.items[j], g.g));
        doneBytes += partBytes;
      }
      if (seq !== state.loadSeq) return;
      state.allItems = all; state.allLoaded = true; state.base = all; state.baseOrder = '';
      hideLoadBar();
      recompute();
    } catch (e) {
      if (seq !== state.loadSeq) return;
      hideLoadBar();
      if (e instanceof AuthError) { onAuthLost(); return; }
      renderGridMessage('전체 인덱스를 불러오지 못했어요: ' + escapeHtml(e.message || e), true);
    }
  }

  /* ───────────────────────────── filtering & sorting ───────────────────────────── */
  function deactivateRandom() {
    const R = state.random;
    if (!R) return;
    R.active = false; R.raw = null; R.pool = null; R.seen = null; R.source = ''; R.label = ''; R.grp = '';
  }
  function recompute() {
    const m = manifestRef();
    if (!m) return;
    if (state.random.active) {
      const R = state.random;
      const wasGroup = R.source === 'group', gName = R.grp;
      const hadGrp = state.grp;
      deactivateRandom();
      if (wasGroup && !hadGrp) {
        // leaving a group-sampled random feed via a filter/count change: reload that group as the normal library context
        state.grp = gName || ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = '';
        state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
        updateTitle();
        ensureContext();
        return;
      }
    }
    const q = state.searchMode ? state.q.trim().toLowerCase() : '';
    const favMode = state.tab === 'favs';
    const scope = state.scope === 'made' ? 'made' : 'archive';
    const hideV1 = !favMode && state.hideV1 && state.ver !== 'v1' && state.col !== 'made_v1';
    const src = favMode ? '' : state.src;
    const cutoff = timeCutoffFor(state.timeRange); // v1.7: 24h/7d/30d quick filter (YYYY-MM-DD compare)
    const mediaCut = mediaCutoffFor(state.mediaRange); // v2.0: media-date period (1m/3m/6m/1y)
    const onlyIds = (!favMode && state.onlyFavs) ? favIds() : null;
    // v1.8: tag filters are scoped to the current group (member names like 지우 exist in several groups)
    syncTagResetForGroup();
    const isArchive = !favMode && scope === 'archive';
    const memView = isArchive && !!state.grp && isRealMemberName(state.mem);
    const teamView = isArchive && !!state.grp && (!state.mem || state.mem === '단체');
    const incGroup = !!(memView && state.includeGroup && Tags.ready);
    const tagSel = (teamView && Tags.ready && state.tagMembers && state.tagMembers.length) ? state.tagMembers.slice() : null;
    const tagMode = state.tagMode === 'or' ? 'or' : 'and';
    // v2.0: O(1) reverse-index sets (member → Set of ids) instead of per-photo array scans
    const memTagSet = (memView && Tags.ready) ? Tags.idsForMember(state.mem) : null;
    const tagSet = tagSel ? Tags.matchSet(tagSel, tagMode) : null;
    let extraN = 0, candN = 0;
    const arr = [];
    const base = state.base;
    for (let i = 0; i < base.length; i++) {
      const it = base[i];
      let teamCand = false;
      if (!favMode) {
        // v1.6: collected archive (수집) and direct-made shorts (🎬 직접제작) never mix outside the hearts tab
        const made = isMadeItem(it);
        if (scope === 'made' ? !made : made) continue;
        if (state.col && it.col !== state.col) continue;
        if (state.grp && it.grp !== state.grp) continue;
        if (state.mem && it.mem !== state.mem) {
          // v1.8: '단체 사진 포함' — same-group 단체 photos whose face tags include this member become extra candidates
          if (memView && it.mem === '단체' && Tags.ready) {
            const hit = memTagSet ? memTagSet.has(it.id) : false;
            if (hit) teamCand = true; else continue;
          } else continue;
        }
        if (state.ver && it.ver !== state.ver) continue;
        if (onlyIds && !onlyIds.has(it.id)) continue;
        // v1.8/v2.0: 단체 뷰 다중 멤버 태그 필터 — 모두 포함(AND) / 하나라도(OR), reverse-index Set 조회
        if (tagSet && !tagSet.has(it.id)) continue;
      }
      if (state.kind && it.kind !== state.kind) continue;
      if (hideV1 && it.ver === 'v1') continue;
      if (state.sameDay && itemMediaDate(it) !== state.sameDay) continue; // v1.7: 📅 같은 날 filter
      if (cutoff && (it.dt || '') < cutoff) continue;
      if (state.bigOnly && !isBigItem(it)) continue;
      if (state.quality && !matchQuality(it, state.quality)) continue;
      if (mediaCut) { const imd = itemMediaDate(it); if (!imd || imd < mediaCut) continue; }
      if (src) {
        const isrc = it.src || (it.src = classifySource(it.name));
        if (isrc !== src) continue;
      }
      if (q) {
        const nm = it.name.toLowerCase();
        if (nm.indexOf(q) < 0 && (it.mem || '').toLowerCase().indexOf(q) < 0 && (it.grp || '').toLowerCase().indexOf(q) < 0) continue;
      }
      if (teamCand) { if (!incGroup) { candN++; continue; } extraN++; }
      arr.push(it);
    }
    if (state.sort === 'largest') arr.sort((a, b) => (b.size || 0) - (a.size || 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    else if (state.sort === 'oldest') arr.sort(cmpMediaOldest);
    else if (state.sort === 'random') {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    } else arr.sort(cmpMediaNewest); // v1.7: real media date (filename) newest — unknown dates last
    state.tagExtra = extraN;
    state.tagExtraAvail = candN + extraN;
    state.list = arr;
    state.total = arr.length;
    state.rendered = 0;
    // v1.7: prune selections that are no longer visible after a filter change so the count never lies
    if (state.selectMode && state.selected.size) {
      const vis = new Set();
      for (let i = 0; i < arr.length; i++) if (state.selected.has(arr[i].id)) vis.add(arr[i].id);
      if (vis.size !== state.selected.size) { state.selected = vis; updateSelSummary(); }
    }
    updateTitle();
    renderGrid(true);
  }

  function updateTitle() {
    const el = $('sectionTitle');
    let title = '';
    if (state.random.active) title = '랜덤 감상 · ' + (state.random.label || '전체');
    else if (state.tab === 'favs') title = state.searchMode ? '“' + state.q + '” 하트 검색' : '하트 보관함';
    else if (state.searchMode) title = (state.q ? '“' + state.q + '” 검색' : '조건 검색') + (state.scope === 'made' ? ' · 직접제작' : '');
    else if (state.scope === 'made') {
      const parts = ['직접제작 쇼츠'];
      if (state.grp && state.mem) parts.push(state.grp + ' · ' + state.mem);
      else if (state.grp) parts.push(state.grp);
      title = parts.join(' · ');
    } else {
      const parts = [];
      if (state.col) { const c = currentCollection(); parts.push(c ? c.label : state.col); }
      if (state.grp && state.mem) parts.push(state.grp + ' · ' + state.mem);
      else if (state.grp) parts.push(state.col ? state.grp : state.grp + ' 전체');
      else if (!state.col) parts.push('전체 보관함');
      title = parts.join(' · ');
    }
    if (state.random.active) { /* random feed title already set */ }
    else {
      if (state.src) title += ' · #' + state.src;
      if (state.ver) title += ' · ' + (state.ver === 'solo' ? '단독' : state.ver);
    }
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = title;
    span.style.minWidth = '0'; span.style.overflow = 'hidden'; span.style.textOverflow = 'ellipsis'; span.style.whiteSpace = 'nowrap';
    el.appendChild(span);
    if (state.col && !state.searchMode && state.tab !== 'favs') {
      const x = document.createElement('button');
      x.className = 'clear-x'; x.type = 'button'; x.textContent = '×'; x.title = '컬렉션 해제'; x.setAttribute('aria-label', '컬렉션 해제');
      x.onclick = () => { state.col = ''; state.grp = ''; state.contextKey = ''; goHome({ animate: false }); };
      el.appendChild(x);
    }
    const scEl = $('sectionCount');
    scEl.textContent = fmtNum(state.total) + '개';
    if (state.tagExtra > 0) {
      const ex = document.createElement('span'); ex.className = 'cnt-extra'; ex.id = 'sectionCountExtra';
      ex.textContent = ' (단체 포함 +' + fmtNum(state.tagExtra) + ')';
      scEl.appendChild(ex);
    }
    // v1.9: while the hero cover card is showing it already carries the title + count, so the repeated
    // section header row is hidden (it stays for hearts / search views where the hero is hidden).
    const heroOn = !(state.tab === 'favs' || state.searchMode);
    const meta = $('sectionMeta');
    if (meta) meta.classList.toggle('hidden', heroOn);
    const tagDone = $('tagSheetDone');
    if (tagDone) tagDone.textContent = (state.tagMembers && state.tagMembers.length) ? ('완료 · ' + fmtNum(state.total) + '장') : '완료';
    updateHero();
    renderTagRow();
    renderActiveFilters();
    renderMonthJump();
  }

  /* ───────────────────────────── hero ───────────────────────────── */
  let heroSeq = 0;
  function heroKey() { return 'hero_' + state.scope + '_' + (state.grp || 'all') + '_' + (state.mem || 'all'); }
  function getHeroPin() {
    try { const map = JSON.parse(localStorage.getItem(LS.hero) || '{}'); const p = map[heroKey()]; return (p && p.id) ? p : null; } catch (_) { return null; }
  }
  function setHeroPin(it) {
    try {
      const map = JSON.parse(localStorage.getItem(LS.hero) || '{}');
      map[heroKey()] = { id: it.id, parent: it.parent, name: it.name || '' };
      localStorage.setItem(LS.hero, JSON.stringify(map));
    } catch (_) {}
    updateHero();
  }
  function updateHero() {
    const wrap = $('heroWrap');
    const hideHero = state.tab === 'favs' || state.searchMode;
    wrap.classList.toggle('hidden', hideHero);
    if (hideHero) return;
    const m = manifestRef();
    if (!m) return;
    let title = '전체 보관함';
    const isMadeScope = state.scope === 'made';
    if (state.random.active) {
      title = '랜덤 감상';
      $('heroTitle').textContent = title;
      $('heroSub').textContent = fmtNum(state.total) + '개 · ' + (state.random.label || '전체');
      $('heroTitle').title = '랜덤 감상 · ' + (state.random.label || '전체');
      paintHero((state.list[0] && state.list[0].id) || '', (state.list[0] && state.list[0].parent) || '');
      return;
    }
    else if (isMadeScope) {
      title = '직접제작 쇼츠';
      if (state.grp && state.mem) title += ' · ' + state.grp + ' · ' + state.mem;
      else if (state.grp) title += ' · ' + state.grp;
      else if (state.ver) title += ' · ' + verLabelOf('', state.ver);
    }
    else if (state.col) { const c = currentCollection(); title = c ? c.label : state.col; }
    else if (state.grp && state.mem) title = state.grp + ' · ' + state.mem;
    else if (state.grp) title = state.grp;
    $('heroTitle').removeAttribute('title');
    $('heroTitle').textContent = title;
    $('heroSub').textContent = fmtNum(state.total) + '개 · ' + (isMadeScope ? '직접제작 쇼츠' : (state.tagExtra > 0 ? '단체 포함 +' + fmtNum(state.tagExtra) : '수집 아카이브'));
    const pinned = getHeroPin();
    const feat = state.mem ? (m.featured || []).find((f) => f.g === state.grp && (f.m || '') === state.mem) : null;
    const grpObj = state.grp ? m.groups.find((g) => g.g === state.grp) : null;
    const colObj = state.col ? currentCollection() : null;
    let coverId = '', coverP = '';
    if (pinned) { coverId = pinned.id; coverP = pinned.parent || ''; }
    else if (isMadeScope) {
      const mc = madeCollectionCard(MADE_KEY_OF_VER[state.ver] || 'made_v2');
      if (!state.grp && mc && mc.cover) { coverId = mc.cover; coverP = mc.coverP || ''; }
      else if (state.list[0]) { coverId = state.list[0].id; coverP = state.list[0].parent; }
      else if (mc && mc.cover) { coverId = mc.cover; coverP = mc.coverP || ''; }
    }
    else if (feat && feat.cover) { coverId = feat.cover; coverP = feat.coverP || ''; }
    else if (grpObj && grpObj.cover) { coverId = grpObj.cover; coverP = grpObj.coverP || ''; }
    else if (colObj && colObj.cover) { coverId = colObj.cover; coverP = colObj.coverP || ''; }
    else if (state.list[0]) { coverId = state.list[0].id; coverP = state.list[0].parent; }
    paintHero(coverId, coverP);
  }
  function paintHero(coverId, coverP) {
    const bg = $('heroBg');
    const seq = ++heroSeq;
    if (!coverId) { bg.classList.remove('loaded'); bg.removeAttribute('src'); return; }
    if (bg.dataset.fid === coverId && bg.classList.contains('loaded')) return;
    bg.dataset.fid = coverId;
    bg.classList.remove('loaded');
    Thumb.get(coverId, coverP).then((u) => {
      if (seq !== heroSeq || !u) return;
      return probeThumbUrl(u, coverId, coverP, 1080, { priority: 'hi', maxAttempts: 3 }).then((url) => {
        if (seq !== heroSeq || bg.dataset.fid !== coverId) return;
        if (!url) return;
        bg.src = url; bg.classList.add('loaded');
      });
    }).catch((e) => { if (e instanceof AuthError) onAuthLost(); });
  }

  /* ───────────────────────────── strips (chips) ───────────────────────────── */
  function chip2l(name, count, active, onclick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip chip-2l' + (active ? ' active' : '');
    const s1 = document.createElement('span'); s1.className = 'cname'; s1.textContent = name;
    const s2 = document.createElement('span'); s2.className = 'ccnt mono-num'; s2.textContent = count;
    b.appendChild(s1); b.appendChild(s2);
    b.onclick = onclick;
    return b;
  }

  // v1.6: keep the active chip visible when a strip is rebuilt (e.g. opening 키키 from Home used to leave
  // its chip at x=460 outside the 59..377 strip on a 390px phone). Horizontal scroll only — never the page.
  function centerActiveChip(strip) {
    if (!strip) return;
    const act = strip.querySelector('.chip.active');
    if (!act) return;
    try {
      const sr = strip.getBoundingClientRect(), ar = act.getBoundingClientRect();
      if (ar.left < sr.left + 6 || ar.right > sr.right - 16) {
        const target = strip.scrollLeft + (ar.left - sr.left) - Math.max(8, (sr.width - ar.width) / 2);
        strip.scrollLeft = Math.max(0, target);
      }
    } catch (_) {}
  }

  /* v1.6: 구분 switch — 수집 아카이브 ↔ 직접제작 쇼츠 (v1.9: a ▾ menu button — no cycling, shows the current scope) */
  function renderScopeRow() {
    const b = $('scopeBtn'); if (!b) return;
    const made = state.scope === 'made';
    b.innerHTML = '<span class="sc-nm">' + (made ? '직접제작 쇼츠' : '수집 아카이브') + '</span><span class="sc-cnt mono-num">' + fmtNum(made ? madeTotal() : archiveTotal()) + '</span><span class="sc-caret" aria-hidden="true">▾</span>';
    b.classList.toggle('made', made);
    b.title = made ? '보기 범위: 직접제작 쇼츠 — 눌러서 바꾸기' : '보기 범위: 수집 아카이브 — 눌러서 바꾸기';
  }
  function openScopeMenu() {
    openMenuSheet('보기 범위', [
      { key: 'archive', label: '수집 아카이브', sub: '수집한 사진 · 움짤 · 영상 ' + fmtNum(archiveTotal()) + '개', active: state.scope !== 'made', onPick: () => { switchScope('archive'); renderScopeRow(); } },
      { key: 'made', label: '직접제작 쇼츠', sub: '직접 만든 쇼츠 ' + fmtNum(madeTotal()) + '개', active: state.scope === 'made', onPick: () => { switchScope('made'); renderScopeRow(); } },
    ]);
  }

  function applyDeckScope() {
    const favs = state.tab === 'favs';
    if (favs) { renderPresetStrip(); renderTagRow(); return; }
    const made = state.scope === 'made';
    const m = manifestRef();
    $('scopeRow').classList.remove('hidden');
    $('groupRow').classList.remove('hidden');
    $('sourceRow').classList.toggle('hidden', made);
    const showVer = made || !!(m && (m.v1Count || 0) > 0);
    $('verRow').classList.toggle('hidden', !showVer);
    $('v1Toggle').style.display = made ? 'none' : '';
    syncKindSeg();
    renderPresetStrip();
    renderTagRow();
  }

  function switchScope(scope) {
    scope = scope === 'made' ? 'made' : 'archive';
    if (state.scope === scope && !state.searchMode) return;
    saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.random.active) leaveRandomForNav();
    state.scope = scope; state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.q = '';
    state.kind = scope === 'made' ? '' : '사진';
    state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
    state.tab = 'library';
    if (scope === 'archive') {
      // land on the biggest collected group instead of loading the whole 383k archive
      state.allContextChosen = false;
      const g = defaultLibraryGroup(); if (g) state.grp = g.g;
    } else state.allContextChosen = true;
    renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); syncKindSeg(); syncV1Toggle(); applyDeckScope();
    setActiveDock('library'); showView('library'); setDeckMode('library');
    updateTitle();
    ensureContext();
    scrollToTop(); restoreScrollFor(viewScrollKey());
  }

  // v1.6: dedicated entry into the 🎬 직접제작 쇼츠 scope (Home quick card / made collection cards)
  function openMade(opts) {
    opts = opts || {};
    if (!manifestRef()) return;
    saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.random.active) leaveRandomForNav();
    state.tab = 'library'; state.scope = 'made'; state.allContextChosen = true;
    state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = opts.ver || ''; state.q = '';
    state.kind = '';
    state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
    setActiveDock('library'); showView('library');
    renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); syncKindSeg(); syncV1Toggle(); applyDeckScope();
    setDeckMode('library');
    ensureContext();
    scrollToTop(); restoreScrollFor(viewScrollKey());
  }

  function renderGroupStrip() {
    const strip = $('groupStrip');
    strip.textContent = '';
    const m = manifestRef(); if (!m) return;
    if (state.scope === 'made') {
      strip.appendChild(chip2l('전체', fmtNum(madeTotal()), !state.grp && !state.searchMode && !state.random.active, () => {
        if (state.searchMode) exitSearchMode(false);
        if (state.random.active) leaveRandomForNav();
        state.tab = 'library'; state.allContextChosen = true; state.grp = ''; state.mem = ''; state.q = '';
        showView('library'); setActiveDock('library');
        renderGroupStrip(); renderMemberStrip(); ensureContext();
      }));
      const gs = (m.groups || []).map((g) => ({ g, n: groupMadeCount(g) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
      for (const x of gs) {
        const g = x.g;
        strip.appendChild(chip2l(g.g, fmtNum(x.n), state.grp === g.g && !state.searchMode, () => {
          if (state.searchMode) exitSearchMode(false);
          if (state.random.active) leaveRandomForNav();
          state.tab = 'library'; state.allContextChosen = false; state.grp = g.g; state.mem = ''; state.q = '';
          showView('library'); setActiveDock('library');
          renderGroupStrip(); renderMemberStrip(); ensureContext();
        }));
      }
      centerActiveChip(strip);
      return;
    }
    strip.appendChild(chip2l('전체', fmtNum(archiveTotal()), !state.grp && !state.searchMode && !state.random.active, () => {
      if (state.searchMode) exitSearchMode(false);
      if (state.random.active) leaveRandomForNav();
      state.tab = 'library'; state.allContextChosen = true; state.grp = ''; state.mem = ''; state.q = ''; state.col = '';
      showView('library'); setActiveDock('library');
      renderGroupStrip(); renderMemberStrip(); ensureContext();
    }));
    for (const g of m.groups) {
      strip.appendChild(chip2l(g.g, fmtNum(groupArchiveCount(g)), state.grp === g.g && !state.searchMode, () => {
        if (state.searchMode) exitSearchMode(false);
        if (state.random.active) leaveRandomForNav();
        state.tab = 'library'; state.allContextChosen = false; state.grp = g.g; state.mem = ''; state.col = '';
        showView('library'); setActiveDock('library');
        renderGroupStrip(); renderMemberStrip(); ensureContext();
      }));
    }
    centerActiveChip(strip);
  }

  function renderMemberStrip() {
    const row = $('memberRow'), strip = $('memberStrip');
    const g = state.grp ? currentGroup() : null;
    if (!g || state.tab === 'favs' || state.searchMode) { row.classList.add('hidden'); strip.textContent = ''; return; }
    const made = state.scope === 'made';
    const mems = made
      ? (g.mem || []).map((p) => [p[0], memMadeCount(g, p[0])]).filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1])
      : (g.mem || []).map((p) => [p[0], memArchiveCount(g, p[0], p[1])]).filter((p) => p[1] > 0); // v1.7: hide made-only (0) members in the archive scope
    if (!mems.length) { row.classList.add('hidden'); return; }
    row.classList.remove('hidden');
    strip.textContent = '';
    strip.appendChild(chip2l('전체', 'ALL', !state.mem, () => {
      if (state.random.active) leaveRandomForNav();
      state.mem = ''; renderMemberStrip(); renderGroupStrip(); ensureContext();
    }));
    for (const pair of mems) {
      const mem = pair[0], cnt = pair[1];
      strip.appendChild(chip2l(mem, fmtNum(cnt), state.mem === mem, () => {
        if (state.random.active) leaveRandomForNav();
        state.mem = mem; renderMemberStrip(); renderGroupStrip(); ensureContext();
      }));
    }
    centerActiveChip(strip);
  }

  function renderSourceStrip() {
    const strip = $('sourceStrip');
    strip.textContent = '';
    const m = manifestRef(); if (!m) return;
    if (state.scope === 'made') return; // made shorts have no collection source
    const mk = (label, key) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip src-chip' + (state.src === key ? ' active' : '');
      b.textContent = label;
      b.onclick = () => { state.src = key; renderSourceStrip(); recompute(); };
      return b;
    };
    strip.appendChild(mk('전체 출처', ''));
    for (const s of archiveSources()) strip.appendChild(mk('#' + s.s, s.s));
    centerActiveChip(strip);
  }

  function renderVerStrip() {
    const strip = $('verStrip');
    strip.textContent = '';
    if (state.scope !== 'made') return; // v2 / 단독 are direct-made versions — archive scope never shows them
    for (const v of VERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip src-chip' + (state.ver === v.key ? ' active' : '');
      b.textContent = v.label;
      b.onclick = () => { state.ver = v.key; renderVerStrip(); syncV1Toggle(); recompute(); };
      strip.appendChild(b);
    }
    centerActiveChip(strip);
  }
  function syncV1Toggle() {
    const b = $('v1Toggle');
    b.classList.toggle('active', state.hideV1);
    b.textContent = state.hideV1 ? 'v1 숨김' : 'v1 표시';
    b.setAttribute('aria-pressed', state.hideV1 ? 'true' : 'false');
  }
  function syncSortBtn() {
    // v1.7: the top button shows the CURRENT sort state and a ▾ menu hint — no silent cycling
    const s = SORTS.find((x) => x.key === state.sort) || SORTS[0];
    $('sortBtn').textContent = '정렬 · ' + s.label + ' ▾';
    $('sortBtn').title = '현재 정렬: ' + s.label + ' — 눌러서 정렬 메뉴 열기';
  }

  /* ───────────────────────────── v1.7: calm option menu + media-date sort + YY.MM jump bar ───────────────────────────── */
  // One minimal menu sheet (current option marked ✓) is shared by sort / column count / aspect ratio.
  // No button in the app silently cycles to the next mode anymore.
  function openMenuSheet(title, options) {
    const t = $('menuSheetTitle'); if (t) t.textContent = title;
    const wrap = $('sortSheetOpts'); if (!wrap) return;
    wrap.textContent = '';
    for (const o of options) {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'sort-opt' + (o.active ? ' active' : '');
      b.dataset.key = String(o.key);
      b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', o.active ? 'true' : 'false');
      if (o.title) b.title = o.title;
      const tx = document.createElement('span'); tx.className = 'so-txt';
      const t1 = document.createElement('span'); t1.className = 'so-main'; t1.textContent = o.label;
      const t2 = document.createElement('span'); t2.className = 'so-sub'; t2.textContent = o.sub || '';
      tx.appendChild(t1); tx.appendChild(t2);
      const ck = document.createElement('span'); ck.className = 'so-check'; ck.textContent = o.active ? '✓' : '';
      b.appendChild(tx); b.appendChild(ck);
      b.onclick = () => { try { o.onPick(); } finally { closeSheet('sortSheet'); } };
      wrap.appendChild(b);
    }
    openSheet('sortSheet');
  }
  function openSortMenu() {
    openMenuSheet('정렬', SORTS.map((s) => ({ key: s.key, label: s.menu || s.label, sub: s.desc || '', active: state.sort === s.key, onPick: () => setSort(s.key) })));
  }
  function openDensityMenu() {
    openMenuSheet('열 수', [3, 4, 5].map((n) => ({
      key: n, label: n + '열',
      sub: n === 3 ? '한 줄에 3장 · 가장 크게' : n === 4 ? '한 줄에 4장 · 조금 더 촘촘히' : '한 줄에 5장 · 한눈에 많이',
      active: state.cols === n,
      onPick: () => { state.cols = n; savePrefs(); syncDensityBtn(); renderGridKeep(); },
    })));
  }
  function openAspectMenu() {
    openMenuSheet('비율', [
      { key: '3:4', label: '3:4 세로형', sub: '인물 사진에 어울리는 세로 비율', active: !state.square, onPick: () => { state.square = false; savePrefs(); syncAspectBtn(); renderGridKeep(); } },
      { key: '1:1', label: '1:1 정사각형', sub: '한 화면에 더 많이 보는 정사각 비율', active: state.square, onPick: () => { state.square = true; savePrefs(); syncAspectBtn(); renderGridKeep(); } },
    ]);
  }
  function setSort(key) {
    state.sort = key; syncSortBtn(); recompute();
  }
  function computeMonthBuckets(list) {
    const out = []; const map = new Map();
    for (let i = 0; i < list.length; i++) {
      const md = itemMediaDate(list[i]);
      const ym = ymShort(md);
      let b = map.get(ym);
      if (!b) { b = { ym, md: md ? md.slice(0, 7) : '', n: 0, start: i }; map.set(ym, b); out.push(b); }
      b.n++;
    }
    return out;
  }
  function renderMonthJump() {
    const bar = $('monthJump'); if (!bar) return;
    const dateSort = state.sort === 'newest' || state.sort === 'oldest';
    const show = dateSort && !state.random.active && state.tab !== 'favs' && state.list.length > 0;
    if (!show) { bar.classList.add('hidden'); bar.textContent = ''; state.monthBuckets = []; syncScrubVisibility(); return; }
    const buckets = computeMonthBuckets(state.list);
    state.monthBuckets = buckets;
    if (buckets.length < 2) { bar.classList.add('hidden'); bar.textContent = ''; syncScrubVisibility(); return; }
    renderScrubber(buckets);
    bar.classList.remove('hidden');
    bar.textContent = '';
    const lbl = document.createElement('span'); lbl.className = 'mj-lbl'; lbl.textContent = '날짜 점프'; bar.appendChild(lbl);
    for (const b of buckets) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'mj-chip' + (b.ym ? '' : ' nodate');
      btn.dataset.ym = b.ym;
      btn.title = b.ym ? (b.md + ' 미디어로 바로 이동 · ' + fmtNum(b.n) + '개') : ('날짜 없는 파일 ' + fmtNum(b.n) + '개로 이동');
      const nm = document.createElement('span'); nm.className = 'mj-ym mono-num'; nm.textContent = b.ym || '날짜없음';
      const ct = document.createElement('span'); ct.className = 'mj-cnt mono-num'; ct.textContent = fmtNum(b.n);
      btn.appendChild(nm); btn.appendChild(ct);
      btn.onclick = () => jumpToMonth(b.ym);
      bar.appendChild(btn);
    }
    updateMonthJumpActive();
  }
  function jumpToMonth(ym) {
    const b = (state.monthBuckets || []).find((x) => x.ym === ym);
    if (!b) return;
    const target = b.start;
    const rendered = target >= state.gridStart && target < state.rendered;
    if (!rendered) {
      if (target >= state.gridStart && target < state.gridStart + PAGE * 3) {
        renderGrid(false, Math.min(state.list.length, target + 1), true);
      } else {
        // far jump: start a fresh window at that month instead of rendering 10,000+ intermediate tiles
        renderGridFrom(target);
      }
    }
    const el = document.querySelector('#grid .tile[data-idx="' + target + '"]');
    const topbar = document.querySelector('.topbar');
    const off = (topbar ? topbar.getBoundingClientRect().height : 0) + 10;
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - off;
      pendingScroll = null;
      try { window.scrollTo(0, Math.max(0, y)); } catch (_) {}
    }
    updateMonthJumpActive(ym);
  }
  function renderGridFrom(startIdx) {
    const grid = $('grid');
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    grid.className = 'grid' + (state.cols === 4 ? ' cols-4' : state.cols === 5 ? ' cols-5' : '') + (state.square ? ' square' : '') + (state.selectMode ? ' sel-mode' : '');
    clearGridNodes(grid);
    state.gridStart = Math.max(0, Math.min(Math.max(0, state.list.length - 1), startIdx));
    state.rendered = state.gridStart;
    renderGrid(false, Math.min(state.list.length, state.gridStart + PAGE), true);
  }
  function updateMonthJumpActive(forceYm) {
    const bar = $('monthJump');
    const hasBar = !!(bar && !bar.classList.contains('hidden'));
    let ym = forceYm;
    if (ym === undefined) {
      const tiles = document.querySelectorAll('#grid .tile');
      if (!tiles.length) return;
      const topbar = document.querySelector('.topbar');
      const top = (topbar ? topbar.getBoundingClientRect().bottom : 0) + 4;
      for (let i = 0; i < tiles.length; i++) {
        const r = tiles[i].getBoundingClientRect();
        if (r.bottom > top) { const idx = Number(tiles[i].dataset.idx || 0); ym = ymShort(itemMediaDate(state.list[idx])); break; }
      }
    }
    if (ym === undefined) return;
    if (hasBar) qsa('#monthJump .mj-chip').forEach((c) => c.classList.toggle('active', c.dataset.ym === ym));
    updateScrubActive(ym);
  }

  /* ───────────────────────────── v2.0: date scrubber (Apple Photos-style right-edge month index) ───────────────────────────── */
  let scrubJumpAt = 0, scrubBubbleTimer = 0, scrubDragging = false;
  function renderScrubber(buckets) {
    const el = $('dateScrub'), dots = $('dsDots');
    if (!el || !dots) return;
    dots.textContent = '';
    (buckets || []).forEach((b, i) => { const d = document.createElement('i'); d.className = 'ds-dot'; d.dataset.i = String(i); d.dataset.ym = b.ym || ''; dots.appendChild(d); });
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', String(Math.max(0, (buckets || []).length - 1)));
    el.dataset.idx = '0'; el.dataset.ym = (buckets && buckets[0] && buckets[0].ym) || '';
    updateScrubActive();
    syncScrubVisibility();
  }
  function syncScrubVisibility() {
    const el = $('dateScrub'); if (!el) return;
    const dateSort = state.sort === 'newest' || state.sort === 'oldest';
    const buckets = state.monthBuckets || [];
    const on = state.tab === 'library' && dateSort && !state.random.active && buckets.length >= 2 && state.list.length > 0;
    el.classList.toggle('hidden', !on);
    if (!on) { el.classList.remove('scrubbing'); scrubDragging = false; return; }
    const dots = $('dsDots');
    if (dots && dots.children.length !== buckets.length) renderScrubber(buckets);
  }
  function updateScrubActive(forceYm) {
    const el = $('dateScrub'); if (!el || el.classList.contains('hidden')) return;
    const buckets = state.monthBuckets || []; if (!buckets.length) return;
    let ym = forceYm === undefined ? (el.dataset.ym || '') : forceYm;
    let active = -1;
    for (let i = 0; i < buckets.length; i++) if (buckets[i].ym === ym) { active = i; break; }
    if (active < 0) active = 0;
    el.dataset.ym = buckets[active].ym; el.dataset.idx = String(active);
    qsa('#dsDots .ds-dot').forEach((d, i) => d.classList.toggle('active', i === active));
    el.setAttribute('aria-valuenow', String(active));
    const b = buckets[active];
    el.setAttribute('aria-valuetext', (b.ym || '날짜없음') + ' · ' + fmtNum(b.n) + '개');
  }
  function scrubShowBubble(b) {
    const bub = $('dsBubble'); if (!bub) return;
    bub.textContent = '';
    const s1 = document.createElement('span'); s1.className = 'mono-num'; s1.textContent = b ? (b.ym || '날짜없음') : '';
    const s2 = document.createElement('span'); s2.className = 'db-cnt mono-num'; s2.textContent = b ? fmtNum(b.n) + '개' : '';
    bub.appendChild(s1); bub.appendChild(s2);
  }
  function scrubSetIndex(idx, final) {
    const buckets = state.monthBuckets || []; if (!buckets.length) return;
    idx = clamp(idx, 0, buckets.length - 1);
    const b = buckets[idx];
    const el = $('dateScrub');
    if (el) { el.dataset.idx = String(idx); el.dataset.ym = b.ym; el.setAttribute('aria-valuenow', String(idx)); el.setAttribute('aria-valuetext', (b.ym || '날짜없음') + ' · ' + fmtNum(b.n) + '개'); }
    qsa('#dsDots .ds-dot').forEach((d, i) => d.classList.toggle('active', i === idx));
    scrubShowBubble(b);
    const now = Date.now();
    if (final || now - scrubJumpAt > 140) { scrubJumpAt = now; jumpToMonth(b.ym); }
  }
  function scrubIndexFromY(clientY) {
    const el = $('dateScrub'); if (!el) return 0;
    const r = el.getBoundingClientRect();
    const n = (state.monthBuckets || []).length; if (!n) return 0;
    const f = clamp((clientY - r.top) / Math.max(1, r.height), 0, 1);
    return Math.round(f * (n - 1));
  }
  function bindScrubber() {
    const el = $('dateScrub'); if (!el) return;
    let lastIdx = -1;
    const moveTo = (e, final) => {
      const idx = scrubIndexFromY(e.clientY);
      if (final || idx !== lastIdx) { lastIdx = idx; scrubSetIndex(idx, final); }
    };
    el.addEventListener('pointerdown', (e) => {
      if (el.classList.contains('hidden')) return;
      e.preventDefault(); scrubDragging = true; el.classList.add('scrubbing');
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      if (scrubBubbleTimer) { clearTimeout(scrubBubbleTimer); scrubBubbleTimer = 0; }
      lastIdx = -1; moveTo(e, true);
    });
    el.addEventListener('pointermove', (e) => { if (!scrubDragging) return; e.preventDefault(); moveTo(e, false); });
    const end = (e) => {
      if (!scrubDragging) return;
      scrubDragging = false;
      try { if (el.releasePointerCapture) el.releasePointerCapture(e.pointerId); } catch (_) {}
      lastIdx = -1;
      scrubBubbleTimer = setTimeout(() => el.classList.remove('scrubbing'), 750);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { scrubDragging = false; el.classList.remove('scrubbing'); });
    el.addEventListener('keydown', (e) => {
      if (el.classList.contains('hidden')) return;
      const n = (state.monthBuckets || []).length; if (!n) return;
      let cur = Number(el.dataset.idx || 0);
      if (e.key === 'ArrowUp') cur = clamp(cur - 1, 0, n - 1);
      else if (e.key === 'ArrowDown') cur = clamp(cur + 1, 0, n - 1);
      else return;
      e.preventDefault();
      el.classList.add('scrubbing');
      if (scrubBubbleTimer) clearTimeout(scrubBubbleTimer);
      scrubBubbleTimer = setTimeout(() => el.classList.remove('scrubbing'), 900);
      lastIdx = -1; scrubSetIndex(cur, true);
    });
  }
  function syncKindSeg() {
    const made = state.scope === 'made';
    qsa('#kindSeg button').forEach((b) => {
      const k = b.dataset.kind || '';
      const hide = made && (k === '사진' || k === '영상');
      b.hidden = hide;
      b.classList.toggle('active', k === (state.kind || ''));
    });
    $('kindSeg').classList.toggle('seg-2', made);
  }
  function syncAspectBtn() { $('aspectBtn').textContent = (state.square ? '1:1' : '3:4') + ' ▾'; $('aspectBtn').classList.toggle('on', state.square); $('aspectBtn').title = '현재 비율: ' + (state.square ? '1:1 정사각형' : '3:4 세로형') + ' — 눌러서 비율 메뉴 열기'; }
  function syncDensityBtn() { $('densityBtn').textContent = state.cols + '열 ▾'; $('densityBtn').title = '현재 ' + state.cols + '열 — 눌러서 열 수 메뉴 열기'; }

  /* ───────────────────────────── v1.7: smart presets + active filter chips ───────────────────────────── */
  function defaultKindForScope() { return state.scope === 'made' ? '' : '사진'; }
  function timeRangeLabel(tr) { return tr === '24h' ? '최근 1일' : tr === '7d' ? '최근 7일' : tr === '30d' ? '최근 30일' : ''; }
  function renderPresetStrip() {
    const strip = $('presetStrip'); if (!strip) return;
    strip.textContent = '';
    const mk = (label, active, fn, title) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip src-chip preset-chip' + (active ? ' active' : '');
      b.textContent = label; if (title) b.title = title;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.onclick = fn; strip.appendChild(b);
    };
    const favTab = state.tab === 'favs';
    if (!favTab) mk('내 하트만', state.onlyFavs, () => { state.onlyFavs = !state.onlyFavs; renderPresetStrip(); recompute(); }, '하트 담은 항목만 보기');
    const tr = state.timeRange;
    const tgl = (k) => () => { state.timeRange = state.timeRange === k ? '' : k; renderPresetStrip(); recompute(); };
    mk('최근 1일', tr === '24h', tgl('24h'), '오늘 올라온 항목만');
    mk('최근 7일', tr === '7d', tgl('7d'), '최근 7일');
    mk('최근 30일', tr === '30d', tgl('30d'), '최근 30일');
    mk('고화질 2K·4K', state.bigOnly, () => { state.bigOnly = !state.bigOnly; renderPresetStrip(); recompute(); }, '파일명의 2K·QHD·4K 표기 또는 원본 20MB 이상');
    if (state.quality) mk(qualityLabel(state.quality), true, () => { state.quality = ''; renderPresetStrip(); recompute(); }, '화질 필터 해제');
    if (state.onlyFavs || state.timeRange || state.bigOnly || state.quality) {
      mk('↺ 빠른 필터 해제', false, () => { state.onlyFavs = false; state.timeRange = ''; state.bigOnly = false; state.quality = ''; renderPresetStrip(); recompute(); }, '빠른 필터 모두 해제');
    }
    centerActiveChip(strip);
  }

  /* ───────────────────────────── v1.8: 단체 다중 인물 태그 UI ───────────────────────────── */
  function isRealMemberName(mem) { return !!mem && mem !== '단체' && mem !== '미분류'; }
  function tagViewContext() {
    const archive = state.tab !== 'favs' && !state.searchMode && state.scope !== 'made';
    const memberView = archive && !!state.grp && isRealMemberName(state.mem);
    const teamView = archive && !!state.grp && (!state.mem || state.mem === '단체');
    return { archive, memberView, teamView };
  }
  function tagFilterActive() {
    const c = tagViewContext();
    return !!(c.teamView && Tags.ready && state.tagMembers && state.tagMembers.length);
  }
  function includeGroupActive() {
    const c = tagViewContext();
    return !!(c.memberView && state.includeGroup && Tags.ready);
  }
  // switching to another group forgets the tag filters (member names are group-scoped); switching member keeps '단체 사진 포함'
  function syncTagResetForGroup() {
    if (state.incGrp !== (state.grp || '')) {
      if (state.incGrp !== '' || state.grp) { state.includeGroup = false; state.tagMembers = []; state.tagMode = 'and'; }
      state.incGrp = state.grp || '';
    }
  }
  // per-member count of tagged 단체 photos inside the currently loaded group (for the picker sheet)
  function groupTagMemberCounts() {
    const out = {}; if (!Tags.ready) return out;
    const g = currentGroup();
    const allowed = ((g && g.mem) || []).map((p) => p[0]).filter(isRealMemberName);
    const base = state.base || [];
    // v2.0: count via the reverse index — for each member, count tagged ids that exist in the loaded group
    const baseIds = new Set();
    for (let i = 0; i < base.length; i++) { const it = base[i]; if (!isMadeItem(it)) baseIds.add(it.id); }
    for (let k = 0; k < allowed.length; k++) {
      const n = allowed[k];
      const set = Tags.idsForMember(n); if (!set) continue;
      let c = 0;
      for (const id of set) if (baseIds.has(id)) c++;
      if (c > 0) out[n] = c;
    }
    return out;
  }
  function renderTagRow() {
    const row = $('tagRow'), tools = $('tagTools');
    if (!row || !tools) return;
    const m = manifestRef();
    const hasTags = !!(m && m.tags && m.tags.f && ((m.tags.n || 0) > 0));
    const c = tagViewContext();
    const byG = hasTags ? ((m.tags.byGroup || {})[state.grp] || 0) : 0;
    if (!hasTags || (!c.memberView && !c.teamView) || (state.grp && byG <= 0)) { row.classList.add('hidden'); tools.textContent = ''; return; }
    row.classList.remove('hidden');
    tools.textContent = '';
    const addText = (txt, cls) => { const s = document.createElement('span'); s.className = cls || 'tag-note'; s.textContent = txt; tools.appendChild(s); return s; };
    const mkChip = (label, active, fn, title, id) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'chip src-chip tag-chip' + (active ? ' active' : '');
      b.textContent = label; if (title) b.title = title; if (id) b.id = id;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.onclick = fn; tools.appendChild(b); return b;
    };
    if (!Tags.ready) {
      if (Tags.error) {
        mkChip('↻ 인물 태그 다시 불러오기', false, () => { Tags.retry().then(() => { renderTagRow(); }); }, '인물 태그를 다시 불러와요', 'tagRetryBtn');
        addText('지금은 갤러리 기능만 그대로 쓸 수 있어요', 'tag-note');
      } else {
        addText('인물 태그 불러오는 중…', 'tag-note loading');
      }
      return;
    }
    if (c.memberView) {
      const mem = state.mem;
      const avail = state.tagExtraAvail || 0;
      const on = !!state.includeGroup;
      if (avail > 0 || on) {
        // v1.9: iOS-style switch (44px tall) — label + separate count on the right, aria-checked for screen readers
        const b = document.createElement('button'); b.type = 'button';
        b.id = 'incGroupToggle'; b.className = 'tag-chip switch' + (on ? ' on' : '');
        b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('aria-label', '단체 사진 포함 · ' + fmtNum(avail) + '장');
        b.title = '‘' + mem + '’ 태그가 붙은 ‘' + state.grp + '’ 단체 사진도 함께 보기';
        const trk = document.createElement('span'); trk.className = 'sw-track'; trk.setAttribute('aria-hidden', 'true');
        const kn = document.createElement('span'); kn.className = 'sw-knob'; trk.appendChild(kn);
        const lb = document.createElement('span'); lb.className = 'sw-label'; lb.textContent = '단체 사진 포함';
        const ct = document.createElement('span'); ct.className = 'sw-count mono-num'; ct.textContent = '+' + fmtNum(avail);
        b.appendChild(trk); b.appendChild(lb); b.appendChild(ct);
        b.onclick = () => { state.includeGroup = !state.includeGroup; state.incGrp = state.grp; renderTagRow(); recompute(); };
        tools.appendChild(b);
      } else {
        addText('이 그룹 단체 사진에는 ‘' + mem + '’ 태그가 없어요', 'tag-note');
      }
      return;
    }
    // teamView: 단체 폴더 보기 or 그룹 전체 보기 — multi-select member tag filter
    const sel = state.tagMembers || [];
    const pick = mkChip('▾ 멤버 태그' + (sel.length ? ' · ' + sel.slice(0, 2).join(', ') + (sel.length > 2 ? ' 외 ' + (sel.length - 2) : '') : ''),
      sel.length > 0, openTagSheet, '단체 사진에서 인물이 태그된 멤버 고르기 (여러 명 선택 가능)', 'tagPickBtn');
    pick.classList.add('pick-chip');
    if (sel.length) {
      const seg = document.createElement('div'); seg.className = 'tag-mode'; seg.id = 'tagModeRow'; seg.setAttribute('role', 'tablist');
      [['and', '모두 포함'], ['or', '하나라도']].forEach((p) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.mode = p[0];
        b.className = state.tagMode === p[0] ? 'active' : '';
        b.textContent = p[1];
        b.title = p[0] === 'and' ? '고른 멤버가 모두 나오는 사진만' : '고른 멤버 중 한 명이라도 나오면';
        b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', state.tagMode === p[0] ? 'true' : 'false');
        b.onclick = () => { if (state.tagMode === p[0]) return; state.tagMode = p[0]; renderTagRow(); syncTagSheetMode(); recompute(); };
        seg.appendChild(b);
      });
      tools.appendChild(seg);
      const clr = mkChip('✕ 해제', false, () => { state.tagMembers = []; renderTagRow(); syncTagSheetMode(); recompute(); }, '멤버 태그 필터 해제', 'tagClearBtn');
      clr.classList.add('tag-clear');
    }
  }
  function tagSheetMembers() {
    const counts = groupTagMemberCounts();
    return Object.keys(counts).map((n) => ({ name: n, n: counts[n] })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'));
  }
  function syncTagSheetMode() {
    qsa('#tagModeSeg button').forEach((b) => { const on = b.dataset.mode === state.tagMode; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const row = $('tagModeRow'); if (row) qsa('button', row).forEach((b) => { const on = b.dataset.mode === state.tagMode; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
  }
  function renderTagSheetOptions() {
    const wrap = $('tagSheetOpts'); if (!wrap) return;
    wrap.textContent = '';
    const list = tagSheetMembers();
    const c = state.grp ? currentGroup() : null;
    const sub = $('tagSheetSub');
    if (sub) sub.textContent = c ? ('‘' + c.g + '’ 단체 사진의 인물 태그 · ' + list.length + '명 · 고른 멤버가 ' + (state.tagMode === 'and' ? '모두' : '한 명이라도') + ' 나오는 사진만 보여줘요') : '';
    if (!list.length) { const d = document.createElement('div'); d.className = 'tag-empty'; d.textContent = '이 그룹에서 불러온 단체 사진에 인물 태그가 없어요.'; wrap.appendChild(d); return; }
    for (const x of list) {
      const on = state.tagMembers.indexOf(x.name) >= 0;
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'sort-opt tag-opt' + (on ? ' active' : '');
      b.dataset.mem = x.name;
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', on ? 'true' : 'false');
      const tx = document.createElement('span'); tx.className = 'so-txt';
      const m1 = document.createElement('span'); m1.className = 'so-main'; m1.textContent = x.name;
      const m2 = document.createElement('span'); m2.className = 'so-sub'; m2.textContent = fmtNum(x.n) + '장 · 단체 사진에서 태그됨';
      tx.appendChild(m1); tx.appendChild(m2);
      const ck = document.createElement('span'); ck.className = 'so-check'; ck.textContent = on ? '✓' : '';
      b.appendChild(tx); b.appendChild(ck);
      b.onclick = () => {
        const i = state.tagMembers.indexOf(x.name);
        if (i >= 0) state.tagMembers.splice(i, 1); else state.tagMembers.push(x.name);
        const nowOn = state.tagMembers.indexOf(x.name) >= 0;
        b.classList.toggle('active', nowOn); b.setAttribute('aria-selected', nowOn ? 'true' : 'false'); ck.textContent = nowOn ? '✓' : '';
        renderTagRow(); recompute();
      };
      wrap.appendChild(b);
    }
  }
  function openTagSheet() {
    if (!Tags.ready) { toast('인물 태그를 아직 불러오는 중이에요', 1800); return; }
    const c = state.grp ? currentGroup() : null;
    const t = $('tagSheetTitle'); if (t) t.textContent = (c ? c.g + ' ' : '') + '단체 멤버 태그';
    syncTagSheetMode(); renderTagSheetOptions();
    openSheet('tagSheet');
  }
  function bindTagSheet() {
    qsa('#tagModeSeg button').forEach((b) => { b.onclick = () => { if (state.tagMode === b.dataset.mode) return; state.tagMode = b.dataset.mode; syncTagSheetMode(); renderTagSheetOptions(); renderTagRow(); recompute(); }; });
    const clr = $('tagSheetClear'); if (clr) clr.onclick = () => { state.tagMembers = []; syncTagSheetMode(); renderTagSheetOptions(); renderTagRow(); recompute(); };
    const done = $('tagSheetDone'); if (done) done.onclick = () => closeSheet('tagSheet');
  }

  // v1.8: lightbox 인물 태그 칩 — 얼굴 수 + 멤버 이름 칩, 칩을 누르면 그 멤버 보기로 이동
  function renderLightboxTags(it) {
    const box = $('lbTags'); if (!box) return;
    if (!it) { box.hidden = true; box.textContent = ''; return; }
    if (Tags.available() && !Tags.ready) {
      if (Tags.error) { box.hidden = true; box.textContent = ''; return; }
      box.hidden = false; box.textContent = '';
      const s = document.createElement('span'); s.className = 'lb-tags-loading'; s.textContent = '인물 태그 불러오는 중…';
      box.appendChild(s); return;
    }
    const tg = (Tags.ready && Tags.get(it.id)) || null;
    if (!tg || !tg.length) { box.hidden = true; box.textContent = ''; return; }
    const nf = Tags.faces(it.id) || 0;
    box.hidden = false; box.textContent = '';
    const head = document.createElement('span'); head.className = 'lb-tags-head';
    head.textContent = nf > 0 ? ('얼굴 ' + nf + '명') : (tg.length + '명');
    box.appendChild(head);
    for (let i = 0; i < tg.length; i++) {
      const name = tg[i];
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lb-tag'; b.dataset.mem = name;
      b.textContent = name;
      b.title = '‘' + name + '’ 멤버 보기로 이동';
      b.onclick = () => jumpToTagMember(name);
      box.appendChild(b);
    }
  }
  function jumpToTagMember(mem) {
    const it = currentItem();
    const grp = it && it.grp;
    if (!grp) { toast('그룹 정보가 없어 이동할 수 없어요'); return; }
    closeLightbox(false);
    lbScrollY = 0;
    if (state.random.active) leaveRandomForNav();
    state.sameDay = '';
    state.includeGroup = false; state.tagMembers = []; state.tagMode = 'and';
    openGroup(grp, mem, '사진');
    toast(mem + ' 멤버 보기로 이동했어요 · ' + grp, 2000);
  }
  function scheduleTagsLoad() {
    if (!Tags.available()) return;
    const run = () => { Tags.ensure().then(() => { if (!Tags.ready) { try { renderTagRow(); } catch (_) {} } }); };
    const start = () => {
      if (typeof requestIdleCallback === 'function') { try { requestIdleCallback(run, { timeout: 2500 }); return; } catch (_) {} }
      setTimeout(run, 400);
    };
    setTimeout(start, 700);
  }
  function onTagsReady() {
    try { renderTagRow(); } catch (_) {}
    try {
      if ($('lightbox') && $('lightbox').classList.contains('open')) {
        const it = currentItem();
        if (it) { renderLightboxTags(it); $('lbInfo').innerHTML = infoHtml(it); }
      }
    } catch (_) {}
    try {
      if (state.initialized && state.tab === 'library' && state.scope !== 'made' && !state.searchMode && state.grp) {
        saveScrollNow(); recompute(); restoreScrollFor(viewScrollKey());
      }
    } catch (_) {}
  }

  // v1.9: the compact '필터 더보기 ▾' row summarises the folded secondary filters (출처·버전·빠른·v1)
  function syncDeckMore() {
    const btn = $('deckMoreBtn'), deck = $('filterDeck'), txt = $('deckMoreTxt');
    if (!btn || !deck) return;
    btn.setAttribute('aria-expanded', deck.classList.contains('more-open') ? 'true' : 'false');
    if (!txt) return;
    const parts = [];
    if (state.src) parts.push('출처 #' + state.src);
    if (state.ver) parts.push('버전 ' + (state.ver === 'solo' ? '단독' : state.ver));
    if (state.onlyFavs) parts.push('하트만');
    if (state.timeRange) parts.push(timeRangeLabel(state.timeRange));
    if (state.mediaRange) parts.push(mediaRangeLabel(state.mediaRange));
    if (state.bigOnly) parts.push('고화질 2K·4K');
    if (state.quality) parts.push(qualityLabel(state.quality));
    if (state.tab !== 'favs' && !state.hideV1) parts.push('v1 표시');
    txt.textContent = parts.length ? ('필터 더보기 · ' + parts.join(' · ')) : '출처 · 빠른 필터 더보기';
  }
  function renderActiveFilters() {
    const bar = $('activeFilters'); if (!bar) return;
    const chips = [];
    const add = (label, fn, title) => chips.push({ label, fn, title: title || '' });
    if (state.searchMode) add(state.q ? ('검색: “' + state.q + '”') : '조건 검색', () => exitSearchMode(true), '검색 지우기');
    const favTab = state.tab === 'favs';
    // v1.9: only filters whose active state is NOT already visible in the deck controls get a chip
    // (group · member · 단체 사진 포함 · 멤버 태그 · 수집/직접제작 · 종류 are shown by their own active chips/segments).
    if (!favTab) {
      if (state.col) { const c = currentCollection(); add('컬렉션: ' + (c ? c.label : state.col), () => { state.col = ''; state.grp = ''; state.contextKey = ''; goHome({ animate: false }); }, '컬렉션 해제'); }
      if (state.src) add('출처: #' + state.src, () => { state.src = ''; renderSourceStrip(); recompute(); }, '출처 해제');
      if (state.ver) add('버전: ' + (state.ver === 'solo' ? '단독' : state.ver), () => { state.ver = ''; renderVerStrip(); syncV1Toggle(); recompute(); }, '버전 해제');
      if (!state.hideV1) add('v1 표시 중', () => { state.hideV1 = true; savePrefs(); syncV1Toggle(); recompute(); }, 'v1 숨기기');
      if (state.onlyFavs) add('내 하트만', () => { state.onlyFavs = false; renderPresetStrip(); recompute(); }, '하트 필터 해제');
    }
    if (state.sameDay) add('같은 날: ' + state.sameDay, () => { state.sameDay = ''; if (!state.kind && state.scope !== 'made' && state.tab !== 'favs') { state.kind = '사진'; syncKindSeg(); } recompute(); }, '같은 날 필터 해제');
    if (state.timeRange) add(timeRangeLabel(state.timeRange), () => { state.timeRange = ''; renderPresetStrip(); recompute(); }, '기간 해제');
    if (state.mediaRange) add(mediaRangeLabel(state.mediaRange) + ' (미디어 날짜)', () => { state.mediaRange = ''; renderPresetStrip(); recompute(); }, '미디어 날짜 기간 해제');
    if (state.bigOnly) add('고화질 2K·4K', () => { state.bigOnly = false; renderPresetStrip(); recompute(); }, '고화질 필터 해제');
    if (state.quality) add(qualityLabel(state.quality), () => { state.quality = ''; renderPresetStrip(); recompute(); }, '화질 필터 해제');
    syncDeckMore();
    bar.textContent = '';
    if (!chips.length) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    for (const c of chips) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'af-chip'; if (c.title) b.title = c.title;
      const t = document.createElement('span'); t.className = 'af-txt'; t.textContent = c.label;
      const x = document.createElement('span'); x.className = 'af-x'; x.textContent = '×'; x.setAttribute('aria-hidden', 'true');
      b.appendChild(t); b.appendChild(x);
      b.onclick = c.fn;
      bar.appendChild(b);
    }
    const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'af-reset'; rb.textContent = '↺ 필터 초기화';
    rb.onclick = resetFilters;
    bar.appendChild(rb);
  }

  function resetFilters() {
    const fromSearch = !!(state.searchMode && state.preSearch && state.preSearch.tab === 'search');
    if (state.searchMode) exitSearchMode(false);
    if (fromSearch) { svClearFilters(); }
    if (state.random.active) leaveRandomForNav();
    state.mem = ''; state.col = ''; state.src = ''; state.ver = '';
    state.includeGroup = false; state.tagMembers = []; state.tagMode = 'and';
    state.timeRange = ''; state.mediaRange = ''; state.bigOnly = false; state.quality = ''; state.onlyFavs = false; state.sameDay = ''; state.hideV1 = true; savePrefs();
    if (fromSearch) { state.tab = 'search'; setActiveDock('search'); showView('search'); renderSearchView(); scrollToTop(); toast('필터를 초기화했어요', 1500); return; }
    state.contextKey = ''; state.baseOrder = '';
    if (state.tab === 'favs') {
      state.kind = '';
      syncV1Toggle(); syncKindSeg(); renderPresetStrip(); applyDeckScope();
      state.base = favBase(); recompute();
      toast('필터를 초기화했어요', 1500);
      return;
    }
    if (state.scope === 'made') { state.grp = ''; state.kind = ''; }
    else { state.kind = '사진'; const g = defaultLibraryGroup(); state.grp = g ? g.g : ''; state.allContextChosen = !g; }
    state.base = []; state.list = []; state.total = 0; state.rendered = 0;
    renderScopeRow(); syncKindSeg(); syncV1Toggle(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); renderPresetStrip(); applyDeckScope();
    updateTitle();
    if (state.tab === 'library') { ensureContext(); restoreScrollFor(viewScrollKey()); }
    toast('필터를 초기화했어요', 1500);
  }

  /* ───────────────────────────── grid rendering ───────────────────────────── */
  const tileIO = ('IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const img = e.target;
          tileIO.unobserve(img);
          if (img._it) {
            const t = img.closest ? img.closest('.tile') : null;
            if (t) t.classList.add('want');
            paintTileImage(img, img._it);
          }
        }
      }, { rootMargin: '900px 0px' }) // v1.9.1: start fetching the next screen before it scrolls in
    : null;

  // v1.6: pause the looping Ken-Burns animation of scrolled-out motion tiles (less GPU/battery, smoother scroll)
  const motionIO = ('IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
        for (const e of entries) e.target.classList.toggle('motion-paused', !e.isIntersecting);
      }, { rootMargin: '160px 0px' })
    : null;

  let gridSentinel = null;
  function setupSentinel(el) {
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    if (!('IntersectionObserver' in window)) return;
    gridSentinel = new IntersectionObserver((ents) => {
      if (!ents[0].isIntersecting) return;
      if (state.random.active && state.rendered >= state.list.length) {
        // endless 🎲 random feed: draw another batch when the end scrolls into view
        if (extendRandomFeed(60) > 0) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; renderGrid(false); }
        return;
      }
      if (state.rendered < state.list.length) {
        try { gridSentinel.disconnect(); } catch (_) {}
        gridSentinel = null;
        renderGrid(false);
      }
    }, { rootMargin: '1600px 0px' });
    gridSentinel.observe(el);
  }

  function tileClass(it) {
    return 'tile' + (it.kind === '영상' ? ' is-motion is-video' : it.kind === '움짤' ? ' is-motion is-gif' : '');
  }

  function gridMsgHtml(msg) { return '<div class="empty">' + msg + '</div>'; }

  // v1.7: detach IntersectionObserver entries before discarding grid tiles — removing tiles without
  // unobserving used to keep every old tile/img alive in the observers (real memory leak on re-renders)
  function clearGridNodes(grid) {
    if (!grid) return;
    try { TileWindow.reset(); } catch (_) {}
    qsa('img', grid).forEach((im) => { if (tileIO) { try { tileIO.unobserve(im); } catch (_) {} } try { ImgLoader.cancel(im); } catch (_) {} });
    if (motionIO) qsa('.tile', grid).forEach((t) => { try { motionIO.unobserve(t); } catch (_) {} });
    grid.textContent = '';
  }

  function renderGridMessage(msg, retry) {
    const grid = $('grid');
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    clearGridNodes(grid);
    grid.innerHTML = gridMsgHtml(msg + (retry ? '<br><br><button class="set-btn primary" id="gridRetry" type="button">다시 시도</button>' : ''));
    const b = $('gridRetry');
    if (b) b.onclick = () => { state.contextKey = ''; ensureContext(); };
  }
  // v1.9.1: a calm skeleton wall (matches the real grid's columns/aspect) + one compact progress line instead of a
  // lone spinner on an empty page — the grid never jumps when the first row of real tiles replaces it.
  function renderGridEmptyLoading(msg) {
    const grid = $('grid');
    if (!grid) return;
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    clearGridNodes(grid);
    grid.className = 'grid' + (state.cols === 4 ? ' cols-4' : state.cols === 5 ? ' cols-5' : '') + (state.square ? ' square' : '');
    const note = document.createElement('div');
    note.className = 'grid-loading-note';
    const sp = document.createElement('span'); sp.className = 'spinner sm'; sp.setAttribute('aria-hidden', 'true');
    const tx = document.createElement('span'); tx.className = 'gl-text'; tx.textContent = msg || '불러오는 중…';
    note.appendChild(sp); note.appendChild(tx);
    grid.appendChild(note);
    const n = state.cols === 5 ? 15 : state.cols === 4 ? 12 : 9;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('div');
      s.className = 'tile skel'; s.setAttribute('aria-hidden', 'true'); s.style.setProperty('--i', String(i));
      grid.appendChild(s);
    }
  }

  function tileLoadPriority(img) {
    try {
      const r = img.getBoundingClientRect();
      if (r.bottom > -120 && r.top < (window.innerHeight || 800) + 140) return 'hi';
    } catch (_) {}
    return 'lo';
  }

  function paintTileImage(img, it) {
    const tile = img.closest('.tile');
    if (!tile || !img.isConnected || img._paintPending) return;
    const fail = () => {
      if (!tile) return;
      tile.classList.remove('want', 'retrying');
      tile.classList.add('err', 'loaded');
      if (!tile.querySelector('.tile-err')) { const d = document.createElement('div'); d.className = 'tile-err'; d.textContent = '불러오지 못함'; tile.appendChild(d); }
    };
    const apply = (u) => {
      img._paintPending = false;
      if (!u || !img.isConnected) { fail(); return; }
      const box = tileThumbBox(tile);
      const priority = tileLoadPriority(img);
      const build = (link) => thumbUrlCandidates(link, { w: box.w, h: box.h });
      const seen = Thumb.wasLoaded(it.id, u);
      if (seen) tile.classList.add('quick'); // already painted this session → reuse the browser cache with no flash
      const spec = {
        priority: priority, decode: priority === 'hi' && !seen, maxAttempts: 5, refreshAt: 3, timeout: 15000,
        urls: build(u), urlsFor: build,
        fallback: driveThumbFallback(it.id, box.w),
        refresh: () => Thumb.get(it.id, it.parent, true),
        onAuth: () => onAuthLost(),
        onRetry: () => { tile.classList.add('retrying'); },
        onAttempt: (a, url, refreshed) => { img.dataset.attempt = String(a + 1); if (refreshed) img.dataset.refreshed = '1'; },
      };
      ImgLoader.load(img, spec).then((res) => {
        if (!res || res.cancelled || !img.isConnected) return;
        tile.classList.remove('want', 'retrying', 'err');
        const e = tile.querySelector('.tile-err'); if (e) e.remove();
        tile.classList.add('loaded');
        img.dataset.loadedUrl = res.url;
        img.dataset.attempts = String(res.attempts || 1);
        Thumb.noteLoaded(it.id, u);
      }).catch(() => { if (img.isConnected) fail(); });
    };
    img._paintPending = true;
    const cached = Thumb.url(it.id);
    if (cached) { apply(cached); return; }
    Thumb.get(it.id, it.parent).then((u) => {
      if (!img.isConnected) { img._paintPending = false; return; }
      apply(u);
    }).catch((e) => { img._paintPending = false; if (e instanceof AuthError) onAuthLost(); fail(); });
  }

  // v1.7: actionable empty state — explains why it is empty and offers the one-tap fix
  function renderEmptyGrid() {
    const grid = $('grid');
    const actions = [];
    let msg = '조건에 맞는 항목이 없어요.';
    const favTab = state.tab === 'favs';
    const hearts = Object.keys(getFavs()).length;
    if (favTab) {
      if (state.searchMode) msg = '“' + escapeHtml(state.q) + '”에 맞는 하트가 없어요.<br>다른 검색어로 찾아보세요.';
      else if (!hearts) msg = '아직 하트 누른 항목이 없어요.<br>마음에 드는 사진에서 하트를 눌러 담아 둬!';
      else msg = '하트 보관함에서 조건에 맞는 항목이 없어요.';
      if (state.searchMode) actions.push({ label: '검색어 지우기', primary: true, fn: () => { exitSearchMode(true); } });
      else if (hearts && (state.timeRange || state.bigOnly || state.kind)) actions.push({ label: '↺ 필터 초기화', primary: true, fn: resetFilters });
      if (!hearts) actions.push({ label: '보관함 구경하기', primary: true, fn: () => switchTab('library') });
    } else if (state.searchMode) {
      msg = '“' + escapeHtml(state.q) + '” 검색 결과가 없어요.<br>다른 멤버·그룹·파일명으로 검색해 보세요.';
      actions.push({ label: '검색어 지우기', primary: true, fn: () => { exitSearchMode(true); } });
    } else if (state.sameDay) {
      msg = '📅 ' + escapeHtml(state.sameDay) + ' 미디어가 이 조건에는 없어요.<br>날짜 필터를 해제하거나 다른 그룹을 골라 보세요.';
      actions.push({ label: '📅 같은 날 해제', primary: true, fn: () => { state.sameDay = ''; if (!state.kind && state.scope !== 'made') { state.kind = '사진'; syncKindSeg(); } recompute(); } });
      actions.push({ label: '↺ 필터 초기화', fn: resetFilters });
    } else if (state.scope === 'made') {
      msg = '조건에 맞는 🎬 직접제작 쇼츠가 없어요.<br>그룹·버전·빠른 필터를 바꿔 보세요.';
      if (state.onlyFavs || state.timeRange || state.bigOnly || state.grp || state.ver) actions.push({ label: '↺ 필터 초기화', primary: true, fn: resetFilters });
    } else if (state.onlyFavs && !hearts) {
      msg = '아직 하트 담은 항목이 없어요.<br>하트를 담으면 여기서 모아 볼 수 있어요.';
      actions.push({ label: '💛 내 하트만 끄기', primary: true, fn: () => { state.onlyFavs = false; renderPresetStrip(); recompute(); } });
    } else {
      msg = '조건에 맞는 항목이 없어요.<br>필터를 바꿔 보되, v1 구형이 궁금하면 <b>v1 숨김</b>을 꺼 보세요.';
      if (state.timeRange || state.mediaRange || state.bigOnly || state.quality || state.onlyFavs || state.src || state.mem || state.col || state.kind !== '사진' || !state.hideV1) {
        actions.push({ label: '↺ 필터 초기화', primary: true, fn: resetFilters });
      }
    }
    clearGridNodes(grid);
    grid.innerHTML = gridMsgHtml(msg + '<div class="empty-actions"></div>');
    const wrap = grid.querySelector('.empty-actions');
    if (wrap) {
      for (const a of actions) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'set-btn' + (a.primary ? ' primary' : '');
        b.textContent = a.label; b.onclick = a.fn;
        wrap.appendChild(b);
      }
    }
  }

  function renderGrid(reset, upto, noRestore) {
    const grid = $('grid');
    grid.className = 'grid' + (state.cols === 4 ? ' cols-4' : state.cols === 5 ? ' cols-5' : '') + (state.square ? ' square' : '') + (state.selectMode ? ' sel-mode' : '');
    if (reset) {
      if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
      clearGridNodes(grid);
      state.rendered = 0;
      state.gridStart = 0;
    } else {
      qsa('.loadmore-wrap', grid).forEach((el) => el.remove());
      if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    }
    if (state.list.length === 0) {
      renderEmptyGrid();
      if (!noRestore) pendingScroll = null;
      try { TileWindow.reset(); } catch (_) {}
      return;
    }
    const showTimeline = (state.sort === 'newest' || state.sort === 'oldest') && state.tab !== 'favs' && !state.random.active;
    const start = state.rendered;
    // v1.7: optional upto lets selection mode re-render every already-loaded tile in one pass
    const end = Math.min(state.list.length, upto ? Math.max(start + PAGE, upto) : start + PAGE);
    // v2.0: month divider counts from the bucket list (same pass as the month-jump bar)
    const monthTotals = {};
    (state.monthBuckets || []).forEach((b) => { if (b.md) monthTotals[b.md] = b.n; if (!b.ym) monthTotals[''] = b.n; });
    let lastMonth = (start > 0 && showTimeline) ? fmtMonthMd(itemMediaDate(state.list[start - 1]) || '') : '';
    let lastDayKey = (start > 0 && showTimeline) ? (itemMediaDate(state.list[start - 1]) || 'nodate') : '';

    for (let i = start; i < end; i++) {
      const it = state.list[i];
      if (showTimeline) {
        // v2.0: Apple Photos / Samsung Gallery timeline — month divider, then a day header with weekday + count
        const md = itemMediaDate(it) || '';
        const mo = fmtMonthMd(md);
        if (mo !== lastMonth) {
          lastMonth = mo;
          const hdr = document.createElement('div');
          hdr.className = 'month-hdr';
          const s1 = document.createElement('span'); s1.className = 'm-title'; s1.textContent = mo;
          const cnt = md ? (monthTotals[md.slice(0, 7)] || 0) : (monthTotals[''] || 0);
          const s2 = document.createElement('span'); s2.className = 'm-sub mono-num'; s2.textContent = cnt ? (fmtNum(cnt) + '개') : '';
          hdr.appendChild(s1); hdr.appendChild(s2);
          grid.appendChild(hdr);
        }
        const dayKey = md || 'nodate';
        if (dayKey !== lastDayKey) {
          lastDayKey = dayKey;
          const dh = document.createElement('div');
          dh.className = 'day-hdr';
          dh.dataset.md = md;
          const dot = document.createElement('span'); dot.className = 'd-dot'; dot.setAttribute('aria-hidden', 'true'); dh.appendChild(dot);
          const d1 = document.createElement('span'); d1.className = 'd-date';
          const d2 = document.createElement('span'); d2.className = 'd-dow';
          if (md) {
            const y = md.slice(0, 4), m = parseInt(md.slice(5, 7), 10), d = parseInt(md.slice(8, 10), 10);
            d1.textContent = m + '월 ' + d + '일';
            d2.textContent = DOW_KO[new Date(Number(y), m - 1, d).getDay()] || '';
          } else { d1.textContent = '날짜 없음'; }
          dh.appendChild(d1); if (d2.textContent) dh.appendChild(d2);
          let j = i + 1; while (j < state.list.length && (itemMediaDate(state.list[j]) || '') === md) j++;
          const dc = document.createElement('span'); dc.className = 'd-cnt mono-num'; dc.textContent = fmtNum(j - i) + '개';
          dh.appendChild(dc);
          grid.appendChild(dh);
        }
      }
      const tile = makeTile(it, i);
      grid.appendChild(tile);
    }
    state.rendered = end;

    if (state.rendered < state.list.length) {
      const w = document.createElement('div');
      w.className = 'loadmore-wrap';
      const mb = document.createElement('button');
      mb.type = 'button'; mb.className = 'loadmore-btn';
      mb.textContent = state.random.active ? `🎲 랜덤 더 보기 (${fmtNum(state.rendered)} / ${fmtNum(state.list.length)})` : `더 보기 (${fmtNum(state.rendered)} / ${fmtNum(state.list.length)})`;
      mb.onclick = () => renderGrid(false);
      w.appendChild(mb);
      grid.appendChild(w);
      setupSentinel(w);
    } else if (state.random.active) {
      const w = document.createElement('div');
      w.className = 'loadmore-wrap';
      const mb = document.createElement('button');
      mb.type = 'button'; mb.className = 'loadmore-btn';
      mb.textContent = '🎲 랜덤 60장 더 뽑기';
      mb.onclick = () => { if (extendRandomFeed(60) > 0) renderGrid(false); else toast('더 뽑을 항목이 없어요'); };
      w.appendChild(mb);
      grid.appendChild(w);
      setupSentinel(w);
    }
    if (!noRestore) { applyPendingScroll(); updateMonthJumpActive(); }
    try { TileWindow.pass(); } catch (_) {}
  }

  // v2.0: tile content lives in fillTile so the virtual window can drop & rebuild heavy children on demand.
  function makeTile(it, idx) {
    const tile = document.createElement('div');
    tile.setAttribute('role', 'button');
    tile.tabIndex = 0;
    tile.dataset.id = it.id;
    tile.dataset.idx = String(idx);
    tile._it = it; tile._idx = idx;
    tile.className = tileClass(it) + (state.selected.has(it.id) ? ' selected' : '');

    // Long-press → floating context popover
    let lpTimer = null, lpFired = false, lpX = 0, lpY = 0;
    const clearLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
    tile.addEventListener('touchstart', (ev) => {
      if (state.selectMode) return;
      lpFired = false;
      const t0 = ev.touches[0]; lpX = t0.clientX; lpY = t0.clientY;
      lpTimer = setTimeout(() => {
        lpFired = true;
        try { if (navigator.vibrate) navigator.vibrate(14); } catch (_) {}
        openCtx(it, idx, tile);
      }, 450);
    }, { passive: true });
    tile.addEventListener('touchmove', (ev) => {
      if (!lpTimer) return;
      const t0 = ev.touches[0];
      if (Math.hypot(t0.clientX - lpX, t0.clientY - lpY) > 10) clearLp();
    }, { passive: true });
    tile.addEventListener('touchend', clearLp, { passive: true });
    tile.addEventListener('touchcancel', clearLp, { passive: true });
    tile.addEventListener('contextmenu', (ev) => { ev.preventDefault(); if (!state.selectMode) openCtx(it, idx, tile); });
    tile.onclick = () => {
      if (lpFired) { lpFired = false; return; }
      if (state.selectMode) { toggleSelect(it.id, tile); return; }
      openLightbox(idx, false, tile); // v2.0: passed tile → card-to-lightbox FLIP transition
    };
    // v1.7: keyboard accessibility — tiles are role=button/tabIndex=0 but Enter/Space did nothing before
    tile.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tile.click(); }
    });
    fillTile(tile, it, idx);
    return tile;
  }

  function fillTile(tile, it, idx) {
    if (!tile || !it) return;
    tile.textContent = '';
    tile._filled = true;
    const isSel = state.selected.has(it.id);
    tile.classList.toggle('selected', isSel);
    if (motionIO && it.kind !== '사진') motionIO.observe(tile);

    if (state.selectMode) {
      const dot = document.createElement('span');
      dot.className = 'tile-sel-dot';
      dot.textContent = isSel ? '✓' : '';
      tile.appendChild(dot);
    }

    const img = document.createElement('img');
    img.alt = it.name || '';
    img.decoding = 'async';
    img._it = it;
    tile.appendChild(img);
    if (tileIO) tileIO.observe(img); else paintTileImage(img, it);

    if (it.kind === '영상') {
      const play = document.createElement('span');
      play.className = 'tile-play-chip';
      play.textContent = '▶';
      tile.appendChild(play);
    } else if (it.kind === '움짤') {
      const badge = document.createElement('span');
      if (isMadeItem(it)) {
        // v1.6: direct-made shorts are always marked so they cannot be mistaken for collected items (e.g. in Hearts)
        badge.className = 'tile-badge made-badge';
        badge.textContent = '🎬';
      } else {
        const ext = extOf(it.name);
        const label = (ext === 'webp' || ext === 'gif' || ext === 'apng') ? ext.toUpperCase() : '움짤';
        badge.className = 'tile-badge gif-badge' + (label === 'WEBP' ? ' ext-webp' : label === 'GIF' ? ' ext-gif' : '');
        badge.textContent = label;
      }
      tile.appendChild(badge);
    }

    // v1.9: quiet tiles — the source pill is always shown only for direct-made items (🎬 v2/단독) and appears
    // on hover for everything else on desktop; the size pill and the per-tile save button are desktop-hover only.
    const madeIt = isMadeItem(it);
    const srcPill = document.createElement('span');
    srcPill.className = 'tile-src' + (madeIt ? ' made' : '');
    srcPill.textContent = madeIt ? ('🎬 ' + (it.ver === 'solo' ? '단독' : 'v2')) : ('#' + (it.src || classifySource(it.name) || '기타'));
    tile.appendChild(srcPill);
    tile.setAttribute('aria-label', (it.name || '') + ' · ' + (it.kind || '') + (madeIt ? ' · 직접제작' : ''));

    if (isFav(it.id)) {
      const h = document.createElement('span');
      h.className = 'tile-heart'; h.textContent = '♥';
      tile.appendChild(h);
    }

    if (!state.selectMode) {
      const dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'tile-dl';
      dl.title = '원본 저장';
      dl.textContent = '↓';
      dl.addEventListener('click', (ev) => { ev.stopPropagation(); saveSingle(it, dl); });
      tile.appendChild(dl);
    }
  }

  /* ───────────────────────────── v2.0: tile window (virtual scroll) ─────────────────────────────
   * Long timelines keep every grid slot so scroll height never jumps, but only tiles near the viewport
   * hold heavy children (img · badges · save button · observers). Tiles that scroll far away become
   * lightweight placeholders (.tile.vph, no children) — bounding connected <img> nodes and loaders on
   * 10,000+ item lists; scrolling back rebuilds them instantly from the cached thumbnail URL. */
  const TileWindow = {
    enabled: true, raf: 0, lastMs: 0, passes: 0, hydrated: 0, dehydrated: 0, _hyd: new Set(), _seeded: false,
    reset() { this._hyd.clear(); this._seeded = false; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } },
    onScroll() {
      if (!this.enabled || this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; try { this.pass(); } catch (_) {} });
    },
    pass() {
      if (!this.enabled) return;
      const grid = $('grid'); if (!grid) return;
      if (state.tab !== 'library' || $('libraryView').classList.contains('hidden')) return;
      const tiles = grid.querySelectorAll('.tile[data-idx]');
      if (!tiles.length) return;
      const t0 = performance.now();
      if (tiles.length < 150) { this.lastMs = performance.now() - t0; return; } // short list: keep it all live
      // first pass on a long list: everything currently live becomes tracked, so far-off tiles created while the
      // list was still short are eligible for dehydration too (otherwise the first screen would never be windowed)
      if (!this._seeded) { for (let i = 0; i < tiles.length; i++) if (!tiles[i].classList.contains('vph')) this._hyd.add(tiles[i]); this._seeded = true; }
      const vh = window.innerHeight || 800;
      const keepAbove = vh * 1.7 + 600, keepBelow = vh * 2.1 + 900;
      const topLimit = -keepAbove, bottomLimit = vh + keepBelow;
      // binary search the tile range that intersects [topLimit, bottomLimit] (tiles are ordered top → bottom)
      let lo = 0, hi = tiles.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tiles[mid].getBoundingClientRect().bottom <= topLimit) lo = mid + 1; else hi = mid; }
      const first = lo;
      lo = first; hi = tiles.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tiles[mid].getBoundingClientRect().top < bottomLimit) lo = mid + 1; else hi = mid; }
      const lastEx = lo;
      if (lastEx > first) {
        const minIdx = Number(tiles[first].dataset.idx), maxIdx = Number(tiles[lastEx - 1].dataset.idx);
        for (let i = first; i < lastEx; i++) {
          const t = tiles[i];
          if (t.classList.contains('vph')) { hydrateTile(t); this.hydrated++; }
          this._hyd.add(t);
        }
        for (const t of Array.from(this._hyd)) {
          if (!t.isConnected) { this._hyd.delete(t); continue; }
          const idx = Number(t.dataset.idx);
          if (idx < minIdx || idx > maxIdx) {
            if (t.querySelector('.tile-dl.busy')) continue; // never cut a running original download
            dehydrateTile(t); this._hyd.delete(t); this.dehydrated++;
          }
        }
      }
      this.lastMs = performance.now() - t0;
      this.passes++;
    },
    stats() {
      return {
        tiles: document.querySelectorAll('#grid .tile').length,
        hydrated: document.querySelectorAll('#grid .tile[data-idx]:not(.vph)').length,
        placeholders: document.querySelectorAll('#grid .tile.vph').length,
        imgs: document.querySelectorAll('#grid .tile img').length,
        passes: this.passes, lastMs: Math.round(this.lastMs * 100) / 100,
        totalHydrated: this.hydrated, totalDehydrated: this.dehydrated,
      };
    },
  };
  function dehydrateTile(tile) {
    if (!tile || tile.classList.contains('vph')) return;
    const img = tile.querySelector('img');
    if (img) { if (tileIO) { try { tileIO.unobserve(img); } catch (_) {} } try { ImgLoader.cancel(img); } catch (_) {} }
    if (motionIO) { try { motionIO.unobserve(tile); } catch (_) {} }
    tile.textContent = '';
    tile.className = tileClass(tile._it || {}) + ' vph' + (state.selected.has(tile.dataset.id) ? ' selected' : '');
    tile._filled = false;
  }
  function hydrateTile(tile) {
    if (!tile || !tile.classList.contains('vph')) return;
    const it = tile._it;
    if (!it) { tile.classList.remove('vph'); return; }
    tile.classList.remove('vph');
    fillTile(tile, it, tile._idx);
  }

  function syncTileHeart(id, liked) {
    qsa('.tile[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach((t) => {
      const h = t.querySelector('.tile-heart');
      if (liked && !h) { const s = document.createElement('span'); s.className = 'tile-heart'; s.textContent = '♥'; t.appendChild(s); }
      else if (!liked && h) h.remove();
    });
  }

  /* ───────────────────────────── favorites ───────────────────────────── */
  // v1.7: cached hearts — makeTile() used to JSON.parse the whole localStorage hearts map for every tile.
  // The raw string is compared so external edits (e.g. another tab) still invalidate the cache.
  let favsCache = null, favIdsCache = new Set(), favsRawCache = '';
  function getFavs() {
    try {
      const raw = localStorage.getItem(LS.favs) || '{}';
      if (favsCache && raw === favsRawCache) return favsCache;
      const o = JSON.parse(raw);
      favsCache = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
      favIdsCache = new Set(Object.keys(favsCache));
      favsRawCache = raw;
      return favsCache;
    } catch (_) { return favsCache || {}; }
  }
  function saveFavs(o) {
    try {
      const raw = JSON.stringify(o);
      localStorage.setItem(LS.favs, raw);
      favsCache = o; favIdsCache = new Set(Object.keys(o)); favsRawCache = raw;
    } catch (_) {}
  }
  function favIds() { getFavs(); return favIdsCache; }
  function isFav(id) { getFavs(); return favIdsCache.has(id); }
  function toggleFav(it) {
    const f = getFavs();
    let liked;
    if (f[it.id]) { delete f[it.id]; liked = false; }
    else { f[it.id] = slimItem(it); liked = true; }
    saveFavs(f);
    return liked;
  }
  function favBase() { return Object.values(getFavs()).reverse(); }

  /* ───────────────────────────── v1.5: hearts backup / restore ───────────────────────────── */
  const FAVS_BACKUP_APP = 'mocha-gallery-pwa';
  function favsBackupPayload() {
    const favs = getFavs();
    return { app: FAVS_BACKUP_APP, kind: 'favs-backup', schema: 1, exportedAt: new Date().toISOString(), count: Object.keys(favs).length, favs };
  }
  function validateFavsBackup(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: 'JSON 형식이 올라' };
    if (obj.app && obj.app !== FAVS_BACKUP_APP) return { ok: false, error: '다른 앱의 백업 파일이에요' };
    if (obj.kind && obj.kind !== 'favs-backup') return { ok: false, error: '하트 백업 파일이 아니에요' };
    let src = obj;
    if (obj.favs && typeof obj.favs === 'object' && !Array.isArray(obj.favs)) src = obj.favs;
    const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : (x == null ? '' : String(x).slice(0, max)));
    const out = {}; let skipped = 0, n = 0;
    for (const k of Object.keys(src)) {
      if (n >= 60000) break;
      const v = src[k];
      const id = (v && typeof v === 'object' && typeof v.id === 'string' && v.id) ? v.id : (typeof k === 'string' ? k : '');
      if (!id || id.length > 200) { skipped++; continue; }
      const s = (v && typeof v === 'object') ? v : {};
      out[id] = {
        id, parent: str(s.parent, 200), grp: str(s.grp, 80), mem: str(s.mem, 80), kind: str(s.kind, 10),
        name: str(s.name, 300), size: Number.isFinite(Number(s.size)) ? Number(s.size) : 0, dt: str(s.dt, 20),
        ver: str(s.ver, 16), col: str(s.col, 80),
      };
      n++;
    }
    if (!n) return { ok: false, error: '복원할 하트 항목이 없어요' };
    return { ok: true, favs: out, skipped };
  }
  function mergeFavsInto(imported) {
    const cur = getFavs(); let added = 0, dup = 0;
    for (const id of Object.keys(imported)) {
      if (Object.prototype.hasOwnProperty.call(cur, id)) { dup++; continue; }
      cur[id] = imported[id]; added++;
    }
    if (added) saveFavs(cur);
    return { added, dup, total: Object.keys(cur).length };
  }
  function refreshAfterFavsChange() {
    const f = getFavs();
    qsa('.tile').forEach((t) => {
      const id = t.dataset.id || '';
      const has = !!t.querySelector('.tile-heart');
      const want = Object.prototype.hasOwnProperty.call(f, id);
      if (want && !has) { const s = document.createElement('span'); s.className = 'tile-heart'; s.textContent = '♥'; t.appendChild(s); }
      else if (!want && has) qsa('.tile-heart', t).forEach((h) => h.remove());
    });
    const lb = $('lightbox');
    if (lb.classList.contains('open')) { const it = currentItem(); if (it) { const liked = !!f[it.id]; $('lbLike').classList.toggle('liked', liked); $('lbLikeTxt').textContent = liked ? '담김' : '하트'; } }
    if (state.tab === 'favs') { state.base = favBase(); recompute(); }
    else if (state.tab === 'home') refreshHomeLive();
    updateFavsBackupStatus();
  }
  function updateFavsBackupStatus() {
    const el = $('favsBackupStatus'); if (!el) return;
    const n = Object.keys(getFavs()).length;
    let at = 0; try { at = Number(localStorage.getItem(LS.favsBackupAt) || '0'); } catch (_) {}
    let atTxt = '아직 백업 안 함';
    if (at) { const d = new Date(at), p = (x) => String(x).padStart(2, '0'); atTxt = `마지막 백업 ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; }
    el.textContent = `하트 ${fmtNum(n)}개 · ${atTxt}`;
  }
  function exportFavsJson() {
    const payload = favsBackupPayload();
    if (!payload.count) { toast('저장할 하트가 없어요'); return; }
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const d = new Date(), p = (x) => String(x).padStart(2, '0');
    const fname = `mocha-gallery-hearts-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
    saveBlob(blob, fname);
    try { localStorage.setItem(LS.favsBackupAt, String(Date.now())); } catch (_) {}
    updateFavsBackupStatus();
    toast(`하트 ${payload.count}개 JSON 저장 시작 · ${fname}`, 2600);
  }
  async function importFavsFile(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('파일이 너무 커요 (8MB 이하)', 2600); return; }
    try {
      const obj = JSON.parse(await file.text());
      const v = validateFavsBackup(obj);
      if (!v.ok) { toast('복원 실패: ' + v.error, 3000); return; }
      const r = mergeFavsInto(v.favs);
      refreshAfterFavsChange();
      toast(`하트 복원 완료 · 새로 ${r.added}개 추가 · 중복 ${r.dup}개 건너뜀 (총 ${r.total}개)`, 3200);
    } catch (e) { toast('복원 실패: JSON 파일을 읽을 수 없어요', 3000); }
  }
  async function driveBackupFavs(btn) {
    if (CFG.indexMode === 'local' || !Index.folderId || Index.source === 'local') { toast('드라이브 인덱스에 연결됐을 때만 쓸 수 있어요', 2800); return; }
    if (!Auth.valid()) { showReconnectBanner('expired'); toast('먼저 Google에 다시 연결해 주세요', 2400); return; }
    const payload = favsBackupPayload();
    if (!payload.count) { toast('저장할 하트가 없어요'); return; }
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '백업 중…'; }
    try {
      let r = await driveUploadJson(FAVS_BACKUP_NAME, Index.folderId, payload);
      if (r.status === 403 && !Auth.writeScope) {
        toast('드라이브 백업은 쓰기 권한(drive.file)이 필요해요 — Google 권한 창을 열게요', 3200);
        await Auth.login('', SCOPE_WRITE);
        await updateAuthUI();
        r = await driveUploadJson(FAVS_BACKUP_NAME, Index.folderId, payload);
      }
      if (!r.ok) {
        if (r.status === 401) { onAuthLost(); toast('세션이 만료됐어요 — 다시 연결 후 백업해 주세요', 2600); }
        else toast(`드라이브 백업 실패 (${r.status})` + (r.text ? ' ' + r.text : ''), 3200);
        return;
      }
      try { localStorage.setItem(LS.favsBackupAt, String(Date.now())); } catch (_) {}
      updateFavsBackupStatus();
      toast(`드라이브에 하트 ${payload.count}개 ${r.updated ? '업데이트' : '백업'} 완료 · ${FAVS_BACKUP_NAME}`, 3000);
    } catch (e) {
      if (e instanceof AuthError) onAuthLost();
      const m = (e && e.message) || String(e);
      if (m === 'access_denied' || m === 'popup_closed') toast('권한 허용이 취소됐어요 — 드라이브 백업은 쓰기 권한이 필요해요', 3000);
      else if (m === 'popup_failed_to_open') toast('브라우저가 Google 권한 창을 막았어요 — 허용 후 다시 눌러 주세요', 3200);
      else toast('드라이브 백업 실패: ' + m, 3000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = old || '드라이브에 백업'; }
    }
  }
  async function driveRestoreFavs(btn) {
    if (CFG.indexMode === 'local' || !Index.folderId || Index.source === 'local') { toast('드라이브 인덱스에 연결됐을 때만 쓸 수 있어요', 2800); return; }
    if (!Auth.valid()) { showReconnectBanner('expired'); toast('먼저 Google에 다시 연결해 주세요', 2400); return; }
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
    try {
      const d = await driveList(`'${Index.folderId}' in parents and name='${FAVS_BACKUP_NAME}' and trashed=false`, { fields: 'files(id,name,size,md5Checksum,modifiedTime)', pageSize: 5 });
      const f = d.files && d.files[0];
      if (!f) { toast(`드라이브에 하트 백업 파일(${FAVS_BACKUP_NAME})이 없어요`, 2800); return; }
      const size = parseInt(f.size || '0', 10) || 0;
      if (size > 8 * 1024 * 1024) { toast('백업 파일이 너무 커서 복원하지 않아요', 2600); return; }
      const blob = await driveFetchBlob(f.id, { expectedSize: size });
      const obj = JSON.parse(await blob.text());
      const v = validateFavsBackup(obj);
      if (!v.ok) { toast('드라이브 백업 복원 실패: ' + v.error, 3000); return; }
      const r = mergeFavsInto(v.favs);
      refreshAfterFavsChange();
      toast(`드라이브에서 하트 복원 완료 · 새로 ${r.added}개 추가 · 중복 ${r.dup}개 건너뜀 (총 ${r.total}개)`, 3200);
    } catch (e) {
      if (e instanceof AuthError) { onAuthLost(); toast('세션이 만료됐어요 — 다시 연결 후 복원해 주세요', 2600); }
      else toast('드라이브 복원 실패: ' + ((e && e.message) || e), 3000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = old || '드라이브에서 복원'; }
    }
  }

  /* ───────────────────────────── v1.5: 🎲 random viewing feed ───────────────────────────── */
  const RANDOM_BATCH = 120;
  function pickRandomGroup() {
    const m = manifestRef(); if (!m || !m.groups || !m.groups.length) return null;
    // v1.6: archive random feed weights groups by collected count only (made shorts are excluded)
    const gs = m.groups.map((g) => ({ g, n: groupArchiveCount(g) })).filter((x) => x.n > 0);
    if (!gs.length) return null;
    const total = gs.reduce((a, x) => a + x.n, 0);
    let r = Math.random() * total;
    for (const x of gs) { r -= x.n; if (r <= 0) return x.g; }
    return gs[gs.length - 1].g;
  }
  function sampleRawTuples(raw, k, seen, grpName, out) {
    const n = raw ? raw.length : 0; if (!n) return 0;
    let got = 0, guard = 0; const maxGuard = k * 14 + 60;
    while (got < k && guard < maxGuard) {
      guard++;
      const t = raw[Math.floor(Math.random() * n)];
      if (!t || seen.has(t[0])) continue;
      seen.add(t[0]);
      out.push(tupleToItem(t, grpName));
      got++;
    }
    return got;
  }
  function sampleItemsFromList(pool, k, seen, out) {
    const n = pool ? pool.length : 0; if (!n) return 0;
    let got = 0, guard = 0; const maxGuard = k * 14 + 60;
    while (got < k && guard < maxGuard) {
      guard++;
      const it = pool[Math.floor(Math.random() * n)];
      if (!it || seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(it);
      got++;
    }
    return got;
  }
  function extendRandomFeed(need) {
    const R = state.random; if (!R || !R.active) return 0;
    const out = [];
    if (R.source === 'list' && R.pool) sampleItemsFromList(R.pool, need, R.seen, out);
    else if (R.source === 'group' && R.raw) sampleRawTuples(R.raw, need, R.seen, R.grp, out);
    if (out.length) {
      for (const it of out) state.list.push(it);
      state.total = state.list.length;
      $('sectionCount').textContent = fmtNum(state.total) + '개';
      $('heroSub').textContent = fmtNum(state.total) + ' items · ' + (state.random.label || '전체');
    }
    return out.length;
  }
  // leaving the random feed to another screen: for group feeds land on that group so the library stays coherent
  function leaveRandomForNav() {
    const R = state.random;
    if (!R || !R.active) return;
    const wasGroup = R.source === 'group', gName = R.grp;
    deactivateRandom();
    if (wasGroup) { state.grp = gName || ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.contextKey = ''; state.allContextChosen = false; }
  }
  async function startRandomFeed(opts) {
    opts = opts || {};
    const m = manifestRef(); if (!m) return;
    saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.random.busy) { toast('랜덤 뽑는 중이에요…', 1200); return; }
    const prev = state.random;
    const wantReroll = !!opts.reroll && prev.active;
    const madeScope = state.scope === 'made';
    let source = 'group', pool = null, raw = null, label = '', grpName = '';
    const inList = state.tab === 'library' && !prev.active && Array.isArray(state.list) && state.list.length >= 12 && state.list.length <= 300000 && !state.searchMode;
    if (madeScope) {
      // v1.6: direct-made random feed samples only direct-made shorts
      source = 'list';
      if (wantReroll && prev.source === 'list' && prev.pool) { pool = prev.pool; label = prev.label; }
      else if (inList) { pool = state.list.slice(); label = '🎬 직접제작' + (state.grp ? ' · ' + state.grp : ''); }
      else {
        if (!Index.madeItems) { try { await Index.loadMadeItems(); } catch (e) { if (e instanceof AuthError) onAuthLost(); toast('직접제작 쇼츠를 불러오지 못했어요'); return; } }
        pool = (Index.madeItems || []).slice(); label = '🎬 직접제작 쇼츠';
      }
    } else if (wantReroll && prev.source === 'list' && prev.pool) {
      source = 'list'; pool = prev.pool; label = prev.label;
    } else if (inList && !opts.forceGroup) {
      source = 'list'; pool = state.list.slice();
      label = state.mem ? state.grp + ' · ' + state.mem : (state.grp || '전체');
    } else {
      const g = pickRandomGroup();
      if (!g) { toast('랜덤으로 보여 줄 항목이 없어요'); return; }
      const gen = ++state.random.gen;
      state.random.busy = true;
      try {
        showLoadBar(true, `🎲 ‘${g.g}’에서 랜덤 뽑는 중…`);
        raw = await loadGroupRawTuples(g, (pr) => {
          if (gen !== state.random.gen) return;
          paintLoad(pr.frac, loadBarText(pr, `🎲 ‘${g.g}’`));
        });
        if (gen !== state.random.gen) return;
        raw = raw.filter((t) => !isMadeTuple(t)); // archive feed never samples direct-made shorts
      } catch (e) {
        if (e instanceof AuthError) onAuthLost();
        hideLoadBar();
        toast('랜덤 그룹을 불러오지 못했어요: ' + ((e && e.message) || e), 3000);
        return;
      } finally {
        state.random.busy = false;
      }
      grpName = g.g; label = g.g;
    }
    const seen = new Set(); const out = [];
    if (source === 'list') sampleItemsFromList(pool, RANDOM_BATCH, seen, out);
    else sampleRawTuples(raw, RANDOM_BATCH, seen, grpName, out);
    if (!out.length) { hideLoadBar(); toast('랜덤으로 보여 줄 항목이 없어요'); return; }
    const genWas = state.random.gen;
    state.random = { active: true, source, grp: source === 'group' ? grpName : state.grp, label, raw, pool, seen, busy: false, gen: genWas };
    state.allContextChosen = true;
    state.tab = 'library'; state.q = '';
    if (source === 'group') { state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.kind = ''; state.contextKey = 'random'; state.base = out; state.baseOrder = ''; }
    state.list = out; state.total = out.length; state.rendered = 0;
    setActiveDock('library'); showView('library'); setDeckMode('library');
    syncKindSeg(); renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip();
    hideLoadBar();
    updateTitle(); renderGrid(true); updateHero();
    scrollToTop();
    toast(source === 'list' ? `🎲 현재 목록에서 ${out.length}장 랜덤 뽑기 — 넘기면서 즐겨 봐!` : `🎲 ‘${grpName}’에서 ${out.length}장 랜덤 뽑기 — 스크롤·스와이프로 끝없이 이어져!`, 2600);
  }

  /* ───────────────────────────── v1.4: Home screen ───────────────────────────── */
  const MONO_GRADS = [
    ['#3b2f8f', '#16122e'], ['#0f4c81', '#0a1f33'], ['#8f2d56', '#2a0e1c'], ['#1f6f5c', '#0c2a22'],
    ['#7a3e9d', '#241130'], ['#9a5b13', '#2c1905'], ['#0e6b8a', '#06222d'], ['#a13d3d', '#2e1010'],
  ];
  function hashStr(s) { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  let homeBuilt = false;
  let homeCoverIO = null;
  let homeHeroSeq = 0;

  function animateViewIn(el, skip) {
    if (!el || skip) return;
    el.classList.remove('view-enter');
    void el.offsetWidth;
    el.classList.add('view-enter');
  }

  function defaultLibraryGroup() {
    const m = manifestRef(); if (!m || !m.groups || !m.groups.length) return null;
    let best = m.groups[0];
    for (const g of m.groups) if ((g.n || 0) > (best.n || 0)) best = g;
    return best;
  }

  function observeHomeCover(img, fid, parent) {
    if (!fid) return;
    if (!('IntersectionObserver' in window)) { paintCardImage(img, fid, parent); return; }
    if (!homeCoverIO) {
      homeCoverIO = new IntersectionObserver((ents) => {
        for (const e of ents) {
          if (!e.isIntersecting) continue;
          const im = e.target;
          homeCoverIO.unobserve(im);
          if (im._coverFid) paintCardImage(im, im._coverFid, im._coverP);
        }
      }, { rootMargin: '320px 0px' });
    }
    img._coverFid = fid; img._coverP = parent || '';
    homeCoverIO.observe(img);
  }

  function paintHomeHeroBg() {
    const m = manifestRef(); const bg = $('homeHeroBg'); if (!m || !bg) return;
    const col = (m.collections && m.collections[0] && m.collections[0].cover) ? m.collections[0] : null;
    const c = col || (m.groups && m.groups[0] && m.groups[0].cover ? m.groups[0] : null);
    if (!c || !c.cover) return;
    const fid = c.cover, parent = c.coverP || '';
    if (bg.dataset.fid === fid && bg.classList.contains('loaded')) return;
    bg.dataset.fid = fid;
    const seq = ++homeHeroSeq;
    Thumb.get(fid, parent).then((u) => {
      if (seq !== homeHeroSeq || !u) return;
      return probeThumbUrl(u, fid, parent, 1200, { priority: 'hi', maxAttempts: 3 }).then((url) => {
        if (seq !== homeHeroSeq || bg.dataset.fid !== fid) return;
        if (!url) { bg.classList.remove('loaded'); return; }
        bg.src = url; bg.classList.add('loaded');
      });
    }).catch((e) => { if (e instanceof AuthError) onAuthLost(); });
  }

  function renderHome(opts) {
    opts = opts || {};
    const m = manifestRef(); if (!m) return;
    const favCount = Object.keys(getFavs()).length;
    const byK = {};
    (m.collections || []).forEach((c) => { byK[c.k] = c; });
    const madeV2 = byK.made_v2 ? (byK.made_v2.n || 0) : 0;
    const madeSolo = byK.made_solo ? (byK.made_solo.n || 0) : 0;
    const madeAll = madeTotal();
    const ak = archiveKinds();
    const archTotal = archiveTotal();

    // hero numbers — collected archive only; direct-made shorts are counted separately (v1.6)
    $('homeTotal').textContent = fmtNum(archTotal);
    const hs = $('homeStats'); hs.textContent = '';
    const addStat = (label, val, cls) => {
      const s = document.createElement('span'); s.className = 'hh-stat' + (cls ? ' ' + cls : '');
      const i = document.createElement('i'); i.textContent = label;
      const b = document.createElement('b'); b.className = 'mono-num'; b.textContent = val;
      s.appendChild(i); s.appendChild(b); hs.appendChild(s);
    };
    addStat('사진', fmtNum(ak['사진']));
    addStat('움짤', fmtNum(ak['움짤']));
    addStat('영상', fmtNum(ak['영상']));
    addStat('직접제작', fmtNum(madeAll), 'made');
    addStat('용량', (archiveBytes() / 1e9).toFixed(1) + ' GB');

    // quick navigation cards — v1.9: six equal calm tiles (3×2 on phones, 6 across on desktop) + one slim random banner
    const q = $('homeQuick'); q.textContent = '';
    const quick = [
      { key: 'all', name: '전체 보기', cnt: archTotal, ico: 'i-grid', cls: '' },
      { key: 'photo', name: '사진', cnt: ak['사진'], ico: 'i-image', cls: '' },
      { key: 'anim', name: '움짤', cnt: ak['움짤'], ico: 'i-bolt', cls: '' },
      { key: 'video', name: '영상', cnt: ak['영상'], ico: 'i-video', cls: '' },
      { key: 'made', name: '직접제작 쇼츠', cnt: madeAll, ico: 'i-film', cls: '' },
      { key: 'favs', name: '즐겨찾기', cnt: favCount, ico: 'i-heart', cls: 'accent-pink' },
      { key: 'random', name: '랜덤 감상', cnt: archTotal, ico: 'i-shuffle', cls: '', banner: true },
    ];
    quick.forEach((it, i) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'quick-card' + (it.cls ? ' ' + it.cls : '') + (it.banner ? ' random-banner banner' : '');
      b.dataset.q = it.key;
      b.style.setProperty('--i', String(i));
      b.setAttribute('aria-label', it.name + (it.banner ? ' — 무작위로 한 장씩 감상' : ' ' + fmtNum(it.cnt) + '개'));
      const ico = document.createElement('span'); ico.className = 'qc-ico';
      ico.innerHTML = '<svg class="glyph" aria-hidden="true"><use href="#' + it.ico + '"></use></svg>';
      const txt = document.createElement('span'); txt.className = 'qc-txt';
      const nm = document.createElement('span'); nm.className = 'qc-name'; nm.textContent = it.name;
      const cn = document.createElement('span'); cn.className = 'qc-cnt mono-num'; cn.textContent = it.banner ? ('무작위 ' + fmtNum(it.cnt) + '장 중에서') : fmtNum(it.cnt);
      txt.appendChild(nm); txt.appendChild(cn);
      b.appendChild(ico); b.appendChild(txt);
      b.onclick = () => quickAction(it.key);
      q.appendChild(b);
    });

    // v1.6: dedicated 🎬 직접제작 쇼츠 section (separate from collected groups)
    const hm = $('homeMade');
    if (hm) {
      hm.textContent = '';
      $('madeSecSub').textContent = fmtNum(madeAll) + '개 · 수집 아카이브와 분리';
      const madeCards = [
        { k: 'made_v2', label: '직접제작 v2', sub: '8그룹 리메이크', n: madeV2, c: byK.made_v2 },
        { k: 'made_solo', label: '단독 제작', sub: '하이라이트', n: madeSolo, c: byK.made_solo },
      ];
      madeCards.forEach((mc, i) => {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'group-card made-card' + (i < 4 ? ' top-in' : '');
        b.style.setProperty('--i', String(i));
        b.setAttribute('aria-label', '직접제작 ' + mc.label + ' ' + fmtNum(mc.n) + '개');
        const gr = MONO_GRADS[(i + 4) % MONO_GRADS.length];
        const mono = document.createElement('span'); mono.className = 'gc-mono'; mono.textContent = mc.k === 'made_v2' ? '🎬' : '💖';
        mono.style.setProperty('--g1', gr[0]); mono.style.setProperty('--g2', gr[1]);
        b.appendChild(mono);
        const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; b.appendChild(img);
        const scrim = document.createElement('span'); scrim.className = 'gc-scrim'; b.appendChild(scrim);
        const meta = document.createElement('span'); meta.className = 'gc-meta';
        const n1 = document.createElement('span'); n1.className = 'gc-name'; n1.textContent = mc.label;
        const n2 = document.createElement('span'); n2.className = 'gc-cnt mono-num'; n2.textContent = fmtNum(mc.n) + '개';
        const n3 = document.createElement('span'); n3.className = 'gc-break mono-num'; n3.textContent = mc.sub;
        meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
        b.appendChild(meta);
        b.onclick = () => openMade({ ver: MADE_VER_OF_KEY[mc.k] || '' });
        hm.appendChild(b);
        if (mc.c && mc.c.cover) observeHomeCover(img, mc.c.cover, mc.c.coverP);
      });
    }

    // group card grid (built once; covers lazy-load through IntersectionObserver) — collected archive only
    if (!homeBuilt) {
      homeBuilt = true;
      const wrap = $('homeGroups'); wrap.textContent = '';
      const groups = (m.groups || []).slice().sort((a, b) => groupArchiveCount(b) - groupArchiveCount(a));
      $('homeGroupCount').textContent = fmtNum(groups.length) + '개 그룹 · ' + fmtNum(archTotal) + '개';
      groups.forEach((g, i) => {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'group-card' + (i < 10 ? ' top-in' : '');
        b.style.setProperty('--i', String(i));
        const gc = groupArchiveCount(g), gk = groupArchiveKinds(g);
        b.setAttribute('aria-label', g.g + ' ' + fmtNum(gc) + '개');
        const gr = MONO_GRADS[hashStr(g.g) % MONO_GRADS.length];
        const mono = document.createElement('span'); mono.className = 'gc-mono'; mono.textContent = String(g.g || '?').slice(0, 1);
        mono.style.setProperty('--g1', gr[0]); mono.style.setProperty('--g2', gr[1]);
        b.appendChild(mono);
        const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; b.appendChild(img);
        const scrim = document.createElement('span'); scrim.className = 'gc-scrim'; b.appendChild(scrim);
        const meta = document.createElement('span'); meta.className = 'gc-meta';
        const n1 = document.createElement('span'); n1.className = 'gc-name'; n1.textContent = g.g;
        const n2 = document.createElement('span'); n2.className = 'gc-cnt mono-num'; n2.textContent = fmtNum(gc) + '개';
        const n3 = document.createElement('span'); n3.className = 'gc-break mono-num';
        n3.textContent = '사진 ' + fmtNum(gk['사진']) + ' · 움짤 ' + fmtNum(gk['움짤']) + ' · 영상 ' + fmtNum(gk['영상']);
        meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
        b.appendChild(meta);
        b.onclick = () => openGroup(g.g, '', '사진');
        wrap.appendChild(b);
        observeHomeCover(img, g.cover, g.coverP);
      });
    }

    const hv = $('homeView');
    if (hv) {
      hv.classList.remove('home-stagger');
      if (opts.animate) { void hv.offsetWidth; hv.classList.add('home-stagger'); }
    }
    paintHomeHeroBg();
  }

  function refreshHomeLive() {
    if (!manifestRef()) return;
    const favCount = Object.keys(getFavs()).length;
    const q = $('homeQuick');
    const fc = q ? q.querySelector('[data-q="favs"] .qc-cnt') : null;
    if (fc) fc.textContent = fmtNum(favCount);
  }

  function quickAction(key) {
    if (!manifestRef()) return;
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (key === 'random') { state.scope = 'archive'; if (state.random.active) leaveRandomForNav(); startRandomFeed({ forceGroup: true }); return; }
    if (state.random.active) leaveRandomForNav();
    if (key === 'favs') { switchTab('favs'); return; }
    if (key === 'made') { openMade({}); return; }
    saveScrollNow();
    state.tab = 'library'; state.scope = 'archive'; state.allContextChosen = true;
    state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.q = '';
    state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
    if (key === 'all') state.kind = '';
    else if (key === 'photo') state.kind = '사진';
    else if (key === 'anim') state.kind = '움짤';
    else if (key === 'video') state.kind = '영상';
    renderScopeRow(); syncKindSeg(); syncV1Toggle();
    renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); applyDeckScope();
    setActiveDock('library'); showView('library'); setDeckMode('library');
    ensureContext();
    scrollToTop(); restoreScrollFor(viewScrollKey());
  }

  function openGroup(grp, mem, kind) {
    if (!manifestRef()) return;
    saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.random.active) leaveRandomForNav();
    state.tab = 'library'; state.scope = 'archive'; state.allContextChosen = false;
    state.col = ''; state.grp = grp; state.mem = mem || ''; state.src = ''; state.ver = ''; state.q = '';
    state.kind = kind || '사진';
    state.contextKey = ''; state.baseOrder = '';
    setActiveDock('library'); showView('library'); setDeckMode('library');
    renderScopeRow(); syncKindSeg(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip(); applyDeckScope();
    ensureContext();
    scrollToTop(); restoreScrollFor(viewScrollKey());
  }

  function goHome(opts) {
    opts = opts || {};
    saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.random.active) leaveRandomForNav();
    if (state.tab === 'favs') {
      if (state.favPrevKind != null) state.kind = state.favPrevKind;
      state.favPrevKind = null;
      syncKindSeg();
    }
    state.scope = 'archive';
    state.tab = 'home';
    setActiveDock('home');
    showView('home', !!opts.animate);
    renderHome({ animate: !!opts.animate });
    scrollToTop();
    restoreScrollFor('home');
  }

  /* ───────────────────────────── views & tabs ───────────────────────────── */
  function showView(which, skipAnim) {
    $('homeView').classList.toggle('hidden', which !== 'home');
    $('libraryView').classList.toggle('hidden', which !== 'library');
    $('albumsView').classList.toggle('active', which === 'albums');
    $('collectionsView').classList.toggle('active', which === 'collections');
    if ($('searchView')) $('searchView').classList.toggle('active', which === 'search');
    const map = { home: 'homeView', library: 'libraryView', albums: 'albumsView', collections: 'collectionsView', search: 'searchView' };
    const el = $(map[which] || '');
    animateViewIn(el, skipAnim);
    try { syncScrubVisibility(); } catch (_) {}
  }
  // v2.0: 4-tab dock (홈 · 포토 · 앨범 · 검색). 컬렉션 lives inside 앨범 (segment) and 하트 highlights 포토.
  function syncAlbumSeg() {
    qsa('.alb-seg button').forEach((b) => {
      const on = (state.albumSeg === 'cols') === (b.dataset.seg === 'cols');
      b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  function setActiveDock(tab) {
    const mapped = tab === 'collections' ? 'albums' : (tab === 'favs' ? 'library' : tab);
    qsa('.dock button').forEach((b) => b.classList.toggle('active', b.dataset.tab === mapped));
    try { syncScrubVisibility(); } catch (_) {}
  }

  function switchTab(tab, skipSave) {
    if (!skipSave) saveScrollNow();
    if (state.selectMode) exitSelect(true);
    if (state.random.active) leaveRandomForNav();
    if (state.tab === 'favs' && tab !== 'favs') {
      // leaving hearts: restore the library kind filter that was active before
      if (state.favPrevKind != null) state.kind = state.favPrevKind;
      state.favPrevKind = null;
      syncKindSeg();
    }
    if (tab === 'home') {
      if (state.searchMode) exitSearchMode(false);
      goHome({ animate: false });
      return;
    }
    if (tab === 'albums' || tab === 'collections') {
      if (state.searchMode) exitSearchMode(false);
      state.scope = 'archive';
      state.albumSeg = tab === 'collections' ? 'cols' : 'groups';
      state.tab = tab; setActiveDock('albums'); showView(tab); syncAlbumSeg();
      if (tab === 'albums') renderAlbums(); else renderCollections();
      scrollToTop(); restoreScrollFor(viewScrollKey()); return;
    }
    if (tab === 'search') {
      if (state.searchMode) exitSearchMode(false);
      state.tab = 'search'; setActiveDock('search'); showView('search'); renderSearchView();
      scrollToTop(); restoreScrollFor('search'); return;
    }
    if (tab === 'favs') {
      if (state.searchMode) exitSearchMode(false);
      if (state.tab !== 'favs') state.favPrevKind = state.kind;
      state.scope = 'archive';
      state.tab = 'favs'; setActiveDock('favs'); showView('library');
      // hearts are archive-wide: recompute() ignores group/member/source/version in favs mode, default to all kinds
      state.kind = ''; syncKindSeg();
      setDeckMode('favs');
      ensureContext();
      scrollToTop(); restoreScrollFor(viewScrollKey());
      return;
    }
    // library — tapping the 보관함 dock tab always returns to the collected archive (v1.6)
    if (state.searchMode) exitSearchMode(false);
    if (state.scope === 'made') {
      state.scope = 'archive'; state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.kind = '사진';
      state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = ''; state.allContextChosen = false;
    }
    // First entry with no context yet: land on the biggest group instead of loading the whole archive.
    if (!state.allContextChosen && !state.grp && !state.col) {
      const g = defaultLibraryGroup();
      if (g) { state.grp = g.g; state.mem = ''; state.kind = state.kind || '사진'; }
    }
    state.tab = 'library'; setActiveDock('library'); showView('library');
    setDeckMode('library');
    renderScopeRow(); syncKindSeg(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); applyDeckScope();
    ensureContext();
    scrollToTop(); restoreScrollFor(viewScrollKey());
  }

  function setDeckMode(mode) {
    const favs = mode === 'favs';
    $('scopeRow').classList.toggle('hidden', favs);
    $('groupRow').classList.toggle('hidden', favs);
    $('sourceRow').classList.toggle('hidden', favs);
    $('verRow').classList.toggle('hidden', favs);
    const deck = $('filterDeck');
    if (deck) deck.classList.toggle('favs-mode', favs); // v1.9: hearts tab keeps its quick filters visible
    if (favs) { $('memberRow').classList.add('hidden'); renderPresetStrip(); }
    else { renderMemberStrip(); applyDeckScope(); }
    $('heroWrap').classList.toggle('hidden', favs);
  }

  function renderAlbums() {
    const ag = $('albumGrid');
    ag.textContent = '';
    const m = manifestRef(); if (!m) return;
    $('albumCount').textContent = fmtNum(m.groups.length) + '개 그룹 · 수집 ' + fmtNum(archiveTotal()) + '개';
    m.groups.forEach((g, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'album-card';
      b.style.animationDelay = Math.min(i * 22, 400) + 'ms';
      const img = document.createElement('img');
      img.alt = g.g; img.decoding = 'async';
      b.appendChild(img);
      const scrim = document.createElement('div'); scrim.className = 'scrim'; b.appendChild(scrim);
      const meta = document.createElement('div'); meta.className = 'meta';
      const n1 = document.createElement('div'); n1.className = 'grp-name'; n1.textContent = g.g;
      const n2 = document.createElement('div'); n2.className = 'grp-cnt mono-num'; n2.textContent = fmtNum(groupArchiveCount(g)) + '개';
      const n3 = document.createElement('div'); n3.className = 'grp-break mono-num';
      const gk = groupArchiveKinds(g);
      n3.textContent = `사진 ${fmtNum(gk['사진'])} · 움짤 ${fmtNum(gk['움짤'])} · 영상 ${fmtNum(gk['영상'])}`;
      meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
      b.appendChild(meta);
      b.onclick = () => openGroup(g.g, '', '사진');
      ag.appendChild(b);
      paintCardImage(img, g.cover, g.coverP);
    });
  }

  function renderCollections() {
    const m = manifestRef(); if (!m) return;
    const cols = m.collections || [];
    const madeCols = cols.filter((c) => isMadeCol(c.k));
    const pickCols = cols.filter((c) => !isMadeCol(c.k));
    $('colCount').textContent = `총 ${fmtNum(cols.length)}개 · 🎬 직접제작 ${madeCols.length} · 수집 ${pickCols.length}`;

    // v1.6: 🎬 직접제작 쇼츠 collections are separated from the collected event collections
    const mg = $('madeCollectionGrid');
    mg.textContent = '';
    const msub = $('madeColSub'); if (msub) msub.textContent = fmtNum(madeTotal()) + '개 · 수집 아카이브와 분리';
    madeCols.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'album-card col-card made-col-card';
      b.style.animationDelay = Math.min(i * 30, 200) + 'ms';
      const img = document.createElement('img');
      img.alt = c.label; img.decoding = 'async';
      b.appendChild(img);
      const scrim = document.createElement('div'); scrim.className = 'scrim'; b.appendChild(scrim);
      const meta = document.createElement('div'); meta.className = 'meta';
      const n1 = document.createElement('div'); n1.className = 'grp-name'; n1.textContent = (c.label || '').replace(/^[^\w가-힣]+/u, '').trim() || c.label;
      const n2 = document.createElement('div'); n2.className = 'col-sub'; n2.textContent = c.sub || '';
      const n3 = document.createElement('div'); n3.className = 'grp-cnt mono-num'; n3.textContent = fmtNum(c.n) + '개';
      meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
      b.appendChild(meta);
      b.onclick = () => openMade({ ver: MADE_VER_OF_KEY[c.k] || '' });
      mg.appendChild(b);
      paintCardImage(img, c.cover, c.coverP, 16 / 11);
    });

    const cg = $('collectionGrid');
    cg.textContent = '';
    const psub = $('pickColSub'); if (psub) psub.textContent = `${pickCols.length}개 · 수집 ${fmtNum(archiveTotal())}개`;
    pickCols.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'album-card col-card';
      b.style.animationDelay = Math.min(i * 30, 300) + 'ms';
      const img = document.createElement('img');
      img.alt = c.label; img.decoding = 'async';
      b.appendChild(img);
      const scrim = document.createElement('div'); scrim.className = 'scrim'; b.appendChild(scrim);
      const meta = document.createElement('div'); meta.className = 'meta';
      const n1 = document.createElement('div'); n1.className = 'grp-name'; n1.textContent = c.label;
      const n2 = document.createElement('div'); n2.className = 'col-sub'; n2.textContent = c.sub || '';
      const n3 = document.createElement('div'); n3.className = 'grp-cnt mono-num'; n3.textContent = fmtNum(c.n) + '개';
      meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
      b.appendChild(meta);
      b.onclick = () => {
        saveScrollNow();
        if (state.searchMode) exitSearchMode(false);
        if (state.random.active) leaveRandomForNav();
        state.tab = 'library'; state.scope = 'archive'; state.allContextChosen = false; state.col = c.k; state.grp = ''; state.mem = ''; state.src = ''; state.ver = '';
        state.kind = ''; state.q = ''; state.contextKey = ''; state.baseOrder = '';
        syncV1Toggle(); renderScopeRow();
        setActiveDock('library'); showView('library'); setDeckMode('library');
        syncKindSeg(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip(); applyDeckScope();
        ensureContext();
        scrollToTop(); restoreScrollFor(viewScrollKey());
      };
      cg.appendChild(b);
      paintCardImage(img, c.cover, c.coverP, 16 / 11);
    });
  }

  function paintCardImage(img, fid, parent, aspect) {
    if (!fid || !img) return;
    const build = (link) => { const box = coverThumbBox(img, aspect); return thumbUrlCandidates(link, { w: box.w, h: box.h }); };
    const run = (link) => {
      if (!link || !img.isConnected) return;
      const box = coverThumbBox(img, aspect);
      const spec = {
        priority: 'hi', decode: true, maxAttempts: 5, refreshAt: 3, timeout: 15000,
        urls: thumbUrlCandidates(link, { w: box.w, h: box.h }), urlsFor: build,
        fallback: driveThumbFallback(fid, box.w),
        refresh: () => Thumb.get(fid, parent, true),
        onAuth: () => onAuthLost(),
        onAttempt: (a, url, refreshed) => { img.dataset.attempt = String(a + 1); if (refreshed) img.dataset.refreshed = '1'; },
      };
      ImgLoader.load(img, spec).then((res) => {
        if (!res || res.cancelled || !img.isConnected) return;
        img.classList.add('loaded');
        Thumb.noteLoaded(fid, link);
      }).catch(() => {});
    };
    Thumb.get(fid, parent).then((u) => { if (u && img.isConnected) run(u); }).catch((e) => { if (e instanceof AuthError) onAuthLost(); });
  }

  /* ───────────────────────────── search · v2.0 unified search tab ───────────────────────────── */
  function svSyncClear() { const c = $('svClear'); if (c) c.hidden = !(($('svInput') && $('svInput').value) || '').trim(); }
  function getRecentSearches() {
    try { const a = JSON.parse(localStorage.getItem(LS.recent) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x).slice(0, 8) : []; } catch (_) { return []; }
  }
  function pushRecentSearch(q) {
    q = String(q || '').trim(); if (!q) return;
    try {
      const a = getRecentSearches().filter((x) => x !== q);
      a.unshift(q);
      localStorage.setItem(LS.recent, JSON.stringify(a.slice(0, 8)));
    } catch (_) {}
  }
  function clearRecentSearches() { try { localStorage.removeItem(LS.recent); } catch (_) {} renderSearchView(); }

  function exitSearchMode(refresh) {
    state.searchMode = false; state.q = ''; state.searchRun++;
    hideLoadBar();
    const pre = state.preSearch; state.preSearch = null;
    const restore = () => {
      if (!pre) return;
      state.scope = pre.scope === 'made' ? 'made' : 'archive';
      state.grp = pre.grp; state.mem = pre.mem; state.kind = pre.kind; state.col = pre.col; state.src = pre.src; state.ver = pre.ver;
      state.sameDay = pre.sameDay || '';
      state.mediaRange = pre.mediaRange || ''; state.quality = pre.quality || '';
      state.bigOnly = !!pre.bigOnly; state.timeRange = pre.timeRange || ''; state.onlyFavs = !!pre.onlyFavs;
      state.contextKey = ''; state.baseOrder = '';
    };
    if (pre && pre.tab === 'search') {
      // v2.0: a search started from the 검색 tab restores the library's own filters and returns to the 검색 screen.
      // (the 검색 screen keeps its condition form in state.sv, so nothing the user picked there is lost)
      restore();
      if (refresh) {
        state.tab = 'search'; setActiveDock('search'); showView('search'); renderSearchView();
        scrollToTop(); restoreScrollFor('search');
      }
      return;
    }
    if (refresh && pre && pre.tab === 'home') {
      // search was started from Home → go back to Home, keeping the library context the search temporarily cleared
      restore();
      state.tab = 'home'; setActiveDock('home'); showView('home'); refreshHomeLive();
      renderScopeRow();
      scrollToTop(); restoreScrollFor('home');
      return;
    }
    if (refresh && pre) {
      restore();
      renderScopeRow(); syncKindSeg(); syncV1Toggle(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip(); renderPresetStrip(); applyDeckScope();
      if (pre.tab === 'albums') { switchTab('albums', true); return; }
      if (pre.tab === 'collections') { switchTab('collections', true); return; }
      if (pre.tab === 'favs') { switchTab('favs', true); return; }
      state.tab = 'library'; setActiveDock('library'); showView('library'); setDeckMode('library');
      ensureContext();
      scrollToTop(); restoreScrollFor(viewScrollKey());
      return;
    }
    state.contextKey = ''; state.baseOrder = '';
    if (refresh) { renderScopeRow(); renderGroupStrip(); renderMemberStrip(); applyDeckScope(); ensureContext(); }
  }

  // v1.6 search rewrite + v2.0 unified filters:
  //  · search always covers every kind (no stale 사진-only filter when started from the library)
  //  · archive search scans ALL collected chunks and keeps the newest 400 matches (bounded heap), instead of
  //    stopping at the first 400 matches of whatever group happened to be scanned first
  //  · direct-made shorts are excluded from archive search and are searched in their own 🎬 scope
  //  · cancels an in-flight group/collection load (loadSeq++) so a late chunk can never overwrite the results
  //  · opts.keepFilters (검색 탭): keep the chosen 그룹·멤버·출처·종류·기간·화질 conditions and apply them while
  //    scanning; q may be empty (condition-only search).
  async function runSearch(qRaw, opts) {
    opts = opts || {};
    const keepFilters = !!opts.keepFilters;
    const q = String(qRaw || '').trim();
    if (!q && !keepFilters) { exitSearchMode(true); toast('검색어를 입력해 주세요'); return; }
    if (state.random.active) leaveRandomForNav();
    state.loadSeq++; // cancel any in-flight context load
    if (!state.searchMode) {
      state.preSearch = {
        tab: state.tab, scope: state.scope, grp: state.grp, mem: state.mem, kind: state.kind, col: state.col, src: state.src, ver: state.ver,
        sameDay: state.sameDay || '', mediaRange: state.mediaRange || '', quality: state.quality || '', bigOnly: !!state.bigOnly, timeRange: state.timeRange || '', onlyFavs: !!state.onlyFavs,
      };
    }
    const pre = state.preSearch;
    const fromSearchTab = !!(pre && pre.tab === 'search');
    const searchScope = (pre && pre.tab === 'library' && pre.scope === 'made') ? 'made' : 'archive';
    saveScrollNow();
    if (pre && pre.tab === 'favs') {
      // v1.7: searching from the hearts tab searches the hearts themselves (previously it jumped to the whole archive)
      if (state.selectMode) exitSelect(true);
      state.tab = 'favs'; state.searchMode = true; state.q = q; state.scope = 'archive';
      state.col = ''; state.grp = ''; state.mem = ''; state.src = ''; state.ver = ''; state.kind = ''; state.sameDay = '';
      state.searchRun++;
      setActiveDock('favs'); showView('library'); setDeckMode('favs');
      state.base = favBase(); state.baseOrder = '';
      syncKindSeg(); applyDeckScope(); renderPresetStrip();
      hideLoadBar();
      updateTitle(); recompute();
      toast(`💛 하트 보관함에서 “${q}” 검색 · ${fmtNum(state.total)}개`, 2200);
      return;
    }
    if (state.tab !== 'library') { state.tab = 'library'; setActiveDock(fromSearchTab ? 'search' : 'library'); showView('library'); setDeckMode('library'); }
    else if (fromSearchTab) setActiveDock('search');
    if (state.selectMode) exitSelect(true);
    state.searchMode = true; state.q = q; state.scope = searchScope;
    if (!keepFilters) {
      state.col = ''; state.grp = ''; state.mem = ''; state.src = ''; state.ver = ''; state.sameDay = '';
      state.kind = ''; state.quality = ''; state.mediaRange = ''; state.timeRange = ''; state.bigOnly = false; state.onlyFavs = false;
    }
    state.contextKey = ''; state.baseOrder = '';
    const runId = ++state.searchRun;
    state.base = []; state.list = []; state.total = 0; state.rendered = 0;
    renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); syncKindSeg(); syncV1Toggle(); applyDeckScope(); renderPresetStrip();
    updateTitle();
    const m = manifestRef(); if (!m) return;
    const ql = q.toLowerCase();
    const MAX = 400;

    if (searchScope === 'made') {
      // 🎬 직접제작 scope: search the in-memory made shorts (newest first) — instant
      if (!Index.madeItems) {
        try { await Index.loadMadeItems(); } catch (e) { if (e instanceof AuthError) { onAuthLost(); return; } }
        if (runId !== state.searchRun) return;
      }
      const picked = [];
      for (const it of (Index.madeItems || [])) {
        const nm = it.name.toLowerCase();
        if (!ql || nm.indexOf(ql) >= 0 || (it.mem || '').toLowerCase().indexOf(ql) >= 0 || (it.grp || '').toLowerCase().indexOf(ql) >= 0) {
          picked.push(it);
          if (picked.length >= MAX) break;
        }
      }
      hideLoadBar();
      state.base = picked; state.baseOrder = 'newest';
      recompute();
      toast(picked.length >= MAX ? `🎬 직접제작 검색 상위 ${MAX}건 표시 — 검색어를 좁혀 보세요` : `🎬 직접제작 검색 결과 ${fmtNum(picked.length)}건`, 2800);
      return;
    }

    // v2.0: tuple-level filter predicate for condition-only / combined searches (mirrors recompute's item filters)
    const fStates = keepFilters ? {
      grp: state.grp || '', mem: state.mem || '', src: state.src || '', ver: state.ver || '', col: state.col || '', kind: state.kind || '',
      hideV1: state.hideV1, cutoff: timeCutoffFor(state.timeRange), mediaCut: mediaCutoffFor(state.mediaRange),
      bigOnly: !!state.bigOnly, quality: state.quality || '', onlyIds: state.onlyFavs ? favIds() : null, sameDay: state.sameDay || '',
      includeGroup: !!state.includeGroup,
    } : null;
    const tuplePass = (t, grpName) => {
      const F = fStates; if (!F) return true;
      if (F.grp && grpName !== F.grp) return false;
      if (F.col && (t[8] || '') !== F.col) return false;
      if (F.mem && t[2] !== F.mem) {
        if (!(F.includeGroup && t[2] === '단체' && Tags.ready && (Tags.get(t[0]) || []).indexOf(F.mem) >= 0)) return false;
      }
      if (F.ver && (t[7] || '') !== F.ver) return false;
      if (F.kind && t[3] !== F.kind) return false;
      if (F.hideV1 && t[7] === 'v1') return false;
      const nm = t[4];
      if (F.sameDay && mediaDateOf(nm) !== F.sameDay) return false;
      if (F.cutoff && (t[6] || '') < F.cutoff) return false;
      if (F.mediaCut) { const md = mediaDateOf(nm); if (!md || md < F.mediaCut) return false; }
      if (F.bigOnly && !((Number(t[5]) || 0) >= BIG_BYTES || is4KName(nm) || is2KName(nm))) return false;
      if (F.quality && !matchQuality({ name: nm }, F.quality)) return false;
      if (F.onlyIds && !F.onlyIds.has(t[0])) return false;
      if (F.src && classifySource(nm) !== F.src) return false;
      return true;
    };

    // bounded min-heap (root = worst kept match) — keeps the newest MAX matches by (dt DESC, name ASC)
    const tupCmp = (a, b) => (a[6] > b[6] ? -1 : a[6] < b[6] ? 1 : (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0));
    const heap = [];
    const siftDown = (i) => {
      const n = heap.length;
      while (true) {
        const l = i * 2 + 1, r = l + 1; let worst = i;
        if (l < n && tupCmp(heap[l].t, heap[worst].t) > 0) worst = l;
        if (r < n && tupCmp(heap[r].t, heap[worst].t) > 0) worst = r;
        if (worst === i) break;
        const tmp = heap[i]; heap[i] = heap[worst]; heap[worst] = tmp; i = worst;
      }
    };
    const pushTop = (t, g) => {
      if (heap.length < MAX) {
        heap.push({ t, g }); let i = heap.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (tupCmp(heap[i].t, heap[p].t) > 0) { const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p; } else break;
        }
      } else if (tupCmp(t, heap[0].t) < 0) {
        heap[0] = { t, g }; siftDown(0);
      }
    };
    const topItems = () => heap.slice().sort((a, b) => tupCmp(a.t, b.t)).map((x) => tupleToItem(x.t, x.g));

    let scanned = 0, matched = 0;
    const totalItems = archiveTotal() || m.total || 0;
    const headTxt = q ? `“${q}”` : '조건';
    renderGridEmptyLoading(q ? '검색 중…' : '조건에 맞는 항목 찾는 중…');
    showLoadBar(true, `${headTxt} 수집 아카이브 검색 준비 중…`);
    let lastPaint = 0, lastTxt = 0;
    const paintSearchTxt = (force) => {
      const now = Date.now();
      if (!force && now - lastTxt < 120) return;
      lastTxt = now;
      const el = $('loadTxt');
      if (el) el.textContent = `${q ? `“${q}” 검색 중` : '조건 검색 중'}… ${fmtNum(scanned)} / ${fmtNum(totalItems)} · ${fmtNum(matched)}건 일치`;
    };
    for (const g of m.groups) {
      for (const part of groupPartsOf(g)) {
        let d;
        try {
          d = await Index.getChunk(part.f, (got, total, phase, attempt) => {
            if (runId !== state.searchRun) return;
            if (phase === 'retry') { const el = $('loadTxt'); if (el) el.textContent = `“${q || '조건'}” 검색 중… 연결 재시도 (${attempt || 1}회)`; }
            else paintSearchTxt(true);
          });
        } catch (e) {
          if (e instanceof AuthError) { onAuthLost(); return; }
          continue;
        }
        if (runId !== state.searchRun || !state.searchMode) return;
        const items = d.items;
        const gl = g.g.toLowerCase();
        for (let i = 0; i < items.length; i++) {
          const t = items[i];
          if (isMadeTuple(t)) continue; // archive search never returns direct-made shorts
          if (!tuplePass(t, g.g)) continue;
          scanned++;
          let hit = !ql;
          if (ql) hit = t[4].toLowerCase().indexOf(ql) >= 0 || (t[2] && t[2].toLowerCase().indexOf(ql) >= 0) || gl.indexOf(ql) >= 0;
          if (hit) {
            matched++;
            pushTop(t, g.g);
          }
        }
        if (runId !== state.searchRun || !state.searchMode) return;
        paintSearchTxt(true);
        if (matched > 0 && (heap.length !== state.base.length || Date.now() - lastPaint > 700)) {
          lastPaint = Date.now();
          state.base = topItems(); state.baseOrder = 'newest';
          recompute();
        }
      }
    }
    if (runId !== state.searchRun || !state.searchMode) return;
    hideLoadBar();
    state.base = topItems(); state.baseOrder = 'newest';
    recompute();
    const shown = state.base.length;
    if (matched > MAX) {
      toast(q ? `수집 아카이브 ${fmtNum(matched)}건 일치 — 최신 ${shown}건 표시 (검색어를 좁혀 보세요)` : `조건에 맞는 ${fmtNum(matched)}건 중 최신 ${shown}건 표시 (조건을 좁혀 보세요)`, 3200);
    } else {
      toast(q ? `수집 아카이브 검색 결과 ${fmtNum(matched)}건` : `조건 검색 결과 ${fmtNum(matched)}건`, 3200);
    }
  }

  /* ───────────────────────────── v2.0: search tab (unified conditions) ───────────────────────────── */
  function svActiveList() {
    const sv = state.sv || {};
    const out = [];
    if (sv.grp) out.push({ label: '그룹: ' + sv.grp, clear: () => { sv.grp = ''; sv.mem = ''; } });
    if (sv.mem) out.push({ label: '멤버: ' + sv.mem, clear: () => { sv.mem = ''; } });
    if (sv.src) out.push({ label: '출처: #' + sv.src, clear: () => { sv.src = ''; } });
    if (sv.kind) out.push({ label: '종류: ' + sv.kind, clear: () => { sv.kind = ''; } });
    const per = svPeriodLabel(sv.period);
    if (per) out.push({ label: '기간: ' + per, clear: () => { sv.period = ''; } });
    const ql = svQualLabel(sv.qual);
    if (ql) out.push({ label: '화질: ' + ql, clear: () => { sv.qual = ''; } });
    if (state.onlyFavs) out.push({ label: '내 하트만', clear: () => { state.onlyFavs = false; } });
    return out;
  }
  function svPeriodLabel(p) {
    if (p === 'm1m') return '최근 1개월 (미디어 날짜)';
    if (p === 'm3m') return '최근 3개월 (미디어 날짜)';
    if (p === 'm6m') return '최근 6개월 (미디어 날짜)';
    if (p === 'm1y') return '최근 1년 (미디어 날짜)';
    if (p === 't24h') return '최근 1일 (수집일)';
    if (p === 't7d') return '최근 7일 (수집일)';
    if (p === 't30d') return '최근 30일 (수집일)';
    return '';
  }
  function svQualLabel(q) { return q === 'big' ? '고화질 2K·4K' : q === '4k' ? '4K만' : q === '2k' ? '2K·QHD 이상' : ''; }
  function svSyncBtn(id, label, on) {
    const b = $(id); if (!b) return;
    b.textContent = label + ' ▾';
    b.classList.toggle('on', !!on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  function renderSearchView() {
    const inp = $('svInput'); if (!inp) return;
    const sv = state.sv || (state.sv = { grp: '', mem: '', src: '', kind: '', period: '', qual: '' });
    if (document.activeElement !== inp) inp.value = state.svQuery || '';
    svSyncClear();
    svSyncBtn('svGrpBtn', sv.grp ? '그룹 · ' + sv.grp : '그룹', !!sv.grp);
    svSyncBtn('svMemBtn', sv.mem ? '멤버 · ' + sv.mem : '멤버', !!sv.mem);
    svSyncBtn('svSrcBtn', sv.src ? '출처 · #' + sv.src : '출처', !!sv.src);
    svSyncBtn('svKindBtn', sv.kind ? '종류 · ' + sv.kind : '종류', !!sv.kind);
    const per = svPeriodLabel(sv.period);
    svSyncBtn('svPeriodBtn', per ? '기간 · ' + per.replace(' (미디어 날짜)', '').replace(' (수집일)', ' 수집') : '기간', !!per);
    const ql = svQualLabel(sv.qual);
    svSyncBtn('svQualBtn', ql ? '화질 · ' + ql : '화질', !!ql);
    const act = $('svActive');
    if (act) {
      act.textContent = '';
      const list = svActiveList();
      act.classList.toggle('hidden', !list.length);
      list.forEach((c) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'af-chip';
        const t = document.createElement('span'); t.className = 'af-txt'; t.textContent = c.label;
        const x = document.createElement('span'); x.className = 'af-x'; x.textContent = '×'; x.setAttribute('aria-hidden', 'true');
        b.appendChild(t); b.appendChild(x);
        b.title = c.label + ' 조건 해제';
        b.onclick = () => { c.clear(); renderSearchView(); };
        act.appendChild(b);
      });
      if (list.length) {
        const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'af-reset'; rb.textContent = '↺ 조건 초기화';
        rb.onclick = () => { svClearFilters(); };
        act.appendChild(rb);
      }
    }
    const recent = getRecentSearches();
    const rsec = $('svRecentSec'), rwrap = $('svRecent');
    if (rsec && rwrap) {
      rsec.classList.toggle('hidden', !recent.length);
      rwrap.textContent = '';
      recent.forEach((qa) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sv-chip';
        b.textContent = qa; b.title = '“' + qa + '” 다시 검색';
        b.onclick = () => { state.svQuery = qa; if ($('svInput')) $('svInput').value = qa; svRun(); };
        rwrap.appendChild(b);
      });
    }
    const qwrap = $('svQuick');
    if (qwrap) {
      qwrap.textContent = '';
      const quicks = [
        { label: '고화질 2K·4K', on: sv.qual === 'big', fn: () => { sv.qual = sv.qual === 'big' ? '' : 'big'; } },
        { label: '4K만', on: sv.qual === '4k', fn: () => { sv.qual = sv.qual === '4k' ? '' : '4k'; } },
        { label: '2K·QHD 이상', on: sv.qual === '2k', fn: () => { sv.qual = sv.qual === '2k' ? '' : '2k'; } },
        { label: '최근 1개월', on: sv.period === 'm1m', fn: () => { sv.period = sv.period === 'm1m' ? '' : 'm1m'; } },
        { label: '최근 3개월', on: sv.period === 'm3m', fn: () => { sv.period = sv.period === 'm3m' ? '' : 'm3m'; } },
        { label: '최근 7일 수집', on: sv.period === 't7d', fn: () => { sv.period = sv.period === 't7d' ? '' : 't7d'; } },
        { label: '내 하트만', on: !!state.onlyFavs, fn: () => { state.onlyFavs = !state.onlyFavs; } },
        { label: '사진', on: sv.kind === '사진', fn: () => { sv.kind = sv.kind === '사진' ? '' : '사진'; } },
        { label: '움짤', on: sv.kind === '움짤', fn: () => { sv.kind = sv.kind === '움짤' ? '' : '움짤'; } },
        { label: '영상', on: sv.kind === '영상', fn: () => { sv.kind = sv.kind === '영상' ? '' : '영상'; } },
      ];
      quicks.forEach((qk) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sv-chip' + (qk.on ? ' active' : '');
        b.textContent = qk.label; b.setAttribute('aria-pressed', qk.on ? 'true' : 'false');
        b.onclick = () => { qk.fn(); renderSearchView(); };
        qwrap.appendChild(b);
      });
    }
    const gw = $('svGroups');
    if (gw) {
      gw.textContent = '';
      const m = manifestRef();
      const groups = m ? (m.groups || []).slice().sort((a, b) => groupArchiveCount(b) - groupArchiveCount(a)) : [];
      const gcount = $('svGrpCount'); if (gcount) gcount.textContent = fmtNum(groups.length) + '개 그룹';
      groups.slice(0, 12).forEach((g) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sv-group';
        const n1 = document.createElement('span'); n1.className = 'sg-nm'; n1.textContent = g.g;
        const n2 = document.createElement('span'); n2.className = 'sg-n mono-num'; n2.textContent = fmtNum(groupArchiveCount(g));
        b.appendChild(n1); b.appendChild(n2);
        b.onclick = () => { state.svQuery = ''; if ($('svInput')) $('svInput').value = ''; openGroup(g.g, '', state.kind || '사진'); };
        gw.appendChild(b);
      });
    }
  }
  function svClearFilters() {
    const sv = state.sv || (state.sv = { grp: '', mem: '', src: '', kind: '', period: '', qual: '' });
    sv.grp = ''; sv.mem = ''; sv.src = ''; sv.kind = ''; sv.period = ''; sv.qual = '';
    state.onlyFavs = false;
    renderSearchView();
  }
  function svMenuGrp() {
    const m = manifestRef(); if (!m) return;
    const sv = state.sv;
    const groups = (m.groups || []).slice().sort((a, b) => groupArchiveCount(b) - groupArchiveCount(a));
    const opts = [{ key: '', label: '전체 그룹', sub: '모든 그룹에서 찾기', active: !sv.grp, onPick: () => { sv.grp = ''; sv.mem = ''; renderSearchView(); } }];
    groups.forEach((g) => opts.push({ key: g.g, label: g.g, sub: fmtNum(groupArchiveCount(g)) + '개', active: sv.grp === g.g, onPick: () => { sv.grp = g.g; sv.mem = ''; renderSearchView(); } }));
    openMenuSheet('그룹', opts);
  }
  function svMenuMem() {
    const sv = state.sv;
    if (!sv.grp) { toast('멤버는 그룹을 먼저 고르면 목록이 열려요', 2200); return; }
    const g = ((manifestRef() || {}).groups || []).find((x) => x.g === sv.grp); if (!g) return;
    const opts = [{ key: '', label: '전체 멤버', sub: '‘' + g.g + '’ 모든 멤버', active: !sv.mem, onPick: () => { sv.mem = ''; renderSearchView(); } }];
    (g.mem || []).forEach((p) => opts.push({ key: p[0], label: p[0], sub: fmtNum(memArchiveCount(g, p[0], p[1])) + '개', active: sv.mem === p[0], onPick: () => { sv.mem = p[0]; renderSearchView(); } }));
    openMenuSheet('멤버 · ' + g.g, opts);
  }
  function svMenuSrc() {
    const sv = state.sv;
    const opts = [{ key: '', label: '전체 출처', sub: '출처 제한 없음', active: !sv.src, onPick: () => { sv.src = ''; renderSearchView(); } }];
    archiveSources().forEach((s) => opts.push({ key: s.s, label: '#' + s.s, sub: fmtNum(s.n) + '개', active: sv.src === s.s, onPick: () => { sv.src = s.s; renderSearchView(); } }));
    openMenuSheet('출처', opts);
  }
  function svMenuKind() {
    const sv = state.sv;
    const opts = [{ key: '', label: '전체 종류', sub: '사진 · 움짤 · 영상 모두', active: !sv.kind, onPick: () => { sv.kind = ''; renderSearchView(); } }];
    [['사진', '정지 사진'], ['움짤', 'GIF · WebP 움짤'], ['영상', 'MP4 · MOV · WebM 영상']].forEach((k) => opts.push({ key: k[0], label: k[0], sub: k[1], active: sv.kind === k[0], onPick: () => { sv.kind = k[0]; renderSearchView(); } }));
    openMenuSheet('종류', opts);
  }
  function svMenuPeriod() {
    const sv = state.sv;
    const items = [
      { key: '', label: '전체 기간', sub: '기간 제한 없음' },
      { key: 'm1m', label: '최근 1개월', sub: '미디어 날짜(파일명에서 읽은 날짜) 기준' },
      { key: 'm3m', label: '최근 3개월', sub: '미디어 날짜 기준' },
      { key: 'm6m', label: '최근 6개월', sub: '미디어 날짜 기준' },
      { key: 'm1y', label: '최근 1년', sub: '미디어 날짜 기준' },
      { key: 't24h', label: '최근 1일 (수집)', sub: '드라이브에 올라온(수집) 날짜 기준' },
      { key: 't7d', label: '최근 7일 (수집)', sub: '수집일 기준' },
      { key: 't30d', label: '최근 30일 (수집)', sub: '수집일 기준' },
    ];
    openMenuSheet('기간', items.map((x) => ({ key: x.key, label: x.label, sub: x.sub, active: sv.period === x.key, onPick: () => { sv.period = x.key; renderSearchView(); } })));
  }
  function svMenuQual() {
    const sv = state.sv;
    const items = [
      { key: '', label: '전체 화질', sub: '화질 제한 없음' },
      { key: 'big', label: '고화질 2K·4K', sub: '파일명의 2K·QHD·4K 표기 또는 원본 20MB 이상' },
      { key: '4k', label: '4K만', sub: '파일명에 4K · UHD · 2160p · 3840 표기' },
      { key: '2k', label: '2K·QHD 이상', sub: '파일명에 2K · QHD · 1440p · 2560 또는 4K 표기' },
    ];
    openMenuSheet('화질', items.map((x) => ({ key: x.key, label: x.label, sub: x.sub, active: sv.qual === x.key, onPick: () => { sv.qual = x.key; renderSearchView(); } })));
  }
  function svApplyToState() {
    const sv = state.sv || {};
    state.grp = sv.grp || ''; state.mem = sv.mem || ''; state.src = sv.src || ''; state.ver = ''; state.col = '';
    state.kind = sv.kind || '';
    state.mediaRange = ''; state.timeRange = ''; state.bigOnly = false; state.quality = ''; state.sameDay = '';
    const p = sv.period || '';
    if (p === 'm1m' || p === 'm3m' || p === 'm6m' || p === 'm1y') state.mediaRange = p;
    else if (p === 't24h') state.timeRange = '24h'; else if (p === 't7d') state.timeRange = '7d'; else if (p === 't30d') state.timeRange = '30d';
    if (sv.qual === 'big') state.bigOnly = true; else if (sv.qual === '4k' || sv.qual === '2k') state.quality = sv.qual;
  }
  function svRun() {
    const inp = $('svInput');
    const q = (inp ? inp.value : '').trim();
    state.svQuery = q;
    if (q) pushRecentSearch(q);
    if (state.random.active) leaveRandomForNav();
    if (state.selectMode) exitSelect(true);
    const sv = state.sv || {};
    const hasFilter = !!(sv.grp || sv.mem || sv.src || sv.kind || sv.period || sv.qual || state.onlyFavs);
    if (!q && !hasFilter) { toast('검색어나 조건을 하나 골라 주세요', 2200); return; }
    svApplyToState();
    runSearch(q, { keepFilters: true });
  }

  /* ───────────────────────────── selection & downloads ───────────────────────────── */
  // v1.7: two-row selection panel with live count + total original size, select-all-loaded / clear,
  // and re-render that keeps the loaded tiles & scroll position instead of collapsing to the first 60.
  function selSizeBytes() {
    if (!state.selected.size) return 0;
    const sizes = new Map();
    for (const it of state.list) sizes.set(it.id, Number(it.size) || 0);
    let b = 0, missing = 0;
    for (const id of state.selected) { if (sizes.has(id)) b += sizes.get(id) || 0; else missing++; }
    if (missing) { const f = getFavs(); for (const id of state.selected) if (!sizes.has(id) && f[id]) b += Number(f[id].size) || 0; }
    return b;
  }
  function updateSelSummary() {
    getFavs(); // keep the cache warm
    const n = state.selected.size;
    const c = $('selCount'), sz = $('selSize');
    if (c) c.textContent = `${n}장 선택`;
    if (sz) sz.textContent = n ? ' · ' + fmtSize(selSizeBytes()) : '';
    const gs = state.gridStart || 0;
    const rendered = Math.min(state.rendered || 0, state.list.length) - gs;
    const allBtn = $('selAll'), noneBtn = $('selNone');
    if (allBtn) {
      let selR = 0; for (let i = gs; i < rendered + gs; i++) if (state.selected.has(state.list[i].id)) selR++;
      allBtn.textContent = (rendered > 0 && selR >= rendered) ? '전체 ✓' : '전체';
      allBtn.disabled = rendered <= 0;
    }
    if (noneBtn) noneBtn.disabled = n === 0;
  }
  function renderGridKeep() {
    const y = window.scrollY || 0;
    const gs = state.gridStart || 0;
    const loaded = Math.max(PAGE, (state.rendered || 0) - gs);
    if (gs > 0) {
      renderGridFrom(gs);
      if (loaded > PAGE) renderGrid(false, Math.min(state.list.length, gs + loaded), true);
    } else {
      renderGrid(true, Math.min(state.list.length, loaded));
    }
    try { window.scrollTo(0, y); } catch (_) {}
  }
  function enterSelect(preselectId) {
    state.selectMode = true;
    state.selected = new Set();
    if (preselectId) state.selected.add(preselectId);
    $('selBar').classList.add('open');
    document.body.classList.add('sel-on');
    $('selectBtn').textContent = '완료';
    updateSelSummary();
    renderGridKeep();
  }
  function exitSelect(silent) {
    if (!state.selectMode) return;
    state.selectMode = false; state.selected.clear();
    $('selBar').classList.remove('open');
    document.body.classList.remove('sel-on');
    $('selectBtn').textContent = '선택';
    if (!silent) renderGridKeep();
  }
  function toggleSelect(id, tileEl) {
    if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
    const sel = state.selected.has(id);
    if (tileEl) {
      tileEl.classList.toggle('selected', sel);
      const dot = tileEl.querySelector('.tile-sel-dot');
      if (dot) dot.textContent = sel ? '✓' : '';
    }
    updateSelSummary();
  }
  function selectAllRendered() {
    const gs = state.gridStart || 0;
    const end = Math.min(state.rendered || 0, state.list.length);
    const rendered = end - gs;
    if (rendered <= 0) return;
    let selR = 0; for (let i = gs; i < end; i++) if (state.selected.has(state.list[i].id)) selR++;
    const allOn = selR >= rendered;
    for (let i = gs; i < end; i++) { const id = state.list[i].id; if (allOn) state.selected.delete(id); else state.selected.add(id); }
    qsa('#grid .tile').forEach((t) => {
      const on = state.selected.has(t.dataset.id);
      t.classList.toggle('selected', on);
      const dot = t.querySelector('.tile-sel-dot'); if (dot) dot.textContent = on ? '✓' : '';
    });
    updateSelSummary();
  }
  function clearSelection() {
    state.selected.clear();
    qsa('#grid .tile.selected').forEach((t) => { t.classList.remove('selected'); const d = t.querySelector('.tile-sel-dot'); if (d) d.textContent = ''; });
    updateSelSummary();
  }
  // v1.5: multi-select batch hearts — add or remove hearts for every selected item at once
  function batchFavs(add) {
    const picked = state.list.filter((it) => state.selected.has(it.id));
    if (!picked.length) { toast('선택한 항목이 없어요'); return; }
    const f = getFavs();
    let changed = 0;
    if (add) { for (const it of picked) if (!f[it.id]) { f[it.id] = slimItem(it); changed++; } }
    else { for (const it of picked) if (f[it.id]) { delete f[it.id]; changed++; } }
    if (changed) saveFavs(f);
    for (const it of picked) syncTileHeart(it.id, add);
    const skipped = picked.length - changed;
    if (state.tab === 'favs') {
      // hearts tab: recompute immediately so removed items disappear / added state is consistent
      exitSelect(true);
      state.base = favBase();
      recompute();
    } else if (state.tab === 'home') {
      refreshHomeLive();
    }
    updateFavsBackupStatus();
    if (add) toast(`${picked.length}장 중 ${changed}장 하트 담았어요` + (skipped ? ` · 이미 하트 ${skipped}장` : ''), 2400);
    else toast(`${picked.length}장 중 ${changed}장 하트 해제했어요` + (skipped ? ` · 하트 없던 ${skipped}장` : ''), 2400);
  }

  /* v1.3: folder auto-classify (그룹/멤버/) + [그룹_멤버]_ filename prefix */
  const HAS_DIR_PICKER = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

  function safeSeg(s, fallback) {
    const v = String(s == null ? '' : s).replace(/[\\/:*?"<>|]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '').trim();
    return v || fallback;
  }

  function classSegsFor(it) {
    return [safeSeg(it && it.grp, '미분류'), safeSeg(it && it.mem, '미분류')];
  }

  function classTagFor(it) {
    return '[' + classSegsFor(it).join('_') + ']_';
  }

  function filenameFor(it, blob) {
    let name = String(it.name || ('mocha_' + it.id)).replace(/[\\/:*?"<>|]/g, '_');
    if (!extOf(name)) {
      const t = (blob && blob.type) || '';
      const ext = t.indexOf('png') >= 0 ? 'png' : t.indexOf('webp') >= 0 ? 'webp' : t.indexOf('gif') >= 0 ? 'gif' : t.indexOf('mp4') >= 0 ? 'mp4' : t.indexOf('webm') >= 0 ? 'webm' : 'jpg';
      name += '.' + ext;
    }
    // [그룹_멤버]_ 접두사가 없으면 붙이고, 이미 같은 접두사가 반복돼 있으면 하나만 남긴다.
    const tag = classTagFor(it);
    while (name.indexOf(tag + tag) === 0) name = name.slice(tag.length);
    if (name.indexOf(tag) !== 0) name = tag + name;
    return name;
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 30000);
  }

  const singleBusy = new Set();
  async function saveSingle(it, btnEl) {
    if (!it || singleBusy.has(it.id)) return;
    singleBusy.add(it.id);
    const old = btnEl ? btnEl.textContent : '';
    const setTxt = (t) => { if (btnEl) btnEl.textContent = t; };
    if (btnEl) { btnEl.disabled = true; btnEl.classList.add('busy'); setTxt('0%'); }
    try {
      // v1.6: throttle progress DOM writes to ~10/s instead of once per stream chunk (big 50MB+ originals)
      let pLast = -1, pAt = 0;
      const onP = (g, t) => {
        const pct = t ? Math.min(100, Math.round(g / t * 100)) : -1;
        const now = performance.now();
        if (pct === pLast || (now - pAt < 90 && pct !== 100)) return;
        pLast = pct; pAt = now;
        setTxt(pct >= 0 ? pct + '%' : '…');
      };
      const blob = await driveFetchBlob(it.id, { expectedSize: it.size, onProgress: onP });
      const fname = filenameFor(it, blob);
      saveBlob(blob, fname);
      setTxt('✓');
      toast('저장 시작: ' + fname, 2400);
      setTimeout(() => { setTxt(old || '↓'); if (btnEl) btnEl.disabled = false; }, 1500);
    } catch (e) {
      if (e instanceof AuthError) onAuthLost();
      setTxt('!');
      setTimeout(() => { setTxt(old || '↓'); if (btnEl) btnEl.disabled = false; }, 1600);
    } finally {
      singleBusy.delete(it.id);
      if (btnEl) btnEl.classList.remove('busy');
    }
  }

  const DL = { running: false, cancel: false, total: 0, done: 0, fail: 0, mode: 'files', controller: null, seq: 0 };

  function dlUI(title, name) {
    $('dlTitle').textContent = title;
    $('dlName').textContent = name || '';
  }

  async function startBatch(items, mode, dirHandle) {
    if (DL.running) { toast('이미 저장 중이에요'); return; }
    if (!items.length) { toast('선택한 항목이 없어요'); return; }
    DL.running = true; DL.cancel = false; DL.total = items.length; DL.done = 0; DL.fail = 0; DL.mode = mode;
    const seq = ++DL.seq;
    $('dlPanel').classList.add('open');
    $('dlStop').style.display = ''; $('dlClose').style.display = 'none';
    $('dlFill').style.width = '0%';
    dlUI(`0/${DL.total} 저장 중 · 실패 0`, '');
    toast(mode === 'dir'
      ? '그룹/멤버/ 하위 폴더를 자동으로 만들어 저장해요'
      : (HAS_DIR_PICKER ? 'Chrome이 여러 파일 다운로드를 물으면 [허용]을 눌러 주세요'
        : '이 기기는 폴더 자동 분류를 지원하지 않아요 · [그룹_멤버]_ 이름으로 다운로드 폴더에 저장해요'), 3800);
    for (let i = 0; i < items.length; i++) {
      if (DL.cancel) break;
      const it = items[i];
      dlUI(`${DL.done}/${DL.total} 저장 중 · 실패 ${DL.fail}`, `(${i + 1}/${DL.total}) ${it.name || it.id}`);
      const ctrl = new AbortController(); DL.controller = ctrl;
      try {
        const blob = await driveFetchBlob(it.id, {
          signal: ctrl.signal, expectedSize: it.size,
          onProgress: (() => {
            let pLast = -1, pAt = 0;
            return (g, t) => {
              if (seq !== DL.seq) return;
              const pct = t ? Math.min(100, Math.round(g / t * 100)) : -1;
              const now = performance.now();
              if (pct === pLast || (now - pAt < 90 && pct !== 100)) return;
              pLast = pct; pAt = now;
              dlUI(`${DL.done}/${DL.total} 저장 중 · 실패 ${DL.fail}`, `(${i + 1}/${DL.total}) ${pct >= 0 ? pct + '% · ' : ''}${it.name || it.id}`);
            };
          })(),
        });
        if (seq !== DL.seq) return;
        const fname = filenameFor(it, blob);
        if (mode === 'dir' && dirHandle) {
          const segs = classSegsFor(it);
          const gDir = await dirHandle.getDirectoryHandle(segs[0], { create: true });
          const mDir = await gDir.getDirectoryHandle(segs[1], { create: true });
          const fh = await mDir.getFileHandle(fname, { create: true });
          const w = await fh.createWritable();
          await w.write(blob); await w.close();
        } else {
          saveBlob(blob, fname);
          await sleep(420);
        }
        DL.done++;
      } catch (e) {
        if (e && e.name === 'AbortError') break;
        DL.fail++;
        if (e instanceof AuthError) { onAuthLost(); DL.cancel = true; }
      }
      if (seq !== DL.seq) return;
      dlUI(`${DL.done}/${DL.total} 저장 중 · 실패 ${DL.fail}`, '');
      $('dlFill').style.width = Math.round((DL.done + DL.fail) / DL.total * 100) + '%';
    }
    if (seq !== DL.seq) return;
    DL.running = false;
    const msg = DL.cancel ? `중단됨 · 저장 ${DL.done}장 · 실패 ${DL.fail}장` : `저장 완료 ${DL.done}장` + (DL.fail ? ` · 실패 ${DL.fail}장` : '');
    dlUI(msg, mode === 'dir' ? '그룹/멤버/ 폴더에 자동 분류 저장 완료' : 'Download 폴더 → 삼성 갤러리에 자동으로 보여요');
    $('dlFill').style.width = DL.cancel ? $('dlFill').style.width : '100%';
    $('dlStop').style.display = 'none'; $('dlClose').style.display = '';
    toast(msg, 2800);
  }

  /* ───────────────────────────── context popover ───────────────────────────── */
  function openCtx(it, idx, anchorEl) {
    try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_) {}
    state.ctxItem = it; state.ctxIdx = idx;
    const th = $('ctxThumb');
    const cached = Thumb.url(it.id);
    if (cached) { th.src = thumbCropUrl(cached, 240, 300, 'p'); }
    else {
      th.removeAttribute('src');
      Thumb.get(it.id, it.parent).then((u) => { if (u && state.ctxItem === it) th.src = thumbCropUrl(u, 240, 300, 'p'); }).catch(() => {});
    }
    $('ctxName').textContent = it.name || '';
    $('ctxSub').textContent = `${it.grp || ''} · ${it.mem || ''} · ${it.kind || ''}${isMadeItem(it) ? ' · 🎬 직접제작' : ''}${it.size ? ' · ' + fmtSize(it.size) : ''}`;
    $('ctxFav').innerHTML = isFav(it.id) ? '<span>하트 해제</span><span>♡</span>' : '<span>하트 담기</span><span>♥</span>';
    const pop = $('ctxPopover');
    const vw = window.innerWidth, vh = window.innerHeight;
    const pw = 182, ph = 236, gap = 8;
    let left = 12, top = 120, origX = 'left', origY = 'top';
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const r = anchorEl.getBoundingClientRect();
      if (r.right + gap + pw <= vw - 10) { left = r.right + gap; origX = 'left'; }
      else if (r.left - gap - pw >= 10) { left = r.left - gap - pw; origX = 'right'; }
      else { left = Math.max(12, Math.min(vw - pw - 12, r.left)); origX = 'center'; }
      top = Math.max(16, Math.min(vh - ph - 20, r.top));
      origY = (r.top + ph > vh - 20) ? 'bottom' : 'top';
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.style.transformOrigin = origY + ' ' + origX;
    openSheet('ctxSheet');
  }

  /* ───────────────────────────── lightbox ───────────────────────────── */
  function currentItem() { return (state.lbIdx >= 0 && state.lbIdx < state.list.length) ? state.list[state.lbIdx] : null; }
  function driveViewUrl(it) { return 'https://drive.google.com/file/d/' + enc(it.id) + '/view'; }

  /* v1.5: real lightbox zoom state — pinch 1x~4x, one-finger pan when zoomed, double-tap 2.5x toggle */
  const LBZ = { scale: 1, tx: 0, ty: 0, MIN: 1, MAX: 4, PAN_MIN: 1.02, DBL: 2.5 };
  let lbzTimer = null, lbzRaf = 0, lbzPending = false;
  function lbzZoomed() { return LBZ.scale > LBZ.PAN_MIN; }
  function lbzClamp() {
    const img = $('lbImg'), st = $('lbStage');
    if (!img || !st) return;
    const sw = st.clientWidth, sh = st.clientHeight;
    const bw = img.offsetWidth || 0, bh = img.offsetHeight || 0;
    const mx = Math.max(0, (bw * LBZ.scale - sw) / 2);
    const my = Math.max(0, (bh * LBZ.scale - sh) / 2);
    LBZ.tx = clamp(LBZ.tx, -mx, mx);
    LBZ.ty = clamp(LBZ.ty, -my, my);
  }
  function lbzPaint() {
    lbzRaf = 0; lbzPending = false;
    const img = $('lbImg'), st = $('lbStage');
    if (!img || !st) return;
    const z = lbzZoomed();
    st.classList.toggle('zoomed', z);
    img.classList.toggle('zoomed', z);
    if (z) img.style.animation = 'none';
    else img.style.animation = '';
    img.style.transform = (LBZ.scale === 1 && LBZ.tx === 0 && LBZ.ty === 0) ? '' : `translate3d(${LBZ.tx.toFixed(2)}px, ${LBZ.ty.toFixed(2)}px, 0) scale(${LBZ.scale.toFixed(4)})`;
    img.style.willChange = z ? 'transform' : '';
  }
  function lbzSchedule() {
    lbzPending = true;
    if (lbzRaf) return;
    lbzRaf = requestAnimationFrame(lbzPaint);
  }
  function lbzApply(animate) {
    const img = $('lbImg');
    if (lbzTimer) { clearTimeout(lbzTimer); lbzTimer = null; }
    if (animate) {
      img.style.transition = 'transform 0.26s cubic-bezier(0.22, 1, 0.36, 1)';
      lbzTimer = setTimeout(() => { lbzTimer = null; const i = $('lbImg'); if (i) i.style.transition = ''; }, 300);
    } else {
      img.style.transition = 'none';
    }
    lbzPaint();
  }
  function lbzReset(animate) {
    LBZ.scale = 1; LBZ.tx = 0; LBZ.ty = 0;
    if (animate) { lbzApply(true); return; }
    if (lbzTimer) { clearTimeout(lbzTimer); lbzTimer = null; }
    if (lbzRaf) { cancelAnimationFrame(lbzRaf); lbzRaf = 0; }
    const img = $('lbImg'), st = $('lbStage');
    if (img) { img.style.transform = ''; img.style.transition = ''; img.style.animation = ''; img.style.willChange = ''; img.style.opacity = ''; img.classList.remove('zoomed'); }
    if (st) st.classList.remove('zoomed');
  }
  function lbzZoomAt(newScale, clientX, clientY, animate) {
    const st = $('lbStage'); if (!st) return;
    const r = st.getBoundingClientRect();
    const fx = clientX - (r.left + r.width / 2), fy = clientY - (r.top + r.height / 2);
    newScale = clamp(newScale, LBZ.MIN, LBZ.MAX);
    const k = newScale / LBZ.scale;
    LBZ.tx = fx - (fx - LBZ.tx) * k;
    LBZ.ty = fy - (fy - LBZ.ty) * k;
    LBZ.scale = newScale;
    if (LBZ.scale <= 1.001) { LBZ.scale = 1; LBZ.tx = 0; LBZ.ty = 0; }
    lbzClamp();
    lbzApply(!!animate);
  }
  function lbzActiveImg() {
    const img = $('lbImg');
    if (!img || img.hidden || !img.getAttribute('src') || !img.naturalWidth) return null;
    return img;
  }

  function hideLbPreview(now) {
    const p = $('lbImgPreview');
    if (!p) return;
    p.classList.remove('shown');
    if (now) { p.hidden = true; try { p.removeAttribute('src'); } catch (_) {} }
  }

  function cleanupMedia() {
    if (lbAbort) { try { lbAbort.abort(); } catch (_) {} lbAbort = null; }
    if (lbBlobUrl) { try { URL.revokeObjectURL(lbBlobUrl); } catch (_) {} lbBlobUrl = ''; }
    lbzReset(false);
    const v = $('lbVideo');
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (_) {}
    v.hidden = true; v.removeAttribute('poster');
    const img = $('lbImg');
    try { ImgLoader.cancel(img); } catch (_) {}
    const pv = $('lbImgPreview');
    if (pv) { try { ImgLoader.cancel(pv); } catch (_) {} }
    hideLbPreview(true);
    img.classList.remove('zoomed', 'slideshow', 'shown', 'quick');
    img.style.transform = ''; img.style.transition = ''; img.style.opacity = '';
    img.hidden = false;
    $('lbLoading').hidden = true;
    $('lbFallback').hidden = true;
    $('lbPlay').hidden = true;
  }

  function stopSlideshow() {
    if (state.slideTimer) { clearTimeout(state.slideTimer); state.slideTimer = null; }
    $('lbSlideBtn').classList.remove('active');
    $('lbSlideBtn').textContent = '▶';
    $('lbImg').classList.remove('slideshow');
  }
  function toggleSlideshow() {
    if (state.slideTimer) { stopSlideshow(); return; }
    lbzReset(false);
    $('lbSlideBtn').classList.add('active');
    $('lbSlideBtn').textContent = '❚❚';
    $('lbImg').classList.add('slideshow');
    scheduleSlide();
  }
  function scheduleSlide() {
    if (state.slideTimer) clearTimeout(state.slideTimer);
    const it = currentItem();
    const delay = (it && mediaType(it) === 'video') ? 6000 : 3500;
    state.slideTimer = setTimeout(() => {
      if (!$('lightbox').classList.contains('open')) { stopSlideshow(); return; }
      if (!state.list.length) { stopSlideshow(); return; }
      let nxt = state.lbIdx + 1;
      if (nxt >= state.list.length) {
        if (state.random.active) extendRandomFeed(30);
        nxt = nxt < state.list.length ? nxt : 0;
      }
      if (nxt === state.lbIdx) { stopSlideshow(); return; }
      openLightbox(nxt, true);
    }, delay);
  }

  function infoHtml(it) {
    const made = isMadeItem(it);
    const md = itemMediaDate(it);
    const srcName = it.src || classifySource(it.name) || '기타';
    const rows = [
      ['파일명', it.name],
      ['구분', made ? '🎬 직접제작 쇼츠' + (it.ver ? ` (${it.ver === 'solo' ? '단독' : it.ver})` : '') : '수집 아카이브'],
      ['출처', '#' + srcName],
      ['미디어 날짜', md || '날짜 없음'],
      ['수집일 (dt)', it.dt || '-'],
      ['위치', `모카/${made ? '직접제작' : '아이돌'}/${it.grp || '-'}/${it.mem || '-'}/${it.kind || '-'}`],
      ['크기', fmtSize(it.size)],
      ['분류', `${it.grp || '-'} · ${it.mem || '-'}` + (it.ver ? ` · ${it.ver}` : '') + (it.col ? ` · ${it.col}` : '')],
      ['Drive ID', it.id],
    ];
    if (Tags.ready) {
      const tg = Tags.get(it.id);
      if (tg && tg.length) {
        const nf = Tags.faces(it.id);
        rows.splice(6, 0, ['인물 태그', tg.join(' · ') + (nf ? ` (얼굴 ${nf}명)` : '')]);
      }
    }
    return rows.map((r) => '<div><b>' + escapeHtml(r[0]) + '</b> ' + escapeHtml(String(r[1] == null ? '' : r[1])) + '</div>').join('');
  }

  // v1.6: lock page scroll while the lightbox is open (background grid used to scroll behind it on mobile/desktop)
  function setLightboxLock(on) {
    try { document.documentElement.classList.toggle('lb-open', !!on); } catch (_) {}
  }

  async function thumbURLFor(it, size) {
    let u = Thumb.url(it.id);
    if (!u) u = await Thumb.get(it.id, it.parent);
    return u ? thumbFitUrl(u, size) : '';
  }
  // v1.9.1: lightbox neighbour warm-up — ±1 full-size hi-res, ±2 cheap 480px previews; tracked so they stop on close
  let lbWarmImgs = [], lbWarmKeys = new Map();
  function clearLbWarm() {
    for (let i = 0; i < lbWarmImgs.length; i++) { try { ImgLoader.cancel(lbWarmImgs[i]); } catch (_) {} }
    lbWarmImgs = []; lbWarmKeys.clear();
  }

  function showFallback(it, msg, retryFn, driveLabel) {
    $('lbFallback').hidden = false;
    $('lbFallbackTxt').textContent = msg;
    const a = $('lbFallbackDrive');
    a.href = driveViewUrl(it);
    a.textContent = (driveLabel || '드라이브에서 열기') + ' ↗';
    $('lbFallbackLoad').onclick = retryFn;
  }

  let lbHintShown = false;
  // v1.5: step through slides; in the 🎲 random feed reaching the end draws another batch instead of stopping
  function lbStep(delta) {
    if (!state.list.length) return;
    let n = state.lbIdx + delta;
    if (n < 0) { if (delta < -1) n = 0; else return; }
    if (n >= state.list.length) {
      if (state.random.active) { const added = extendRandomFeed(60); if (added > 0) { openLightbox(Math.min(n, state.list.length - 1)); return; } }
      if (delta > 1) n = state.list.length - 1; else return;
    }
    if (n === state.lbIdx) return;
    openLightbox(n);
  }

  // v2.0: card → lightbox FLIP — the stage grows out of the tapped tile's rectangle, then settles to full size
  function lbFlipFrom(el) {
    const stage = $('lbStage'), lb = $('lightbox');
    if (!stage || !lb) return;
    let reduce = false; try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) {}
    lb.classList.remove('flip-in');
    stage.style.transition = ''; stage.style.transform = ''; stage.style.opacity = ''; stage.style.transformOrigin = '';
    if (!el || reduce) return;
    try {
      const r = el.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      if (!r.width || !sr.width || !sr.height || r.bottom < 0 || r.top > (window.innerHeight || 800)) return;
      const scale = clamp(r.width / sr.width, 0.12, 1);
      const tx = (r.left + r.width / 2) - (sr.left + sr.width / 2);
      const ty = (r.top + r.height / 2) - (sr.top + sr.height / 2);
      stage.style.transition = 'none';
      stage.style.transformOrigin = 'center center';
      stage.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      stage.style.opacity = '0.35';
      void stage.offsetWidth;
      requestAnimationFrame(() => {
        if (!lb.classList.contains('open')) return;
        stage.style.transition = 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease';
        stage.style.transform = '';
        stage.style.opacity = '';
        lb.classList.add('flip-in');
        setTimeout(() => { if (stage && lb.classList.contains('open')) { stage.style.transition = ''; stage.style.transformOrigin = ''; } }, 470);
      });
    } catch (_) { stage.style.transition = ''; stage.style.transform = ''; stage.style.opacity = ''; }
  }

  function openLightbox(idx, keepSlide, fromEl) {
    if (idx < 0 || idx >= state.list.length) return;
    if (!keepSlide) { stopSlideshow(); lbScrollY = window.scrollY || 0; }
    state.lbIdx = idx;
    $('lightbox').classList.add('open');
    setLightboxLock(true);
    renderSlide();
    if (!keepSlide) lbFlipFrom(fromEl);
    if (!lbHintShown && !keepSlide && ('ontouchstart' in window)) {
      const it = currentItem();
      if (it && mediaType(it) !== 'video') { lbHintShown = true; toast('두 손가락으로 확대 · 두 번 탭 2.5배 · 확대 후 한 손가락 이동', 2800); }
    }
    if (keepSlide) {
      const img = $('lbImg');
      if (mediaType(currentItem()) === 'photo' && !lbzZoomed()) img.classList.add('slideshow');
      scheduleSlide();
    }
  }

  function renderSlide() {
    const it = currentItem();
    if (!it) return;
    cleanupMedia();
    const seq = ++slideSeq;
    const img = $('lbImg');
    img.removeAttribute('src');
    img.classList.remove('shown');

    $('lbCounter').textContent = `${state.lbIdx + 1} / ${state.list.length}`;
    const mt = mediaType(it);
    const md = itemMediaDate(it);
    const madeIt = isMadeItem(it);
    const srcName = it.src || classifySource(it.name) || '기타';
    $('lbTitle').textContent = it.name || '';
    // v1.9: short path line (group · member), the date/source/size live together in the one meta line below
    $('lbSub').textContent = [(it.grp || ''), (it.mem || '')].filter((s) => s && s !== '-').join(' · ') + (madeIt ? ' · 직접제작' : '');
    const bd = $('lbBadges');
    if (bd) {
      const chips = [
        ['#' + srcName, 'src'],
        [md || '날짜 없음', 'date'],
        [fmtSize(it.size), 'size'],
        [it.kind || '-', 'kind'],
      ];
      if (madeIt) chips.push([it.ver === 'solo' ? '단독 제작' : '직접제작 v2', 'made']);
      if (it.ver === 'v1') chips.push(['v1 구형', 'v1']);
      bd.innerHTML = chips.map((c) => '<span class="lb-badge ' + c[1] + '">' + escapeHtml(c[0]) + '</span>').join('');
    }
    const sdBtn = $('lbSameDay');
    if (sdBtn) { sdBtn.hidden = !md; sdBtn.disabled = !md; }
    $('lbInfo').innerHTML = infoHtml(it);
    $('lbInfo').classList.remove('open');
    renderLightboxTags(it);
    const liked = isFav(it.id);
    $('lbLike').classList.toggle('liked', liked);
    $('lbLikeTxt').textContent = liked ? '담김' : '하트';
    const open = $('lbOpenDrive');
    open.href = driveViewUrl(it);
    open.textContent = mt === 'video' ? '드라이브 재생' : '드라이브 열기';
    $('lbHd').classList.toggle('active', !!state.hd);
    $('lbSlideBtn').classList.toggle('active', !!state.slideTimer);
    $('lbSlideBtn').textContent = state.slideTimer ? '❚❚' : '▶';

    if (mt === 'photo') showPhoto(it, seq);
    else if (mt === 'anim') showAnim(it, seq);
    else showVideoSlide(it, seq);

    prefetchNeighbors(state.lbIdx);
  }

  // v1.6/v1.9.1: warm the next/prev slides — ±1 at full hi-res, ±2 at the cheap 480px preview (same URL the visible
  // preview uses), so a swipe paints immediately and the sharp image fades in right after.
  function prefetchNeighbors(idx) {
    const hiSize = state.hd ? 2048 : 1600;
    const plan = [{ d: -1, w: hiSize }, { d: 1, w: hiSize }, { d: -2, w: 480 }, { d: 2, w: 480 }];
    for (const p of plan) {
      const j = idx + p.d;
      if (j < 0 || j >= state.list.length) continue;
      const n = state.list[j];
      if (!n) continue;
      const isPhoto = mediaType(n) === 'photo';
      const w = isPhoto ? p.w : 480; // anim / video: poster-size preview only (the original blob is too heavy)
      const key = n.id + '@' + w;
      const last = lbWarmKeys.get(key);
      if (last && Date.now() - last < 90000) continue;
      const warm = (u) => {
        if (!u) return;
        if (!$('lightbox').classList.contains('open')) return;
        if (Math.abs(state.lbIdx - j) > 4) return;
        if (lbWarmKeys.get(key) && Date.now() - lbWarmKeys.get(key) < 90000) return;
        lbWarmKeys.set(key, Date.now());
        const im = new Image();
        lbWarmImgs.push(im);
        if (lbWarmImgs.length > 24) lbWarmImgs.shift();
        ImgLoader.load(im, {
          priority: 'lo', decode: false, maxAttempts: 1, timeout: 20000,
          urls: thumbUrlCandidates(u, { w: w }), fallback: '', refresh: null,
        }).catch(() => {});
      };
      const cached = Thumb.url(n.id);
      if (cached) warm(cached);
      else Thumb.get(n.id, n.parent).then(warm).catch(() => {});
    }
  }

  // v1.9.1: instant preview → hi-res crossfade. The lightbox used to show only a spinner until the 1600/2048
  // thumbnail arrived; now a 480px full-frame preview paints first (usually <200ms) and the sharp image fades in on top.
  const LB_PREVIEW_W = 480;
  async function showPhoto(it, seq) {
    const hiSize = state.hd ? 2048 : 1600;
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = state.hd ? 'HD 2048 불러오는 중…' : '불러오는 중…';
    let link = '';
    try { link = Thumb.url(it.id) || await Thumb.get(it.id, it.parent); } catch (e) { if (e instanceof AuthError) onAuthLost(); }
    if (seq !== slideSeq) return;
    if (!link) {
      $('lbLoading').hidden = true;
      showFallback(it, '썸네일 주소를 찾지 못했어요. 원본을 불러오거나 드라이브에서 열어 주세요.', () => showOriginalImage(it, seq));
      return;
    }
    const img = $('lbImg');
    const pv = $('lbImgPreview');
    let previewOk = false;
    if (pv) {
      pv.hidden = false;
      const specPv = {
        priority: 'hi', urgent: true, decode: true, maxAttempts: 3, refreshAt: 2, timeout: 10000,
        urls: thumbUrlCandidates(link, { w: LB_PREVIEW_W }),
        urlsFor: (l) => thumbUrlCandidates(l, { w: LB_PREVIEW_W }),
        fallback: driveThumbFallback(it.id, LB_PREVIEW_W),
        refresh: () => Thumb.get(it.id, it.parent, true),
        onAuth: () => onAuthLost(),
      };
      ImgLoader.load(pv, specPv).then((res) => {
        if (!res || res.cancelled || seq !== slideSeq) return;
        previewOk = true;
        if (img.classList.contains('shown')) { hideLbPreview(true); return; }
        pv.classList.add('shown');
        $('lbLoading').hidden = true;
      }).catch(() => {});
    }
    const specHi = {
      priority: 'hi', urgent: true, decode: true, maxAttempts: 5, refreshAt: 3, timeout: 20000,
      urls: thumbUrlCandidates(link, { w: hiSize }),
      urlsFor: (l) => thumbUrlCandidates(l, { w: hiSize }),
      fallback: driveThumbFallback(it.id, hiSize),
      refresh: () => Thumb.get(it.id, it.parent, true),
      onAuth: () => onAuthLost(),
      onAttempt: (a, url, refreshed) => { img.dataset.attempt = String(a + 1); if (refreshed) img.dataset.refreshed = '1'; },
      onRetry: () => { if (seq === slideSeq && !previewOk && $('lbLoading').hidden) { $('lbLoading').hidden = false; $('lbLoadTxt').textContent = '고화질 준비 중…'; } },
    };
    try {
      const res = await ImgLoader.load(img, specHi);
      if (seq !== slideSeq || !res || res.cancelled) return;
      $('lbLoading').hidden = true;
      $('lbFallback').hidden = true;
      img.hidden = false;
      img.dataset.attempts = String(res.attempts || 1);
      img.classList.add('shown');
      Thumb.noteLoaded(it.id, link);
      // fade the preview layer out underneath once the sharp image is on top
      setTimeout(() => {
        if (seq !== slideSeq) return;
        const p = $('lbImgPreview');
        if (!p) return;
        p.classList.remove('shown');
        setTimeout(() => { if (p && !p.classList.contains('shown')) p.hidden = true; }, 340);
      }, 80);
    } catch (e) {
      if (seq !== slideSeq) return;
      if (e instanceof AuthError) onAuthLost();
      $('lbLoading').hidden = true;
      showFallback(it, previewOk ? '고화질 사진을 불러오지 못했어요. 미리보기만 표시 중이에요.' : '사진을 불러오지 못했어요. 원본을 불러오거나 드라이브에서 열어 주세요.', () => showOriginalImage(it, seq));
    }
  }

  async function showOriginalImage(it, seq) {
    $('lbFallback').hidden = true;
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = '원본 불러오는 중…';
    const ctrl = new AbortController(); lbAbort = ctrl;
    try {
      const blob = await driveFetchBlob(it.id, {
        signal: ctrl.signal,
        onProgress: (g, t) => { if (seq === slideSeq) $('lbLoadTxt').textContent = `원본 불러오는 중… ${t ? Math.min(100, Math.round(g / t * 100)) + '%' : fmtSize(g)}`; },
      });
      if (seq !== slideSeq) return;
      if (lbBlobUrl) { try { URL.revokeObjectURL(lbBlobUrl); } catch (_) {} }
      lbBlobUrl = URL.createObjectURL(blob);
      $('lbLoading').hidden = true;
      hideLbPreview(true);
      const img = $('lbImg');
      img.hidden = false;
      img.src = lbBlobUrl;
      img.classList.add('shown');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (seq !== slideSeq) return;
      $('lbLoading').hidden = true;
      if (e instanceof AuthError) onAuthLost();
      showFallback(it, '원본을 불러오지 못했어요. 드라이브에서 열어 보세요.', () => showOriginalImage(it, seq));
    }
  }

  async function showAnim(it, seq) {
    hideLbPreview(true);
    // poster first, then stream the real animated original as a Blob URL
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = '움짤 준비 중…';
    let posterUrl = '';
    try { posterUrl = await thumbURLFor(it, state.hd ? 2048 : 1600); } catch (e) {}
    if (seq !== slideSeq) return;
    if (posterUrl) { const img = $('lbImg'); img.hidden = false; img.src = posterUrl; img.classList.remove('shown'); void img.offsetWidth; img.classList.add('shown'); }
    if (it.size > MAX_INLINE_BYTES) {
      $('lbLoading').hidden = true;
      showFallback(it, `파일이 ${fmtSize(it.size)}로 커서 앱에서 바로 열지 않아요.`, () => showAnimForce(it, seq), '드라이브에서 보기');
      return;
    }
    await loadAnimBlob(it, seq);
  }
  async function showAnimForce(it, seq) {
    $('lbFallback').hidden = true;
    await loadAnimBlob(it, seq);
  }
  async function loadAnimBlob(it, seq) {
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = '움짤 원본 불러오는 중…';
    const ctrl = new AbortController(); lbAbort = ctrl;
    try {
      const blob = await driveFetchBlob(it.id, {
        signal: ctrl.signal, expectedSize: it.size,
        onProgress: (g, t) => { if (seq === slideSeq) $('lbLoadTxt').textContent = `움짤 원본 불러오는 중… ${t ? Math.min(100, Math.round(g / t * 100)) + '%' : fmtSize(g)}`; },
      });
      if (seq !== slideSeq) return;
      if (lbBlobUrl) { try { URL.revokeObjectURL(lbBlobUrl); } catch (_) {} }
      lbBlobUrl = URL.createObjectURL(blob);
      const img = $('lbImg');
      img.classList.remove('shown', 'zoomed');
      img.hidden = false;
      img.src = lbBlobUrl;
      void img.offsetWidth;
      img.classList.add('shown');
      $('lbLoading').hidden = true;
      $('lbFallback').hidden = true;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (seq !== slideSeq) return;
      $('lbLoading').hidden = true;
      if (e instanceof AuthError) onAuthLost();
      showFallback(it, '움짤 원본을 불러오지 못했어요. 드라이브에서 열어 보세요.', () => showAnimForce(it, seq));
    }
  }

  async function showVideoSlide(it, seq) {
    hideLbPreview(true);
    const v = $('lbVideo');
    v.hidden = false;
    $('lbImg').hidden = true;
    $('lbPlay').hidden = false;
    let posterUrl = '';
    try { posterUrl = await thumbURLFor(it, state.hd ? 2048 : 1600); } catch (e) {}
    if (seq !== slideSeq) return;
    if (posterUrl) v.poster = posterUrl;
    if (it.size > MAX_INLINE_BYTES) {
      $('lbPlay').hidden = true;
      showFallback(it, `영상이 ${fmtSize(it.size)}로 커서 앱에서 바로 재생하지 않아요 (기준 80MB).`, () => loadVideoBlob(it, seq, true), '드라이브에서 재생');
      return;
    }
    await loadVideoBlob(it, seq, false);
  }

  async function loadVideoBlob(it, seq, manual) {
    const v = $('lbVideo');
    $('lbFallback').hidden = true;
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = '영상 불러오는 중…';
    $('lbPlay').hidden = true;
    const ctrl = new AbortController(); lbAbort = ctrl;
    try {
      const blob = await driveFetchBlob(it.id, {
        signal: ctrl.signal, expectedSize: it.size,
        onProgress: (g, t) => { if (seq === slideSeq) $('lbLoadTxt').textContent = `영상 불러오는 중… ${t ? Math.min(100, Math.round(g / t * 100)) + '%' : fmtSize(g)}`; },
      });
      if (seq !== slideSeq) return;
      if (lbBlobUrl) { try { URL.revokeObjectURL(lbBlobUrl); } catch (_) {} }
      lbBlobUrl = URL.createObjectURL(blob);
      v.hidden = false;
      v.src = lbBlobUrl;
      try { v.load(); } catch (_) {}
      $('lbLoading').hidden = true;
      const p = v.play();
      if (p && p.catch) p.catch(() => { if (seq === slideSeq) $('lbPlay').hidden = false; });
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (seq !== slideSeq) return;
      $('lbLoading').hidden = true;
      if (e instanceof AuthError) onAuthLost();
      showFallback(it, '영상을 불러오지 못했어요. 드라이브에서 재생해 보세요.', () => loadVideoBlob(it, seq, true), '드라이브에서 재생');
    }
  }

  function closeLightbox(restoreScroll) {
    stopSlideshow();
    slideSeq++;
    clearLbWarm();
    cleanupMedia();
    setLightboxLock(false);
    const stg = $('lbStage');
    if (stg) { stg.style.transition = ''; stg.style.transform = ''; stg.style.opacity = ''; stg.style.transformOrigin = ''; }
    $('lightbox').classList.remove('open', 'flip-in');
    const lbt = $('lbTags'); if (lbt) { lbt.hidden = true; lbt.textContent = ''; }
    state.lbIdx = -1;
    // v1.7: make sure the library is left at the exact place it was opened from
    const y = (restoreScroll === false) ? 0 : lbScrollY;
    requestAnimationFrame(() => { try { if (y > 0 && Math.abs((window.scrollY || 0) - y) > 4) window.scrollTo(0, y); } catch (_) {} });
  }

  /* v1.7: 📅 같은 날 모아보기 — one tap from the lightbox filters the current group/context (or hearts)
   * to the media date parsed from the filename. Items without a parseable date hide the button. */
  function showSameDayFromLightbox() {
    const it = currentItem(); if (!it) return;
    const md = itemMediaDate(it);
    if (!md) { toast('이 항목은 파일명에 미디어 날짜가 없어요', 2200); return; }
    closeLightbox(false);
    lbScrollY = 0; // filtered list opens at the top
    if (state.searchMode) { exitSearchMode(false); }
    const wasFavs = state.tab === 'favs';
    if (state.random.active) leaveRandomForNav();
    state.sameDay = md;
    state.kind = (wasFavs || state.scope === 'made') ? '' : '';
    syncKindSeg();
    let ctxPromise = null;
    if (wasFavs) {
      state.tab = 'favs'; state.base = favBase();
      setDeckMode('favs');
      updateTitle(); recompute();
    } else {
      state.tab = 'library';
      setActiveDock('library'); showView('library'); setDeckMode('library');
      renderScopeRow(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); applyDeckScope();
      if (state.scope !== 'made' && !state.grp && !state.col) { const g = defaultLibraryGroup(); if (g) state.grp = g.g; state.allContextChosen = !g; }
      updateTitle();
      ctxPromise = ensureContext();
    }
    scrollToTop();
    const done = () => { if (state.sameDay !== md) return; toast('📅 ' + md + ' 미디어만 모아봐요 · ' + fmtNum(state.total) + '개', 2600); };
    Promise.resolve(ctxPromise).then(done).catch(() => {});
  }

  /* ───────────────────────────── sheets ───────────────────────────── */
  function openSheet(id) {
    const el = $(id);
    if (!el) return;
    if (id === 'settingsSheet' || id === 'statsSheet' || id === 'changelogSheet') el.style.zIndex = '180';
    el.classList.add('open');
  }
  function closeSheet(id) { $(id).classList.remove('open'); }
  function closeAllSheets() { qsa('.sheet-backdrop.open').forEach((el) => el.classList.remove('open')); }

  async function openStats() {
    openSheet('statsSheet');
    const body = $('statsBody');
    const m = manifestRef();
    if (!m) { body.textContent = '인덱스가 아직 없어요.'; return; }
    let cacheTxt = '—';
    try {
      if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e && e.usage != null) cacheTxt = fmtSize(e.usage); }
    } catch (_) {}
    const ak = archiveKinds();
    const archTotal = archiveTotal();
    const madeN = madeTotal();
    const archGB = (archiveBytes() / 1e9).toFixed(1);
    const madeGB = (madeBytes() / 1e9).toFixed(1);
    const madeV2 = (m.collections || []).find((c) => c.k === 'made_v2');
    const madeSolo = (m.collections || []).find((c) => c.k === 'made_solo');
    const archGroups = (m.groups || []).map((g) => ({ g: g.g, n: groupArchiveCount(g) })).sort((a, b) => b.n - a.n);
    const maxG = Math.max(1, ...archGroups.slice(0, 10).map((x) => x.n));
    const bars = archGroups.slice(0, 10).map((x) => `
      <div class="bar-row">
        <div class="bar-lbl"><span>${escapeHtml(x.g)}</span><span class="mono-num">${fmtNum(x.n)}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round(x.n / maxG * 100)}%"></div></div>
      </div>`).join('');
    const srcRows = archiveSources().map((s) => `<div class="kv"><span>#${escapeHtml(s.s)}</span><b class="mono-num">${fmtNum(s.n)}</b></div>`).join('');
    body.innerHTML = `
      <div style="font-size:13.5px;font-weight:800;margin:0 0 8px;">수집 아카이브</div>
      <div class="stat-kpis">
        <div class="kpi"><div class="val mono-num">${fmtNum(archTotal)}</div><div class="lbl">수집 파일</div></div>
        <div class="kpi"><div class="val mono-num">${archGB} GB</div><div class="lbl">수집 용량</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(Object.keys(getFavs()).length)}</div><div class="lbl">하트 보관</div></div>
      </div>
      <div class="stat-kpis">
        <div class="kpi"><div class="val mono-num">${fmtNum(ak['사진'])}</div><div class="lbl">사진</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(ak['움짤'])}</div><div class="lbl">움짤</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(ak['영상'])}</div><div class="lbl">영상</div></div>
      </div>
      <div style="font-size:13.5px;font-weight:800;margin:14px 0 8px;">🎬 직접제작 쇼츠 <span style="font-weight:600;color:var(--text-3);font-size:11px;">수집 아카이브와 분리</span></div>
      <div class="stat-kpis">
        <div class="kpi"><div class="val mono-num">${fmtNum(madeN)}</div><div class="lbl">직접제작 합계</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(madeV2 ? madeV2.n : 0)}</div><div class="lbl">v2 리메이크</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(madeSolo ? madeSolo.n : 0)}</div><div class="lbl">단독 제작</div></div>
      </div>
      <div class="set-sec" style="background:var(--surface-2);">
        <div class="kv"><span>인덱스 버전</span><b>${escapeHtml(m.version || '—')}</b></div>
        <div class="kv"><span>생성 시각</span><b>${escapeHtml(m.generatedAt || '—')}</b></div>
        <div class="kv"><span>날짜 범위</span><b>${escapeHtml(m.dtMin || '')} ~ ${escapeHtml(m.dtMax || '')}</b></div>
        <div class="kv"><span>기기 캐시</span><b>${cacheTxt}</b></div>
        <div class="kv"><span>🎬 직접제작 쇼츠</span><b>${fmtNum(madeN)}건 · ${madeGB} GB</b></div>
        <div class="kv"><span>v1 구형</span><b>${fmtNum(m.v1Count)}건</b></div>
      </div>
      <div style="font-size:13.5px;font-weight:800;margin:12px 0 8px;">상위 10개 그룹 <span style="font-weight:600;color:var(--text-3);font-size:11px;">수집 아카이브 기준 · 직접제작 제외</span></div>
      ${bars}
      <div style="font-size:13.5px;font-weight:800;margin:14px 0 4px;">출처 분포 <span style="font-weight:600;color:var(--text-3);font-size:11px;">수집 아카이브 기준</span></div>
      ${srcRows}
    `;
  }

  /* ───────────────────────────── v1.7: group · member insights ───────────────────────────── */
  // Instant side (counts · kind ratio · made) comes from manifest.json / manifest.made.
  // Original bytes + latest date need per-item size/dt — computed once by scanning the cached chunks
  // (progress shown in the sheet) and cached in IndexedDB meta keyed by the manifest md5.
  const INS = { sort: 'n', expanded: {}, data: null, busy: false, progress: '', error: '', md5: '' };
  function insightMd5() { return Index.manifestMd5 || (Index.manifest && Index.manifest.version) || 'v'; }

  async function loadInsights(onProgress) {
    const md5 = insightMd5();
    if (INS.data && INS.md5 === md5) return INS.data;
    let cached = null;
    try { cached = await IDB.get('meta', 'insightsCache'); } catch (_) {}
    if (cached && cached.md5 === md5 && cached.data) { INS.data = cached.data; INS.md5 = md5; INS.error = ''; return INS.data; }
    const m = manifestRef(); if (!m) return null;
    const groups = {};
    const gs = m.groups || [];
    for (let gi = 0; gi < gs.length; gi++) {
      const g = gs[gi];
      const gg = groups[g.g] || (groups[g.g] = { n: 0, bytes: 0, kinds: { '사진': 0, '움짤': 0, '영상': 0 }, made: 0, madeBytes: 0, last: '', first: '', mems: {} });
      for (const part of groupPartsOf(g)) {
        let d;
        try { d = await Index.getChunk(part.f); } catch (e) { if (e instanceof AuthError) throw e; continue; }
        const items = (d && d.items) || [];
        for (let i = 0; i < items.length; i++) {
          const t = items[i];
          const kind = t[3] || '', size = Number(t[5]) || 0, dt = t[6] || '', mem = t[2] || '미분류';
          const made = isMadeTuple(t);
          gg.n++; gg.bytes += size;
          if (kind) gg.kinds[kind] = (gg.kinds[kind] || 0) + 1;
          if (dt) { if (!gg.last || dt > gg.last) gg.last = dt; if (!gg.first || dt < gg.first) gg.first = dt; }
          if (made) { gg.made++; gg.madeBytes += size; }
          const mm = gg.mems[mem] || (gg.mems[mem] = { n: 0, bytes: 0, kinds: {}, made: 0, last: '' });
          mm.n++; mm.bytes += size;
          if (kind) mm.kinds[kind] = (mm.kinds[kind] || 0) + 1;
          if (made) mm.made++;
          if (dt && (!mm.last || dt > mm.last)) mm.last = dt;
        }
        if (onProgress) onProgress(gi + 1, gs.length, g.g);
        await new Promise((r) => setTimeout(r, 0)); // let the sheet repaint between big chunks
      }
    }
    const totals = { n: 0, bytes: 0, made: 0, madeBytes: 0, archiveBytes: 0, last: '', first: '' };
    for (const k of Object.keys(groups)) {
      const x = groups[k];
      totals.n += x.n; totals.bytes += x.bytes; totals.made += x.made; totals.madeBytes += x.madeBytes;
      if (x.last && (!totals.last || x.last > totals.last)) totals.last = x.last;
      if (x.first && (!totals.first || x.first < totals.first)) totals.first = x.first;
    }
    totals.archiveBytes = Math.max(0, totals.bytes - totals.madeBytes);
    const data = { groups, totals };
    INS.data = data; INS.md5 = md5; INS.error = '';
    try { await IDB.put('meta', 'insightsCache', { md5, ts: Date.now(), data }); } catch (_) {}
    return data;
  }

  function renderInsightsSort() {
    const el = $('insSort'); if (!el) return;
    el.textContent = '';
    const opts = [['n', '파일 수'], ['bytes', '원본 용량'], ['last', '최근 수집']];
    for (const [k, label] of opts) {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'chip src-chip' + (INS.sort === k ? ' active' : '');
      b.textContent = label; b.setAttribute('aria-pressed', INS.sort === k ? 'true' : 'false');
      b.onclick = () => { INS.sort = k; renderInsightsSort(); renderInsights(); };
      el.appendChild(b);
    }
  }

  function updateInsightsProgress() {
    const el = $('insStatus');
    if (el && INS.busy) el.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px;"></span> 원본 용량·최근 수집일 정밀 계산 중… ' + escapeHtml(INS.progress || '');
  }

  function renderInsights() {
    const body = $('insBody'); if (!body) return;
    const m = manifestRef(); if (!m) { body.textContent = '인덱스가 아직 없어요.'; return; }
    const md5 = insightMd5();
    const scan = (INS.data && INS.md5 === md5) ? INS.data : null;
    const gs = (m.groups || []).map((g) => {
      const ak = groupArchiveKinds(g), mk = groupMadeKinds(g);
      const madeN = groupMadeCount(g), archN = groupArchiveCount(g);
      const sc = scan && scan.groups && scan.groups[g.g];
      return { g, archN, madeN, n: archN + madeN, ak, mk, bytes: sc ? sc.bytes : null, last: sc ? sc.last : '', mems: sc ? sc.mems : null };
    });
    gs.sort((a, b) => {
      if (INS.sort === 'bytes') return (b.bytes || 0) - (a.bytes || 0) || b.n - a.n;
      if (INS.sort === 'last') return (b.last || '').localeCompare(a.last || '') || b.n - a.n;
      return b.archN - a.archN || b.n - a.n;
    });
    const tot = scan ? scan.totals : null;
    let status;
    if (INS.busy) status = '<div class="ins-status" id="insStatus"><span class="spinner" style="width:14px;height:14px;border-width:2px;"></span> 원본 용량·최근 수집일 정밀 계산 중… ' + escapeHtml(INS.progress || '') + '</div>';
    else if (INS.error) status = '<div class="ins-status err" id="insStatus">용량·최근일 계산 실패: ' + escapeHtml(INS.error) + ' — 파일 수·비율은 목록 기준으로 보여요</div>';
    else if (scan) status = '<div class="ins-status ok" id="insStatus">✓ 정밀 집계 완료 (기기에 캐시됨) · 전체 원본 ' + fmtSizeDec(tot ? tot.bytes : 0) + ' · 기간 ' + escapeHtml((tot && tot.first) || m.dtMin || '') + ' ~ ' + escapeHtml((tot && tot.last) || m.dtMax || '') + '</div>';
    else status = '<div class="ins-status" id="insStatus">정밀 집계 대기 중…</div>';
    const kpis = '<div class="stat-kpis ins-kpis">' +
      '<div class="kpi"><div class="val mono-num">' + fmtNum(archiveTotal()) + '</div><div class="lbl">수집 파일</div></div>' +
      '<div class="kpi"><div class="val mono-num">' + (scan ? fmtSizeDec(tot.archiveBytes) : '…') + '</div><div class="lbl">' + (scan ? '수집 원본 용량' : '용량 계산 중') + '</div></div>' +
      '<div class="kpi"><div class="val mono-num">' + fmtNum(madeTotal()) + '</div><div class="lbl">직접제작 쇼츠</div></div>' +
      '</div>';
    const rows = gs.map((x) => {
      const g = x.g;
      const total = Math.max(1, x.n);
      const pct = (v) => Math.round(v / total * 100);
      const parts = [['사진', x.ak['사진'] || 0, 'k-photo'], ['움짤', x.ak['움짤'] || 0, 'k-anim'], ['영상', x.ak['영상'] || 0, 'k-video'], ['제작', x.madeN || 0, 'k-made']];
      const segs = parts.filter((p) => p[1] > 0).map((p) => '<i class="' + p[2] + '" style="width:' + (p[1] / total * 100).toFixed(2) + '%"></i>').join('');
      const open = !!INS.expanded[g.g];
      let memHtml = '';
      if (open) {
        const memRows = (g.mem || []).map((p) => {
          const name = p[0];
          const scm = x.mems && x.mems[name];
          const made = memMadeCount(g, name);
          const arch = memArchiveCount(g, name, p[1]);
          const nb = arch + made;
          if (!nb) return '';
          const bytes = scm ? scm.bytes : null;
          return '<button class="ins-mem" type="button" data-g="' + escapeHtml(g.g) + '" data-m="' + escapeHtml(name) + '">' +
            '<span class="im-name">' + escapeHtml(name) + ' <small class="mono-num">' + fmtNum(nb) + '개' + (made ? ' · 🎬 ' + fmtNum(made) + '개' : '') + '</small></span>' +
            '<span class="im-meta mono-num">' + (bytes != null ? fmtSizeDec(bytes) : '…') + (scm && scm.last ? ' · ' + escapeHtml(scm.last) : '') + '</span></button>';
        }).filter(Boolean).join('');
        memHtml = '<div class="ins-members">' + (memRows || '<div class="ins-nodata">멤버 정보가 없어요.</div>') + '</div>';
      }
      return '<div class="ins-item' + (open ? ' open' : '') + '">' +
        '<button class="ins-group" type="button" data-g="' + escapeHtml(g.g) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="ins-head"><span class="ins-name">' + escapeHtml(g.g) + (x.madeN ? ' <em class="ins-made">🎬 ' + fmtNum(x.madeN) + '</em>' : '') + '</span>' +
        '<span class="ins-total mono-num">' + fmtNum(x.n) + '개 · ' + (x.bytes != null ? fmtSizeDec(x.bytes) : '…') + '</span></span>' +
        '<span class="ins-bar" aria-hidden="true">' + segs + '</span>' +
        '<span class="ins-sub mono-num">사진 ' + pct(x.ak['사진'] || 0) + '% · 움짤 ' + pct(x.ak['움짤'] || 0) + '% · 영상 ' + pct(x.ak['영상'] || 0) + '%' + (x.madeN ? ' · 제작 ' + pct(x.madeN) + '%' : '') + (x.last ? ' · 최근 ' + escapeHtml(x.last) : '') + '</span>' +
        '</button>' + memHtml + '</div>';
    }).join('');
    body.innerHTML = status + kpis + '<div class="ins-list">' + rows + '</div>';
    body.querySelectorAll('.ins-group').forEach((b) => { b.onclick = () => { const k = b.dataset.g; INS.expanded[k] = !INS.expanded[k]; renderInsights(); }; });
    body.querySelectorAll('.ins-mem').forEach((b) => { b.onclick = () => { const gname = b.dataset.g, mem = b.dataset.m; closeSheet('insightsSheet'); openGroup(gname, mem, '사진'); }; });
  }

  function openInsights() {
    openSheet('insightsSheet');
    renderInsightsSort();
    renderInsights();
    if (INS.busy) return;
    if (!INS.data || INS.md5 !== insightMd5()) {
      INS.busy = true; INS.error = ''; INS.progress = '';
      renderInsights();
      loadInsights((i, n, g) => { INS.progress = i + '/' + n + ' · ' + g; updateInsightsProgress(); })
        .then(() => { INS.busy = false; if ($('insightsSheet').classList.contains('open')) renderInsights(); })
        .catch((e) => { INS.busy = false; INS.error = e instanceof AuthError ? '세션이 만료돼 다시 연결해 주세요' : ((e && e.message) || 'error'); if ($('insightsSheet').classList.contains('open')) renderInsights(); });
    }
  }

  /* ───────────────────────────── back-swipe guard ───────────────────────────── */
  let exitArmedAt = 0;
  function closeTopOverlay() {
    if ($('lightbox').classList.contains('open')) { closeLightbox(); return true; }
    if ($('ctxSheet').classList.contains('open')) { closeSheet('ctxSheet'); return true; }
    if ($('settingsSheet').classList.contains('open')) { closeSheet('settingsSheet'); return true; }
    if ($('statsSheet').classList.contains('open')) { closeSheet('statsSheet'); return true; }
    if ($('tagSheet').classList.contains('open')) { closeSheet('tagSheet'); return true; }
    if ($('sortSheet').classList.contains('open')) { closeSheet('sortSheet'); return true; }
    if ($('insightsSheet').classList.contains('open')) { closeSheet('insightsSheet'); return true; }
    if ($('changelogSheet').classList.contains('open')) { closeSheet('changelogSheet'); return true; }
    if ($('dlPanel').classList.contains('open') && !DL.running) { $('dlPanel').classList.remove('open'); return true; }
    if (state.selectMode) { exitSelect(); return true; }
    if (state.searchMode) { exitSearchMode(true); return true; }
    // v1.4: Home is the root. Back unwinds library sub-filters first, then returns to Home.
    if (state.tab === 'albums' || state.tab === 'collections' || state.tab === 'favs' || state.tab === 'search') { goHome({ animate: false }); return true; }
    if (state.tab === 'library') {
      if (state.scope === 'made') {
        if (state.ver) { state.ver = ''; renderVerStrip(); recompute(); return true; }
        if (state.mem) { state.mem = ''; renderMemberStrip(); renderGroupStrip(); ensureContext(); return true; }
        if (state.grp) { state.grp = ''; renderGroupStrip(); renderMemberStrip(); ensureContext(); return true; }
        // back from the made root returns to the collected archive root (biggest group)
        state.scope = 'archive'; state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.kind = '사진';
        state.contextKey = ''; state.base = []; state.list = []; state.total = 0; state.rendered = 0; state.baseOrder = '';
        state.allContextChosen = false;
        { const dg = defaultLibraryGroup(); if (dg) state.grp = dg.g; }
        renderScopeRow(); syncKindSeg(); renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip(); applyDeckScope();
        ensureContext();
        return true;
      }
      if (state.ver) { state.ver = ''; renderVerStrip(); syncV1Toggle(); recompute(); return true; }
      if (state.src) { state.src = ''; renderSourceStrip(); recompute(); return true; }
      if (state.mem) { state.mem = ''; renderMemberStrip(); renderGroupStrip(); ensureContext(); return true; }
      if (state.grp || state.col) { goHome({ animate: false }); return true; }
      goHome({ animate: false }); return true;
    }
    return false;
  }

  // v2.0: one rAF-coalesced scroll pass — collapsing glass header, date scrubber, month chips, virtual window
  let lastHdrCompact = null;
  function onWindowScroll() {
    const y = window.scrollY || window.pageYOffset || 0;
    document.body.classList.toggle('scrolled', y > 6);
    const compact = y > 28;
    if (compact !== lastHdrCompact) { lastHdrCompact = compact; document.body.classList.toggle('hdr-compact', compact); }
    updateMonthJumpActive();
    TileWindow.pass();
  }

  /* ───────────────────────────── events ───────────────────────────── */
  function bindStaticEvents() {
    // Gate
    $('gatePrimary').onclick = gatePrimaryAction;
    $('gateSettings').onclick = () => openSheet('settingsSheet');
    window.addEventListener('offline', updateOnlineBanner);
    window.addEventListener('online', () => { updateOnlineBanner(); swCheckUpdate(false); });

    // Topbar
    $('homeBtn').onclick = () => { if (state.tab === 'home') { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { window.scrollTo(0, 0); } } else goHome({ animate: false }); };
    $('brandTitle').onclick = () => goHome({ animate: false });
    $('brandTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome({ animate: false }); } });
    $('reconnectBtn').onclick = reconnectNow;
    if ($('updateBtn')) $('updateBtn').onclick = applyUpdateNow;
    $('settingsBtn').onclick = () => { updateSettingsStatus(); updateAuthUI(); swStateText(); openSheet('settingsSheet'); };
    $('statsBtn').onclick = openStats;
    $('verBtn').onclick = openStats;
    if ($('favTop')) $('favTop').onclick = () => { if (state.random.active) leaveRandomForNav(); switchTab('favs'); };
    $('shuffleTop').onclick = () => {
      // v1.5: top shuffle = 🎲 랜덤 감상. From a loaded library list it samples that list; from Home it samples a random group;
      // pressing again while in the feed re-rolls (same list pool) or picks another random group.
      if (state.selectMode) exitSelect(true);
      if (state.searchMode) exitSearchMode(false);
      if (state.random.active) startRandomFeed({ reroll: true });
      else startRandomFeed({});
    };
    // v2.0: 검색 tab — unified search input + ▾ condition menus
    const svInput = $('svInput');
    if (svInput) {
      svInput.addEventListener('input', () => { state.svQuery = svInput.value; svSyncClear(); });
      svInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); svInput.blur(); svRun(); } });
    }
    if ($('svGo')) $('svGo').onclick = () => { if (svInput) svInput.blur(); svRun(); };
    if ($('svClear')) $('svClear').onclick = () => { state.svQuery = ''; if (svInput) { svInput.value = ''; svInput.focus(); } svSyncClear(); };
    if ($('svRecentClear')) $('svRecentClear').onclick = clearRecentSearches;
    if ($('svGrpBtn')) $('svGrpBtn').onclick = svMenuGrp;
    if ($('svMemBtn')) $('svMemBtn').onclick = svMenuMem;
    if ($('svSrcBtn')) $('svSrcBtn').onclick = svMenuSrc;
    if ($('svKindBtn')) $('svKindBtn').onclick = svMenuKind;
    if ($('svPeriodBtn')) $('svPeriodBtn').onclick = svMenuPeriod;
    if ($('svQualBtn')) $('svQualBtn').onclick = svMenuQual;
    qsa('.alb-seg button').forEach((b) => {
      b.onclick = () => { if ((state.albumSeg === 'cols') === (b.dataset.seg === 'cols')) return; switchTab(b.dataset.seg === 'cols' ? 'collections' : 'albums', true); };
    });

    // Filter deck
    if ($('scopeBtn')) $('scopeBtn').onclick = openScopeMenu;
    qsa('#kindSeg button').forEach((b) => {
      b.onclick = () => { state.kind = b.dataset.kind || ''; syncKindSeg(); recompute(); };
    });
    $('selectBtn').onclick = () => { if (state.selectMode) exitSelect(); else enterSelect(); };
    $('aspectBtn').onclick = openAspectMenu;
    $('sortBtn').onclick = openSortMenu;
    $('densityBtn').onclick = openDensityMenu;
    $('v1Toggle').onclick = () => { state.hideV1 = !state.hideV1; savePrefs(); syncV1Toggle(); toast(state.hideV1 ? 'v1 구형 숨김' : 'v1 구형 표시'); recompute(); };
    if ($('deckMoreBtn')) $('deckMoreBtn').onclick = () => {
      const deck = $('filterDeck');
      if (!deck) return;
      deck.classList.toggle('more-open');
      syncDeckMore();
    };

    // Hero
    $('heroBest').onclick = () => setSort('largest');
    $('heroSlide').onclick = () => { if (state.list.length) { openLightbox(0); toggleSlideshow(); } else toast('보여 줄 항목이 없어요'); };

    // Dock
    qsa('.dock button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
    bindScrubber();

    // Selection bar
    $('selCancel').onclick = () => exitSelect();
    if ($('selAll')) $('selAll').onclick = selectAllRendered;
    if ($('selNone')) $('selNone').onclick = clearSelection;
    $('selSave').onclick = () => {
      const picked = state.list.filter((it) => state.selected.has(it.id));
      if (!picked.length) { toast('선택한 항목이 없어요'); return; }
      startBatch(picked, 'files');
    };
    if (typeof window.showDirectoryPicker === 'function') {
      $('selDir').style.display = '';
      $('selDir').onclick = async () => {
        const picked = state.list.filter((it) => state.selected.has(it.id));
        if (!picked.length) { toast('선택한 항목이 없어요'); return; }
        try {
          const dir = await window.showDirectoryPicker({ mode: 'readwrite' });
          startBatch(picked, 'dir', dir);
        } catch (e) { if (e && e.name !== 'AbortError') toast('폴더를 열지 못했어요'); }
      };
    } else {
      $('selDir').style.display = 'none';
    }
    $('selHeart').onclick = () => batchFavs(true);
    $('selUnheart').onclick = () => batchFavs(false);
    $('dlStop').onclick = () => { DL.cancel = true; if (DL.controller) { try { DL.controller.abort(); } catch (_) {} } };
    $('dlClose').onclick = () => $('dlPanel').classList.remove('open');

    // Sheets close buttons & backdrops
    qsa('[data-close]').forEach((b) => { b.onclick = () => closeSheet(b.dataset.close); });
    qsa('.sheet-backdrop').forEach((bg) => { bg.addEventListener('click', (e) => { if (e.target === bg && bg.id !== 'ctxSheet') bg.classList.remove('open'); }); });
    $('ctxSheet').addEventListener('click', (e) => { if (e.target === $('ctxSheet')) closeSheet('ctxSheet'); });
    bindTagSheet();
    $('statsToChangelog').onclick = () => { closeSheet('statsSheet'); openSheet('changelogSheet'); };
    if ($('statsToInsights')) $('statsToInsights').onclick = () => { closeSheet('statsSheet'); openInsights(); };
    if ($('offlineRetry')) $('offlineRetry').onclick = () => { updateOnlineBanner(); swCheckUpdate(true); if (navigator.onLine !== false) toast('다시 연결됐어요'); else toast('아직 오프라인이에요 — 인터넷 연결을 확인해 주세요', 2200); };

    // Settings sheet
    $('saveClientBtn').onclick = () => {
      const v = $('clientIdInput').value.trim();
      CFG.clientId = v;
      Auth.invalidate();
      updateAuthUI();
      toast(v ? '클라이언트 ID 저장 완료 — Google 로그인을 눌러 주세요' : '클라이언트 ID를 비웠어요', 2600);
      if (!Index.manifest) showGate('auth');
    };
    $('loginBtn').onclick = () => {
      const inp = $('clientIdInput');
      if (inp && inp.value.trim() && inp.value.trim() !== CFG.clientId) {
        CFG.clientId = inp.value.trim();
        Auth.invalidate();
        updateAuthUI();
      }
      if (!CFG.clientId) {
        toast('먼저 위 칸에 클라이언트 ID를 붙여넣어 주세요!', 2800);
        if (inp) inp.focus();
        return;
      }
      closeSheet('settingsSheet');
      doLogin();
    };
    $('logoutBtn').onclick = () => { Auth.invalidate(); hideReconnectBanner(); updateAuthUI(); if (Index.manifest) { showGate('auth'); } else { toast('로그아웃했어요'); } };
    $('switchAcctBtn').onclick = () => {
      // forget the remembered account, then open Google's account chooser
      CFG.loginHint = '';
      Auth.invalidate();
      hideReconnectBanner();
      updateAuthUI();
      closeSheet('settingsSheet');
      doLogin('select_account');
    };
    $('checkUpdateBtn').onclick = () => {
      if (!SWUpdate.reg) { toast('이 환경은 서비스 워커를 지원하지 않아요'); return; }
      SWUpdate.lastCheck = 0;
      swCheckUpdate(true);
      toast('새 버전을 확인하는 중…', 1500);
      setTimeout(() => { if (!SWUpdate.pending && !SWUpdate.reloading && !SWUpdate.lastFound) toast('현재 최신 버전(v' + APP_VERSION + ')이에요', 2000); }, 2600);
    };
    $('forceRefreshBtn').onclick = forceRefresh;
    $('copyOrigin').onclick = async () => {
      const txt = window.location.origin;
      try { await navigator.clipboard.writeText(txt); toast('복사됨: ' + txt); }
      catch (_) {
        try { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('복사됨: ' + txt); } catch (_) { toast('직접 길게 눌러 복사해 주세요'); }
      }
    };
    qsa('input[name="indexMode"]').forEach((r) => {
      r.onchange = () => { CFG.indexMode = r.value; toast(r.value === 'local' ? '로컬 data/ 모드로 바뀌었어요' : 'Drive 앱인덱스 모드로 바뀌었어요'); reloadIndex(); };
    });
    $('saveFolderBtn').onclick = () => {
      const v = $('folderIdInput').value.trim();
      CFG.folderId = v; CFG.autoFolderId = '';
      toast(v ? '인덱스 폴더 ID 저장 완료' : '폴더 ID를 비웠어요 — 자동 검색합니다');
      reloadIndex();
    };
    $('reloadIndexBtn').onclick = () => reloadIndex(true);
    $('clearCacheBtn').onclick = async () => {
      await IDB.clear('chunks').catch(() => {});
      await IDB.clear('thumbs').catch(() => {});
      await IDB.clear('folders').catch(() => {});
      try { await IDB.put('meta', 'chunkMd5s', {}); await IDB.del('meta', 'manifestCache'); await IDB.del('meta', 'indexInfo'); await IDB.del('meta', 'insightsCache'); } catch (_) {}
      Index.mem.clear(); Index.chunkMd5s = {}; Index.syncStats = null; Thumb.reset();
      Index.madeItems = null; // re-downloaded on the next open of 🎬 직접제작 / archive reload (stats stay in memory)
      INS.data = null; INS.md5 = ''; INS.error = '';
      state.allLoaded = false; state.allItems = null; state.contextKey = '';
      updateSettingsStatus();
      toast('캐시를 비웠어요 — 다음 불러오기는 전체 새로 받아요');
    };

    // v1.5: hearts backup / restore (JSON file + Drive favs_backup.json)
    $('favsExportBtn').onclick = exportFavsJson;
    $('favsImportBtn').onclick = () => { const inp = $('favsFileInput'); if (inp) inp.click(); };
    $('favsFileInput').onchange = () => {
      const inp = $('favsFileInput');
      const f = inp.files && inp.files[0];
      try { inp.value = ''; } catch (_) {}
      if (f) importFavsFile(f);
    };
    $('favsDriveBackup').onclick = () => driveBackupFavs($('favsDriveBackup'));
    $('favsDriveRestore').onclick = () => driveRestoreFavs($('favsDriveRestore'));

    // Lightbox
    $('lbClose').onclick = () => closeLightbox();
    if ($('lbSameDay')) $('lbSameDay').onclick = showSameDayFromLightbox;
    $('lbPrev').onclick = () => lbStep(-1);
    $('lbNext').onclick = () => lbStep(1);
    $('lbSlideBtn').onclick = toggleSlideshow;
    $('lbInfoBtn').onclick = () => $('lbInfo').classList.toggle('open');
    $('lbHd').onclick = () => {
      state.hd = !state.hd; savePrefs();
      $('lbHd').classList.toggle('active', state.hd);
      const it = currentItem();
      if (it && mediaType(it) === 'photo') { toast(state.hd ? 'HD 2048 화질' : '표준 1600 화질'); renderSlide(); }
      else toast(state.hd ? 'HD 예약 (움짤·영상은 원본 그대로 재생)' : '표준 화질');
    };
    $('lbSetHero').onclick = () => {
      const it = currentItem(); if (!it) return;
      setHeroPin(it);
      const b = $('lbSetHero'); b.textContent = '지정됨!';
      setTimeout(() => { b.textContent = '대표'; }, 1200);
      toast('히어로 대표 사진으로 지정했어요');
    };
    $('lbLike').onclick = () => {
      const it = currentItem(); if (!it) return;
      const liked = toggleFav(it);
      $('lbLike').classList.toggle('liked', liked);
      $('lbLikeTxt').textContent = liked ? '담김' : '하트';
      syncTileHeart(it.id, liked);
      updateFavsBackupStatus();
      if (state.tab === 'favs') {
        // v1.7: recompute() shrinks the hearts list — previously the lightbox kept showing the removed item
        // with a stale counter. Re-open on the next item (or close when the hearts tab is now empty).
        const curId = it.id;
        const keepY = lbScrollY;
        state.base = favBase();
        recompute();
        if ($('lightbox').classList.contains('open')) {
          if (!state.list.length) { closeLightbox(); toast('하트 보관함이 비었어요', 1800); }
          else {
            let ni = state.list.findIndex((x) => x.id === curId);
            if (ni < 0) ni = Math.min(state.lbIdx, state.list.length - 1);
            openLightbox(Math.max(0, ni));
          }
          lbScrollY = keepY;
        }
      }
    };
    $('lbDlBlob').onclick = () => { const it = currentItem(); if (it) saveSingle(it, $('lbDlBlob')); };
    // v1.5: single click no longer toggles a fake 1-step zoom — double-tap / double-click zooms at the tapped point
    $('lbPlay').onclick = () => {
      const v = $('lbVideo');
      if (v.getAttribute('src')) { $('lbPlay').hidden = true; const p = v.play(); if (p && p.catch) p.catch(() => { $('lbPlay').hidden = false; }); }
      else { const it = currentItem(); if (it) loadVideoBlob(it, slideSeq, true); }
    };
    $('lbVideo').addEventListener('play', () => { $('lbPlay').hidden = true; });
    $('lbVideo').addEventListener('pause', () => { const v = $('lbVideo'); if (v.getAttribute('src') && !v.ended && $('lightbox').classList.contains('open') && mediaType(currentItem()) === 'video' && !v.seeking) { /* keep controls visible; overlay not required */ } });

    // Context popover
    $('ctxFav').onclick = () => {
      const it = state.ctxItem; if (!it) return;
      const liked = toggleFav(it);
      syncTileHeart(it.id, liked);
      closeSheet('ctxSheet');
      if (state.tab === 'favs') { state.base = favBase(); recompute(); }
      toast(liked ? '하트 담았어요' : '하트 해제했어요');
    };
    $('ctxDl').onclick = () => { const it = state.ctxItem; if (!it) return; closeSheet('ctxSheet'); saveSingle(it, null); };
    $('ctxHero').onclick = () => { const it = state.ctxItem; if (!it) return; setHeroPin(it); closeSheet('ctxSheet'); toast('히어로 대표 사진으로 지정했어요'); };
    $('ctxSelect').onclick = () => { const it = state.ctxItem; if (!it) return; closeSheet('ctxSheet'); enterSelect(it.id); };
    $('ctxOpen').onclick = () => { const idx = state.ctxIdx; if (idx < 0) return; closeSheet('ctxSheet'); openLightbox(idx); };

    // Keyboard (desktop)
    let mjScrollRaf = 0;
    window.addEventListener('scroll', () => {
      if (mjScrollRaf) return;
      mjScrollRaf = requestAnimationFrame(() => { mjScrollRaf = 0; try { onWindowScroll(); } catch (_) {} });
    }, { passive: true });
    window.addEventListener('resize', () => { try { TileWindow.onScroll(); } catch (_) {} }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!$('lightbox').classList.contains('open')) return;
      if (e.key === 'Escape') { if (lbzZoomed()) { lbzReset(true); return; } closeLightbox(); }
      else if (e.key === 'ArrowLeft') lbStep(-1);
      else if (e.key === 'ArrowRight') lbStep(1);
      else if (e.key === 'Home') { e.preventDefault(); if (state.list.length) openLightbox(0); }
      else if (e.key === 'End') { e.preventDefault(); if (state.list.length) openLightbox(state.list.length - 1); }
      else if (e.key === 'PageUp') { e.preventDefault(); lbStep(-10); }
      else if (e.key === 'PageDown') { e.preventDefault(); lbStep(10); }
      else if (e.key === '+' || e.key === '=') { if (lbzActiveImg()) lbzZoomAt(LBZ.scale * 1.5, window.innerWidth / 2, window.innerHeight / 2, true); }
      else if (e.key === '-' || e.key === '0') { if (lbzZoomed()) lbzReset(true); }
      else if (e.key === 'f' || e.key === 'h') $('lbLike').click();
      else if (e.key === 'i') $('lbInfo').classList.toggle('open');
      else if (e.key === ' ') { e.preventDefault(); toggleSlideshow(); }
    });

    // v1.5 lightbox gestures: two-finger pinch 1x~4x · one-finger pan while zoomed · double-tap 2.5x toggle.
    // Left/right swipe (prev/next) and swipe-down (close) only run while scale <= 1.02 so they never fight a zoomed pan.
    const lbEl = $('lightbox');
    const stage = $('lbStage');
    const imgEl = $('lbImg');
    let g1 = null, g2 = null, multiUsed = false;
    let lastTap = { t: 0, x: 0, y: 0 };
    let lastTouchAt = 0;
    const TWO = (e) => [e.touches[0], e.touches[1]];
    const dist2 = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

    function gStartSingle(t, moved) {
      const pan = lbzZoomed();
      g1 = { x: t.clientX, y: t.clientY, t0: performance.now(), mode: pan ? 'pan' : 'swipe', tx0: LBZ.tx, ty0: LBZ.ty, moved: !!moved, lock: '' };
      if (pan) imgEl.style.transition = 'none';
    }
    function gStartPinch(e) {
      const r = stage.getBoundingClientRect();
      const [a, b] = TWO(e);
      const mx = (a.clientX + b.clientX) / 2 - (r.left + r.width / 2);
      const my = (a.clientY + b.clientY) / 2 - (r.top + r.height / 2);
      g2 = {
        d0: Math.max(1, dist2(a, b)), s0: LBZ.scale,
        cx: (mx - LBZ.tx) / LBZ.scale, cy: (my - LBZ.ty) / LBZ.scale,
      };
      g1 = null;
    }

    stage.addEventListener('touchstart', (e) => {
      lastTouchAt = performance.now();
      if (e.target.closest('video') || e.target.closest('.lb-fallback') || e.target.closest('button')) return;
      if (!lbEl.classList.contains('open')) return;
      // v1.6: single-finger swipes stay available while the slide is still loading (pinch/double-tap still need an image)
      if (e.touches.length >= 2) {
        if (!lbzActiveImg()) return;
        multiUsed = true;
        if (state.slideTimer) stopSlideshow();
        gStartPinch(e);
        return;
      }
      if (e.touches.length === 1) {
        multiUsed = false;
        imgEl.style.transition = 'none';
        gStartSingle(e.touches[0], false);
      }
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (g2 && e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        const r = stage.getBoundingClientRect();
        const [a, b] = TWO(e);
        const d = Math.max(1, dist2(a, b));
        const s = clamp(g2.s0 * d / g2.d0, LBZ.MIN, LBZ.MAX);
        const mx = (a.clientX + b.clientX) / 2 - (r.left + r.width / 2);
        const my = (a.clientY + b.clientY) / 2 - (r.top + r.height / 2);
        LBZ.scale = s;
        LBZ.tx = mx - g2.cx * s;
        LBZ.ty = my - g2.cy * s;
        lbzClamp();
        lbzSchedule();
        return;
      }
      if (!g1 || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g1.x, dy = t.clientY - g1.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g1.moved = true;
      if (g1.mode === 'pan') {
        if (e.cancelable) e.preventDefault();
        LBZ.tx = g1.tx0 + dx; LBZ.ty = g1.ty0 + dy;
        lbzClamp();
        lbzSchedule();
        return;
      }
      // scale <= 1.02: swipe gestures (prev/next · swipe down to close) with a direction lock
      if (e.cancelable) e.preventDefault(); // keep the browser from panning/scrolling behind the lightbox
      if (!g1.lock && (Math.abs(dx) > 9 || Math.abs(dy) > 9)) {
        g1.lock = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : (Math.abs(dy) > Math.abs(dx) * 1.15 ? 'y' : '');
      }
      if (g1.lock === 'y' && dy > 0) {
        const ratio = Math.min(1, dy / 260);
        imgEl.style.transform = `translate3d(${dx * 0.25}px, ${dy}px, 0) scale(${1 - ratio * 0.14})`;
        imgEl.style.opacity = String(Math.max(0.2, 1 - ratio * 0.8));
        lbEl.style.background = `rgba(0,0,0,${(0.97 - ratio * 0.45).toFixed(2)})`;
      } else if (g1.lock === 'x') {
        imgEl.style.transform = `translate3d(${dx * 0.55}px, 0, 0)`;
      }
    }, { passive: false });

    function endSingle(t) {
      const g = g1; g1 = null;
      if (!g) return;
      const dx = t.clientX - g.x, dy = t.clientY - g.y;
      const dur = performance.now() - g.t0;
      if (g.mode === 'pan') {
        lbzClamp(); lbzApply(true);
      } else {
        imgEl.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease';
        imgEl.style.transform = ''; imgEl.style.opacity = ''; lbEl.style.background = '';
      }
      // tap / double-tap → zoom 2.5x at the tap point, or back to 1x (needs a loaded image)
      if (!g.moved && dur < 280 && !multiUsed) {
        const now = performance.now();
        if (now - lastTap.t < 340 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 44) {
          lastTap.t = 0;
          if (!lbzActiveImg()) return;
          if (state.slideTimer) stopSlideshow();
          if (lbzZoomed()) lbzReset(true);
          else lbzZoomAt(LBZ.DBL, t.clientX, t.clientY, true);
          return;
        }
        lastTap = { t: now, x: t.clientX, y: t.clientY };
        return;
      }
      if (g.mode === 'pan') return;
      if (lbzZoomed()) return;
      // v1.7: velocity-aware swipe — a quick flick (>=34px, >=0.4px/ms) or a longer drag (>=64px) navigates
      const vx = dx / Math.max(1, dur), vy = dy / Math.max(1, dur);
      const horiz = Math.abs(dx) >= Math.abs(dy);
      if (g.lock !== 'x' && dy > 80 && Math.abs(dy) > Math.abs(dx) * 1.15 && (dy > 150 || vy > 0.5)) { closeLightbox(); return; }
      if (horiz) {
        if (dx > 0 && (dx >= 64 || (dx >= 34 && vx >= 0.4))) lbStep(-1);
        else if (dx < 0 && (-dx >= 64 || (-dx >= 34 && vx <= -0.4))) lbStep(1);
      }
    }

    stage.addEventListener('touchend', (e) => {
      if (e.touches.length >= 2) return;
      if (g2 && e.touches.length < 2) {
        g2 = null;
        if (LBZ.scale < 1.12) lbzReset(true);
        else { lbzClamp(); lbzApply(true); }
        if (e.touches.length === 1) gStartSingle(e.touches[0], true);
        return;
      }
      if (e.touches.length === 0 && g1) endSingle(e.changedTouches[0]);
    }, { passive: true });
    stage.addEventListener('touchcancel', () => {
      g1 = null; g2 = null;
      if (!lbzZoomed()) { imgEl.style.transform = ''; imgEl.style.opacity = ''; lbEl.style.background = ''; }
      else { lbzClamp(); lbzApply(true); }
    }, { passive: true });

    // desktop double-click zoom (ignore the synthetic dblclick Chrome may fire right after a touch double-tap)
    stage.addEventListener('dblclick', (e) => {
      if (performance.now() - lastTouchAt < 900) return;
      if (e.target.closest('video') || e.target.closest('.lb-fallback') || e.target.closest('button')) return;
      if (!lbzActiveImg()) return;
      if (state.slideTimer) stopSlideshow();
      if (lbzZoomed()) lbzReset(true);
      else lbzZoomAt(LBZ.DBL, e.clientX, e.clientY, true);
    });

    // v1.7: trackpad horizontal swipe / shift-wheel moves prev · next (throttled, ignored while zoomed)
    let wheelAcc = 0, wheelLast = 0, wheelBlockUntil = 0;
    stage.addEventListener('wheel', (e) => {
      if (!lbEl.classList.contains('open')) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!d) return;
      if (e.cancelable) e.preventDefault();
      if (lbzZoomed()) return;
      const now = performance.now();
      if (now < wheelBlockUntil) { wheelAcc = 0; return; }
      if (now - wheelLast > 280) wheelAcc = 0;
      wheelLast = now;
      wheelAcc += d;
      if (Math.abs(wheelAcc) >= 55) {
        const dir = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0; wheelBlockUntil = now + 320;
        lbStep(dir);
      }
    }, { passive: false });

    window.addEventListener('pagehide', () => {
      try { if (lbAbort) lbAbort.abort(); if (lbBlobUrl) URL.revokeObjectURL(lbBlobUrl); lbBlobUrl = ''; } catch (_) {}
    });

    // Android back-swipe guard: push a guard entry, close overlays first, double-back to exit
    try { history.pushState({ mochaGuard: 1 }, ''); } catch (_) {}
    window.addEventListener('popstate', () => {
      if (closeTopOverlay()) { try { history.pushState({ mochaGuard: 1 }, ''); } catch (_) {} return; }
      if (exitArmedAt && Date.now() - exitArmedAt < 2000) {
        exitArmedAt = 0;
        try { history.back(); } catch (_) {}
        return;
      }
      exitArmedAt = Date.now();
      toast('한 번 더 뒤로가면 나가요', 2000);
      try { history.pushState({ mochaGuard: 1 }, ''); } catch (_) {}
    });

    // PWA install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      window.__mochaInstallPrompt = e;
      const b = $('installBtn');
      if (b) b.style.display = '';
    });
    const ib = $('installBtn');
    if (ib) ib.onclick = async () => {
      const p = window.__mochaInstallPrompt;
      if (!p) return;
      p.prompt();
      try { await p.userChoice; } catch (_) {}
      window.__mochaInstallPrompt = null;
      ib.style.display = 'none';
    };
  }

  async function reloadIndex(showToast) {
    closeSheet('settingsSheet');
    Index.manifest = null; Index.mem.clear(); Index.files.clear(); Index.expected.clear(); Index.manifestMd5 = ''; Index.manifestReused = false;
    Index.made = null; Index.madeItems = null;
    INS.data = null; INS.md5 = ''; INS.error = ''; INS.busy = false;
    Tags.reset();
    scrollMem.clear(); pendingScroll = null;
    if (state.random.active) leaveRandomForNav();
    state.allLoaded = false; state.allItems = null; state.contextKey = '';
    state.searchMode = false; state.q = '';
    homeBuilt = false;
    if (!Auth.valid()) { showGate('auth'); return; }
    try {
      showGate('loading', '인덱스를 다시 불러오는 중…');
      await Index.init((stage, got, total) => {
        if (stage === 'discover') setGateProgress(false, "'앱인덱스' 폴더를 찾는 중…");
        else if (stage === 'manifest') setGateProgress(true, '비공개 인덱스(manifest)를 내려받는 중…');
        else if (stage === 'manifest-progress') {
          const f = total ? clamp(got / total, 0, 1) : 0;
          setGateProgress(!total, `비공개 인덱스를 내려받는 중… ${total ? Math.round(f * 100) + '% · ' : ''}${fmtMB(got)}${total ? ' / ' + fmtMB(total) : ''}`);
          if (total) { $('gateFill').classList.remove('indet'); $('gateFill').style.width = Math.round(f * 100) + '%'; }
        }
        else if (stage === 'manifest-cached') setGateProgress(false, '캐시된 인덱스 확인 중…');
      });
      hideGate();
      state.initialized = true;
      initUIFromManifest();
      await Index.loadMadeData();
      scheduleTagsLoad();
      if (state.tab === 'library') { state.contextKey = ''; await ensureContext(); }
      else goHome({ animate: false });
      updateSettingsStatus();
      checkSessionBanner();
      updateOnlineBanner();
      const st = Index.syncStats;
      if (showToast) {
        const syncTxt = st ? ` — 재사용 ${st.reused}개 · 갱신 ${st.updated + st.fresh}개` + (st.removed ? ` · 정리 ${st.removed}개` : '') : '';
        toast('인덱스를 새로 불러왔어요' + syncTxt, 3200);
      }
    } catch (e) {
      if (e instanceof AuthError) { onAuthLost(); return; }
      showGate('error', errMessage(e));
    }
  }

  /* ───────────────────────────── service worker + auto update (v1.4) ───────────────────────────── */
  const SWUpdate = { supported: ('serviceWorker' in navigator), reg: null, hadController: false, reloading: false, pending: false, lastCheck: 0, lastFound: false, ready: false, waitingWorker: null, tapped: false, readyAt: 0 };
  try { SWUpdate.hadController = !!navigator.serviceWorker.controller; } catch (_) {}

  function swStateText() {
    const el = $('swStateTxt'); if (!el) return;
    if (!SWUpdate.supported) { el.textContent = '지원 안 함'; return; }
    if (SWUpdate.reloading) { el.textContent = '새 버전으로 새로고침 중…'; return; }
    if (SWUpdate.ready) { el.textContent = '새 버전 준비됨 — 위 배너의 지금 새로고침 1탭'; return; }
    if (SWUpdate.pending) { el.textContent = '새 버전 대기 중 (보던 화면 닫으면 적용)'; return; }
    if (SWUpdate.reg && SWUpdate.reg.active) el.textContent = '활성 ✓ · 앱 v' + APP_VERSION + ' · 자동 감지 중';
    else el.textContent = SWUpdate.reg ? '등록 중…' : '확인 중…';
  }
  // v2.0: PWA update banner — a waiting service worker raises a one-tap reload banner instead of reloading abruptly.
  function showUpdateBanner(ver) {
    SWUpdate.ready = true; SWUpdate.readyAt = Date.now(); SWUpdate.lastFound = true;
    const b = $('updateBanner'), t = $('updateTxt');
    if (t) t.textContent = '✨ 새 버전' + (ver ? ' v' + ver : '') + '이 준비됐어요';
    if (b) b.classList.add('show');
    document.body.classList.add('update-on');
    swStateText();
  }
  function hideUpdateBanner() {
    const b = $('updateBanner'); if (b) b.classList.remove('show');
    document.body.classList.remove('update-on');
  }
  function applyUpdateNow() {
    if (SWUpdate.reloading) return;
    SWUpdate.tapped = true;
    const w = SWUpdate.waitingWorker || (SWUpdate.reg && SWUpdate.reg.waiting);
    if (w) {
      try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
      // safety net: if controllerchange does not arrive (e.g. worker already activating), reload once anyway
      setTimeout(() => { if (!SWUpdate.reloading) swApplyReload(); }, 1600);
    } else swApplyReload();
  }

  function swCanReloadNow() {
    if (DL.running) return false;
    const lb = $('lightbox');
    if (lb && lb.classList.contains('open')) return false;
    if (state.selectMode) return false;
    if (document.querySelector('.sheet-backdrop.open')) return false;
    return true;
  }

  function swApplyReload() {
    if (SWUpdate.reloading) return;
    let last = 0; try { last = Number(sessionStorage.getItem('mocha.swReloadAt') || '0'); } catch (_) {}
    if (Date.now() - last < 12000) return; // loop guard: never auto-reload twice within 12s
    SWUpdate.reloading = true;
    try { sessionStorage.setItem('mocha.swReloadAt', String(Date.now())); } catch (_) {}
    swStateText();
    toast('✨ 새 버전으로 업데이트 중…', 1800);
    setTimeout(() => { try { location.reload(); } catch (_) {} }, 380);
  }

  function swTryApplyPending() {
    if (SWUpdate.ready && !SWUpdate.reloading && !SWUpdate.pending) {
      // the user has seen the update banner and came back to the app: safe moment → apply it for them
      if (Date.now() - SWUpdate.readyAt > 6000 && swCanReloadNow()) applyUpdateNow();
      return;
    }
    if (!SWUpdate.pending) return;
    if (!swCanReloadNow()) return;
    SWUpdate.pending = false;
    swApplyReload();
  }

  function swCheckUpdate(force) {
    const reg = SWUpdate.reg; if (!reg) return;
    if (navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - SWUpdate.lastCheck < 45000) return;
    SWUpdate.lastCheck = now;
    try { const p = reg.update(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
  }

  if (SWUpdate.supported && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
        SWUpdate.reg = reg;
        SWUpdate.hadController = !!navigator.serviceWorker.controller;
        swStateText();
        if (reg.waiting) { SWUpdate.waitingWorker = reg.waiting; showUpdateBanner(''); }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              // v2.0: raise the one-tap update banner; the banner button posts SKIP_WAITING and reloads once
              SWUpdate.waitingWorker = nw;
              showUpdateBanner('');
            }
          });
        });
        swCheckUpdate(true);
        setTimeout(() => swCheckUpdate(false), 2500);
      } catch (_) { swStateText(); }
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!SWUpdate.hadController) {
        // First install: clients.claim() only — no reload needed
        SWUpdate.hadController = true;
        swStateText();
        return;
      }
      swStateText();
      if (SWUpdate.tapped || SWUpdate.pending || swCanReloadNow()) { SWUpdate.pending = false; swApplyReload(); }
      else {
        SWUpdate.pending = true;
        swStateText();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        swCheckUpdate(false);
        checkSessionBanner();
        swTryApplyPending();
      }
    });
    window.addEventListener('focus', () => { swCheckUpdate(false); swTryApplyPending(); });
    window.addEventListener('online', () => { swCheckUpdate(false); });

    // one-time confirmation right after the auto-update reload
    try {
      const at = Number(sessionStorage.getItem('mocha.swReloadAt') || '0');
      if (at && Date.now() - at < 15000) {
        sessionStorage.removeItem('mocha.swReloadAt');
        setTimeout(() => toast('✨ 새 버전(v' + APP_VERSION + ')으로 업데이트됐어요', 2400), 600);
      }
    } catch (_) {}
  }

  async function forceRefresh() {
    if (window.__mgForceBusy) return;
    hideUpdateBanner(); SWUpdate.ready = false;
    window.__mgForceBusy = true;
    const btn = $('forceRefreshBtn');
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '캐시 비우는 중…'; }
    try {
      // 1) check sw.js for a newer version right now
      try { if (SWUpdate.reg) await SWUpdate.reg.update(); } catch (_) {}
      // 2) delete the app-shell caches (service worker Cache Storage) — the private index in IndexedDB stays
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => k.indexOf('mg-pwa-') === 0).map((k) => caches.delete(k)));
        }
      } catch (_) {}
      // 3) let any waiting worker take over, then reload once with a cache-busting URL
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const r of regs) { if (r.waiting) { try { r.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {} } }
      } catch (_) {}
      toast('캐시를 비우고 새 버전으로 새로고침해요…', 1600);
      try { sessionStorage.setItem('mocha.swReloadAt', String(Date.now())); } catch (_) {}
      setTimeout(() => {
        try {
          const u = new URL(location.href);
          u.searchParams.set('v', APP_VERSION);
          u.searchParams.set('r', String(Date.now()));
          location.replace(u.toString());
        } catch (_) { location.reload(); }
      }, 420);
    } catch (e) {
      window.__mgForceBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = old || '강제 새로고침 (캐시 초기화)'; }
      toast('새로고침에 실패했어요: ' + ((e && e.message) || e), 3000);
    }
  }

  /* ───────────────────────────── go ───────────────────────────── */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // small debug surface (client-side only)
  window.__MG = { state, Index, Auth, Thumb, CFG, classifySource, mediaType, sizedThumb, tupleToItem, ensureContext, recompute, runSearch, startApp, goHome, renderHome, openGroup, quickAction, switchTab, checkSessionBanner, swCheckUpdate, forceRefresh, SWUpdate, closeTopOverlay,
    // v1.5 additions (also used by the automated browser checks)
    LBZ, lbzZoomAt, lbzReset, lbStep, startRandomFeed, extendRandomFeed, leaveRandomForNav, validateFavsBackup, mergeFavsInto, favsBackupPayload, batchFavs, reloadIndex, openLightbox, closeLightbox, paintLoad, fmtMB,
    // v1.6 additions
    isMadeItem, isMadeTuple, isMadeCol, switchScope, openMade, renderScopeRow, applyDeckScope, centerActiveChip,
    archiveTotal, madeTotal, archiveKinds, madeKinds, archiveBytes, madeBytes, groupArchiveCount, groupMadeCount, archiveSources,
    openStats, setLightboxLock, renderCollections, exitSearchMode, loadMadeItems: () => Index.loadMadeItems(),
    // v1.7 additions
    openInsights, renderInsights, loadInsights, INS, resetFilters, renderActiveFilters, renderPresetStrip,
    selectAllRendered, clearSelection, updateSelSummary, selSizeBytes, updateOnlineBanner, saveScrollNow, restoreScrollFor,
    viewScrollKey, scrollMem, isBigItem, timeCutoffFor, favIds, closeSheet,
    mediaDateOf, itemMediaDate, cmpMediaNewest, cmpMediaOldest, setSort, openSortMenu, openDensityMenu, openAspectMenu,
    jumpToMonth, computeMonthBuckets, updateMonthJumpActive, showSameDayFromLightbox, renderMonthJump, fmtTileSize, renderGridFrom, fmtSizeDec,
    // v1.8 additions — 단체 multi-member tags
    Tags, renderTagRow, openTagSheet, renderTagSheetOptions, renderLightboxTags, jumpToTagMember, onTagsReady, tagViewContext,
    tagFilterActive, includeGroupActive, groupTagMemberCounts, scheduleTagsLoad, isRealMemberName,
    // v1.9 additions
    openScopeMenu, syncDeckMore, svSyncClear,
    // v1.9.1 additions — thumbnail URLs, bounded image loader, preview layer
    ImgLoader, thumbBase, thumbWith, thumbFitUrl, thumbCropUrl, thumbUrlCandidates, driveThumbFallback, thumbDpr, quantizeThumbPx,
    tileThumbBox, coverThumbBox, probeThumbUrl, paintTileImage, paintCardImage, renderGridEmptyLoading, prefetchNeighbors, showPhoto,
    LB_PREVIEW_W, clearLbWarm,
    // v2.0 additions — search tab, quality/period filters, timeline, scrubber, virtual window, update banner, flip
    renderSearchView, svRun, svClearFilters, svMenuGrp, svMenuMem, svMenuSrc, svMenuKind, svMenuPeriod, svMenuQual, svApplyToState, svActiveList,
    is2KName, is4KName, matchQuality, mediaCutoffFor, mediaRangeLabel, qualityLabel, DOW_KO,
    renderScrubber, syncScrubVisibility, updateScrubActive, scrubSetIndex, scrubIndexFromY, beginScrub: (i) => scrubSetIndex(i, true),
    TileWindow, dehydrateTile, hydrateTile, fillTile, makeTile,
    showUpdateBanner, hideUpdateBanner, applyUpdateNow, lbFlipFrom, onWindowScroll, syncAlbumSeg, setActiveDock, showView, setDeckMode,
    svGetState: () => state.sv };
})();
