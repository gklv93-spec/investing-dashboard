/* Dashboard runtime: runs the dashboard's calculations and drawings (calcs.js, views.js) outside Claude.
   Static mode (the page on GitHub Pages) downloads one encrypted file and unlocks it with your passphrase;
   its Save and Refresh buttons start the app's GitHub workflow, which saves the change and republishes.
   Local mode reads the app's data folder through the small server in the app (python -m invest serve). */
(function () {
  'use strict';
  const calcs = {}, loaders = {}, draws = {}, dataCbs = [];
  const state = {};
  let registry = {};
  let bundle = null;
  let params = {};
  try { params = JSON.parse(localStorage.getItem('dash.params') || '{}') || {}; } catch (e) { params = {}; }
  const MODE = window.DASH_MODE || 'local';

  const dash = {
    calc: (name, def) => { calcs[name] = def; },
    loader: (name, def) => { loaders[name] = def; },
    draw: (name, fn) => { draws[name] = fn; },
    params: () => Object.assign({}, params),
    setParams: (p) => {
      Object.entries(p || {}).forEach(([k, v]) => { if (v === null || v === undefined || v === '') delete params[k]; else params[k] = v; });
      try { localStorage.setItem('dash.params', JSON.stringify(params)); } catch (e) { /* private mode */ }
      recompute();
    },
    setLink: (id) => { try { history.replaceState(null, '', '#' + id); } catch (e) { /* ignore */ } },
    onData: (cb) => { dataCbs.push(cb); },
    data: (id) => state[id] || { status: 'loading', data: null },
    registry: () => registry,
    colors: ['#3266ad', '#d97706', '#2f8f5b', '#a23b72', '#6b6a66', '#c0392b', '#0f766e', '#7c3aed'],
  };
  window.dash = dash;

  /* ---------- saving (your settings and snapshots) ---------- */
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }
  const storePath = (p) => String(p).replace(/^data\/users\/[^/]+\//, 'data/users/me/');

  /* Static mode: changes go to the app's GitHub workflow, and are kept on this device until the
     republished page includes them (re-sent if a run was dropped). */
  const PENDING = 'dash.pending';
  const pendingList = () => { try { return JSON.parse(localStorage.getItem(PENDING) || '[]') || []; } catch (e) { return []; } };
  const setPending = (l) => { try { localStorage.setItem(PENDING, JSON.stringify(l)); } catch (e) { /* private mode */ } };
  async function dispatch(inputs) {
    const a = bundle && bundle.actions;
    if (!a || !a.token) throw new Error('Saving from this page isn’t set up yet (the DISPATCH_TOKEN secret on GitHub).');
    const r = await fetch('https://api.github.com/repos/' + a.repo + '/actions/workflows/' + (a.workflow || 'app.yml') + '/dispatches', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + a.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: a.ref || 'main', inputs }),
    });
    if (r.status !== 204) throw new Error('GitHub didn’t accept the request (' + r.status + '). Try again in a minute.');
  }
  /* Jobs started from the page (a Frollo upload). GitHub keeps only one waiting run and drops the others, so the page
     waits for each run to finish before sending the next part, and re-sends a part whose run was dropped. */
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function recentRuns() {
    const a = bundle.actions;
    const r = await fetch('https://api.github.com/repos/' + a.repo + '/actions/workflows/' + (a.workflow || 'app.yml') + '/runs?event=workflow_dispatch&per_page=20', {
      headers: { Authorization: 'Bearer ' + a.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store' });
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    return ((await r.json()).workflow_runs || []);
  }
  const GROUP_SAVE = 'Saving from the shared dashboard comes in the next phase. For now, make this change in your current dashboard.';
  async function runJob(job, payload, onStatus) {
    if (MODE === 'group') throw new Error(GROUP_SAVE);
    if (MODE !== 'static') return post('api/job', { job, payload });
    let before = null;
    try { before = new Set((await recentRuns()).map((r) => r.id)); } catch (e) { before = null; }
    await dispatch({ job, payload });
    if (!before) return { status: 'sent' };   // runs can't be watched from here: assume it goes through
    const t0 = Date.now();
    while (Date.now() - t0 < 25 * 60000) {
      await sleep(6000);
      let runs; try { runs = await recentRuns(); } catch (e) { continue; }
      const mine = runs.filter((r) => !before.has(r.id)).sort((x, y) => x.id - y.id)[0];
      if (!mine) { if (Date.now() - t0 > 4 * 60000) return { status: 'unknown' }; continue; }
      if (onStatus) onStatus(mine.status);
      if (mine.status === 'completed') return { status: mine.conclusion || 'unknown' };
    }
    return { status: 'timeout' };
  }
  dash.runJob = runJob;
  function applyLocal(ch) {
    if (!bundle) return;
    const list = (bundle.store[ch.path] || []).filter((d) => d.id !== ch.id);
    list.push(Object.assign({}, ch.data, { id: ch.id }));
    bundle.store[ch.path] = list;
  }
  function included(ch) {
    const doc = (bundle.store[ch.path] || []).find((d) => d.id === ch.id);
    if (!doc) return false;
    return Object.keys(ch.data).every((k) => JSON.stringify(doc[k]) === JSON.stringify(ch.data[k]));
  }
  async function sendChange(ch) {
    await dispatch({ job: 'save', payload: JSON.stringify({ op: ch.op, path: ch.path, id: ch.id, data: ch.data }) });
  }
  async function saveStatic(op, path, data, id) {
    const ch = { op, path: storePath(path), id, data, at: Date.now(), tries: 1 };
    await sendChange(ch);
    setPending(pendingList().filter((x) => !(x.path === ch.path && x.id === ch.id)).concat([ch]));
    applyLocal(ch);
    note('Saved. It reaches your other devices in about 2 minutes.');
  }
  function settlePending() {
    const keep = [];
    for (const ch of pendingList()) {
      if (included(ch)) continue;
      applyLocal(ch);
      if (Date.now() - ch.at > 8 * 60000 && ch.tries < 3) {
        ch.at = Date.now(); ch.tries += 1;
        sendChange(ch).catch((e) => console.error('re-send', e));
      }
      if (ch.tries < 3 || Date.now() - ch.at < 30 * 60000) keep.push(ch);
    }
    setPending(keep);
  }
  const db = {
    doc: (path) => ({
      set: async (data) => {
        if (MODE === 'group') throw new Error(GROUP_SAVE);
        if (MODE === 'static') { await saveStatic('set', path, data, String(path).split('/').pop()); await reloadStore(); return; }
        await post('api/store', { op: 'set', path: storePath(path), data });
        await reloadStore();
      },
    }),
    collection: (path) => ({
      add: async (data) => {
        if (MODE === 'group') throw new Error(GROUP_SAVE);
        if (MODE === 'static') {
          const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + Math.random().toString(16).slice(2, 6);
          await saveStatic('add', path, data, id);
          await reloadStore();
          return { id };
        }
        const j = await post('api/store', { op: 'add', path: storePath(path), data });
        await reloadStore();
        return { id: j.id };
      },
    }),
  };
  window.claude = { use: async (name) => (name === 'db' ? db : name === 'user' ? { id: async () => 'me' } : null) };

  /* ---------- loading data ---------- */
  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function toRows(answer) {
    if (Array.isArray(answer)) return answer;
    if (answer && typeof answer === 'object') {
      for (const k of ['data', 'result', 'results', 'list', 'items']) if (Array.isArray(answer[k])) return answer[k];
      return [answer];
    }
    return [];
  }
  async function loadOne(id) {
    const def = registry[id] || {};
    try {
      if (def.kind === 'file') {
        const j = MODE !== 'local' ? bundle.files[id] : await getJSON('data/files/' + id + '.json');
        if (!j) { state[id] = { status: 'error', data: null, error: 'Not made yet: it appears after the job that makes it has run.' }; return; }
        state[id] = { status: 'ok', data: j.rows || [], meta: j.meta || [], at: def.updated && def.updated.at };
      } else if (def.kind === 'live') {
        const j = MODE !== 'local' ? bundle.live[id] : await getJSON('data/live/' + id + '.json');
        if (!j) { state[id] = { status: 'connect', data: null }; return; }
        if (j.error) { state[id] = { status: 'error', data: null, error: j.error, at: j.at }; return; }
        const rows = loaders[id] ? loaders[id].fn({ answer: j.answer }) : toRows(j.answer);
        state[id] = { status: 'ok', data: rows || [], at: j.at };
      } else if (def.kind === 'store') {
        const docs = MODE !== 'local' ? bundle.store[def.path] : await getJSON('api/store?path=' + encodeURIComponent(def.path));
        state[id] = { status: 'ok', data: Array.isArray(docs) ? docs : [] };
      }
    } catch (e) {
      console.error('dataset ' + id, e);
      state[id] = { status: 'error', data: null, error: String(e && e.message || e) };
    }
  }
  async function loadAll(kinds) {
    const ids = Object.keys(registry).filter((id) => !kinds || kinds.includes(registry[id].kind));
    await Promise.all(ids.map(loadOne));
  }
  async function reloadStore() { await loadAll(['store']); recompute(); }

  /* ---------- calculations and drawing ---------- */
  function recompute() {
    Object.keys(calcs).forEach((n) => { delete state[n]; });
    let progress = true;
    while (progress) {
      progress = false;
      for (const [name, c] of Object.entries(calcs)) {
        if (state[name]) continue;
        const ins = c.inputs || [], opt = c.optional || [];   // optional: missing data is passed as an empty list
        if (!ins.every((i) => state[i])) continue;
        const bad = ins.filter((i) => !opt.includes(i)).map((i) => state[i]).find((s) => s.status !== 'ok');
        if (bad) state[name] = { status: bad.status === 'connect' ? 'connect' : bad.status === 'loading' ? 'loading' : 'error', data: null };
        else {
          try { state[name] = { status: 'ok', data: c.fn(...ins.map((i) => (state[i].status === 'ok' ? state[i].data : []))) || [] }; }
          catch (e) { console.error('calc ' + name, e); state[name] = { status: 'error', data: null, error: String(e && e.message || e) }; }
        }
        progress = true;
      }
    }
    Object.keys(calcs).forEach((n) => { if (!state[n]) state[n] = { status: 'error', data: null, error: 'missing input' }; });
    render();
  }
  function render() {
    document.querySelectorAll('[data-draw]').forEach((el) => {
      const f = draws[el.getAttribute('data-draw')];
      if (!f) return;
      try { f(el); } catch (e) { console.error('draw ' + el.getAttribute('data-draw'), e); }
    });
    dataCbs.forEach((cb) => { try { cb(); } catch (e) { console.error(e); } });
    drawStatus();
  }

  /* ---------- the status line: how fresh things are, and a refresh button ---------- */
  let statusEl = null;
  let refreshing = false;
  const ago = (iso) => {
    if (!iso) return 'never';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 48 * 60) return Math.round(m / 60) + ' h ago';
    return Math.round(m / 1440) + ' days ago';
  };
  let noteText = '', noteTimer = null;
  function note(t) {
    noteText = t; drawStatus();
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { noteText = ''; drawStatus(); }, 12000);
  }
  function drawStatus() {
    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.id = 'rt-status';
      const head = document.querySelector('.inv-head');
      (head ? head.parentNode : document.body).insertBefore(statusEl, head ? head.nextSibling : document.body.firstChild);
    }
    const hold = state.positions && state.positions.at;
    const prices = state.markets && state.markets.at;
    const brief = registry.brief && registry.brief.updated && registry.brief.updated.at;
    const stocks = registry.stocks && registry.stocks.updated && registry.stocks.updated.at;
    const parts = ['Holdings: ' + ago(hold), 'Prices: ' + (refreshing ? 'refreshing…' : ago(prices)), 'Brief: ' + ago(brief), 'Research: ' + ago(stocks)];
    if (MODE !== 'local' && bundle) parts.unshift('Page updated ' + ago(bundle.built));
    if (MODE === 'group' && groupKey) parts.unshift(groupKey.nickname || groupKey.id);
    statusEl.replaceChildren(document.createTextNode(parts.join(' · ')));
    if (MODE === 'group' && groupKey) {
      const lk = document.createElement('button');
      lk.type = 'button'; lk.className = 'btn btn-quiet'; lk.textContent = 'Lock';
      lk.addEventListener('click', () => { forgetKey().finally(() => location.reload()); });
      statusEl.appendChild(lk);
    }
    if (MODE === 'local' || (bundle && bundle.actions)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-quiet'; b.textContent = refreshing ? 'Refreshing…' : 'Refresh now'; b.disabled = refreshing;
      b.addEventListener('click', () => refreshLive(true));
      statusEl.appendChild(b);
    }
    if (noteText) {
      const n = document.createElement('span');
      n.className = 'rt-note'; n.textContent = ' ' + noteText;
      statusEl.appendChild(n);
    }
  }
  async function refreshStatic() {
    refreshing = true; drawStatus();
    const before = bundle.built;
    try {
      await dispatch({ job: 'live', payload: '' });
      note('Refreshing prices on GitHub: about 2 minutes. Holdings come from Claude, not this button.');
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 15000));
        let next;
        if (MODE === 'group') next = await openGroup(groupKey);
        else {
          const enc = await getJSON('data.json?t=' + Date.now());
          if (!enc) continue;
          next = await decrypt(enc, savedPass());
        }
        if (next && next.built !== before) { bundle = next; registry = bundle.registry || registry; if (MODE === 'static') settlePending(); await loadAll(); break; }
      }
      // GitHub can read prices but not your broker accounts: holdings arrive when Claude saves them
      note('Prices refreshed. Holdings were saved ' + ago(state.positions && state.positions.at) + ': Claude saves them each weekday after the US close, or ask Claude to refresh your holdings.');
    } catch (e) { console.error('refresh', e); note(String(e && e.message || e)); }
    refreshing = false;
    recompute();
  }
  async function refreshLive(force) {
    if (MODE === 'static' || MODE === 'group') { if (force && !refreshing) await refreshStatic(); return; }
    if (MODE !== 'local' || refreshing) return;
    try {
      const j = await post('api/refresh', { force: !!force });
      if (!j.started && !(j.refresh && j.refresh.running)) return;
      refreshing = true; drawStatus();
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await getJSON('api/status');
        if (s && s.refresh && !s.refresh.running) break;
      }
    } catch (e) { console.error('refresh', e); }
    refreshing = false;
    registry = (await getJSON('data/datasets.json')) || registry;
    await loadAll(['live']);
    recompute();
  }

  /* ---------- the phone copy: unlock with your passphrase ---------- */
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(enc, pass) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  function askPass(wrong) {
    return new Promise((resolve) => {
      const box = document.createElement('form');
      box.id = 'rt-lock';
      box.innerHTML = '<h2>Investing Dashboard</h2><p>Enter your passphrase to unlock.</p>' +
        (wrong ? '<p class="err">That passphrase didn’t work.</p>' : '') +
        '<input type="password" autocomplete="current-password" aria-label="Passphrase"><button class="btn" type="submit">Unlock</button>';
      document.body.appendChild(box);
      const inp = box.querySelector('input');
      inp.focus();
      box.addEventListener('submit', (ev) => { ev.preventDefault(); const v = inp.value; box.remove(); resolve(v); });
    });
  }
  const savedPass = () => { try { return localStorage.getItem('dash.pass'); } catch (e) { return null; } };
  async function unlock() {
    const enc = await getJSON('data.json?t=' + Date.now());
    if (!enc) throw new Error('No data published yet.');
    let pass = null;
    try { pass = localStorage.getItem('dash.pass'); } catch (e) { /* ignore */ }
    let wrong = false;
    for (;;) {
      if (!pass) pass = await askPass(wrong);
      try {
        const data = await decrypt(enc, pass);
        try { localStorage.setItem('dash.pass', pass); } catch (e) { /* ignore */ }
        return data;
      } catch (e) {
        try { localStorage.removeItem('dash.pass'); } catch (e2) { /* ignore */ }
        pass = null; wrong = true;
      }
    }
  }

  /* ---------- the shared (group) dashboard: profiles, each with its own vault ----------
     The page lists the group's profiles. You pick yours and unlock it with your passphrase on this device; the key
     stays in memory (or, if you ask, in this browser's own storage, still unreadable as a key). With it the page
     opens the market data (sealed to every member) and your own vault (sealed to you alone). */
  let groupKey = null, groupProfiles = [];
  const PERSONAL_NOTE = 'Your data in this dashboard is readable only with your key.';
  function idb(mode, fn) {
    return new Promise((ok, bad) => {
      const rq = indexedDB.open('invest-vault', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('keys');
      rq.onerror = () => bad(rq.error);
      rq.onsuccess = () => {
        const tx = rq.result.transaction('keys', mode), st = tx.objectStore('keys');
        const r = fn(st);
        tx.oncomplete = () => ok(r && r.result); tx.onerror = () => bad(tx.error);
      };
    });
  }
  const rememberKey = (k) => idb('readwrite', (st) => st.put(k, 'current')).catch(() => null);
  const recallKey = () => idb('readonly', (st) => st.get('current')).catch(() => null);
  const forgetKey = () => idb('readwrite', (st) => st.delete('current')).catch(() => null);
  function lockBox(html) {
    const old = document.getElementById('rt-lock'); if (old) old.remove();
    const box = document.createElement('form');
    box.id = 'rt-lock'; box.innerHTML = html;
    document.body.appendChild(box);
    return box;
  }
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function pickProfile() {
    return new Promise((resolve) => {
      const box = lockBox('<h2>Investing Dashboard</h2><p>Who’s looking?</p><div class="rt-profiles"></div>' +
        '<button type="button" class="btn btn-quiet" data-new>New profile</button>' +
        '<p class="muted small">' + PERSONAL_NOTE + '</p>');
      const list = box.querySelector('.rt-profiles');
      if (!groupProfiles.length) list.innerHTML = '<p class="muted">No profiles yet. Make the first one.</p>';
      groupProfiles.forEach((p) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn'; b.textContent = p.nickname || p.id;
        b.addEventListener('click', () => { box.remove(); resolve(p); });
        list.appendChild(b);
      });
      box.querySelector('[data-new]').addEventListener('click', () => { box.remove(); resolve('new'); });
      box.addEventListener('submit', (ev) => ev.preventDefault());
    });
  }
  function askProfilePass(p, wrong) {
    return new Promise((resolve) => {
      const box = lockBox('<h2>' + esc(p.nickname || p.id) + '</h2><p>Enter your passphrase to unlock.</p>' +
        (wrong ? '<p class="err">That didn’t unlock it.</p>' : '') +
        '<input type="password" autocomplete="current-password" aria-label="Passphrase">' +
        '<label class="small"><input type="checkbox" data-remember> Remember on this device</label>' +
        '<button class="btn" type="submit">Unlock</button>' +
        '<p class="small"><a href="#" data-back>Not you?</a> · <a href="#" data-rec>Use your recovery key</a></p>');
      const inp = box.querySelector('input[type=password]');
      inp.focus();
      box.querySelector('[data-back]').addEventListener('click', (ev) => { ev.preventDefault(); box.remove(); resolve({ back: true }); });
      box.querySelector('[data-rec]').addEventListener('click', (ev) => { ev.preventDefault(); box.remove(); resolve({ recovery: true }); });
      box.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const v = { pass: inp.value, remember: box.querySelector('[data-remember]').checked };
        box.remove(); resolve(v);
      });
    });
  }
  function askRecovery(p, wrong) {
    return new Promise((resolve) => {
      const box = lockBox('<h2>' + esc(p.nickname || p.id) + '</h2><p>Paste your recovery key.</p>' +
        (wrong ? '<p class="err">That key doesn’t open this profile.</p>' : '') +
        '<textarea rows="4" aria-label="Recovery key" style="width:min(420px,90vw)"></textarea><button class="btn" type="submit">Unlock</button>' +
        '<p class="small"><a href="#" data-back>Back</a></p>');
      box.querySelector('[data-back]').addEventListener('click', (ev) => { ev.preventDefault(); box.remove(); resolve(null); });
      box.addEventListener('submit', (ev) => { ev.preventDefault(); const v = box.querySelector('textarea').value; box.remove(); resolve(v); });
    });
  }
  function save(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  async function newProfileFlow() {
    for (let err = ''; ;) {
      const box = lockBox('<h2>New profile</h2><p class="small">Made on this device. Your passphrase never leaves it.</p>' +
        (err ? '<p class="err">' + esc(err) + '</p>' : '') +
        '<input name="nick" placeholder="Nickname others will see" aria-label="Nickname" maxlength="30">' +
        '<input name="p1" type="password" autocomplete="new-password" placeholder="Passphrase (five or more random words)" aria-label="Passphrase">' +
        '<input name="p2" type="password" autocomplete="new-password" placeholder="The same passphrase again" aria-label="Repeat passphrase">' +
        '<button class="btn" type="submit">Make my profile</button><p class="small"><a href="#" data-back>Back</a></p>');
      const got = await new Promise((resolve) => {
        box.querySelector('[data-back]').addEventListener('click', (ev) => { ev.preventDefault(); resolve(null); });
        box.addEventListener('submit', (ev) => { ev.preventDefault(); resolve({ nick: box.nick.value.trim(), p1: box.p1.value, p2: box.p2.value }); });
      });
      box.remove();
      if (!got) return null;
      const id = got.nick.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 31);
      if (!got.nick || id.length < 2) { err = 'Choose a nickname of two or more letters.'; continue; }
      if (groupProfiles.some((p) => p.id === id)) { err = 'That nickname is taken.'; continue; }
      if (got.p1 !== got.p2) { err = 'The two passphrases differ.'; continue; }
      if (got.p1.length < 20 || got.p1.trim().split(/\s+/).length < 4) { err = 'Use a longer passphrase: at least four words and 20 characters.'; continue; }
      const made = await window.vault.newProfile(id, got.nick, got.p1);
      const done = lockBox('<h2>Profile made</h2>' +
        '<p>1. Save your <b>recovery key</b> somewhere offline (a password manager or paper). It opens your data if you forget the passphrase. Never upload it or share it.</p>' +
        '<textarea rows="4" readonly style="width:min(460px,90vw)">' + esc(made.recovery) + '</textarea>' +
        '<button type="button" class="btn btn-quiet" data-rk>Download the recovery key</button>' +
        '<p>2. Download <b>profile.json</b> and send it to the group’s owner. It holds your public key and your private key locked with your passphrase, so it is safe to share.</p>' +
        '<button type="button" class="btn" data-pj>Download profile.json</button>' +
        '<p class="small">Once it is added, your profile appears on this screen.</p><button type="button" class="btn btn-quiet" data-ok>Done</button>');
      done.querySelector('[data-rk]').addEventListener('click', () => save(id + '-recovery-key.txt', made.recovery + '\n'));
      done.querySelector('[data-pj]').addEventListener('click', () => save('profile.json', JSON.stringify(made.profile, null, 1) + '\n'));
      await new Promise((ok) => done.querySelector('[data-ok]').addEventListener('click', ok));
      done.remove();
      return null;
    }
  }
  async function chooseAndUnlock() {
    for (;;) {
      const p = await pickProfile();
      if (p === 'new') { await newProfileFlow(); continue; }
      let wrong = false;
      for (;;) {
        const a = await askProfilePass(p, wrong);
        if (a.back) break;
        try {
          if (a.recovery) {
            const rk = await askRecovery(p, false);
            if (rk === null) continue;
            const key = await window.vault.unlockRecovery(p, rk);
            return Object.assign(key, { nickname: p.nickname });
          }
          const key = Object.assign(await window.vault.unlock(p, a.pass), { nickname: p.nickname });
          if (a.remember) await rememberKey(key);
          return key;
        } catch (e) { wrong = true; }
      }
    }
  }
  async function openGroup(key) {
    const env = await getJSON('group/market.enc?t=' + Date.now());
    if (!env) throw new Error('The market data hasn’t been published yet.');
    let b;
    try { b = await window.vault.openJSON(env, key); }
    catch (e) { throw new Error('Your profile isn’t on the published page yet. It appears after the next update.'); }
    b.files = b.files || {}; b.live = b.live || {}; b.store = b.store || {};
    const mine = await getJSON('group/vaults/' + encodeURIComponent(key.id) + '.json?t=' + Date.now());
    for (const [path, sealed] of Object.entries((mine && mine.files) || {})) {
      const m = /^datasets\/([a-z0-9_]+)\.enc$/.exec(path);
      if (!m) continue;
      try {
        const d = await window.vault.openJSON(sealed, key);
        const def = b.registry && b.registry[m[1]];
        if (!def) continue;
        if (def.kind === 'file') b.files[m[1]] = d.data;
        else if (def.kind === 'live') b.live[m[1]] = d.data;
        else if (def.kind === 'store') b.store[def.path] = d.data;
        if (d.updated) def.updated = d.updated;
      } catch (e) { console.error('vault file ' + path, e); }
    }
    const act = await getJSON('group/actions/' + encodeURIComponent(key.id) + '.enc?t=' + Date.now());
    if (act) { try { const a = await window.vault.openJSON(act, key); if (a && a.token) b.actions = a; } catch (e) { /* not for this profile */ } }
    return b;
  }
  async function groupStart() {
    groupProfiles = (await getJSON('group/profiles.json?t=' + Date.now())) || [];
    let key = await recallKey();
    if (key && !groupProfiles.some((p) => p.id === key.id && p.public_key === key.pub)) { await forgetKey(); key = null; }
    if (key) key.remembered = true;
    for (;;) {
      if (!key) key = await chooseAndUnlock();
      try { bundle = await openGroup(key); break; }
      catch (e) {
        const box = lockBox('<h2>' + esc(key.nickname || key.id) + '</h2><p class="err">' + esc(e.message || e) + '</p><button class="btn" type="submit">Back</button>');
        await new Promise((ok) => box.addEventListener('submit', (ev) => { ev.preventDefault(); ok(); }));
        box.remove(); await forgetKey(); key = null;
      }
    }
    groupKey = key;
    registry = bundle.registry || {};
    if (!key.remembered) {   // lock again after 15 minutes without use
      let last = Date.now();
      ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((t) => addEventListener(t, () => { last = Date.now(); }, { passive: true }));
      setInterval(() => { if (Date.now() - last > 15 * 60000) location.reload(); }, 60000);
    }
  }

  /* ---------- start ---------- */
  window.dashStart = async function () {
    try {
      if (MODE === 'group') await groupStart();
      else if (MODE === 'static') { bundle = await unlock(); registry = bundle.registry || {}; settlePending(); }
      else registry = (await getJSON('data/datasets.json')) || {};
      Object.keys(registry).forEach((id) => { state[id] = { status: 'loading', data: null }; });
      render();
      await loadAll();
      recompute();
      if (MODE === 'local') refreshLive(false);
    } catch (e) {
      console.error(e);
      const p = document.createElement('p');
      p.className = 'err'; p.style.padding = '1em';
      p.textContent = 'The dashboard couldn’t load its data: ' + (e && e.message || e);
      document.body.prepend(p);
    }
  };
})();
