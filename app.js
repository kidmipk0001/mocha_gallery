/*!
 * 모카 갤러리 PWA (Mocha Gallery PWA) v1.4.0
 * - Zero personal data in the app shell: the private index lives in Google Drive (`모카/앱인덱스`)
 *   and is read only with the user's own OAuth token (scope: drive.readonly).
 * - Direct Drive API v3 access: thumbnails via files.list(thumbnailLink), originals via files.get?alt=media.
 * - Chrome Android friendly: individual original downloads to Download/, real GIF/WebP/MP4 playback,
 *   back-swipe guard, IndexedDB cache for index chunks + thumbnail URLs.
 * - v1.4: Home landing screen, one-tap reconnect banner with login_hint, service worker auto-update.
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

  const APP_VERSION = '1.4.0';
  const DRIVE_API = 'https://www.googleapis.com/drive/v3';
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  const MAX_INLINE_BYTES = 80 * 1024 * 1024; // videos larger than 80MB open in Drive instead of in-app blob
  const PAGE = 60;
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
    return { get, put, del, clear, keys, bulkPut };
  })();

  /* ───────────────────────────── Auth (Google Identity Services token client) ───────────────────────────── */
  class AuthError extends Error {
    constructor(msg) { super(msg || '로그인이 필요해요'); this.name = 'AuthError'; }
  }
  const Auth = {
    token: '', exp: 0, email: '', pending: null,
    restore() {
      try {
        const s = JSON.parse(localStorage.getItem(LS.token) || sessionStorage.getItem(LS.token) || 'null');
        if (s && s.token && s.exp && s.exp > Date.now() + 5000) { this.token = s.token; this.exp = s.exp; }
      } catch (_) {}
      this.email = CFG.loginHint || '';
    },
    persist() {
      try {
        localStorage.setItem(LS.token, JSON.stringify({ token: this.token, exp: this.exp }));
        sessionStorage.removeItem(LS.token);
      } catch (_) {}
    },
    invalidate() {
      this.token = ''; this.exp = 0; this.email = '';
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
    async login(prompt) {
      const cid = CFG.clientId;
      if (!cid) throw new Error('client_id_missing');
      if (this.pending) return this.pending;
      const run = () => new Promise((resolve, reject) => {
        let settled = false;
        const done = (fn, v) => { if (settled) return; settled = true; Auth.pending = null; fn(v); };
        try {
          const client = window.google.accounts.oauth2.initTokenClient({
            client_id: cid,
            scope: SCOPE,
            callback: (resp) => {
              if (!resp || resp.error) { done(reject, new Error((resp && (resp.error_description || resp.error)) || 'token_error')); return; }
              Auth.token = resp.access_token;
              Auth.exp = Date.now() + ((parseInt(resp.expires_in, 10) || 3600) * 1000) - 60000;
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

  async function driveFetchBlob(fileId, opts) {
    opts = opts || {};
    const res = await authFetch(`${DRIVE_API}/files/${enc(fileId)}?alt=media&supportsAllDrives=true`, { signal: opts.signal });
    if (!res.ok) throw new Error('drive_media_' + res.status);
    const len = parseInt(res.headers.get('content-length') || '0', 10) || Number(opts.expectedSize) || 0;
    if (!res.body || typeof res.body.getReader !== 'function') {
      const b = await res.blob();
      if (opts.onProgress) opts.onProgress(b.size, len || b.size);
      return b;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      chunks.push(step.value);
      got += step.value.length;
      if (opts.onProgress) opts.onProgress(got, len);
    }
    if (opts.onProgress) opts.onProgress(got, len || got);
    const type = res.headers.get('content-type') || 'application/octet-stream';
    return new Blob(chunks, { type });
  }

  async function driveAbout() {
    const res = await authFetch(`${DRIVE_API}/about?fields=user(emailAddress)`);
    if (!res.ok) return null;
    const d = await res.json();
    return (d && d.user) || null;
  }

  /* ───────────────────────────── Index service ───────────────────────────── */
  const Index = {
    manifest: null, folderId: '', mode: 'drive', source: '',
    files: new Map(), version: '', mem: new Map(), MEM_MAX: 1,
    indexFileName: 'manifest.json',

    async init(onStatus) {
      this.mode = CFG.indexMode;
      this.mem.clear();
      this.files.clear();
      if (this.mode === 'local') {
        const res = await fetch('data/manifest.json', { cache: 'no-store' });
        if (!res.ok) throw new Error('local_index_missing');
        this.manifest = await res.json();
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
            if (onStatus) onStatus('manifest');
            const blob = await driveFetchBlob(mf.id, { expectedSize: mf.size });
            this.manifest = JSON.parse(await blob.text());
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
      try {
        const prev = await IDB.get('meta', 'indexInfo');
        if (prev && prev.version && prev.version !== this.version) {
          const ks = await IDB.keys('chunks');
          for (const k of ks) await IDB.del('chunks', k);
        }
        await IDB.put('meta', 'indexInfo', { version: this.version, folderId: this.folderId, mode: this.mode, ts: Date.now() });
      } catch (_) {}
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
      if (this.mem.has(name)) {
        const v = this.mem.get(name); this.mem.delete(name); this.mem.set(name, v); return v;
      }
      const key = this.version + ':' + name;
      let blob = null;
      try { const rec = await IDB.get('chunks', key); if (rec && rec.blob) blob = rec.blob; } catch (_) {}
      if (!blob) {
        if (this.mode === 'local') {
          const res = await fetch('data/' + name);
          if (!res.ok) throw new Error('chunk_http_' + res.status + ' ' + name);
          blob = await res.blob();
          if (onProgress) onProgress(1, 1);
        } else {
          const f = this.files.get(name);
          if (!f) throw new Error('chunk_missing ' + name);
          blob = await driveFetchBlob(f.id, { onProgress, expectedSize: parseInt(f.size || '0', 10) || 0 });
        }
        IDB.put('chunks', key, { blob, ts: Date.now() }).catch(() => {});
      }
      const json = JSON.parse(await blob.text());
      this.mem.set(name, json);
      while (this.mem.size > this.MEM_MAX) { const first = this.mem.keys().next().value; this.mem.delete(first); }
      return json;
    },

    async clearChunkCache() {
      await IDB.clear('chunks').catch(() => {});
      this.mem.clear();
    },
  };

  /* ───────────────────────────── Thumbnail URL service (IndexedDB cached) ───────────────────────────── */
  const THUMB_TTL = 6 * 3600 * 1000;
  const Thumb = {
    urlMem: new Map(), pend: new Map(), folderMem: new Map(), folderPend: new Map(),
    queue: [], active: 0, MAX_FETCH: 3,
    url(fid) { return this.urlMem.get(fid) || ''; },
    reset() { this.urlMem.clear(); this.pend.clear(); this.folderMem.clear(); this.folderPend.clear(); this.queue.length = 0; },

    async get(fid, parent, force) {
      if (!force && this.urlMem.has(fid)) return this.urlMem.get(fid);
      if (this.pend.has(fid)) return this.pend.get(fid);
      const p = (async () => {
        try {
          let rec = null;
          if (!force) { try { rec = await IDB.get('thumbs', fid); } catch (_) {} }
          if (rec && rec.u && (Date.now() - (rec.t || 0)) < THUMB_TTL) { this.urlMem.set(fid, rec.u); return rec.u; }
          if (parent) {
            const err = await this.ensureFolder(parent, force || !!rec);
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
      const files = await driveListAll(`'${parent}' in parents and trashed=false`, { fields: 'nextPageToken,files(id,thumbnailLink)', pageSize: 1000, maxPages: 25 });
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

  function sizedThumb(link, size) {
    if (!link) return '';
    const out = link.replace(/=s\d+([^=]*)$/, '=s' + size + '$1');
    return out !== link ? out : link + '=s' + size;
  }

  /* ───────────────────────────── item model ───────────────────────────── */
  // tuple: [id, parent, mem, kind, name, size, dt, ver, col, (grp in collection chunks)]
  function tupleToItem(t, grp) {
    return {
      id: t[0], parent: t[1], mem: t[2], kind: t[3], name: t[4], size: t[5], dt: t[6], ver: t[7] || '', col: t[8] || '',
      grp: grp || t[9] || '',
    };
  }
  function slimItem(it) {
    return { id: it.id, parent: it.parent, grp: it.grp, mem: it.mem, kind: it.kind, name: it.name, size: it.size, dt: it.dt, ver: it.ver || '', col: it.col || '' };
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
  function classifySource(name) {
    const parts = String(name || '').split('_');
    const tok = parts.length > 2 ? parts[2] : '';
    const low = String(name || '').toLowerCase();
    if (tok === '디시' || tok.slice(-1) === '갤') return '디시';
    if (tok === '인스타') return '인스타';
    if (tok === 'kpopping') return 'kpopping';
    if (tok === '틱톡') return '틱톡';
    if (tok.indexOf('홈마') >= 0) return '홈마';
    if (tok.indexOf('X') >= 0 || tok.toLowerCase().indexOf('twt') >= 0) return 'X';
    if (tok.indexOf('유튜브') >= 0 || tok.indexOf('쇼츠') >= 0 || low.indexOf('youtube') >= 0) return '유튜브';
    if (tok.indexOf('티스토리') >= 0 || low.indexOf('tistory') >= 0) return '티스토리';
    if (tok.indexOf('디시') >= 0) return '디시';
    if (tok.indexOf('인스타') >= 0) return '인스타';
    if (tok.indexOf('유튜브') >= 0 || tok.indexOf('쇼츠') >= 0) return '유튜브';
    if (low.indexOf('kpopping') >= 0) return 'kpopping';
    if (tok.indexOf('틱톡') >= 0 || low.indexOf('tiktok') >= 0) return '틱톡';
    return '기타';
  }

  /* ───────────────────────────── state ───────────────────────────── */
  const SORTS = [
    { key: 'newest', label: '최신순' },
    { key: 'largest', label: '고용량순' },
    { key: 'oldest', label: '오래된순' },
    { key: 'random', label: '셔플' },
  ];
  const VERS = [
    { key: '', label: '전체' },
    { key: 'v2', label: 'v2' },
    { key: 'solo', label: '단독' },
  ];

  const prefs = loadPrefs();
  const state = {
    tab: 'home',
    grp: '', mem: '', kind: '사진', src: '', ver: '', col: '',
    hideV1: prefs.hideV1 !== false,
    sort: 'newest',
    cols: clamp(Number(prefs.cols) || 3, 3, 5),
    square: !!prefs.square,
    hd: !!prefs.hd,
    searchMode: false, q: '', searchRun: 0,
    base: [], list: [], total: 0, rendered: 0,
    contextKey: '', allLoaded: false, allItems: null,
    loadSeq: 0, initialized: false,
    allContextChosen: false, preSearch: null,
    selectMode: false, selected: new Set(),
    lbIdx: -1, slideTimer: null,
    ctxItem: null, ctxIdx: -1,
  };
  let slideSeq = 0;
  let lbAbort = null;
  let lbBlobUrl = '';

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
  function hideLoadBar() { const b = $('loadBar'); if (b) b.classList.add('hidden'); }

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
        await Index.init((stage) => {
          if (stage === 'discover') setGateProgress(false, "'앱인덱스' 폴더를 찾는 중…");
          else if (stage === 'manifest') setGateProgress(true, '비공개 인덱스를 내려받는 중…');
        });
      }
      hideGate();
      initUIFromManifest();
      // v1.4: the app always opens on the Home screen (never a restored last view / featured member)
      goHome({ animate: !state.initializedOnce });
      state.initializedOnce = true;
      updateAuthUI();
      updateSettingsStatus();
      checkSessionBanner();
      if (!state.sessionTimer) state.sessionTimer = setInterval(checkSessionBanner, 20000);
    } catch (e) {
      if (e instanceof AuthError) { onAuthLost(); return; }
      showGate('error', errMessage(e));
    }
  }

  function initUIFromManifest() {
    const m = Index.manifest;
    $('totalSub').textContent = `총 ${fmtNum(m.total)}건 · ${m.totalGB}GB · 사진 ${fmtNum(m.kinds['사진'])} · 움짤 ${fmtNum(m.kinds['움짤'])} · 영상 ${fmtNum(m.kinds['영상'])}`;
    // v1.4: do NOT restore lastView and do NOT auto-open featured[0]/groups[0].
    // The Home screen is the entry point and library context starts empty until the user picks a group/chip.
    state.initialized = true;
    syncKindSeg();
    renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip();
    syncSortBtn(); syncAspectBtn(); syncDensityBtn(); syncV1Toggle();
    $('densityBtn').textContent = state.cols + '열';
    $('aspectBtn').textContent = state.square ? '1:1' : '3:4';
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

  async function loadGroupItems(group, onProgress) {
    const items = [];
    if (!group.parts || !group.parts.length) {
      const d = await Index.getChunk('g_' + group.slug + '.json', onProgress);
      for (const t of d.items) items.push(tupleToItem(t, group.g));
      return items;
    }
    for (let i = 0; i < group.parts.length; i++) {
      const part = group.parts[i];
      const d = await Index.getChunk(part.f, (got, total) => {
        if (onProgress) onProgress(i, group.parts.length, got, total || part.b || 0);
      });
      for (let j = 0; j < d.items.length; j++) items.push(tupleToItem(d.items[j], group.g));
    }
    return items;
  }

  async function ensureContext() {
    const m = manifestRef();
    if (!m) return;
    const seq = ++state.loadSeq;

    if (state.tab === 'favs') {
      hideLoadBar();
      state.contextKey = 'favs';
      state.base = Object.values(getFavs()).reverse();
      recompute();
      return;
    }
    if (state.searchMode) { recompute(); return; }

    if (state.grp) {
      const g = currentGroup();
      if (!g) { state.grp = ''; return ensureContext(); }
      const key = 'g:' + g.slug;
      if (state.contextKey !== key) {
        state.contextKey = key;
        state.base = []; state.list = []; state.total = 0; state.rendered = 0;
        updateTitle(); renderGridEmptyLoading('인덱스를 불러오는 중…');
        showLoadBar(true, `‘${g.g}’ 인덱스 불러오는 중…`);
        try {
          const items = await loadGroupItems(g, (i, n, got, total) => {
            if (seq !== state.loadSeq) return;
            const frac = n ? (i + (total ? clamp(got / total, 0, 1) : 0)) / n : 0;
            setLoadFrac(frac);
            $('loadTxt').textContent = `‘${g.g}’ 인덱스 불러오는 중… ${Math.round(frac * 100)}%`;
          });
          if (seq !== state.loadSeq) return;
          state.base = items;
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
        state.base = []; state.list = []; state.total = 0; state.rendered = 0;
        updateTitle(); renderGridEmptyLoading('컬렉션을 불러오는 중…');
        showLoadBar(true, `컬렉션 ‘${c.label}’ 불러오는 중…`);
        try {
          const d = await Index.getChunk(c.f);
          if (seq !== state.loadSeq) return;
          state.base = d.items.map((t) => tupleToItem(t, t[9] || ''));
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
      hideLoadBar();
      recompute();
      return;
    }
    await loadAllItems(seq);
  }

  async function loadAllItems(seq) {
    const m = manifestRef();
    const all = [];
    let totalParts = 0;
    m.groups.forEach((g) => { totalParts += (g.parts && g.parts.length) || 1; });
    let doneParts = 0;
    state.contextKey = 'all';
    state.base = []; state.list = []; state.total = 0; state.rendered = 0;
    updateTitle(); renderGridEmptyLoading('전체 인덱스를 불러오는 중…');
    showLoadBar(true, '전체 인덱스 불러오는 중…');
    try {
      for (const g of m.groups) {
        const parts = (g.parts && g.parts.length) ? g.parts : [{ f: 'g_' + g.slug + '.json', n: g.n, b: 0 }];
        for (const part of parts) {
          if (seq !== state.loadSeq) return;
          const d = await Index.getChunk(part.f, (got, total) => {
            if (seq !== state.loadSeq) return;
            const frac = (doneParts + (total ? clamp(got / total, 0, 1) : 0)) / totalParts;
            setLoadFrac(frac);
            $('loadTxt').textContent = `전체 인덱스 불러오는 중… ${Math.round(frac * 100)}% (${g.g})`;
          });
          for (let j = 0; j < d.items.length; j++) all.push(tupleToItem(d.items[j], g.g));
          doneParts++;
        }
      }
      if (seq !== state.loadSeq) return;
      state.allItems = all; state.allLoaded = true; state.base = all;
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
  function recompute() {
    const m = manifestRef();
    if (!m) return;
    const q = state.searchMode ? state.q.trim().toLowerCase() : '';
    const favMode = state.tab === 'favs';
    const hideV1 = !favMode && state.hideV1 && state.ver !== 'v1' && state.col !== 'made_v1';
    const src = favMode ? '' : state.src;
    const arr = [];
    const base = state.base;
    for (let i = 0; i < base.length; i++) {
      const it = base[i];
      if (!favMode) {
        if (state.col && it.col !== state.col) continue;
        if (state.grp && it.grp !== state.grp) continue;
        if (state.mem && it.mem !== state.mem) continue;
        if (state.ver && it.ver !== state.ver) continue;
      }
      if (state.kind && it.kind !== state.kind) continue;
      if (hideV1 && it.ver === 'v1') continue;
      if (src && classifySource(it.name) !== src) continue;
      if (q) {
        const nm = it.name.toLowerCase();
        if (nm.indexOf(q) < 0 && (it.mem || '').toLowerCase().indexOf(q) < 0 && (it.grp || '').toLowerCase().indexOf(q) < 0) continue;
      }
      arr.push(it);
    }
    if (state.sort === 'largest') arr.sort((a, b) => (b.size || 0) - (a.size || 0));
    else if (state.sort === 'oldest') arr.sort((a, b) => a.dt < b.dt ? -1 : a.dt > b.dt ? 1 : (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    else if (state.sort === 'random') {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    } else {
      arr.sort((a, b) => a.dt > b.dt ? -1 : a.dt < b.dt ? 1 : (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    }
    state.list = arr;
    state.total = arr.length;
    state.rendered = 0;
    updateTitle();
    renderGrid(true);
  }

  function updateTitle() {
    const el = $('sectionTitle');
    let title = '';
    if (state.tab === 'favs') title = '하트 보관함';
    else if (state.searchMode) title = '“' + state.q + '” 검색';
    else {
      const parts = [];
      if (state.col) { const c = currentCollection(); parts.push(c ? c.label : state.col); }
      if (state.grp && state.mem) parts.push(state.grp + ' · ' + state.mem);
      else if (state.grp) parts.push(state.col ? state.grp : state.grp + ' 전체');
      else if (!state.col) parts.push('전체 보관함');
      title = parts.join(' · ');
    }
    if (state.src) title += ' · #' + state.src;
    if (state.ver) title += ' · ' + (state.ver === 'solo' ? '단독' : state.ver);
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
    $('sectionCount').textContent = fmtNum(state.total) + '개';
    updateHero();
  }

  /* ───────────────────────────── hero ───────────────────────────── */
  let heroSeq = 0;
  function heroKey() { return 'hero_' + (state.grp || 'all') + '_' + (state.mem || 'all'); }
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
    if (state.col) { const c = currentCollection(); title = c ? c.label : state.col; }
    else if (state.grp && state.mem) title = state.grp + ' · ' + state.mem;
    else if (state.grp) title = state.grp;
    $('heroTitle').textContent = title;
    $('heroSub').textContent = fmtNum(state.total) + ' items';
    const pinned = getHeroPin();
    const feat = state.mem ? (m.featured || []).find((f) => f.g === state.grp && (f.m || '') === state.mem) : null;
    const grpObj = state.grp ? m.groups.find((g) => g.g === state.grp) : null;
    const colObj = state.col ? currentCollection() : null;
    let coverId = '', coverP = '';
    if (pinned) { coverId = pinned.id; coverP = pinned.parent || ''; }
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
      if (seq !== heroSeq) return;
      if (!u) return;
      const url = sizedThumb(u, 1080);
      const probe = new Image();
      probe.onload = () => { if (seq !== heroSeq || bg.dataset.fid !== coverId) return; bg.src = url; bg.classList.add('loaded'); };
      probe.onerror = () => { Thumb.get(coverId, coverP, true).then((u2) => { if (seq !== heroSeq || !u2) return; bg.src = sizedThumb(u2, 1080); bg.classList.add('loaded'); }).catch(() => {}); };
      probe.src = url;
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

  function renderGroupStrip() {
    const strip = $('groupStrip');
    strip.textContent = '';
    const m = manifestRef(); if (!m) return;
    strip.appendChild(chip2l('전체', fmtNum(m.total), !state.grp && !state.searchMode, () => {
      if (state.searchMode) exitSearchMode(false);
      state.tab = 'library'; state.allContextChosen = true; state.grp = ''; state.mem = ''; state.q = ''; state.col = '';
      showView('library'); setActiveDock('library');
      renderGroupStrip(); renderMemberStrip(); ensureContext();
    }));
    for (const g of m.groups) {
      strip.appendChild(chip2l(g.g, fmtNum(g.n), state.grp === g.g && !state.searchMode, () => {
        if (state.searchMode) exitSearchMode(false);
        state.tab = 'library'; state.allContextChosen = false; state.grp = g.g; state.mem = ''; state.col = '';
        showView('library'); setActiveDock('library');
        renderGroupStrip(); renderMemberStrip(); ensureContext();
      }));
    }
  }

  function renderMemberStrip() {
    const row = $('memberRow'), strip = $('memberStrip');
    const g = state.grp ? currentGroup() : null;
    if (!g || state.tab === 'favs' || state.searchMode) { row.classList.add('hidden'); strip.textContent = ''; return; }
    const mems = g.mem || [];
    if (!mems.length) { row.classList.add('hidden'); return; }
    row.classList.remove('hidden');
    strip.textContent = '';
    strip.appendChild(chip2l('전체', 'ALL', !state.mem, () => {
      state.mem = ''; renderMemberStrip(); renderGroupStrip(); ensureContext();
    }));
    for (const pair of mems) {
      const mem = pair[0], cnt = pair[1];
      strip.appendChild(chip2l(mem, fmtNum(cnt), state.mem === mem, () => {
        state.mem = mem; renderMemberStrip(); renderGroupStrip(); ensureContext();
      }));
    }
  }

  function renderSourceStrip() {
    const strip = $('sourceStrip');
    strip.textContent = '';
    const m = manifestRef(); if (!m) return;
    const mk = (label, key) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip src-chip' + (state.src === key ? ' active' : '');
      b.textContent = label;
      b.onclick = () => { state.src = key; renderSourceStrip(); recompute(); };
      return b;
    };
    strip.appendChild(mk('전체 출처', ''));
    for (const s of (m.sources || [])) strip.appendChild(mk('#' + s.s, s.s));
  }

  function renderVerStrip() {
    const strip = $('verStrip');
    strip.textContent = '';
    for (const v of VERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip src-chip' + (state.ver === v.key ? ' active' : '');
      b.textContent = v.label;
      b.onclick = () => { state.ver = v.key; renderVerStrip(); syncV1Toggle(); recompute(); };
      strip.appendChild(b);
    }
  }
  function syncV1Toggle() {
    const b = $('v1Toggle');
    b.classList.toggle('active', state.hideV1);
    b.textContent = state.hideV1 ? 'v1 숨김' : 'v1 표시';
  }
  function syncSortBtn() {
    const s = SORTS.find((x) => x.key === state.sort) || SORTS[0];
    $('sortBtn').textContent = s.label;
  }
  function syncKindSeg() {
    qsa('#kindSeg button').forEach((b) => b.classList.toggle('active', (b.dataset.kind || '') === (state.kind || '')));
  }
  function syncAspectBtn() { $('aspectBtn').textContent = state.square ? '1:1' : '3:4'; $('aspectBtn').classList.toggle('on', state.square); }
  function syncDensityBtn() { $('densityBtn').textContent = state.cols + '열'; }

  /* ───────────────────────────── grid rendering ───────────────────────────── */
  const tileIO = ('IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const img = e.target;
            tileIO.unobserve(img);
            if (img._it) paintTileImage(img, img._it);
          }
        }
      }, { rootMargin: '700px 0px' })
    : null;

  let gridSentinel = null;
  function setupSentinel(el) {
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    if (!('IntersectionObserver' in window)) return;
    gridSentinel = new IntersectionObserver((ents) => {
      if (ents[0].isIntersecting && state.rendered < state.list.length) {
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

  function renderGridMessage(msg, retry) {
    const grid = $('grid');
    if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    grid.innerHTML = gridMsgHtml(msg + (retry ? '<br><br><button class="set-btn primary" id="gridRetry" type="button">다시 시도</button>' : ''));
    const b = $('gridRetry');
    if (b) b.onclick = () => { state.contextKey = ''; ensureContext(); };
  }
  function renderGridEmptyLoading(msg) { renderGridMessage('<div class="spinner" style="margin:0 auto 12px"></div>' + escapeHtml(msg || '불러오는 중…')); }

  function paintTileImage(img, it) {
    const tile = img.closest('.tile');
    const fail = () => {
      if (!tile) return;
      tile.classList.add('err', 'loaded');
      if (!tile.querySelector('.tile-err')) { const d = document.createElement('div'); d.className = 'tile-err'; d.textContent = '불러오기 대기'; tile.appendChild(d); }
    };
    const apply = (u) => {
      if (!u || !img.isConnected) { fail(); return; }
      img.onload = () => { if (tile) tile.classList.add('loaded'); };
      img.onerror = () => {
        if (img.dataset.retried === '1') { fail(); return; }
        img.dataset.retried = '1';
        Thumb.get(it.id, it.parent, true).then((u2) => { if (u2) img.src = sizedThumb(u2, 360); else fail(); }).catch((e) => { if (e instanceof AuthError) onAuthLost(); fail(); });
      };
      img.src = sizedThumb(u, 360);
      if (img.complete && img.naturalWidth > 0 && tile) tile.classList.add('loaded');
    };
    const cached = Thumb.url(it.id);
    if (cached) { apply(cached); return; }
    Thumb.get(it.id, it.parent).then((u) => apply(u)).catch((e) => { if (e instanceof AuthError) onAuthLost(); fail(); });
  }

  function renderGrid(reset) {
    const grid = $('grid');
    grid.className = 'grid' + (state.cols === 4 ? ' cols-4' : state.cols === 5 ? ' cols-5' : '') + (state.square ? ' square' : '');
    if (reset) {
      if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
      grid.textContent = '';
      state.rendered = 0;
    } else {
      qsa('.loadmore-wrap', grid).forEach((el) => el.remove());
      if (gridSentinel) { try { gridSentinel.disconnect(); } catch (_) {} gridSentinel = null; }
    }
    if (state.list.length === 0) {
      let msg;
      if (state.tab === 'favs') msg = '아직 하트 누른 항목이 없어요.<br>마음에 드는 사진에서 하트를 눌러 담아 둬!';
      else if (state.searchMode) msg = '검색 결과가 없어요.';
      else msg = '조건에 맞는 항목이 없어요.<br>필터를 바꿔 보되, v1 구형이 궁금하면 <b>v1 숨김</b>을 꺼 보세요.';
      grid.innerHTML = gridMsgHtml(msg);
      return;
    }
    const showTimeline = (state.sort === 'newest' || state.sort === 'oldest') && state.tab !== 'favs';
    const start = state.rendered;
    const end = Math.min(state.list.length, start + PAGE);
    let lastMonth = (start > 0 && showTimeline) ? fmtMonth(state.list[start - 1].dt) : '';

    for (let i = start; i < end; i++) {
      const it = state.list[i];
      if (showTimeline) {
        const mo = fmtMonth(it.dt);
        if (mo !== lastMonth) {
          lastMonth = mo;
          const hdr = document.createElement('div');
          hdr.className = 'month-hdr';
          const s1 = document.createElement('span'); s1.textContent = mo;
          const s2 = document.createElement('span'); s2.className = 'm-sub mono-num'; s2.textContent = it.dt.slice(0, 10);
          hdr.appendChild(s1); hdr.appendChild(s2);
          grid.appendChild(hdr);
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
      mb.textContent = `더 보기 (${fmtNum(state.rendered)} / ${fmtNum(state.list.length)})`;
      mb.onclick = () => renderGrid(false);
      w.appendChild(mb);
      grid.appendChild(w);
      setupSentinel(w);
    }
  }

  function makeTile(it, idx) {
    const tile = document.createElement('div');
    tile.setAttribute('role', 'button');
    tile.tabIndex = 0;
    tile.dataset.id = it.id;
    const isSel = state.selected.has(it.id);
    tile.className = tileClass(it) + (isSel ? ' selected' : '');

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
      openLightbox(idx);
    };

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
      play.textContent = '▶ PLAY';
      tile.appendChild(play);
    } else if (it.kind === '움짤') {
      const badge = document.createElement('span');
      const ext = extOf(it.name);
      const label = (ext === 'webp' || ext === 'gif' || ext === 'apng') ? ext.toUpperCase() : '움짤';
      badge.className = 'tile-badge gif-badge' + (label === 'WEBP' ? ' ext-webp' : label === 'GIF' ? ' ext-gif' : '');
      badge.textContent = label;
      tile.appendChild(badge);
    }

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
    return tile;
  }

  function syncTileHeart(id, liked) {
    qsa('.tile[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach((t) => {
      const h = t.querySelector('.tile-heart');
      if (liked && !h) { const s = document.createElement('span'); s.className = 'tile-heart'; s.textContent = '♥'; t.appendChild(s); }
      else if (!liked && h) h.remove();
    });
  }

  /* ───────────────────────────── favorites ───────────────────────────── */
  function getFavs() {
    try { const o = JSON.parse(localStorage.getItem(LS.favs) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (_) { return {}; }
  }
  function saveFavs(o) { try { localStorage.setItem(LS.favs, JSON.stringify(o)); } catch (_) {} }
  function isFav(id) { const f = getFavs(); return Object.prototype.hasOwnProperty.call(f, id); }
  function toggleFav(it) {
    const f = getFavs();
    let liked;
    if (f[it.id]) { delete f[it.id]; liked = false; }
    else { f[it.id] = slimItem(it); liked = true; }
    saveFavs(f);
    return liked;
  }
  function favBase() { return Object.values(getFavs()).reverse(); }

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
      const url = sizedThumb(u, 900);
      const probe = new Image();
      probe.onload = () => { if (seq !== homeHeroSeq || bg.dataset.fid !== fid) return; bg.src = url; bg.classList.add('loaded'); };
      probe.onerror = () => { bg.classList.remove('loaded'); };
      probe.src = url;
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

    // hero numbers
    $('homeTotal').textContent = fmtNum(m.total);
    const hs = $('homeStats'); hs.textContent = '';
    const addStat = (label, val) => {
      const s = document.createElement('span'); s.className = 'hh-stat';
      const i = document.createElement('i'); i.textContent = label;
      const b = document.createElement('b'); b.className = 'mono-num'; b.textContent = val;
      s.appendChild(i); s.appendChild(b); hs.appendChild(s);
    };
    addStat('사진', fmtNum(m.kinds && m.kinds['사진']));
    addStat('움짤', fmtNum(m.kinds && m.kinds['움짤']));
    addStat('영상', fmtNum(m.kinds && m.kinds['영상']));
    addStat('직접제작', fmtNum(madeV2 + madeSolo));
    addStat('용량', String(m.totalGB || 0) + ' GB');

    // quick navigation cards
    const q = $('homeQuick'); q.textContent = '';
    const quick = [
      { key: 'all', name: '전체 보기', cnt: m.total, ico: 'i-grid', cls: 'accent-white', wide: true },
      { key: 'photo', name: '사진', cnt: m.kinds && m.kinds['사진'], ico: 'i-image', cls: 'accent-blue' },
      { key: 'anim', name: '움짤', cnt: m.kinds && m.kinds['움짤'], ico: 'i-bolt', cls: 'accent-pink' },
      { key: 'video', name: '영상', cnt: m.kinds && m.kinds['영상'], ico: 'i-video', cls: 'accent-teal' },
      { key: 'favs', name: '즐겨찾기', cnt: favCount, ico: 'i-heart', cls: 'accent-pink' },
      { key: 'made_v2', name: '직접제작 v2', cnt: madeV2, ico: 'i-film', cls: 'accent-purple' },
      { key: 'made_solo', name: '직접제작 단독', cnt: madeSolo, ico: 'i-star', cls: 'accent-gold' },
    ];
    quick.forEach((it, i) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'quick-card ' + it.cls + (it.wide ? ' wide' : '');
      b.dataset.q = it.key;
      b.style.setProperty('--i', String(i));
      b.setAttribute('aria-label', it.name + ' ' + fmtNum(it.cnt) + '개');
      const ico = document.createElement('span'); ico.className = 'qc-ico';
      ico.innerHTML = '<svg class="glyph" aria-hidden="true"><use href="#' + it.ico + '"></use></svg>';
      const txt = document.createElement('span'); txt.className = 'qc-txt';
      const nm = document.createElement('span'); nm.className = 'qc-name'; nm.textContent = it.name;
      const cn = document.createElement('span'); cn.className = 'qc-cnt mono-num'; cn.textContent = fmtNum(it.cnt);
      txt.appendChild(nm); txt.appendChild(cn);
      b.appendChild(ico); b.appendChild(txt);
      b.onclick = () => quickAction(it.key);
      q.appendChild(b);
    });

    // group card grid (built once; covers lazy-load through IntersectionObserver)
    if (!homeBuilt) {
      homeBuilt = true;
      const wrap = $('homeGroups'); wrap.textContent = '';
      const groups = (m.groups || []).slice().sort((a, b) => (b.n || 0) - (a.n || 0));
      $('homeGroupCount').textContent = fmtNum(groups.length) + '개 그룹 · ' + fmtNum(m.total) + '개';
      groups.forEach((g, i) => {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'group-card' + (i < 10 ? ' top-in' : '');
        b.style.setProperty('--i', String(i));
        b.setAttribute('aria-label', g.g + ' ' + fmtNum(g.n) + '개');
        const gr = MONO_GRADS[hashStr(g.g) % MONO_GRADS.length];
        const mono = document.createElement('span'); mono.className = 'gc-mono'; mono.textContent = String(g.g || '?').slice(0, 1);
        mono.style.setProperty('--g1', gr[0]); mono.style.setProperty('--g2', gr[1]);
        b.appendChild(mono);
        const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; b.appendChild(img);
        const scrim = document.createElement('span'); scrim.className = 'gc-scrim'; b.appendChild(scrim);
        const meta = document.createElement('span'); meta.className = 'gc-meta';
        const n1 = document.createElement('span'); n1.className = 'gc-name'; n1.textContent = g.g;
        const n2 = document.createElement('span'); n2.className = 'gc-cnt mono-num'; n2.textContent = fmtNum(g.n) + '개';
        const n3 = document.createElement('span'); n3.className = 'gc-break mono-num';
        n3.textContent = '사진 ' + fmtNum(g.k && g.k['사진']) + ' · 움짤 ' + fmtNum(g.k && g.k['움짤']) + ' · 영상 ' + fmtNum(g.k && g.k['영상']);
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
    if (key === 'favs') { switchTab('favs'); return; }
    state.tab = 'library'; state.allContextChosen = true;
    state.grp = ''; state.mem = ''; state.col = ''; state.src = ''; state.ver = ''; state.q = '';
    state.contextKey = '';
    if (key === 'all') state.kind = '';
    else if (key === 'photo') state.kind = '사진';
    else if (key === 'anim') state.kind = '움짤';
    else if (key === 'video') state.kind = '영상';
    else if (key === 'made_v2') { state.col = 'made_v2'; state.kind = ''; }
    else if (key === 'made_solo') { state.col = 'made_solo'; state.kind = ''; }
    syncKindSeg(); syncV1Toggle();
    renderGroupStrip(); renderMemberStrip(); renderSourceStrip(); renderVerStrip();
    setActiveDock('library'); showView('library'); setDeckMode('library');
    window.scrollTo(0, 0);
    ensureContext();
  }

  function openGroup(grp, mem, kind) {
    if (!manifestRef()) return;
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    state.tab = 'library'; state.allContextChosen = false;
    state.col = ''; state.grp = grp; state.mem = mem || ''; state.src = ''; state.ver = ''; state.q = '';
    state.kind = kind || '사진';
    state.contextKey = '';
    setActiveDock('library'); showView('library'); setDeckMode('library');
    syncKindSeg(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip();
    window.scrollTo(0, 0);
    ensureContext();
  }

  function goHome(opts) {
    opts = opts || {};
    if (state.selectMode) exitSelect(true);
    if (state.searchMode) exitSearchMode(false);
    if (state.tab === 'favs') {
      if (state.favPrevKind != null) state.kind = state.favPrevKind;
      state.favPrevKind = null;
      syncKindSeg();
    }
    state.tab = 'home';
    setActiveDock('home');
    showView('home', !!opts.animate);
    renderHome({ animate: !!opts.animate });
    try { window.scrollTo(0, 0); } catch (_) {}
  }

  /* ───────────────────────────── views & tabs ───────────────────────────── */
  function showView(which, skipAnim) {
    $('homeView').classList.toggle('hidden', which !== 'home');
    $('libraryView').classList.toggle('hidden', which !== 'library');
    $('albumsView').classList.toggle('active', which === 'albums');
    $('collectionsView').classList.toggle('active', which === 'collections');
    const el = which === 'home' ? $('homeView') : which === 'library' ? $('libraryView') : which === 'albums' ? $('albumsView') : which === 'collections' ? $('collectionsView') : null;
    animateViewIn(el, skipAnim);
  }
  function setActiveDock(tab) { qsa('.dock button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab)); }

  function switchTab(tab) {
    if (state.selectMode) exitSelect(true);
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
    if (tab === 'albums') {
      if (state.searchMode) exitSearchMode(false);
      state.tab = 'albums'; setActiveDock('albums'); showView('albums'); renderAlbums(); window.scrollTo(0, 0); return;
    }
    if (tab === 'collections') {
      if (state.searchMode) exitSearchMode(false);
      state.tab = 'collections'; setActiveDock('collections'); showView('collections'); renderCollections(); window.scrollTo(0, 0); return;
    }
    if (tab === 'favs') {
      if (state.searchMode) exitSearchMode(false);
      if (state.tab !== 'favs') state.favPrevKind = state.kind;
      state.tab = 'favs'; setActiveDock('favs'); showView('library');
      $('searchWrap').classList.remove('open'); syncSearchClear();
      $('searchInput').value = '';
      // hearts are archive-wide: recompute() ignores group/member/source/version in favs mode, default to all kinds
      state.kind = ''; syncKindSeg();
      setDeckMode('favs');
      window.scrollTo(0, 0);
      ensureContext();
      return;
    }
    // library
    if (state.searchMode) exitSearchMode(false);
    // First entry with no context yet: land on the biggest group instead of loading the whole archive.
    if (!state.allContextChosen && !state.grp && !state.col) {
      const g = defaultLibraryGroup();
      if (g) { state.grp = g.g; state.mem = ''; state.kind = state.kind || '사진'; }
    }
    state.tab = 'library'; setActiveDock('library'); showView('library');
    setDeckMode('library');
    syncKindSeg(); renderGroupStrip(); renderMemberStrip();
    window.scrollTo(0, 0);
    ensureContext();
  }

  function setDeckMode(mode) {
    const favs = mode === 'favs';
    $('groupRow').classList.toggle('hidden', favs);
    $('sourceRow').classList.toggle('hidden', favs);
    $('verRow').classList.toggle('hidden', favs);
    if (favs) $('memberRow').classList.add('hidden');
    else renderMemberStrip();
    $('heroWrap').classList.toggle('hidden', favs);
  }

  function renderAlbums() {
    const ag = $('albumGrid');
    ag.textContent = '';
    const m = manifestRef(); if (!m) return;
    $('albumCount').textContent = fmtNum(m.groups.length) + '개 그룹';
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
      const n2 = document.createElement('div'); n2.className = 'grp-cnt mono-num'; n2.textContent = fmtNum(g.n) + '개';
      const n3 = document.createElement('div'); n3.className = 'grp-break mono-num';
      n3.textContent = `사진 ${fmtNum(g.k && g.k['사진'])} · 움짤 ${fmtNum(g.k && g.k['움짤'])} · 영상 ${fmtNum(g.k && g.k['영상'])}`;
      meta.appendChild(n1); meta.appendChild(n2); meta.appendChild(n3);
      b.appendChild(meta);
      b.onclick = () => openGroup(g.g, '', '사진');
      ag.appendChild(b);
      paintCardImage(img, g.cover, g.coverP);
    });
  }

  function renderCollections() {
    const cg = $('collectionGrid');
    cg.textContent = '';
    const m = manifestRef(); if (!m) return;
    const cols = m.collections || [];
    $('colCount').textContent = fmtNum(cols.length) + '개 컬렉션';
    cols.forEach((c, i) => {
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
        if (state.searchMode) exitSearchMode(false);
        state.tab = 'library'; state.allContextChosen = false; state.col = c.k; state.grp = ''; state.mem = ''; state.src = ''; state.ver = '';
        state.kind = ''; state.q = ''; state.contextKey = '';
        syncV1Toggle();
        setActiveDock('library'); showView('library'); setDeckMode('library');
        syncKindSeg(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip();
        window.scrollTo(0, 0);
        ensureContext();
      };
      cg.appendChild(b);
      paintCardImage(img, c.cover, c.coverP);
    });
  }

  function paintCardImage(img, fid, parent) {
    if (!fid) return;
    Thumb.get(fid, parent).then((u) => {
      if (!u || !img.isConnected) return;
      img.onload = () => img.classList.add('loaded');
      img.onerror = () => {
        Thumb.get(fid, parent, true).then((u2) => { if (u2 && img.isConnected) img.src = sizedThumb(u2, 720); }).catch(() => {});
      };
      img.src = sizedThumb(u, 720);
      if (img.complete && img.naturalWidth > 0) img.classList.add('loaded');
    }).catch((e) => { if (e instanceof AuthError) onAuthLost(); });
  }

  /* ───────────────────────────── search ───────────────────────────── */
  function syncSearchClear() { const c = $('searchClear'); if (c) c.style.display = $('searchInput').value ? '' : 'none'; }

  function exitSearchMode(refresh) {
    state.searchMode = false; state.q = ''; state.searchRun++;
    $('searchInput').value = ''; syncSearchClear();
    hideLoadBar();
    const pre = state.preSearch; state.preSearch = null;
    if (refresh && pre && pre.tab === 'home') {
      // search was started from Home → go back to Home, keeping the library context the search temporarily cleared
      state.grp = pre.grp; state.mem = pre.mem; state.kind = pre.kind; state.col = pre.col; state.src = pre.src; state.ver = pre.ver;
      state.tab = 'home'; setActiveDock('home'); showView('home'); refreshHomeLive();
      try { window.scrollTo(0, 0); } catch (_) {}
      return;
    }
    if (refresh && pre) {
      state.grp = pre.grp; state.mem = pre.mem; state.kind = pre.kind; state.col = pre.col; state.src = pre.src; state.ver = pre.ver;
      state.contextKey = '';
      syncKindSeg(); syncV1Toggle(); renderSourceStrip(); renderVerStrip(); renderGroupStrip(); renderMemberStrip();
      if (pre.tab === 'albums') { switchTab('albums'); return; }
      if (pre.tab === 'collections') { switchTab('collections'); return; }
      if (pre.tab === 'favs') { switchTab('favs'); return; }
      state.tab = 'library'; setActiveDock('library'); showView('library'); setDeckMode('library');
      ensureContext();
      return;
    }
    state.contextKey = '';
    if (refresh) { renderGroupStrip(); renderMemberStrip(); ensureContext(); }
  }

  async function runSearch(qRaw) {
    const q = String(qRaw || '').trim();
    if (!q) { exitSearchMode(true); toast('검색어를 입력해 주세요'); return; }
    if (!state.searchMode) state.preSearch = { tab: state.tab, grp: state.grp, mem: state.mem, kind: state.kind, col: state.col, src: state.src, ver: state.ver };
    if (state.tab !== 'library') { state.tab = 'library'; setActiveDock('library'); showView('library'); setDeckMode('library'); }
    if (state.selectMode) exitSelect(true);
    state.searchMode = true; state.q = q; state.col = ''; state.grp = ''; state.mem = '';
    state.contextKey = ''; // search results are not a library context — force a clean reload when leaving search
    // searching from Home / Albums / Collections / Hearts covers every kind (no stale photo-only filter)
    if (!state.preSearch || state.preSearch.tab !== 'library') { state.kind = ''; syncKindSeg(); }
    const runId = ++state.searchRun;
    state.base = []; state.list = []; state.total = 0;
    renderGroupStrip(); renderMemberStrip(); syncKindSeg();
    updateTitle();
    const m = manifestRef(); if (!m) return;
    const ql = q.toLowerCase();
    const score = (g) => {
      let s = 0;
      if (g.g.toLowerCase().indexOf(ql) >= 0) s += 4;
      if ((g.mem || []).some((p) => p[0].toLowerCase().indexOf(ql) >= 0)) s += 2;
      return s;
    };
    const groups = m.groups.slice().sort((a, b) => score(b) - score(a) || b.n - a.n);
    const results = []; const MAX = 400;
    let scanned = 0; const totalItems = m.total || 0;
    renderGridEmptyLoading('검색 중…');
    showLoadBar(true, `“${q}” 검색 준비 중…`);
    let lastPaint = 0;
    outer:
    for (const g of groups) {
      for (const part of g.parts) {
        let d;
        try {
          d = await Index.getChunk(part.f, (got, total) => {
            if (runId !== state.searchRun) return;
            $('loadTxt').textContent = `“${q}” 검색 중… ${fmtNum(scanned)} / ${fmtNum(totalItems)} · ${fmtNum(results.length)}건`;
          });
        } catch (e) {
          if (e instanceof AuthError) { onAuthLost(); return; }
          continue;
        }
        if (runId !== state.searchRun) return;
        const items = d.items;
        const gl = g.g.toLowerCase();
        for (let i = 0; i < items.length; i++) {
          const t = items[i];
          scanned++;
          if (t[4].toLowerCase().indexOf(ql) >= 0 || (t[2] && t[2].toLowerCase().indexOf(ql) >= 0) || gl.indexOf(ql) >= 0) {
            results.push(tupleToItem(t, g.g));
            if (results.length >= MAX) break outer;
          }
        }
        if (runId !== state.searchRun) return;
        $('loadTxt').textContent = `“${q}” 검색 중… ${fmtNum(scanned)} / ${fmtNum(totalItems)} · ${fmtNum(results.length)}건`;
        if (results.length > 0 && (results.length - state.base.length >= 24 || Date.now() - lastPaint > 800)) {
          lastPaint = Date.now();
          state.base = results.slice();
          recompute();
        }
      }
    }
    if (runId !== state.searchRun) return;
    hideLoadBar();
    state.base = results;
    recompute();
    toast(results.length >= MAX ? `상위 ${MAX}건 표시 — 검색어를 좁혀 보세요` : `검색 결과 ${fmtNum(results.length)}건`);
  }

  /* ───────────────────────────── selection & downloads ───────────────────────────── */
  function enterSelect(preselectId) {
    state.selectMode = true;
    state.selected = new Set();
    if (preselectId) state.selected.add(preselectId);
    $('selBar').classList.add('open');
    $('selectBtn').textContent = '완료';
    $('selCount').textContent = `${state.selected.size}장 선택`;
    renderGrid(true);
  }
  function exitSelect(silent) {
    if (!state.selectMode) return;
    state.selectMode = false; state.selected.clear();
    $('selBar').classList.remove('open');
    $('selectBtn').textContent = '선택';
    if (!silent) renderGrid(true);
  }
  function toggleSelect(id, tileEl) {
    if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
    const sel = state.selected.has(id);
    if (tileEl) {
      tileEl.classList.toggle('selected', sel);
      const dot = tileEl.querySelector('.tile-sel-dot');
      if (dot) dot.textContent = sel ? '✓' : '';
    }
    $('selCount').textContent = `${state.selected.size}장 선택`;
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
      const blob = await driveFetchBlob(it.id, { expectedSize: it.size, onProgress: (g, t) => setTxt(t ? Math.min(100, Math.round(g / t * 100)) + '%' : '…') });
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
          onProgress: (g, t) => {
            if (seq !== DL.seq) return;
            const pct = t ? Math.min(100, Math.round(g / t * 100)) : null;
            dlUI(`${DL.done}/${DL.total} 저장 중 · 실패 ${DL.fail}`, `(${i + 1}/${DL.total}) ${pct != null ? pct + '% · ' : ''}${it.name || it.id}`);
          },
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
    if (cached) { th.src = sizedThumb(cached, 240); }
    else {
      th.removeAttribute('src');
      Thumb.get(it.id, it.parent).then((u) => { if (u && state.ctxItem === it) th.src = sizedThumb(u, 240); }).catch(() => {});
    }
    $('ctxName').textContent = it.name || '';
    $('ctxSub').textContent = `${it.grp || ''} · ${it.mem || ''} · ${it.kind || ''}${it.size ? ' · ' + fmtSize(it.size) : ''}`;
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

  function cleanupMedia() {
    if (lbAbort) { try { lbAbort.abort(); } catch (_) {} lbAbort = null; }
    if (lbBlobUrl) { try { URL.revokeObjectURL(lbBlobUrl); } catch (_) {} lbBlobUrl = ''; }
    const v = $('lbVideo');
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (_) {}
    v.hidden = true; v.removeAttribute('poster');
    const img = $('lbImg');
    img.classList.remove('zoomed', 'slideshow', 'shown');
    img.style.transform = ''; img.style.transition = '';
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
      const nxt = (state.lbIdx + 1) % state.list.length;
      openLightbox(nxt, true);
    }, delay);
  }

  function infoHtml(it) {
    const rows = [
      ['파일명', it.name],
      ['위치', `모카/아이돌/${it.grp || '-'}/${it.mem || '-'}/${it.kind || '-'}`],
      ['날짜', it.dt],
      ['크기', fmtSize(it.size)],
      ['분류', `${it.grp || '-'} · ${it.mem || '-'}` + (it.ver ? ` · ${it.ver}` : '') + (it.col ? ` · ${it.col}` : '')],
      ['Drive ID', it.id],
    ];
    return rows.map((r) => '<div><b>' + escapeHtml(r[0]) + '</b> ' + escapeHtml(String(r[1] == null ? '' : r[1])) + '</div>').join('');
  }

  async function thumbURLFor(it, size) {
    let u = Thumb.url(it.id);
    if (!u) u = await Thumb.get(it.id, it.parent);
    return u ? sizedThumb(u, size) : '';
  }

  function showFallback(it, msg, retryFn, driveLabel) {
    $('lbFallback').hidden = false;
    $('lbFallbackTxt').textContent = msg;
    const a = $('lbFallbackDrive');
    a.href = driveViewUrl(it);
    a.textContent = (driveLabel || '드라이브에서 열기') + ' ↗';
    $('lbFallbackLoad').onclick = retryFn;
  }

  function openLightbox(idx, keepSlide) {
    if (idx < 0 || idx >= state.list.length) return;
    if (!keepSlide) stopSlideshow();
    state.lbIdx = idx;
    $('lightbox').classList.add('open');
    renderSlide();
    if (keepSlide) {
      const img = $('lbImg');
      if (mediaType(currentItem()) === 'photo') img.classList.add('slideshow');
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
    $('lbTitle').textContent = it.name || '';
    $('lbSub').textContent = `${it.grp || '-'} · ${it.mem || '-'} · ${it.kind || '-'} · ${it.dt || '-'} · ${fmtSize(it.size)}`;
    $('lbInfo').innerHTML = infoHtml(it);
    $('lbInfo').classList.remove('open');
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

  function prefetchNeighbors(idx) {
    for (const d of [1, -1, 2]) {
      const j = idx + d;
      if (j < 0 || j >= state.list.length) continue;
      const n = state.list[j];
      if (!n) continue;
      if (mediaType(n) === 'photo' && Thumb.url(n.id)) {
        try { const p = new Image(); p.src = sizedThumb(Thumb.url(n.id), state.hd ? 2048 : 1600); } catch (_) {}
      } else {
        Thumb.get(n.id, n.parent).catch(() => {});
      }
    }
  }

  async function showPhoto(it, seq) {
    const size = state.hd ? 2048 : 1600;
    $('lbLoading').hidden = false;
    $('lbLoadTxt').textContent = state.hd ? 'HD 2048 불러오는 중…' : '불러오는 중…';
    let url = '';
    try { url = await thumbURLFor(it, size); } catch (e) { if (e instanceof AuthError) onAuthLost(); }
    if (seq !== slideSeq) return;
    if (!url) {
      $('lbLoading').hidden = true;
      showFallback(it, '썸네일 주소를 찾지 못했어요. 원본을 불러오거나 드라이브에서 열어 주세요.', () => showOriginalImage(it, seq));
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      if (seq !== slideSeq) return;
      $('lbLoading').hidden = true;
      const img = $('lbImg');
      img.hidden = false;
      img.src = url;
      img.classList.add('shown');
    };
    probe.onerror = async () => {
      if (seq !== slideSeq) return;
      try { const u2 = await Thumb.get(it.id, it.parent, true); if (u2 && seq === slideSeq) { const ur2 = sizedThumb(u2, size); const p2 = new Image(); p2.onload = () => { if (seq !== slideSeq) return; $('lbLoading').hidden = true; const im = $('lbImg'); im.hidden = false; im.src = ur2; im.classList.add('shown'); }; p2.onerror = () => { $('lbLoading').hidden = true; showFallback(it, '사진을 불러오지 못했어요.', () => showOriginalImage(it, seq)); }; p2.src = ur2; return; } } catch (e) {}
      if (seq !== slideSeq) return;
      $('lbLoading').hidden = true;
      showFallback(it, '사진을 불러오지 못했어요. 원본을 불러오거나 드라이브에서 열어 주세요.', () => showOriginalImage(it, seq));
    };
    probe.src = url;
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

  function closeLightbox() {
    stopSlideshow();
    slideSeq++;
    cleanupMedia();
    $('lightbox').classList.remove('open');
    state.lbIdx = -1;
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
    const maxG = Math.max(1, ...(m.groups || []).slice(0, 10).map((x) => x.n));
    const bars = (m.groups || []).slice(0, 10).map((x) => `
      <div class="bar-row">
        <div class="bar-lbl"><span>${escapeHtml(x.g)}</span><span class="mono-num">${fmtNum(x.n)}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round(x.n / maxG * 100)}%"></div></div>
      </div>`).join('');
    const srcRows = (m.sources || []).map((s) => `<div class="kv"><span>#${escapeHtml(s.s)}</span><b class="mono-num">${fmtNum(s.n)}</b></div>`).join('');
    body.innerHTML = `
      <div class="stat-kpis">
        <div class="kpi"><div class="val mono-num">${fmtNum(m.total)}</div><div class="lbl">전체 파일</div></div>
        <div class="kpi"><div class="val mono-num">${m.totalGB} GB</div><div class="lbl">총 용량</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(Object.keys(getFavs()).length)}</div><div class="lbl">하트 보관</div></div>
      </div>
      <div class="stat-kpis">
        <div class="kpi"><div class="val mono-num">${fmtNum(m.kinds['사진'])}</div><div class="lbl">사진</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(m.kinds['움짤'])}</div><div class="lbl">움짤</div></div>
        <div class="kpi"><div class="val mono-num">${fmtNum(m.kinds['영상'])}</div><div class="lbl">영상</div></div>
      </div>
      <div class="set-sec" style="background:var(--surface-2);">
        <div class="kv"><span>인덱스 버전</span><b>${escapeHtml(m.version || '—')}</b></div>
        <div class="kv"><span>생성 시각</span><b>${escapeHtml(m.generatedAt || '—')}</b></div>
        <div class="kv"><span>날짜 범위</span><b>${escapeHtml(m.dtMin || '')} ~ ${escapeHtml(m.dtMax || '')}</b></div>
        <div class="kv"><span>기기 캐시</span><b>${cacheTxt}</b></div>
        <div class="kv"><span>v1 구형</span><b>${fmtNum(m.v1Count)}건</b></div>
      </div>
      <div style="font-size:13.5px;font-weight:800;margin:12px 0 8px;">상위 10개 그룹</div>
      ${bars}
      <div style="font-size:13.5px;font-weight:800;margin:14px 0 4px;">출처 분포</div>
      ${srcRows}
    `;
  }

  /* ───────────────────────────── back-swipe guard ───────────────────────────── */
  let exitArmedAt = 0;
  function closeTopOverlay() {
    if ($('lightbox').classList.contains('open')) { closeLightbox(); return true; }
    if ($('ctxSheet').classList.contains('open')) { closeSheet('ctxSheet'); return true; }
    if ($('settingsSheet').classList.contains('open')) { closeSheet('settingsSheet'); return true; }
    if ($('statsSheet').classList.contains('open')) { closeSheet('statsSheet'); return true; }
    if ($('changelogSheet').classList.contains('open')) { closeSheet('changelogSheet'); return true; }
    if ($('dlPanel').classList.contains('open') && !DL.running) { $('dlPanel').classList.remove('open'); return true; }
    if (state.selectMode) { exitSelect(); return true; }
    if (state.searchMode) { exitSearchMode(true); $('searchWrap').classList.remove('open'); return true; }
    // v1.4: Home is the root. Back unwinds library sub-filters first, then returns to Home.
    if (state.tab === 'albums' || state.tab === 'collections' || state.tab === 'favs') { goHome({ animate: false }); return true; }
    if (state.tab === 'library') {
      if (state.ver) { state.ver = ''; renderVerStrip(); syncV1Toggle(); recompute(); return true; }
      if (state.src) { state.src = ''; renderSourceStrip(); recompute(); return true; }
      if (state.mem) { state.mem = ''; renderMemberStrip(); renderGroupStrip(); ensureContext(); return true; }
      if (state.grp || state.col) { goHome({ animate: false }); return true; }
      goHome({ animate: false }); return true;
    }
    return false;
  }

  /* ───────────────────────────── events ───────────────────────────── */
  function bindStaticEvents() {
    // Gate
    $('gatePrimary').onclick = gatePrimaryAction;
    $('gateSettings').onclick = () => openSheet('settingsSheet');

    // Topbar
    $('homeBtn').onclick = () => { if (state.tab === 'home') { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { window.scrollTo(0, 0); } } else goHome({ animate: false }); };
    $('brandTitle').onclick = () => goHome({ animate: false });
    $('brandTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome({ animate: false }); } });
    $('reconnectBtn').onclick = reconnectNow;
    $('settingsBtn').onclick = () => { updateSettingsStatus(); updateAuthUI(); swStateText(); openSheet('settingsSheet'); };
    $('statsBtn').onclick = openStats;
    $('verBtn').onclick = openStats;
    $('searchToggle').onclick = () => {
      const sw = $('searchWrap');
      sw.classList.toggle('open');
      if (sw.classList.contains('open')) $('searchInput').focus();
    };
    $('shuffleTop').onclick = () => {
      if (state.selectMode) exitSelect(true);
      if (state.searchMode) exitSearchMode(false);
      if (!state.grp && !state.col) {
        const g = defaultLibraryGroup();
        if (g) { state.grp = g.g; state.mem = ''; }
      }
      state.allContextChosen = false;
      state.tab = 'library'; setActiveDock('library'); showView('library'); setDeckMode('library');
      state.sort = 'random'; syncSortBtn();
      renderGroupStrip(); renderMemberStrip();
      ensureContext();
    };
    const sInput = $('searchInput');
    sInput.addEventListener('input', syncSearchClear);
    sInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sInput.blur(); runSearch(sInput.value); } });
    $('searchGo').onclick = () => { sInput.blur(); runSearch(sInput.value); };
    $('searchClear').onclick = () => { sInput.value = ''; syncSearchClear(); if (state.searchMode) exitSearchMode(true); sInput.focus(); };

    // Filter deck
    qsa('#kindSeg button').forEach((b) => {
      b.onclick = () => { state.kind = b.dataset.kind || ''; syncKindSeg(); recompute(); };
    });
    $('selectBtn').onclick = () => { if (state.selectMode) exitSelect(); else enterSelect(); };
    $('aspectBtn').onclick = () => { state.square = !state.square; savePrefs(); syncAspectBtn(); renderGrid(true); };
    $('sortBtn').onclick = () => {
      const idx = SORTS.findIndex((x) => x.key === state.sort);
      state.sort = SORTS[(idx + 1) % SORTS.length].key;
      syncSortBtn(); recompute();
    };
    $('densityBtn').onclick = () => { state.cols = state.cols === 3 ? 4 : state.cols === 4 ? 5 : 3; savePrefs(); syncDensityBtn(); const g = $('grid'); g.className = 'grid' + (state.cols === 4 ? ' cols-4' : state.cols === 5 ? ' cols-5' : '') + (state.square ? ' square' : ''); };
    $('v1Toggle').onclick = () => { state.hideV1 = !state.hideV1; savePrefs(); syncV1Toggle(); toast(state.hideV1 ? 'v1 구형 숨김' : 'v1 구형 표시'); recompute(); };

    // Hero
    $('heroBest').onclick = () => { state.sort = 'largest'; syncSortBtn(); recompute(); };
    $('heroSlide').onclick = () => { if (state.list.length) { openLightbox(0); toggleSlideshow(); } else toast('보여 줄 항목이 없어요'); };

    // Dock
    qsa('.dock button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });

    // Selection bar
    $('selCancel').onclick = () => exitSelect();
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
    $('selHeart').onclick = () => {
      const picked = state.list.filter((it) => state.selected.has(it.id));
      if (!picked.length) { toast('선택한 항목이 없어요'); return; }
      const f = getFavs();
      for (const it of picked) f[it.id] = slimItem(it);
      saveFavs(f);
      for (const it of picked) syncTileHeart(it.id, true);
      toast(`${picked.length}장 하트 담았어요`);
      exitSelect();
    };
    $('dlStop').onclick = () => { DL.cancel = true; if (DL.controller) { try { DL.controller.abort(); } catch (_) {} } };
    $('dlClose').onclick = () => $('dlPanel').classList.remove('open');

    // Sheets close buttons & backdrops
    qsa('[data-close]').forEach((b) => { b.onclick = () => closeSheet(b.dataset.close); });
    qsa('.sheet-backdrop').forEach((bg) => { bg.addEventListener('click', (e) => { if (e.target === bg && bg.id !== 'ctxSheet') bg.classList.remove('open'); }); });
    $('ctxSheet').addEventListener('click', (e) => { if (e.target === $('ctxSheet')) closeSheet('ctxSheet'); });
    $('statsToChangelog').onclick = () => { closeSheet('statsSheet'); openSheet('changelogSheet'); };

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
      Index.mem.clear(); Thumb.reset();
      state.allLoaded = false; state.allItems = null; state.contextKey = '';
      updateSettingsStatus();
      toast('캐시를 비웠어요');
    };

    // Lightbox
    $('lbClose').onclick = closeLightbox;
    $('lbPrev').onclick = () => openLightbox(state.lbIdx - 1);
    $('lbNext').onclick = () => openLightbox(state.lbIdx + 1);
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
      if (state.tab === 'favs') { state.base = favBase(); recompute(); }
    };
    $('lbDlBlob').onclick = () => { const it = currentItem(); if (it) saveSingle(it, $('lbDlBlob')); };
    $('lbImg').onclick = () => {
      const it = currentItem(); if (!it) return;
      if (state.slideTimer) stopSlideshow();
      if (mediaType(it) === 'photo') $('lbImg').classList.toggle('zoomed');
    };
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
    window.addEventListener('keydown', (e) => {
      if (!$('lightbox').classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') openLightbox(state.lbIdx - 1);
      else if (e.key === 'ArrowRight') openLightbox(state.lbIdx + 1);
      else if (e.key === 'f' || e.key === 'h') $('lbLike').click();
      else if (e.key === 'i') $('lbInfo').classList.toggle('open');
      else if (e.key === ' ') { e.preventDefault(); toggleSlideshow(); }
    });

    // Swipe physics in lightbox
    let tx = 0, ty = 0, dragging = false;
    const lbEl = $('lightbox');
    const stage = $('lbStage');
    const imgEl = $('lbImg');
    stage.addEventListener('touchstart', (e) => {
      if (imgEl.classList.contains('zoomed')) return;
      if (e.target.closest('video') || e.target.closest('.lb-fallback')) return;
      tx = e.touches[0].clientX; ty = e.touches[0].clientY;
      dragging = true;
      imgEl.style.transition = 'none';
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (!dragging || imgEl.classList.contains('zoomed')) return;
      const dx = e.touches[0].clientX - tx;
      const dy = e.touches[0].clientY - ty;
      if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
        const ratio = Math.min(1, dy / 260);
        imgEl.style.transform = `translate3d(${dx * 0.25}px, ${dy}px, 0) scale(${1 - ratio * 0.14})`;
        lbEl.style.background = `rgba(0,0,0,${(0.97 - ratio * 0.45).toFixed(2)})`;
      } else if (Math.abs(dx) > 8) {
        imgEl.style.transform = `translate3d(${dx * 0.55}px, 0, 0)`;
      }
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (!dragging) return;
      dragging = false;
      const dx = e.changedTouches[0].clientX - tx;
      const dy = e.changedTouches[0].clientY - ty;
      imgEl.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
      imgEl.style.transform = '';
      lbEl.style.background = '';
      if (imgEl.classList.contains('zoomed')) return;
      if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.3) { closeLightbox(); return; }
      if (dx > 50) openLightbox(state.lbIdx - 1);
      else if (dx < -50) openLightbox(state.lbIdx + 1);
    }, { passive: true });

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
    Index.manifest = null; Index.mem.clear(); Index.files.clear();
    state.allLoaded = false; state.allItems = null; state.contextKey = '';
    state.searchMode = false; state.q = '';
    homeBuilt = false;
    if (!Auth.valid()) { showGate('auth'); return; }
    try {
      showGate('loading', '인덱스를 다시 불러오는 중…');
      await Index.init((stage) => {
        if (stage === 'discover') setGateProgress(false, "'앱인덱스' 폴더를 찾는 중…");
        else if (stage === 'manifest') setGateProgress(true, '비공개 인덱스(manifest)를 내려받는 중…');
      });
      hideGate();
      state.initialized = true;
      initUIFromManifest();
      if (state.tab === 'library') { state.contextKey = ''; await ensureContext(); }
      else goHome({ animate: false });
      updateSettingsStatus();
      checkSessionBanner();
      if (showToast) toast('인덱스를 새로 불러왔어요');
    } catch (e) {
      if (e instanceof AuthError) { onAuthLost(); return; }
      showGate('error', errMessage(e));
    }
  }

  /* ───────────────────────────── service worker + auto update (v1.4) ───────────────────────────── */
  const SWUpdate = { supported: ('serviceWorker' in navigator), reg: null, hadController: false, reloading: false, pending: false, lastCheck: 0, lastFound: false };
  try { SWUpdate.hadController = !!navigator.serviceWorker.controller; } catch (_) {}

  function swStateText() {
    const el = $('swStateTxt'); if (!el) return;
    if (!SWUpdate.supported) { el.textContent = '지원 안 함'; return; }
    if (SWUpdate.reloading) { el.textContent = '새 버전으로 새로고침 중…'; return; }
    if (SWUpdate.pending) { el.textContent = '새 버전 대기 중 (보던 화면 닫으면 적용)'; return; }
    if (SWUpdate.reg && SWUpdate.reg.active) el.textContent = '활성 ✓ · 앱 v' + APP_VERSION + ' · 자동 감지 중';
    else el.textContent = SWUpdate.reg ? '등록 중…' : '확인 중…';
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
        if (reg.waiting) { try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {} }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              SWUpdate.lastFound = true;
              // ask the new worker to take over immediately; controllerchange applies it safely once
              try { nw.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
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
      if (swCanReloadNow()) swApplyReload();
      else {
        SWUpdate.pending = true;
        swStateText();
        toast('새 버전이 준비됐어요 — 보던 화면을 닫으면 자동으로 새로고침돼요', 3200);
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
  window.__MG = { state, Index, Auth, Thumb, CFG, classifySource, mediaType, sizedThumb, tupleToItem, ensureContext, recompute, runSearch, startApp, goHome, renderHome, openGroup, quickAction, switchTab, checkSessionBanner, swCheckUpdate, forceRefresh, SWUpdate, closeTopOverlay };
})();
