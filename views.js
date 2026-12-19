const D = (id) => dash.data(id);
const fmtA = (v, d) => {
  if (v === null || v === undefined || isNaN(v)) return '—';
  const n = Math.abs(Number(v)).toLocaleString('en-AU', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  return (Number(v) < 0 ? '−' : '') + 'A$' + n;
};
const fmtP = (v, d, sign) => {
  if (v === null || v === undefined || isNaN(v)) return '—';
  const x = Number(v);
  return (sign && x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d === undefined ? 1 : d) + '%';
};
const fmtN = (v, d) => (v === null || v === undefined || isNaN(v) ? '—' : Number(v).toLocaleString('en-AU', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
const CUR = { USD: 'US$', AUD: 'A$', HKD: 'HK$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'C$', KRW: '₩', INR: '₹', CNY: 'CN¥', TWD: 'NT$', SGD: 'S$', NZD: 'NZ$', CHF: 'CHF ', SEK: 'SEK ', DKK: 'DKK ', NOK: 'NOK ' };
const fmtPrice = (v, cur) => (v === null || v === undefined || isNaN(v) ? '—' : (CUR[cur] || (cur ? cur + ' ' : '')) + fmtN(v, 2));
const fmtCap = (m) => (m === null || m === undefined || isNaN(m) ? '—' : m >= 1000 ? 'US$' + fmtN(m / 1000, 1) + 'B' : 'US$' + fmtN(m) + 'M');
const fmtDate = (s) => {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(s);
  return Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1];
};
const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === false) return;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'click') e.addEventListener('click', v);
    else e.setAttribute(k, v === true ? '' : String(v));
  });
  kids.flat().forEach((k) => {
    if (k === null || k === undefined || k === false) return;
    e.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  });
  return e;
};
const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : null);
const scoreCls = (s) => (s === null || s === undefined ? 'pill' : s >= 75 ? 'pill pill-top' : s >= 60 ? 'pill pill-good' : s >= 45 ? 'pill pill-mid' : 'pill pill-weak');
const signCls = (v) => (v === null || v === undefined ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '');
const MKT = { US: 'US-listed', ASX: 'ASX', HK: 'Hong Kong', CN: 'China A', JP: 'Japan', UK: 'UK', EU: 'Europe', CA: 'Canada', KR: 'South Korea', TW: 'Taiwan', IN: 'India', SG: 'Singapore', BR: 'Brazil', NZ: 'New Zealand' };

function ready(e, ids, failText) {
  for (const id of ids) {
    const st = D(id).status;
    if (st === 'loading' || st === 'missing') { e.classList.add('dash-skeleton'); e.replaceChildren(document.createTextNode('—')); return false; }
    if (st === 'connect' || st === 'declined') { e.classList.remove('dash-skeleton'); e.replaceChildren(el('span', { class: 'muted', text: 'Waiting for Webull access.' })); return false; }
    if (st === 'error') { e.classList.remove('dash-skeleton'); e.replaceChildren(el('span', { class: 'err', text: failText || 'Could not load this.' })); return false; }
  }
  e.classList.remove('dash-skeleton');
  return true;
}
function readyBody(tb, ids, cols, failText) {
  for (const id of ids) {
    const st = D(id).status;
    const msg = st === 'loading' || st === 'missing' ? 'Loading…' : st === 'connect' || st === 'declined' ? 'Waiting for Webull access.' : st === 'error' ? (failText || 'Could not load this table.') : null;
    if (msg) { tb.replaceChildren(el('tr', {}, el('td', { colspan: cols, class: st === 'error' ? 'err' : 'muted', text: msg }))); return false; }
  }
  return true;
}
const row0 = (id) => (D(id).status === 'ok' && D(id).data && D(id).data[0]) || null;

/* ---------- Today ---------- */
dash.draw('kTotal', (e) => { if (ready(e, ['summary'])) e.textContent = fmtA(row0('summary').total_aud); });
dash.draw('kPl', (e) => {
  if (!ready(e, ['summary'])) return;
  const s = row0('summary');
  e.textContent = fmtA(s.pl_aud) + ' (' + fmtP(s.pl_pct, 1, true) + ')';
  e.className = 'kpi-v ' + signCls(s.pl_aud);
});
dash.draw('kCore', (e) => { if (ready(e, ['summary'])) e.textContent = fmtP(row0('summary').core_pct); });
dash.draw('kCoreT', (e) => { if (ready(e, ['settings'])) e.textContent = fmtP(row0('settings').core_pct, 0); });
dash.draw('kBig', (e) => {
  if (!ready(e, ['summary'])) return;
  const s = row0('summary');
  e.textContent = s.biggest_symbol ? s.biggest_symbol + ' · ' + fmtP(s.biggest_pct) : '—';
  e.className = 'kpi-v ' + (s.biggest_pct > s.max_stock_pct ? 'down' : '');
});
dash.draw('kBigLimit', (e) => { if (ready(e, ['settings'])) e.textContent = fmtP(row0('settings').max_stock_pct, 0); });

dash.draw('planLead', (e) => {
  if (!ready(e, ['plan', 'settings', 'summary'])) return;
  const rows = D('plan').data;
  const buys = rows.filter((r) => r.action === 'Buy');
  const save = rows.find((r) => r.action === 'Save');
  const cash = Math.max(0, Number(row0('summary').cash_aud || 0));
  const pool = fmtA(row0('settings').fortnightly_aud) + (cash >= 1 ? ' plus ' + fmtA(cash) + ' cash already in your accounts' : '');
  if (!buys.length) {
    e.textContent = save ? 'Keep your ' + pool + ' as cash this fortnight, ready for your first ' + save.ticker + ' purchase.' : 'Nothing passes your limits this fortnight, so keep your ' + pool + ' as cash.';
    return;
  }
  e.textContent = 'Of your ' + pool + ': ' + buys.map((r) => fmtA(r.amount_aud) + ' into ' + r.ticker + (r.via === 'IBKR' ? ' (in IBKR)' : '')).join(', ') + (save ? ', and keep ' + fmtA(save.amount_aud) + ' for ' + save.ticker : '') + '.';
});
dash.draw('planRows', (tb) => {
  if (!readyBody(tb, ['plan'], 6)) return;
  const rows = D('plan').data;
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.step },
    el('td', { text: r.step }), el('td', { text: r.action }), el('td', { class: 'tk', text: r.ticker || '—' }),
    el('td', { class: 'num', text: fmtA(r.amount_aud) }), el('td', { class: 'hide-sm', text: r.via || '' }), el('td', { class: 'wrap', text: r.note }))));
});

dash.draw('alertList', (ul) => {
  if (!ready(ul, ['alerts'])) return;
  const rows = D('alerts').data;
  if (!rows.length) { ul.replaceChildren(el('li', { class: 'muted', text: 'No warnings. Your portfolio is inside all your limits.' })); return; }
  ul.replaceChildren(...rows.map((r, i) => el('li', { class: 'alert alert-' + r.level.toLowerCase(), 'data-source': 'alerts', 'data-row': i, 'data-field': 'title' },
    el('span', { class: 'lvl', text: r.level === 'Info' ? 'Note' : r.level }), el('b', { text: r.title }), el('span', { class: 'muted block', text: r.detail }))));
});

dash.draw('topList', (ul) => {
  if (!ready(ul, ['scores', 'stocks'])) return;
  const why = {}; D('stocks').data.forEach((r) => { why[r.ticker] = r.why1; });
  ul.replaceChildren(...D('scores').data.slice(0, 6).map((r) => el('li', { class: 'toprow', click: () => { dash.setParams({ pick: r.ticker }); openTab('scores'); } },
    el('span', { class: scoreCls(r.score), 'data-source': 'scores', 'data-where': 'ticker=' + encodeURIComponent(r.ticker), 'data-field': 'score', text: r.score }),
    el('span', { class: 'toptext' }, el('b', { text: r.ticker + ' · ' + r.name + (r.buy_via === 'IBKR' ? ' (IBKR)' : '') }), el('span', { class: 'muted block', text: why[r.ticker] || '' })))));
});

dash.draw('radarMini', (ul) => {
  if (!ready(ul, ['ideas'])) return;
  const rows = D('ideas').data.filter((r) => r.verdict !== 'Avoid').slice(0, 3);
  if (!rows.length) { ul.replaceChildren(el('li', { class: 'muted', text: 'Nothing on the radar is worth a look right now.' })); return; }
  ul.replaceChildren(...rows.map((r) => el('li', { class: 'toprow', click: () => openTab('radar') },
    el('span', { class: scoreCls(r.score), 'data-source': 'ideas', 'data-where': 'ticker=' + encodeURIComponent(r.ticker), 'data-field': 'score', text: r.score }),
    el('span', { class: 'toptext' }, el('b', { text: r.ticker + ' · ' + r.verdict + (r.move_pct === null ? '' : ' · ' + fmtP(r.move_pct, 0, true)) }), el('span', { class: 'muted block', text: r.catalyst })))));
});

dash.draw('dipList', (ul) => {
  if (!ready(ul, ['scores'])) return;
  const rows = D('scores').data.filter((r) => r.dip);
  if (!rows.length) { ul.replaceChildren(el('li', { class: 'muted', text: 'No quality stock is 25% or more below its 52-week high right now.' })); return; }
  ul.replaceChildren(...rows.slice(0, 6).map((r) => el('li', {},
    el('b', { text: r.ticker }), ' is ',
    el('span', { 'data-source': 'scores', 'data-where': 'ticker=' + encodeURIComponent(r.ticker), 'data-field': 'from_high', text: fmtP(Math.abs(r.from_high), 0) }),
    ' below its 52-week high · score ', el('span', { 'data-source': 'scores', 'data-where': 'ticker=' + encodeURIComponent(r.ticker), 'data-field': 'score', text: r.score }))));
});

dash.draw('pulseList', (ul) => {
  if (!ready(ul, ['news'])) return;
  const rows = D('news').data.filter((r) => r.tone !== 'Upcoming').slice(0, 4);
  ul.replaceChildren(...rows.map((r) => el('li', { 'data-source': 'news', 'data-where': 'headline=' + encodeURIComponent(r.headline), 'data-field': 'headline' },
    el('span', { class: 'tone tone-' + r.tone.toLowerCase(), text: r.tone }), ' ', r.headline)));
});

/* ---------- Radar ---------- */
dash.draw('rKpis', (box) => {
  if (!ready(box, ['ideas'])) return;
  const rows = D('ideas').data;
  const sm = row0('summary');
  const st = row0('settings');
  const maxIdea = sm ? Math.max(0, Math.round(sm.total_aud * 0.01 / 10) * 10) : null;
  const bucket = sm && st ? Math.round(sm.total_aud * st.radar_pct / 100 / 10) * 10 : null;
  const k = (label, value, field) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-l', text: label }), el('span', { class: 'kpi-v', 'data-source': 'ideas', text: value }));
  box.replaceChildren(
    k('Ideas on the radar', String(rows.length)),
    k('Worth researching', String(rows.filter((r) => r.verdict === 'Research').length)),
    k('Most for one idea (1%)', maxIdea === null ? '—' : fmtA(maxIdea)),
    k('Most for all ideas (' + (st ? st.radar_pct : 5) + '%)', bucket === null ? '—' : fmtA(bucket)));
});
dash.draw('ideaCards', (box) => {
  if (!ready(box, ['ideas'])) return;
  const f = dash.params().rv || '';
  const rows = D('ideas').data.filter((r) => !f || r.verdict === f);
  if (!rows.length) { box.replaceChildren(el('p', { class: 'muted', text: f ? 'No ideas with this verdict right now.' : 'Nothing on the radar yet. The next scan adds ideas.' })); return; }
  const sm = row0('summary');
  const maxIdea = sm ? Math.max(0, Math.round(sm.total_aud * 0.01 / 10) * 10) : null;
  box.replaceChildren(...rows.map((r) => {
    const u = safeUrl(r.source_url);
    const w = 'ticker=' + encodeURIComponent(r.ticker);
    const facts = [r.move_days > 1 ? ' over ' + r.move_days + ' days' : ' in a day'];
    if (r.volume_x) facts.push(' · volume ' + fmtN(r.volume_x, 1) + '× normal');
    if (r.mcap_usd_m) facts.push(' · worth ' + fmtCap(r.mcap_usd_m));
    if (r.price !== null) facts.push(' · ' + fmtPrice(r.price, r.currency));
    return el('article', { class: 'card news idea', 'data-source': 'ideas', 'data-where': w, 'data-field': 'catalyst' },
      el('div', { class: 'news-top' },
        el('span', { class: 'vd vd-' + r.verdict.toLowerCase(), 'data-source': 'ideas', 'data-where': w, 'data-field': 'verdict', text: r.verdict }),
        el('span', { class: scoreCls(r.score), 'data-source': 'ideas', 'data-where': w, 'data-field': 'score', text: r.score }),
        el('span', { class: 'muted small', text: 'Found ' + fmtDate(r.found) + ' · ' + (r.exchange || r.market) + (r.country ? ' · ' + r.country : '') })),
      el('p', { class: 'news-h' }, el('b', { text: r.ticker }), ' · ' + r.name),
      el('p', { class: 'small' }, el('span', { class: signCls(r.move_pct) + ' b', text: r.move_pct === null ? '—' : fmtP(r.move_pct, 1, true) }), ...facts),
      el('p', {}, el('b', { text: r.catalyst_type + ': ' }), r.catalyst),
      r.flags_text ? el('p', { class: 'small flagtext', text: 'Red flags: ' + r.flags_text }) : null,
      r.note ? el('p', { class: 'muted small', text: r.note }) : null,
      el('p', { class: 'small' }, 'Source: ', u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: r.source_name || 'link' }) : (r.source_name || '—'),
        r.source_type === 'Forum/social' ? el('span', { class: 'trust-low', text: ' · low-trust source' }) : '', r.news_date ? ' · ' + fmtDate(r.news_date) : ''),
      el('p', { class: 'small muted', text: 'Buy in ' + r.buy_via + (maxIdea ? ' · at most ' + fmtA(maxIdea) + ' (1% of your portfolio)' : '') + ' · news ' + r.catalyst_score + '/10, business ' + r.quality_score + '/10, volume ' + r.volume_score + '/10' }));
  }));
});
dash.draw('sigRows', (tb) => {
  if (!readyBody(tb, ['signals'], 6, 'Could not load the US movers from Yahoo Finance.')) return;
  const rows = D('signals').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'muted', text: 'No US company over US$300M made a big or unusual move on the last trading day. US markets trade about 1:30am–8am Sydney time in summer.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.symbol },
    el('td', { class: 'tk' }, el('b', { text: r.symbol }), el('span', { class: 'muted block hide-sm', text: r.name })),
    el('td', { class: 'num ' + signCls(r.change_pct), text: fmtP(r.change_pct, 1, true) }),
    el('td', { class: 'num hide-sm', text: r.rel_vol === null ? '—' : fmtN(r.rel_vol, 1) + '×' }),
    el('td', { class: 'num hide-sm', text: fmtCap(r.mcap_usd_m) }),
    el('td', { text: r.signal }),
    el('td', {}, r.on_radar ? el('a', { href: '#radar', class: 'small', click: (ev) => { ev.preventDefault(); dash.setParams({ rv: null }); }, text: 'On radar: ' + r.radar_verdict })
      : el('a', { href: 'https://www.google.com/search?tbm=nws&q=' + encodeURIComponent(r.symbol + ' ' + r.name + ' stock'), target: '_blank', rel: 'noopener', text: 'Find the news' })))));
});

/* ---------- Scores ---------- */
dash.draw('mktSel', (sel) => {
  const g = D('scores');
  const ms = g.status === 'ok' ? Array.from(new Set(g.data.map((r) => r.market))).sort() : [];
  sel.replaceChildren(new Option('All markets', ''), ...ms.map((m) => new Option(MKT[m] || m, m)));
  sel.value = dash.params().mkt || '';
  sel.onchange = () => dash.setParams({ mkt: sel.value || null });
});
dash.draw('sectorSel', (sel) => {
  const g = D('scores');
  const secs = g.status === 'ok' ? Array.from(new Set(g.data.map((r) => r.sector))).sort() : [];
  sel.replaceChildren(new Option('All sectors', ''), ...secs.map((s) => new Option(s, s)));
  sel.value = dash.params().sec || '';
  sel.onchange = () => dash.setParams({ sec: sel.value || null });
});
const pv = (v) => (v === null || v === undefined ? '—' : v);
const sortKey = (r, k) => (k === 'quality' ? r.quality : k === 'value' ? r.value : k === 'momentum' ? r.momentum : k === 'upside' ? (r.upside === null ? -999 : r.upside) : k === 'fall' ? -(r.from_high === null ? 0 : r.from_high) : r.score);
dash.draw('scoreRows', (tb) => {
  if (!readyBody(tb, ['scores'], 15)) return;
  const p = dash.params();
  let rows = D('scores').data.filter((r) => (!p.mkt || r.market === p.mkt) && (!p.sec || r.sector === p.sec));
  rows = rows.slice().sort((a, b) => sortKey(b, p.sort || 'score') - sortKey(a, p.sort || 'score'));
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 15, class: 'muted', text: 'No stocks match these filters.' }))); return; }
  tb.replaceChildren(...rows.map((r, i) => el('tr', { 'data-key': r.ticker, class: 'clickable' + (p.pick === r.ticker ? ' sel' : ''), click: () => dash.setParams({ pick: r.ticker }) },
    el('td', { class: 'muted', text: i + 1 }),
    el('td', { class: 'tk' }, el('b', { text: r.ticker }), el('span', { class: 'muted block hide-sm', text: r.name })),
    el('td', { class: 'hide-sm', text: MKT[r.market] || r.market }),
    el('td', { class: 'hide-sm', text: r.buy_via }),
    el('td', {}, el('span', { class: scoreCls(r.score), text: r.score }), r.low_data ? el('span', { class: 'muted block small', title: 'Figures for only ' + r.coverage + ' of the 5 figure-based parts', text: 'low data' }) : null),
    el('td', { class: 'num hide-sm', text: pv(r.quality) }), el('td', { class: 'num hide-sm', text: pv(r.growth) }), el('td', { class: 'num hide-sm', text: pv(r.value) }),
    el('td', { class: 'num hide-sm', text: pv(r.momentum) }), el('td', { class: 'num hide-sm', text: pv(r.news) }), el('td', { class: 'num hide-sm', text: pv(r.risk) }),
    el('td', { class: 'num', text: fmtPrice(r.price, r.currency) }),
    el('td', { class: 'num ' + signCls(r.chg_52w), text: fmtP(r.chg_52w, 0, true) }),
    el('td', { class: 'num hide-sm', text: r.fwd_pe === null ? '—' : fmtN(r.fwd_pe, 1) }),
    el('td', { class: 'num hide-sm ' + signCls(r.upside), text: r.upside === null ? '—' : fmtP(r.upside, 0, true) }))));
});
dash.draw('detail', (box) => {
  if (!ready(box, ['scores', 'stocks'])) return;
  const pick = dash.params().pick || D('scores').data[0].ticker;
  const nodes = shareDetail(pick);
  if (!nodes) { box.replaceChildren(el('p', { class: 'muted', text: 'Pick a stock in the table to see why it scores the way it does.' })); return; }
  box.replaceChildren(...nodes);
});
function shareDetail(pick) {
  const s = D('scores').data.find((r) => r.ticker === pick);
  const f = D('stocks').data.find((r) => r.ticker === pick);
  if (!s || !f) return null;
  const w = (k) => 'ticker=' + encodeURIComponent(k);
  const bar = (label, v, weight) => el('div', { class: 'pbar' },
    el('span', { class: 'pbar-l', text: label + ' (' + weight + ')' }),
    el('span', { class: 'pbar-t' }, el('span', { class: 'pbar-f', style: 'width:' + (v === null || v === undefined ? 0 : Math.max(0, Math.min(100, v * 10))) + '%' })),
    el('span', { class: 'pbar-v num', 'data-source': 'scores', 'data-where': w(pick), 'data-field': label.toLowerCase(), text: v === null || v === undefined ? 'no data' : v + '/10' }));
  const news = safeUrl(f.news_url);
  const src = safeUrl(f.source_url);
  return [
    el('div', { class: 'det-head' },
      el('span', { class: scoreCls(s.score) + ' pill-lg', 'data-source': 'scores', 'data-where': w(pick), 'data-field': 'score', text: s.score }),
      el('div', {}, el('h3', { text: f.name + ' (' + f.ticker + ')' }), el('span', { class: 'muted', text: s.band + ' · ' + f.sector + ' · ' + f.country + ' · ' + f.exchange }),
        s.coverage < 5 ? el('span', { class: 'muted block small', text: 'Based on figures for ' + s.coverage + ' of the 5 figure-based parts' + (s.low_data ? ': low data, so it isn’t picked automatically.' : '; the missing part is left out, not scored as bad.') }) : null)),
    el('div', { class: 'pbars' }, bar('Quality', s.quality, '25%'), bar('Growth', s.growth, '20%'), bar('Value', s.value, '20%'), bar('Momentum', s.momentum, '15%'), bar('News', s.news, '10%'), bar('Risk', s.risk, '10%')),
    el('div', { class: 'cols2' },
      el('div', {}, el('h4', { class: 'good-h', text: 'Why it could be a buy' }), el('ul', { class: 'bul' }, [f.why1, f.why2, f.why3].filter(Boolean).map((t) => el('li', { text: t })))),
      el('div', {}, el('h4', { class: 'bad-h', text: 'Cons and risks' }), el('ul', { class: 'bul' }, [f.con1, f.con2, f.con3].filter(Boolean).map((t) => el('li', { text: t }))))),
    el('p', {}, el('b', { text: 'Latest news (' + fmtDate(f.news_date) + '): ' }), f.news_note, ' ', news ? el('a', { href: news, target: '_blank', rel: 'noopener', text: 'Read' }) : null),
    el('dl', { class: 'facts' },
      el('dt', { text: 'Price' }), el('dd', { 'data-source': 'scores', 'data-where': w(pick), 'data-field': 'price', text: fmtPrice(s.price, s.currency) + (s.live ? ' · live' : ' · ' + fmtDate(f.price_date)) }),
      el('dt', { text: 'Today' }), el('dd', { class: signCls(s.day_chg), text: s.day_chg === null ? '—' : fmtP(s.day_chg, 1, true) }),
      el('dt', { text: s.pe_past_used ? 'P/E (past year)' : 'Forward P/E' }), el('dd', { text: s.fwd_pe === null ? '—' : fmtN(s.fwd_pe, 1) + (s.pe_past_used ? ' (the forecast P/E of ' + fmtN(f.fwd_pe, 1) + ' looked wrong, so the past one is used)' : '') }),
      el('dt', { text: 'Return on equity' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'roe', text: fmtP(f.roe) }),
      el('dt', { text: 'Operating margin' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'op_margin', text: fmtP(f.op_margin) }),
      el('dt', { text: 'Sales growth forecast' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'rev_growth', text: fmtP(f.rev_growth) + (f.eps_growth == null ? '' : '; earnings ' + fmtP(f.eps_growth, 0, true)) + (s.growth_from_eps ? ' (earnings growth used: sales growing much faster than earnings, as when an acquisition adds sales)' : '') }),
      el('dt', { text: 'Free cash flow yield' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'fcf_yield', text: f.fcf_yield == null ? '—' : fmtP(f.fcf_yield, 1) + ' of its market value a year' + (f.fcf_yield < 0 ? ' (spending more cash than it brings in)' : '') }),
      el('dt', { text: 'Cash reinvested' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'reinvest_pct', text: f.reinvest_pct == null ? '—' : 'about ' + fmtP(f.reinvest_pct, 0) + ' of operating cash flow goes back into the business (data centres, factories and the like)' }),
      el('dt', { text: 'Net debt / EBITDA' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'net_debt_ebitda', text: f.net_debt_ebitda == null ? '—' : f.net_debt_ebitda <= 0 ? 'more cash than debt' : fmtN(f.net_debt_ebitda, 1) + ' years of operating cash earnings' + (f.net_debt_ebitda > 3.5 ? ' (high)' : f.net_debt_ebitda > 2.5 ? ' (fairly high)' : '') }),
      el('dt', { text: 'Debt / equity' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'debt_equity', text: fmtN(f.debt_equity, 2) }),
      el('dt', { text: 'Beta (volatility)' }), el('dd', { 'data-source': 'stocks', 'data-where': w(pick), 'data-field': 'beta', text: fmtN(f.beta, 2) }),
      el('dt', { text: 'Analysts' }), el('dd', { text: (f.analyst || '—') + (s.upside === null ? '' : ' · target ' + fmtP(s.upside, 0, true) + ' from here') }),
      el('dt', { text: 'Below 52-week high' }), el('dd', { text: s.from_high === null ? '—' : fmtP(s.from_high, 0, true) }),
      el('dt', { text: 'How to buy' }), el('dd', { text: (s.buy_via === 'IBKR' ? 'In IBKR (not on Webull). ' : 'In IBKR or Webull. ') + (f.buy_note || '') })),
    el('p', { class: 'muted small' }, 'Figures from ', src ? el('a', { href: src, target: '_blank', rel: 'noopener', text: /yahoo/.test(src) ? 'Yahoo Finance' : 'StockAnalysis' }) : 'Yahoo Finance', ' (' + fmtDate(f.price_date) + ')', s.live ? '; price from Yahoo Finance at the last run.' : '.')];
}

/* ---------- Portfolio ---------- */
dash.draw('pTotal', (e) => { if (ready(e, ['summary'])) e.textContent = fmtA(row0('summary').total_aud); });
dash.draw('pCash', (e) => { if (ready(e, ['summary'])) e.textContent = fmtA(row0('summary').cash_aud, 2); });
dash.draw('pPl', (e) => { if (!ready(e, ['summary'])) return; const s = row0('summary'); e.textContent = fmtA(s.pl_aud) + ' (' + fmtP(s.pl_pct, 1, true) + ')'; e.className = 'kpi-v ' + signCls(s.pl_aud); });
dash.draw('pN', (e) => { if (ready(e, ['summary'])) e.textContent = row0('summary').n_holdings; });
dash.draw('pFx', (e) => { if (!ready(e, ['summary'])) return; const s = row0('summary'); e.textContent = s.usd_per_aud ? 'US$' + s.usd_per_aud.toFixed(4) : '—'; });

function hbars(svgBox, rows, opts) {
  const W = Math.max(280, svgBox.clientWidth || 600);
  const rowH = 30, left = Math.min(170, W * 0.42), right = 56, top = 6;
  const H = top + rows.length * rowH + 22;
  const max = Math.max(opts.max || 0, ...rows.map((r) => r.v), opts.limit || 0) * 1.05 || 1;
  const x = (v) => left + (v / max) * (W - left - right);
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (t, a, txt) => { const n = document.createElementNS(ns, t); Object.entries(a).forEach(([k, v]) => n.setAttribute(k, v)); if (txt !== undefined) n.textContent = txt; return n; };
  const svg = mk('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.label });
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const g = mk('g', r.mark || {});
    g.appendChild(mk('text', { x: left - 8, y: y + 18, 'text-anchor': 'end', class: 'ax' }, r.label));
    const over = opts.limit && r.v > opts.limit && r.checkLimit !== false;
    const bar = mk('rect', { x: left, y: y + 6, width: Math.max(1, x(r.v) - left), height: 16, rx: 3 });
    bar.style.fill = over ? 'var(--cds-chart-status-critical)' : (r.muted ? 'var(--cds-chart-muted)' : dash.colors[0]);
    g.appendChild(bar);
    g.appendChild(mk('text', { x: x(r.v) + 6, y: y + 18, class: 'val' }, fmtP(r.v)));
    if (r.target !== undefined) {
      const t = mk('line', { x1: x(r.target), x2: x(r.target), y1: y + 2, y2: y + 26 });
      t.style.stroke = 'var(--cds-chart-reference)'; t.style.strokeWidth = '2';
      g.appendChild(t);
    }
    svg.appendChild(g);
  });
  if (opts.limit) {
    const l = mk('line', { x1: x(opts.limit), x2: x(opts.limit), y1: top, y2: top + rows.length * rowH, 'stroke-dasharray': '4 4' });
    l.style.stroke = 'var(--cds-chart-reference)';
    svg.appendChild(l);
    svg.appendChild(mk('text', { x: x(opts.limit), y: H - 6, 'text-anchor': 'middle', class: 'ax' }, opts.limitLabel));
  }
  svgBox.replaceChildren(svg);
}
dash.draw('mixChart', (box) => {
  if (!ready(box, ['summary'])) return;
  const s = row0('summary');
  hbars(box, [
    { label: 'Index funds', v: s.core_pct, target: s.core_target, checkLimit: false, mark: { 'data-source': 'summary', 'data-field': 'core_pct', 'data-row': '0' } },
    { label: 'Shares and sector funds', v: s.picks_pct, target: 100 - s.core_target, checkLimit: false, muted: true, mark: { 'data-source': 'summary', 'data-field': 'picks_pct', 'data-row': '0' } },
    { label: 'Largest: ' + s.biggest_symbol, v: s.biggest_pct, mark: { 'data-source': 'summary', 'data-field': 'biggest_pct', 'data-row': '0' } }
  ], { label: 'Portfolio mix against targets', limit: s.max_stock_pct, limitLabel: 'one-share limit ' + s.max_stock_pct + '%', max: 100 });
});
dash.draw('sectorChart', (box) => {
  if (!ready(box, ['sectors', 'settings'])) return;
  const lim = row0('settings').max_sector_pct;
  hbars(box, D('sectors').data.map((r) => ({ label: r.sector, v: r.pct, muted: r.sector === 'Index funds', checkLimit: r.sector !== 'Index funds', mark: { 'data-source': 'sectors', 'data-where': 'sector=' + encodeURIComponent(r.sector), 'data-field': 'pct' } })),
    { label: 'Share of portfolio by sector', limit: lim, limitLabel: 'sector limit ' + lim + '%' });
});
dash.draw('holdRows', (tb) => {
  if (!readyBody(tb, ['holdings'], 9, 'Could not load your positions.')) return;
  const rows = D('holdings').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 9, class: 'muted', text: 'No positions found in your Webull or IBKR account.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.symbol },
    el('td', { class: 'tk' }, el('b', { text: r.symbol }), el('span', { class: 'muted block hide-sm', text: r.name }), el('span', { class: 'muted block small', text: r.account })),
    el('td', { class: 'hide-sm', text: r.kind === 'Core' ? 'Index fund' : r.kind === 'Sector' ? 'Sector fund' : 'Share' }),
    el('td', { class: 'num hide-sm', text: fmtN(r.units, 4) }),
    el('td', { class: 'num hide-sm', text: fmtPrice(r.price, r.currency) }),
    el('td', { class: 'num', text: fmtA(r.value_aud) }),
    el('td', { class: 'num' + (r.kind !== 'Core' && row0('summary') && r.weight > row0('summary').max_stock_pct ? ' down b' : ''), text: fmtP(r.weight) }),
    el('td', { class: 'num ' + signCls(r.pl_aud), text: fmtA(r.pl_aud) }),
    el('td', { class: 'num hide-sm ' + signCls(r.day_chg), text: r.day_chg === null ? '—' : fmtP(r.day_chg, 1, true) }),
    el('td', {}, r.score === null ? el('span', { class: 'muted', text: r.kind === 'Stock' ? '—' : 'n/a' }) : el('span', { class: scoreCls(r.score), text: r.score })))));
});

/* ---------- Rebalance ---------- */
dash.draw('rbSummary', (box) => {
  if (!ready(box, ['rebalance', 'summary', 'holdings', 'settings'])) return;
  const s = row0('summary');
  const rows = D('rebalance').data;
  const mode = dash.params().rbmode || 'trim';
  const sells = rows.filter((r) => r.action === 'Sell').reduce((t, r) => t + r.amount_aud, 0);
  const buys = rows.filter((r) => r.action === 'Buy').reduce((t, r) => t + r.amount_aud, 0);
  const after = {};
  D('holdings').data.forEach((h) => { after[h.symbol] = h.value_aud; });
  rows.forEach((r) => { if (r.action === 'Sell') after[r.ticker] = (after[r.ticker] || 0) - r.amount_aud; if (r.action === 'Buy') after[r.ticker] = (after[r.ticker] || 0) + r.amount_aud; });
  const core = D('holdings').data.filter((h) => h.kind === 'Core').map((h) => h.symbol).concat([row0('settings').core_etf]);
  const coreAfter = Object.entries(after).filter(([k]) => core.includes(k)).reduce((t, [, v]) => t + v, 0);
  const bigAfter = Object.entries(after).filter(([k]) => !core.includes(k)).sort((a, b) => b[1] - a[1])[0] || ['', 0];
  const nAfter = Object.values(after).filter((v) => v > 1).length;
  const T = s.total_aud;
  const k = (label, value) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-l', text: label }), el('span', { class: 'kpi-v', 'data-source': 'rebalance', text: value }));
  box.replaceChildren(
    el('div', { class: 'kpis' },
      k(mode === 'newmoney' ? 'To sell (none)' : 'To sell', fmtA(sells)),
      k('To buy', fmtA(buys)),
      k('Largest share', s.biggest_symbol + ' ' + fmtP(s.biggest_pct) + ' → ' + (mode === 'newmoney' ? 'same' : bigAfter[0] + ' ' + fmtP(T ? bigAfter[1] / T * 100 : 0))),
      k('Index funds', fmtP(s.core_pct) + ' → ' + fmtP(T ? coreAfter / T * 100 : 0)),
      k('Holdings after', String(mode === 'newmoney' ? s.n_holdings : nAfter))));
});
dash.draw('rbRows', (tb) => {
  if (!readyBody(tb, ['rebalance'], 9)) return;
  const rows = D('rebalance').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 9, class: 'muted', text: 'Nothing to change.' }))); return; }
  tb.replaceChildren(...rows.map((r, i) => el('tr', { 'data-key': (r.ticker || r.action) + '-' + i },
    el('td', {}, el('span', { class: 'act act-' + r.action.toLowerCase().replace(/\s+/g, ''), text: r.action })),
    el('td', { class: 'tk', text: r.ticker || '—' }),
    el('td', { class: 'num', text: fmtA(r.amount_aud) }),
    el('td', { class: 'num hide-sm', text: r.units === null ? '—' : fmtN(r.units, 3) }),
    el('td', { class: 'num', text: r.weight_now === null ? '—' : fmtP(r.weight_now) }),
    el('td', { class: 'num', text: r.weight_after === null ? '—' : fmtP(r.weight_after) }),
    el('td', { class: 'hide-sm', text: r.via || '' }),
    el('td', { class: 'wrap', text: r.why }),
    el('td', { class: 'wrap hide-sm muted', text: r.tax || '' }))));
});
dash.draw('histRows', (tb) => {
  if (!readyBody(tb, ['history'], 6)) return;
  const rows = D('history').data;
  const pick = dash.params().hpick;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'muted', text: 'No snapshots yet. Save one before you make changes in Webull or IBKR.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.id, class: 'clickable' + (pick === r.id ? ' sel' : ''), click: () => dash.setParams({ hpick: r.id }) },
    el('td', { text: String(r.at).replace('T', ' ').slice(0, 16) }), el('td', { text: r.kind }), el('td', { class: 'num', text: fmtA(r.total_aud) }),
    el('td', { class: 'num', text: fmtP(r.core_pct) }), el('td', { text: r.biggest }), el('td', { class: 'wrap', text: r.note }))));
});
dash.draw('histDetail', (box) => {
  if (!ready(box, ['history', 'holdings'])) return;
  const pick = dash.params().hpick;
  const r = D('history').data.find((x) => x.id === pick);
  if (!r) { box.replaceChildren(el('p', { class: 'muted', text: 'Pick a snapshot to compare it with your portfolio now.' })); return; }
  let hs = [];
  try { hs = JSON.parse(r.holdings_json); } catch (err) { hs = []; }
  const now = {}; D('holdings').data.forEach((h) => { now[h.symbol] = h.weight; });
  const syms = Array.from(new Set(hs.map((h) => h.symbol).concat(Object.keys(now))));
  const then = {}; hs.forEach((h) => { then[h.symbol] = h.weight; });
  box.replaceChildren(el('h4', { text: 'Snapshot ' + String(r.at).replace('T', ' ').slice(0, 16) + ' compared with now' }),
    el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Holding' }), el('th', { class: 'num', text: 'Weight then' }), el('th', { class: 'num', text: 'Weight now' }), el('th', { class: 'num', text: 'Change' }))),
      el('tbody', {}, syms.sort((a, b) => (now[b] || 0) - (now[a] || 0)).map((sym) => {
        const a = then[sym] || 0, b = now[sym] || 0;
        return el('tr', {}, el('td', { class: 'tk', text: sym }), el('td', { class: 'num', text: fmtP(a) }), el('td', { class: 'num', text: fmtP(b) }), el('td', { class: 'num ' + signCls(b - a), text: fmtP(b - a, 1, true) }));
      })))));
});

/* ---------- News ---------- */
dash.draw('newsList', (box) => {
  if (!ready(box, ['news'])) return;
  const reg = dash.params().nreg || '';
  const rows = D('news').data.filter((r) => !reg || r.region === reg);
  if (!rows.length) { box.replaceChildren(el('p', { class: 'muted', text: 'No items for this region this week.' })); return; }
  box.replaceChildren(...rows.map((r) => {
    const u = safeUrl(r.source_url);
    return el('article', { class: 'card news', 'data-source': 'news', 'data-where': 'headline=' + encodeURIComponent(r.headline), 'data-field': 'headline' },
      el('div', { class: 'news-top' }, el('span', { class: 'tone tone-' + r.tone.toLowerCase(), text: r.tone }), el('span', { class: 'muted small', text: fmtDate(r.date) + ' · ' + r.region + ' · ' + r.topic })),
      el('p', { class: 'news-h', text: r.headline }),
      el('p', { class: 'muted', text: 'What it means for you: ' + r.meaning }),
      el('p', { class: 'small' }, r.tickers ? 'Stocks: ' + r.tickers.split(',').join(', ') + ' · ' : '', u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: r.source_name }) : r.source_name));
  }));
});

/* ---------- Super ---------- */
dash.draw('superYours', (box) => {
  if (!ready(box, ['super', 'superfees'])) return;
  const r = D('super').data.find((x) => x.kind === 'Your option');
  const f = D('superfees').data[0];
  if (!r) { box.textContent = '—'; return; }
  const kpi = (l, v, cls) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-l', text: l }), el('span', { class: 'kpi-v' + (cls ? ' ' + cls : ''), text: v }));
  box.replaceChildren(
    el('h2', { text: 'Your super: ' + r.fund + ' · ' + r.option }),
    el('p', { class: 'muted', text: r.style }),
    el('div', { class: 'kpis' },
      r.balance ? kpi('Balance (' + r.balance_date + ')', fmtA(r.balance)) : null,
      r.personal_1y != null ? kpi('Your return, last 12 months', fmtP(r.personal_1y, 2)) : null,
      kpi('10-year return (option)', fmtP(r.ret_10y, 2) + ' a year'),
      f ? kpi('Fees a year at your balance', fmtA(f.fee_aud) + ' (' + fmtP(f.fee_pct, 2) + ')') : null,
      f ? kpi('Same fees on A$50k', fmtA(f.fee_50k)) : null,
      r.insurance ? kpi('Insurance in super', r.insurance, r.insurance === 'None' ? 'down' : '') : null,
      r.beneficiaries ? kpi('Beneficiaries', r.beneficiaries, /None/.test(r.beneficiaries) ? 'down' : '') : null,
      r.contrib_each ? kpi('Employer contributions', fmtA(r.contrib_each) + ' a fortnight') : null),
    el('p', { class: 'muted small', text: (r.fee_note || '') + ' ' + r.note }));
});
dash.draw('superRows', (tb) => {
  if (!readyBody(tb, ['super', 'superfees'], 4)) return;
  const f = D('superfees').data[0];
  tb.replaceChildren(...D('super').data.map((r) => {
    const u = safeUrl(r.source_url);
    const fee = r.kind === 'Your option' && f ? f.fee_50k : r.fee_50k;
    return el('tr', { 'data-key': r.fund + ' ' + r.option, class: r.kind === 'Your option' ? 'sel' : r.kind === 'Benchmark' ? 'muted' : '' },
      el('td', { class: 'wrap' }, el('b', { text: r.fund }), ' ', u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: r.option }) : r.option,
        el('span', { class: 'muted block small', text: (r.category ? r.category + ' · ' : '') + r.style + (r.period ? ' · ' + r.period : '') })),
      el('td', { class: 'num b', text: r.ret_10y != null ? fmtP(r.ret_10y, 1) : r.ret_5y != null ? fmtP(r.ret_5y, 1) + ' (5 yr)' : '—' }),
      el('td', { class: 'num', text: fee != null ? fmtA(fee) + (r.fund === 'Self-managed super (SMSF)' ? ' total' : '') : '—' }));
  }));
});

/* ---------- How it works ---------- */
dash.draw('loanBox', (e) => {
  if (!ready(e, ['settings'])) return;
  const s = row0('settings');
  const r = Number(s.loan_rate);
  if (s.loan_rate === null || s.loan_rate === undefined || !(r > 0)) { e.textContent = 'Add your home-loan interest rate under My portfolio › Your plan settings to see this worked out for you.'; return; }
  const t = Number(s.tax_rate);
  const base = 'Each dollar in an offset account saves ' + fmtP(r, 2) + ' a year, tax-free and with no risk. ';
  const o = D('offset').status === 'ok' ? D('offset').data : [];
  if (!o.length) { e.textContent = base + 'At your ' + fmtP(t, 0) + ' tax rate, shares would need to earn about ' + fmtP(r / (1 - t / 100), 1) + ' a year before tax to match it if all of the return were taxed as income (less if it comes as growth held over 12 months).'; return; }
  const a = o.map((x) => x.after_tax).sort((x, y) => x - y);
  const mid = a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  const gap = Math.round((mid - r) * 10) / 10;
  e.replaceChildren(base,
    el('b', { text: 'Shares, after tax at your ' + fmtP(t, 0) + ' rate: about ' + fmtP(mid, 1) + ' a year on the middle long-term forecast' + (a.length > 1 ? ' (' + fmtP(a[0], 1) + ' to ' + fmtP(a[a.length - 1], 1) + ' across the ' + a.length + ' forecasters)' : '') + '. ' }),
    gap < 0 ? 'On these forecasts the offset comes out ahead by about ' + fmtP(-gap, 1) + ' a year, with no risk. '
      : 'On these forecasts shares come out ahead by about ' + fmtP(gap, 1) + ' a year, in return for the risk of a big fall in a bad year. ',
    'To match the offset, shares need about ' + fmtP(o[0].hurdle, 1) + ' a year before tax, because from July 2027 only growth above inflation is taxed (at your rate, at least 30% plus Medicare levy); that is less than the ' + fmtP(o[0].hurdle_all_income, 1) + ' it would take if all of it were taxed as income. ',
    'Each A$10,000 in the offset saves about ' + fmtA(r * 100) + ' a year; in shares, the middle forecast is about ' + fmtA(mid * 100) + ' after tax.');
});
dash.draw('offsetRows', (tb) => {
  const wrap = tb.closest('.tablewrap');
  const ok = D('offset').status === 'ok' && D('offset').data.length;
  if (wrap) wrap.hidden = !ok;
  if (!ok) { tb.replaceChildren(); return; }
  tb.replaceChildren(...D('offset').data.map((x) => el('tr', { 'data-key': x.key },
    el('td', { class: 'wrap' }, el('b', { text: x.house }), el('span', { class: 'muted block small', text: [x.horizon, x.as_of ? 'as at ' + fmtDate(x.as_of) : '', x.added_inflation ? '2.5% inflation added' : ''].filter(Boolean).join(', ') })),
    el('td', { class: 'num hide-sm', text: fmtP(x.before_tax, 1) }),
    el('td', { class: 'num', text: fmtP(x.after_tax, 1) }),
    el('td', { class: 'num b ' + signCls(x.vs_offset), text: fmtP(x.vs_offset, 1, true) }))));
});
dash.draw('healthRows', (tb) => {
  const reg = dash.registry ? dash.registry() : {};
  const ids = Object.keys(reg).filter((id) => reg[id].kind === 'file' || reg[id].kind === 'live');
  if (!ids.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Loading…' }))); return; }
  const ago = (h) => (h === null ? 'never' : h < 1 ? 'just now' : h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago');
  const rows = ids.map((id) => {
    const d = reg[id], st = D(id);
    const at = st.at || (d.updated && d.updated.at) || null;
    const h = at ? (Date.now() - new Date(at).getTime()) / 3600000 : null;
    const missing = st.status === 'connect' || (st.status === 'error' && /^Not made yet/.test(st.error || ''));
    const state = missing ? 'Not made yet' : st.status === 'error' ? 'Problem' : h !== null && d.stale && h > d.stale ? 'Out of date' : 'OK';
    return { id, title: d.title || id, h, state, note: state === 'Problem' ? st.error || '' : state === 'OK' ? '' : d.schedule || '' };
  }).sort((x, y) => (x.state === 'OK') - (y.state === 'OK') || x.title.localeCompare(y.title));
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.id },
    el('td', { class: 'wrap' }, el('b', { text: r.title }), r.note ? el('span', { class: 'muted block small', text: r.note }) : null),
    el('td', { class: 'num', text: ago(r.h) }),
    el('td', {}, el('span', { class: r.state === 'OK' ? 'pill pill-good' : r.state === 'Problem' ? 'pill pill-weak' : 'pill pill-mid', text: r.state })))));
});

/* ---------- Market conditions, coming up, and your shares against the index ---------- */
const SIG_CLS = { calm: 'pill pill-good', neutral: 'pill pill-mid', stress: 'pill pill-weak' };
const condVal = (r) => {
  if (r.value === null || r.value === undefined) return '—';
  if (r.key === 'breadth') return r.value + ' ' + r.unit;
  if (r.unit === '%') return fmtN(r.value, 2) + '%';
  if (r.unit === 'pts') return (r.value > 0 ? '+' : r.value < 0 ? '−' : '') + fmtN(Math.abs(r.value), 2) + ' pts';
  return fmtN(r.value, r.key === 'aud' ? 4 : Math.abs(r.value) >= 1000 ? 0 : 2);
};
const condChg = (r, v) => (v === null || v === undefined ? '—' : r.chg_unit === 'pts' ? (v > 0 ? '+' : v < 0 ? '−' : '') + fmtN(Math.abs(v), 2) + ' pts' : fmtP(v, 1, true));
dash.draw('condLead', (e) => {
  if (!ready(e, ['conditions'], 'Market conditions appear after the next morning run.')) return;
  const rows = D('conditions').data;
  if (!rows.length) { e.textContent = 'No readings yet.'; return; }
  const calm = rows.filter((r) => r.signal === 'calm'), stress = rows.filter((r) => r.signal === 'stress');
  const mood = stress.length >= calm.length + 2 ? 'Risk-off' : calm.length >= stress.length + 2 ? 'Risk-on' : 'Mixed';
  const names = (a) => (a.length ? a.map((r) => r.name.replace(/ \(.*\)$/, '') + ' (' + r.reading.toLowerCase() + ')').join('; ') : 'none');
  e.replaceChildren(
    el('span', { class: mood === 'Risk-on' ? 'pill pill-good' : mood === 'Risk-off' ? 'pill pill-weak' : 'pill pill-mid', text: mood }), ' ',
    el('b', { text: calm.length + ' calm, ' + stress.length + ' showing stress, ' + (rows.length - calm.length - stress.length) + ' neutral.' }),
    el('span', { class: 'block small' }, el('b', { text: 'Calm: ' }), names(calm)),
    el('span', { class: 'block small' }, el('b', { text: 'Signs of stress: ' }), names(stress)));
});
dash.draw('condRows', (tb) => {
  if (!readyBody(tb, ['conditions'], 3, 'Market conditions appear after the next morning run.')) return;
  tb.replaceChildren(...D('conditions').data.map((r) => el('tr', { 'data-key': r.key },
    el('td', { class: 'wrap' }, el('b', { text: r.name }), el('div', {}, el('span', { class: SIG_CLS[r.signal] || 'pill', text: r.reading })),
      el('div', { class: 'muted small hide-sm', text: r.why })),
    el('td', { class: 'num', text: condVal(r) }),
    el('td', { class: 'num', text: condChg(r, r.chg_1m) }))));
});
const fmtDay = (s) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(s || '');
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
};
dash.draw('eventList', (ul) => {
  if (!ready(ul, ['events'], 'Results and dividend dates appear after the Saturday research refresh.')) return;
  const t = new Date();
  const today = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  const soon = new Date(t.getTime() + 45 * 86400000).toISOString().slice(0, 10);
  const all = D('events').data.filter((r) => String(r.date) >= today && String(r.date) <= soon);
  const rows = all.filter((r) => r.held).concat(all.filter((r) => !r.held)).slice(0, 10).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!rows.length) { ul.replaceChildren(el('li', { class: 'muted', text: 'Nothing scheduled in the next six weeks for your shares or the top-rated ones.' })); return; }
  ul.replaceChildren(...rows.map((r) => el('li', {},
    el('b', { text: fmtDay(r.date) + (r.date_to ? ' to ' + fmtDay(r.date_to) : '') + ' · ' + r.symbol + ' ' + r.kind.toLowerCase() }), ' ',
    r.held ? el('span', { class: 'pill pill-top', text: 'You hold it' }) : null,
    el('span', { class: 'muted block small', text: r.name + (r.detail ? '. ' + r.detail : '') }))),
  all.length > rows.length ? el('li', { class: 'muted small', text: (all.length - rows.length) + ' more dates for top-rated shares in the next six weeks.' }) : null);
});
dash.draw('perfLead', (e) => {
  if (!ready(e, ['perf'])) return;
  const rows = D('perf').data;
  if (!rows.length) { e.textContent = 'The first comparison appears after next Saturday’s snapshot: it prices this week’s holdings at next week’s prices, so deposits and trades don’t count as gains.'; return; }
  const last = rows[0], first = rows[rows.length - 1];
  e.replaceChildren(el('b', { text: 'Since ' + fmtDate(first.since || first.to) + ': your shares and funds ' + fmtP(last.cum_mine, 1, true) + (last.cum_bench === null ? '' : ', the world index (VT) ' + fmtP(last.cum_bench, 1, true)) + ', both in A$. ' }),
    last.cum_bench === null ? '' : (last.cum_mine >= last.cum_bench ? 'Ahead by ' : 'Behind by ') + fmtN(Math.abs(last.cum_mine - last.cum_bench), 1) + ' points over ' + rows.length + (rows.length === 1 ? ' week.' : ' weeks.'));
});
dash.draw('perfRows', (tb) => {
  if (!readyBody(tb, ['perf'], 4)) return;
  const rows = D('perf').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'No weeks to compare yet.' }))); return; }
  const dm = (s) => fmtDate(s).replace(/ \d{4}$/, '');
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.id, title: (r.since ? fmtDate(r.since) + ' to ' : '') + fmtDate(r.to) },
    el('td', { text: (r.since ? dm(r.since) + '–' : '') + dm(r.to) }),
    el('td', { class: 'num ' + signCls(r.mine), text: fmtP(r.mine, 1, true) }),
    el('td', { class: 'num ' + signCls(r.bench), text: r.bench === null ? '—' : fmtP(r.bench, 1, true) }),
    el('td', { class: 'num b ' + signCls(r.diff), text: r.diff === null ? '—' : fmtP(r.diff, 1, true) }))));
});
dash.draw('trackRows', (tb) => {
  if (!readyBody(tb, ['trackrec'], 5)) return;
  const rows = D('trackrec').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 5, class: 'muted', text: 'The first record is saved at the Saturday research refresh. After a few months this shows whether the top scores beat the index.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.id },
    el('td', { text: fmtDate(r.week) }), el('td', { class: 'wrap', text: r.picks }),
    el('td', { class: 'num ' + signCls(r.picks_ret), text: r.picks_ret === null ? '—' : fmtP(r.picks_ret, 1, true) }),
    el('td', { class: 'num ' + signCls(r.bench_ret), text: r.bench_ret === null ? '—' : fmtP(r.bench_ret, 1, true) }),
    el('td', { class: 'num b ' + signCls(r.diff), text: r.diff === null ? '—' : fmtP(r.diff, 1, true) }))));
});

/* ---------- Market levels, history and the model's self-review ---------- */
const STAGE_CLS = { 'Bull market': 'pill pill-good', 'New bull market': 'pill pill-top', Pullback: 'pill pill-mid', Correction: 'pill pill-weak', 'Bear market': 'pill pill-weak' };
const usd = (v) => fmtPrice(v, 'USD');
dash.draw('regimeLead', (e) => {
  if (!ready(e, ['regime'])) return;
  const r = row0('regime');
  if (!r) { e.textContent = 'Waiting for today’s market prices.'; return; }
  const off = r.from_high === null ? '' : r.from_high >= 0 ? ' at a new 52-week high' : ', ' + fmtP(Math.abs(r.from_high)) + ' below their 52-week high';
  e.replaceChildren(
    el('b', { text: 'World shares are in a ' + r.stage.toLowerCase() + off + '. ' }),
    r.rule + ' ',
    el('span', { class: 'muted', text: r.past }));
});
dash.draw('levelRows', (tb) => {
  if (!readyBody(tb, ['levels'], 6)) return;
  const rows = D('levels').data;
  const pick = dash.params().lv || 'VT';
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'muted', text: 'No market data yet.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.symbol, class: 'clickable' + (pick === r.symbol ? ' sel' : ''), click: () => dash.setParams({ lv: r.symbol }) },
    el('td', { class: 'tk wrap' }, el('b', { text: r.symbol }), el('br'), el('span', { class: 'muted small', text: r.market })),
    el('td', {}, el('span', { class: STAGE_CLS[r.stage] || 'pill', text: r.stage })),
    el('td', { class: 'num', text: usd(r.price) }),
    el('td', { class: 'num ' + signCls(r.from_high), text: fmtP(r.from_high, 1, true) }),
    el('td', { class: 'num', text: usd(r.bear_line) }),
    el('td', { class: 'wrap hide-sm' }, r.next_name ? r.next_name + ' at ' + usd(r.next_line) + ' (' + fmtP(r.next_gap, 1, true) + ')' : '—'))));
});
dash.draw('levelDetail', (box) => {
  if (!ready(box, ['levels'])) return;
  const rows = D('levels').data;
  const r = rows.find((x) => x.symbol === (dash.params().lv || 'VT')) || rows[0];
  if (!r) { box.replaceChildren(); return; }
  const lines = [
    { k: '52-week high', v: r.high_52w, note: r.high_date ? fmtDate(r.high_date) : '' },
    { k: 'Uptrend above (higher of the 50- and 200-day averages)', v: r.up_line },
    { k: 'Downtrend below (lower of the two averages)', v: r.down_line },
    { k: 'Correction line (10% below the high)', v: r.corr_line },
    { k: 'Rally line (20% above the low): a new bull market after a bear market', v: r.rally_line },
    { k: 'Bear-market line (20% below the high)', v: r.bear_line },
    { k: '52-week low', v: r.low_52w, note: r.low_date ? fmtDate(r.low_date) : '' }
  ].filter((x) => x.v !== null && x.v !== undefined);
  lines.push({ k: 'Price now', v: r.price, now: true });
  lines.sort((a, b) => b.v - a.v || (a.now ? -1 : 1));
  box.replaceChildren(
    el('h4', { text: r.symbol + ' · ' + r.market + ': ' + r.stage + ' · ' + r.trend.toLowerCase() }),
    el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Line' }), el('th', { class: 'num', text: 'Price (US$)' }), el('th', { class: 'num', text: 'From now' }))),
      el('tbody', {}, lines.map((x) => el('tr', { class: x.now ? 'sel' : '' },
        el('td', { class: 'wrap' }, x.now ? el('b', { text: '▶ ' + x.k }) : x.k, x.note ? el('span', { class: 'muted small', text: ' (' + x.note + ')' }) : null),
        el('td', { class: 'num', text: fmtN(x.v, 2) }),
        el('td', { class: 'num ' + (x.now ? '' : signCls(x.v - r.price)), text: x.now ? '' : fmtP((x.v / r.price - 1) * 100, 1, true) })))))));
});
dash.draw('radarPause', (box) => {
  const st = D('regime').status;
  const r = st === 'ok' ? row0('regime') : null;
  if (!r || !r.paused) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  box.replaceChildren(el('b', { text: 'Radar paused: world shares are in a bear market. ' }),
    'Treat every idea below as Watch only. New speculative buys wait until world shares (VT) climb 20% from their low, to about ' + usd(r.rally_line) + '. Keep investing in the index fund as planned.');
});
dash.draw('histRowsM', (tb) => {
  if (!readyBody(tb, ['markethist'], 5)) return;
  const rows = D('markethist').data;
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.symbol },
    el('td', { class: 'tk wrap' }, el('b', { text: r.symbol }), el('br'), el('span', { class: 'muted small', text: r.market + ', since ' + String(r.since).slice(0, 4) })),
    el('td', { class: 'num ' + signCls(r.avg_year), text: fmtP(r.avg_year, 1) }),
    el('td', { class: 'num hide-sm down', text: fmtP(r.worst_12m, 0) }),
    el('td', { class: 'num down wrap' }, fmtP(r.max_fall, 0), el('br'), el('span', { class: 'muted small', text: fmtDate(r.max_fall_from + '-01').replace(/^1 /, '') + '–' + fmtDate(r.max_fall_to + '-01').replace(/^1 /, '') })),
    el('td', { class: 'num hide-sm', text: r.bear_markets + (r.bear_recover_months ? ' (' + Math.round(r.bear_recover_months) + ' mo)' : '') }),
    el('td', { class: 'num ' + signCls(r.after_20_fall_12m), text: r.after_20_fall_n ? fmtP(r.after_20_fall_12m, 0, true) + ' (' + r.after_20_fall_n + '×)' : '—' }),
    el('td', { class: 'num hide-sm', text: r.pos_5y_pct === null ? '—' : fmtP(r.pos_5y_pct, 0) }))));
});
dash.draw('modelBox', (box) => {
  if (!ready(box, ['model'])) return;
  const m = row0('model');
  const parts = [['Quality', m.w_quality, 25], ['Growth', m.w_growth, 20], ['Value', m.w_value, 20], ['Momentum', m.w_momentum, 15], ['News and analysts', m.w_news, 10], ['Risk', m.w_risk, 10]];
  box.replaceChildren(
    el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Setting' }), el('th', { class: 'num', text: 'Now' }), el('th', { class: 'num', text: 'Start' }))),
      el('tbody', {},
        parts.map(([k, v, d]) => el('tr', {}, el('td', { text: k + ' weight' }), el('td', { class: 'num', text: fmtP((v / m.w_total) * 100, 0) }), el('td', { class: 'num muted', text: d + '%' }))),
        el('tr', {}, el('td', { text: 'Radar: Research from' }), el('td', { class: 'num', text: m.radar_research }), el('td', { class: 'num muted', text: '60' })),
        el('tr', {}, el('td', { text: 'Radar: Watch from' }), el('td', { class: 'num', text: m.radar_watch }), el('td', { class: 'num muted', text: '35' })),
        el('tr', {}, el('td', { text: 'Radar: points off per red flag' }), el('td', { class: 'num', text: m.radar_flag_penalty }), el('td', { class: 'num muted', text: '8' })),
        el('tr', {}, el('td', { text: 'Radar: points off for forum or social sources' }), el('td', { class: 'num', text: m.radar_social_penalty }), el('td', { class: 'num muted', text: '15' })),
        el('tr', {}, el('td', { text: 'Pause radar in a bear market' }), el('td', { class: 'num', text: m.bear_pause_radar ? 'Yes' : 'No' }), el('td', { class: 'num muted', text: 'Yes' }))))),
    el('p', { class: 'muted small', text: m.updated ? 'Last set ' + fmtDate(m.updated) + (m.note ? ': ' + m.note : '') : 'Using the starting values.' }));
});
dash.draw('radarPerfRows', (tb) => {
  if (!readyBody(tb, ['radarperf'], 5)) return;
  const rows = D('radarperf').data;
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.verdict },
    el('td', {}, el('span', { class: 'vd vd-' + r.verdict.toLowerCase(), text: r.verdict })),
    el('td', { class: 'num', text: r.n + ' of ' + r.logged }),
    el('td', { class: 'num ' + signCls(r.avg_ret), text: r.n ? fmtP(r.avg_ret, 1, true) : '—' }),
    el('td', { class: 'num hide-sm', text: r.n ? fmtP(r.pos_pct, 0) : '—' }),
    el('td', { class: 'num ' + signCls(r.vs_vt), text: r.vs_vt === null ? '—' : fmtP(r.vs_vt, 1, true) }))));
});
dash.draw('changeList', (ul) => {
  if (!ready(ul, ['changelog'])) return;
  const rows = D('changelog').data;
  if (!rows.length) { ul.replaceChildren(el('li', { class: 'muted', text: 'No reviews yet. The first one runs on Sunday.' })); return; }
  ul.replaceChildren(...rows.slice(0, 12).map((r) => el('li', { 'data-key': r.id },
    el('b', { text: fmtDate(r.at) + ' · ' + r.area + ': ' }), r.change, r.reason ? el('span', { class: 'muted', text: ' ' + r.reason }) : null)));
});

/* ---------- Rebalance: order list (grouped by where to place each trade) and progress ---------- */
dash.draw('rbOrders', (box) => {
  if (!ready(box, ['rebalance'])) return;
  const rows = D('rebalance').data.filter((r) => (r.action === 'Sell' || r.action === 'Buy') && r.amount_aud);
  if (!rows.length) { box.replaceChildren(el('p', { class: 'muted', text: 'No trades needed with this method.' })); return; }
  const first = ['Webull', 'Webull or IBKR (held in both)', 'Webull or IBKR', 'Webull DIY or IBKR', 'IBKR'];
  const apps = first.concat(Array.from(new Set(rows.map((r) => r.via))).filter((v) => v && !first.includes(v)));
  const out = [];
  apps.forEach((app) => {
    const list = rows.filter((r) => (r.via || 'Webull') === app).sort((a, b) => (a.action === b.action ? 0 : a.action === 'Sell' ? -1 : 1));
    if (!list.length) return;
    out.push(el('h4', { text: 'In ' + app + (app === 'IBKR' ? ' (move money into IBKR first; converting A$ to US$ there costs 0.002%, at least US$2)' : /or IBKR$/.test(app) ? ': single shares, your choice of account' : '') }));
    out.push(el('ol', { class: 'steps' }, list.map((r) => {
      const qty = r.units === null || r.units === undefined ? fmtA(r.amount_aud) + ' of' : fmtN(r.units, r.currency === 'USD' ? 3 : 0) + (r.currency === 'USD' ? '' : ' whole') + ' units of';
      const cost = r.local_amt ? 'about ' + fmtPrice(r.local_amt, r.currency) + (r.currency === 'AUD' ? '' : ' (≈ ' + fmtA(r.amount_aud) + ')') : 'about ' + fmtA(r.amount_aud);
      return el('li', {}, el('b', { text: r.action + ' ' + qty + ' ' + r.ticker }), ' · ' + cost + (r.price ? ' at about ' + fmtPrice(r.price, r.currency) + ' each' : '') + '.' + (r.split ? ' ' + r.split : ''));
    })));
  });
  box.replaceChildren(...out);
});
dash.draw('rbProgLead', (e) => {
  if (!ready(e, ['rbtrack'])) return;
  const rows = D('rbtrack').data;
  if (!rows.length) { e.textContent = 'Save a “before” snapshot (step 1), then place the trades in Webull (and IBKR for any shares there). This list then ticks off each trade as your holdings change.'; return; }
  const done = rows.filter((r) => r.status === 'Done').length;
  e.textContent = done + ' of ' + rows.length + ' trades done since your snapshot of ' + String(rows[0].snap_at).replace('T', ' ').slice(0, 16) + '.' + (done === rows.length ? ' All done: your portfolio is back in line with the plan.' : '');
});
dash.draw('rbProgRows', (tb) => {
  if (!readyBody(tb, ['rbtrack'], 4)) return;
  const rows = D('rbtrack').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'No saved plan yet.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.key },
    el('td', {}, el('span', { class: 'act act-' + r.action.toLowerCase(), text: r.action }), ' ', tkLink(r.ticker)),
    el('td', { class: 'num', text: r.planned_units === null ? fmtA(r.amount_aud) : fmtN(r.planned_units, 3) }),
    el('td', { class: 'num', text: fmtN(Math.max(0, r.moved), 3) }),
    el('td', { class: r.status === 'Done' ? 'up' : r.status === 'Moved the other way' ? 'down' : '', text: r.status === 'Done' ? '✓ Done' : r.status }))));
});

/* ---------- Recommended portfolio: long-term core mix, how to get there, and opportunities ---------- */
const pctTxt = (v) => (v === null || v === undefined || isNaN(v) ? '—' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%');
dash.draw('ltLead', (e) => {
  if (!ready(e, ['ltmix'])) return;
  const rows = D('ltmix').data;
  if (!rows.length) { e.textContent = 'Waiting for prices.'; return; }
  const r0 = rows[0];
  const mix = rows.map((r) => r.name + ' ' + r.target_pct + '% (' + r.ticker + ')').join(' · ');
  if (!r0.forecasts) {
    e.replaceChildren(el('b', { text: 'Core mix: ' + mix + '.' }), ' The long-term forecasts aren’t loaded, so this is the world share market’s own split.');
    return;
  }
  const exp = [];
  const diffs = [];
  if (r0.exp_jpm !== null) { exp.push('J.P. Morgan about ' + r0.exp_jpm.toFixed(1) + '% a year in A$'); diffs.push(r0.exp_jpm - r0.exp_jpm_world); }
  if (r0.exp_vanguard !== null) { exp.push('Vanguard about ' + r0.exp_vanguard.toFixed(1) + '% in US$'); diffs.push(r0.exp_vanguard - r0.exp_vanguard_world); }
  if (r0.exp_gmo !== null) { exp.push('GMO ' + pctTxt(r0.exp_gmo) + ' after inflation, because it expects US share prices to fall back'); diffs.push(r0.exp_gmo - r0.exp_gmo_world); }
  const best = Math.max.apply(null, diffs.concat([0]));
  e.replaceChildren(
    el('b', { text: 'Core mix: ' + mix + '.' }),
    ' The world share market’s own split is ' + rows.map((r) => r.world_pct).join(' / ') + '.',
    el('br'),
    'Expected return of this mix, allowing for price moves since each forecast: ' + exp.join('; ') + '. '
      + (best >= 0.1 ? 'The lean adds up to ' + best.toFixed(1) + '% a year over the world split by these forecasts. ' : 'The lean changes the expected return very little. ')
      + 'The forecasters agree on little beyond other developed markets beating the US, so the mix stays close to the world.');
});
dash.draw('ltRows', (tb) => {
  if (!readyBody(tb, ['ltmix'], 5)) return;
  const rows = D('ltmix').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 5, class: 'muted', text: 'Waiting for prices.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.ticker },
    el('td', { class: 'wrap' }, el('b', { text: r.name }), ' ', el('span', { class: 'muted', text: r.ticker }), el('br'),
      el('span', { class: 'muted small', text: 'Holds ' + r.holds + '. ' + r.why })),
    el('td', { class: 'num', text: pctTxt(r.jpm) }),
    el('td', { class: 'num', text: pctTxt(r.vanguard) }),
    el('td', { class: 'num', text: pctTxt(r.gmo) }),
    el('td', { class: 'num' }, el('b', { text: r.target_pct + '%' }), el('br'), el('span', { class: 'muted small', text: 'world ' + r.world_pct + '%' })))));
});
const whyEl = (t) => {
  const parts = String(t || '').split(/ (?=Why buy: |Against: )/);
  return el('span', { class: 'muted small' }, ...parts.flatMap((x, i) => {
    const m = x.match(/^(Why buy:|Against:) (.*)$/);
    return i === 0 ? [x] : [el('br'), el('b', { text: m[1] + ' ' }), m[2]];
  }));
};
const holdLine = (rows) => {
  const h = rows.filter((r) => r.hold_only);
  if (!h.length) return '';
  return ' Hold but don’t add to ' + h.map((r) => r.ticker).join(', ') + ' (' + Math.round(h.reduce((t, r) => t + r.now_pct, 0)) + '% of your money): no selling needed, new money goes to the rest, so their share shrinks over time.';
};
const tgtCell = (r) => el('td', { class: 'num', text: r.hold_only && !r.target_pct ? 'shrink' : r.target_pct + '%' });
const chgCell = (r) => el('td', { class: 'num ' + (r.hold_only ? 'muted' : signCls(r.change_aud)), text: r.hold_only ? 'no adds' : r.change_aud ? (r.change_aud > 0 ? '+' : '−') + fmtA(Math.abs(r.change_aud)) : '—' });
const actCls = (a) => 'act act-' + (a === 'Buy' || a === 'Set aside' ? 'buy' : a === 'Sell' || a === 'Trim' ? 'sell' : 'keep');
dash.draw('bestLead', (e) => {
  if (!ready(e, ['bestpf'])) return;
  const rows = D('bestpf').data;
  if (!rows.length) { e.textContent = 'Waiting for scores and prices.'; return; }
  const r0 = rows[0];
  const keep = rows.filter((r) => r.target_pct > 0);
  const kept = keep.filter((r) => r.kind === 'Share' && !r.is_new);
  const added = keep.filter((r) => r.is_new);
  const sells = rows.filter((r) => r.change_aud < 0).reduce((t, r) => t - r.change_aud, 0);
  const buys = rows.filter((r) => r.change_aud > 0).reduce((t, r) => t + r.change_aud, 0);
  const diy = keep.filter((r) => r.diy_pct).map((r) => r.ticker + ' ' + r.diy_pct + '%').join(', ');
  const other = keep.filter((r) => !r.diy_pct).map((r) => r.ticker + ' in ' + r.via).join(', ');
  const either = keep.some((r) => r.via === 'Webull DIY or IBKR');
  e.replaceChildren(
    el('b', { text: kept.length
      ? 'Keep ' + kept.length + ' of your shares (' + kept.map((r) => r.ticker).join(', ') + ', ' + Math.round(kept.reduce((t, r) => t + (r.hold_only ? Math.min(r.now_pct, 10) : r.target_pct), 0) * 10) / 10 + '% of your money); the core gets ' + r0.core_room + '%. '
      : 'The core gets all your money. ' }),
    added.length ? 'Add ' + added.length + ' new shares (' + added.map((r) => r.ticker).join(', ') + ', ' + r0.new_pct + '%), bought with new money. ' : '',
    keep.length + ' holdings in all. ',
    'Getting there means selling about ' + fmtA(sells) + ' and buying about ' + fmtA(buys) + '.',
    chipLine(),
    holdLine(rows),
    el('br'),
    'Webull DIY weightings: ' + diy + '.' + (other ? ' Hold separately: ' + other + '.' : '') + (either ? ' Shares marked “Webull DIY or IBKR” can go in either; if you buy one in IBKR, leave it out of the DIY weightings and scale the rest up. Your IBKR holdings count toward the targets either way.' : ''));
});
dash.draw('bestRows', (tb) => {
  if (!readyBody(tb, ['bestpf'], 4)) return;
  const rows = D('bestpf').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'Waiting for scores and prices.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.ticker, class: r.action === 'Sell' ? 'muted' : '' },
    el('td', { class: 'wrap' }, tkLink(r.ticker), ' ', el('span', { class: actCls(r.action), text: r.hold_only ? 'Hold, no adds' : r.action }), el('br'),
      whyEl(r.action === 'Buy' && !/Buy in /.test(r.why) ? r.why.replace(/( Why buy: | Against: |$)/, ' Buy in ' + r.via + '.$1') : r.why)),
    el('td', { class: 'num', text: fmtP(r.now_pct, 1) }),
    tgtCell(r),
    chgCell(r))));
});
dash.draw('oppLead', (e) => {
  if (!ready(e, ['opps'])) return;
  const rows = D('opps').data;
  if (!rows.length) { e.textContent = 'Nothing new makes the cut right now: your shares already fill the places, or no other share scores high enough.'; return; }
  const tot = rows.reduce((t, r) => t + (r.amount_aud || 0), 0);
  e.replaceChildren(
    el('b', { text: rows.length + ' shares make the cut that you don’t own yet. ' }),
    'Each is optional, at about ' + rows.map((r) => r.pct).filter((v, i, a) => a.indexOf(v) === i).join('% or ') + '% of your money (' + fmtA(tot) + ' for all of them). Pay with new money, or buy that much less of the core when you rebalance.');
});
dash.draw('oppRows', (tb) => {
  if (!readyBody(tb, ['opps'], 4)) return;
  const rows = D('opps').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'Nothing new makes the cut right now.' }))); return; }
  tb.replaceChildren(...rows.map((r) => {
    const bits = [r.band + ', ' + r.sector, 'listed ' + r.listed];
    if (r.upside !== null && r.upside !== undefined) bits.push('analysts’ average target ' + (r.upside >= 0 ? '+' : '−') + Math.abs(r.upside) + '%');
    if (r.from_high !== null && r.from_high !== undefined) bits.push(r.from_high < 0 ? Math.abs(r.from_high) + '% below its 52-week high' : 'at its 52-week high');
    if (r.dip) bits.push('a quality share on a dip');
    return el('tr', { 'data-key': r.ticker },
      el('td', { class: 'wrap' }, tkLink(r.ticker), ' ', el('span', { class: 'muted', text: r.name }), el('br'),
        el('span', { class: 'muted small', text: bits.join(' · ') + '. Buy in ' + r.via + '.' })),
      el('td', { class: 'num', text: String(r.score) }),
      el('td', { class: 'num', text: r.pct + '%' }),
      el('td', { class: 'num', text: fmtA(r.amount_aud) }));
  }));
});

/* ---------- Recommended portfolio ---------- */
dash.draw('tgtLead', (e) => {
  if (!ready(e, ['targetpf'])) return;
  const rows = D('targetpf').data;
  if (!rows.length) { e.textContent = 'Waiting for your Webull holdings.'; return; }
  const idx = rows.filter((r) => r.kind === 'Index fund').reduce((t, r) => t + r.target_pct, 0);
  const sh = rows.filter((r) => r.kind === 'Share' && r.target_pct > 0);
  const sells = rows.filter((r) => r.change_aud < 0).reduce((t, r) => t - r.change_aud, 0);
  const buys = rows.filter((r) => r.change_aud > 0).reduce((t, r) => t + r.change_aud, 0);
  e.textContent = 'Target: index funds ' + Math.round(idx) + '%, plus ' + sh.length + ' shares at ' + (sh[0] ? sh[0].target_pct : 0) + '% each. Getting all the way there today means selling about ' + fmtA(sells) + ' and buying about ' + fmtA(buys) + '.';
});
dash.draw('tgtRows', (tb) => {
  if (!readyBody(tb, ['targetpf'], 4)) return;
  const rows = D('targetpf').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'Waiting for your Webull holdings.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.ticker, class: r.action === 'Sell' ? 'muted' : '' },
    el('td', { class: 'wrap' }, tkLink(r.ticker), ' ', el('span', { class: 'act act-' + (r.action === 'Build up' ? 'buy' : r.action === 'Cut' ? 'sell' : 'keep'), text: r.action }), el('br'), el('span', { class: 'muted small', text: r.why })),
    el('td', { class: 'num', text: fmtP(r.now_pct, 1) }),
    el('td', { class: 'num', text: fmtP(r.target_pct, 1) }),
    el('td', { class: 'num ' + signCls(r.change_aud), text: r.change_aud ? (r.change_aud > 0 ? '+' : '−') + fmtA(Math.abs(r.change_aud)) : '—' }))));
});

/* ---------- Webull DIY portfolio split ---------- */
dash.draw('diyLead', (e) => {
  if (!ready(e, ['diysplit'])) return;
  const rows = D('diysplit').data;
  const idx = rows.filter((r) => r.kind === 'Index fund').reduce((t, r) => t + r.pct, 0);
  const sh = rows.filter((r) => r.kind === 'Share').reduce((t, r) => t + r.pct, 0);
  e.textContent = 'Index funds ' + idx + '%, single shares ' + sh + '%. Set these weightings in your Webull DIY portfolio. Lines at 0%: keep what you own, but send no new money there.';
});
dash.draw('diyRows', (tb) => {
  if (!readyBody(tb, ['diysplit'], 3)) return;
  const rows = D('diysplit').data;
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.ticker, class: r.pct ? '' : 'muted' },
    el('td', { class: 'tk' }, tkLink(r.ticker), r.sector ? el('span', { class: 'muted small', text: ' ' + r.sector }) : null),
    el('td', { class: 'num', text: r.pct + '%' }),
    el('td', { class: 'wrap', text: r.why }))));
});

/* ---------- Tabs, filters and forms (outside drawings: listen and set state only) ---------- */
function openTab(id) {
  document.querySelectorAll('.inv-tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === id ? 'true' : 'false'));
  document.querySelectorAll('.inv-sec').forEach((s) => { s.hidden = s.id !== id; });
  dash.setLink(id);
}
window.openTab = openTab;
document.querySelectorAll('.inv-tab').forEach((t) => t.addEventListener('click', () => openTab(t.dataset.tab)));
document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => openTab(b.getAttribute('data-goto'))));
(function () {
  const start = (location.hash || '').replace('#', '');
  const ids = Array.from(document.querySelectorAll('.inv-sec')).map((s) => s.id);
  openTab(ids.includes(start) ? start : 'today');
})();

document.querySelectorAll('#f-sort').forEach((s) => { s.value = dash.params().sort || 'score'; s.addEventListener('change', () => dash.setParams({ sort: s.value })); });
document.querySelectorAll('#f-reg').forEach((s) => { s.value = dash.params().nreg || ''; s.addEventListener('change', () => dash.setParams({ nreg: s.value || null })); });
document.querySelectorAll('#f-rv').forEach((s) => { s.value = dash.params().rv || ''; s.addEventListener('change', () => dash.setParams({ rv: s.value || null })); });

function setMode(m) {
  document.querySelectorAll('.rb-mode').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'));
  dash.setParams({ rbmode: m });
}
document.querySelectorAll('.rb-mode').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('.rb-mode').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === (dash.params().rbmode || 'trim') ? 'true' : 'false'));

const prefFields = [['f-amt', 'fortnightly_aud'], ['f-core', 'core_pct'], ['f-stock', 'max_stock_pct'], ['f-sector', 'max_sector_pct'], ['f-chip', 'chip_cap_pct'], ['f-radar', 'radar_pct'], ['f-tax', 'tax_rate'], ['f-loan', 'loan_rate'], ['f-super', 'super_balance'], ['f-etf', 'core_etf']];
dash.onData(() => {
  const s = row0('settings');
  if (!s) return;
  prefFields.forEach(([id, key]) => {
    document.querySelectorAll('#' + id).forEach((inp) => { if (document.activeElement !== inp && inp.dataset.touched !== '1') inp.value = s[key] === null || s[key] === undefined ? '' : s[key]; });
  });
});
prefFields.forEach(([id]) => document.querySelectorAll('#' + id).forEach((inp) => inp.addEventListener('input', () => { inp.dataset.touched = '1'; })));

const show = (id, on) => document.querySelectorAll('#' + id).forEach((p) => { p.hidden = !on; });
async function userDb() {
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  return { db, uid: await user.id() };
}
document.querySelectorAll('#prefs-form').forEach((form) => form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  show('prefs-ok', false); show('prefs-err', false);
  const val = (id) => { const n = document.getElementById(id); return n ? String(n.value).trim() : ''; };
  const num = (id, lo, hi) => { if (val(id) === '') return null; const v = Number(val(id)); return isNaN(v) ? null : Math.min(hi, Math.max(lo, v)); };
  const row = {
    fortnightly_aud: num('f-amt', 0, 100000), core_pct: num('f-core', 0, 100), max_stock_pct: num('f-stock', 1, 100), max_sector_pct: num('f-sector', 5, 100), chip_cap_pct: num('f-chip', 0, 100),
    radar_pct: num('f-radar', 0, 20), tax_rate: num('f-tax', 0, 50), loan_rate: num('f-loan', 0, 20),
    super_balance: num('f-super', 0, 10000000), core_etf: (val('f-etf') || 'VT').toUpperCase().slice(0, 10), updated: new Date().toISOString()
  };
  try {
    const { db, uid } = await userDb();
    await db.doc('data/users/' + uid + '/prefs').set(row);
    prefFields.forEach(([id]) => document.querySelectorAll('#' + id).forEach((inp) => { inp.dataset.touched = '0'; }));
    show('prefs-ok', true);
  } catch (e) { show('prefs-err', true); }
}));

document.querySelectorAll('#snap-btn').forEach((btn) => btn.addEventListener('click', async () => {
  show('snap-ok', false); show('snap-err', false); show('snap-wait', false);
  const h = D('holdings'), sm = D('summary'), rb = D('rebalance');
  if (h.status !== 'ok' || sm.status !== 'ok') { show('snap-wait', true); return; }
  const s = sm.data[0];
  const noteEl = document.getElementById('snap-note');
  const doc = {
    at: new Date().toISOString(), kind: 'Before rebalance', mode: dash.params().rbmode || 'trim',
    total_aud: s.total_aud, core_pct: s.core_pct, biggest: s.biggest_symbol + ' ' + s.biggest_pct + '%',
    note: noteEl ? String(noteEl.value || '').slice(0, 200) : '',
    holdings_json: JSON.stringify(h.data.map((r) => ({ symbol: r.symbol, units: r.units, price: r.price, value_aud: r.value_aud, weight: r.weight }))),
    plan_json: JSON.stringify((rb.status === 'ok' ? rb.data : []).map((r) => ({ action: r.action, ticker: r.ticker, amount_aud: r.amount_aud, units: r.units, via: r.via || 'Webull', price: r.price === undefined ? null : r.price })))
  };
  try {
    const { db, uid } = await userDb();
    await db.collection('data/users/' + uid + '/portfolio/history').add(doc);
    show('snap-ok', true);
  } catch (e) { show('snap-err', true); }
}));

/* ---------- Daily brief and momentum ---------- */
const bf = (k) => { const r = row0('brief'); return r ? r[k] : null; };
dash.draw('bDate', (e) => { if (ready(e, ['brief'])) e.textContent = fmtDate(bf('date')) + ' · ' + (bf('as_of') || ''); });
dash.draw('bDir', (e) => {
  if (!ready(e, ['brief'])) return;
  const d = bf('direction') || '';
  e.textContent = d + (bf('mood') ? ' · ' + bf('mood') : '');
  e.className = 'dir ' + (d === 'Up' ? 'dir-up' : d === 'Down' ? 'dir-down' : 'dir-flat');
});
dash.draw('bSummary', (e) => { if (ready(e, ['brief'])) e.textContent = bf('summary') || ''; });
dash.draw('bPoints', (ul) => {
  if (!ready(ul, ['brief'])) return;
  ul.replaceChildren(...['point1', 'point2', 'point3', 'point4', 'point5'].filter((k) => bf(k)).map((k) => el('li', { 'data-source': 'brief', 'data-row': '0', 'data-field': k, text: bf(k) })));
});
dash.draw('bForYou', (e) => { if (ready(e, ['brief'])) e.textContent = bf('for_you') || ''; });
dash.draw('momRows', (tb) => {
  if (!readyBody(tb, ['momentum'], 7)) return;
  tb.replaceChildren(...D('momentum').data.map((r) => el('tr', { 'data-key': r.symbol },
    el('td', {}, el('b', { text: r.market }), el('span', { class: 'muted block small', text: r.symbol + (r.live ? ' · live' : '') })),
    el('td', { class: 'num ' + signCls(r.day_chg), text: r.day_chg === null ? '—' : fmtP(r.day_chg, 1, true) }),
    el('td', { class: 'num ' + signCls(r.vs_ma50), text: fmtP(r.vs_ma50, 1, true) }),
    el('td', { class: 'num ' + signCls(r.vs_ma200), text: r.vs_ma200 === null ? '—' : fmtP(r.vs_ma200, 1, true) }),
    el('td', { class: 'num hide-sm ' + signCls(r.chg_1m), text: fmtP(r.chg_1m, 1, true) }),
    el('td', { class: 'num hide-sm ' + signCls(r.chg_3m), text: fmtP(r.chg_3m, 1, true) }),
    el('td', {}, el('span', { class: 'trend trend-' + r.trend.toLowerCase(), text: r.trend })))));
});

let printTab = 'today';
window.addEventListener('beforeprint', () => {
  const cur = document.querySelector('.inv-tab[aria-selected="true"]');
  printTab = cur ? cur.dataset.tab : 'today';
  document.querySelectorAll('.inv-sec').forEach((s) => { s.hidden = false; });
});
window.addEventListener('afterprint', () => openTab(printTab));

/* ---------- IBKR account and worldwide movers ---------- */
dash.draw('kBoth', (e) => {
  if (!ready(e, ['combined'], 'Could not load your IBKR account.')) return;
  const c = row0('combined');
  e.textContent = c.ibkr_aud === null || c.ibkr_aud === undefined ? '—' : fmtA(c.ibkr_aud);
});
dash.draw('ibKpis', (box) => {
  if (!ready(box, ['ibsum'], 'Could not load your IBKR account.')) return;
  const s = row0('ibsum');
  const k = (label, value, field) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-l', text: label }), el('span', { class: 'kpi-v', 'data-source': 'ibsum', 'data-row': '0', 'data-field': field, text: value }));
  const cur = s.currency === 'AUD' ? (v) => fmtA(v, 2) : (v) => fmtN(v, 2) + ' ' + s.currency;
  box.replaceChildren(k('Account value', cur(s.net_liquidation), 'net_liquidation'), k('Cash', cur(s.cash), 'cash'), k('In shares', cur(s.positions_value), 'positions_value'));
});
dash.draw('ibRows', (tb) => {
  if (!readyBody(tb, ['ibhold'], 6, 'Could not load your IBKR positions.')) return;
  const rows = D('ibhold').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'muted', text: 'No shares in your IBKR account yet.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.symbol },
    el('td', { class: 'tk' }, el('b', { text: r.symbol })),
    el('td', { class: 'num hide-sm', text: fmtN(r.units, 4) }),
    el('td', { class: 'num', text: fmtPrice(r.price, r.currency) }),
    el('td', { class: 'num', text: fmtA(r.value_aud, 2) }),
    el('td', { class: 'num ' + signCls(r.pl_aud), text: fmtA(r.pl_aud, 2) }),
    el('td', { class: 'num hide-sm ' + signCls(r.pl_pct), text: r.pl_pct === null ? '—' : fmtP(r.pl_pct, 1, true) }))));
});
dash.draw('gmRows', (tb) => {
  if (!readyBody(tb, ['gmovers'], 6)) return;
  const rows = D('gmovers').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'muted', text: 'The first worldwide scan runs this morning at about 8:45am Sydney time.' }))); return; }
  tb.replaceChildren(...rows.map((r, i) => {
    const u = safeUrl(r.news_url);
    return el('tr', { 'data-key': (r.market || '') + ':' + r.ticker },
      el('td', {}, el('b', { text: MKT[r.market] || r.market }), el('span', { class: 'muted block small', text: r.exchange || '' })),
      el('td', { class: 'tk' }, tkLink(r.ticker), el('span', { class: 'muted block hide-sm', text: r.name })),
      el('td', { class: 'num ' + signCls(Number(r.change_pct)), text: fmtP(Number(r.change_pct), 1, true) }),
      el('td', { class: 'num hide-sm', text: r.usd_volume_m === null || r.usd_volume_m === undefined || r.usd_volume_m === '' ? '—' : 'US$' + fmtN(Number(r.usd_volume_m), 0) + 'M' }),
      el('td', { class: 'wrap' }, r.news || el('span', { class: 'muted', text: 'No news found' })),
      el('td', { class: 'hide-sm' }, u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: r.news_source || 'Source' }) : ''));
  }));
});
dash.draw('gmWhen', (e) => {
  if (!ready(e, ['gmovers'])) return;
  const rows = D('gmovers').data;
  const at = rows.length ? rows.map((r) => String(r.scan_at || '')).sort().pop() : '';
  e.textContent = at ? 'Last scan: ' + at.replace('T', ' ').slice(0, 16) + ' Sydney time.' : 'No scan yet.';
});

dash.draw('mixAdvice', (e) => {
  if (!ready(e, ['summary'])) return;
  const m = row0('summary');
  const core = Number(m.core_pct), tgt = Number(m.core_target) || 60;
  if (isNaN(core)) { e.textContent = 'Your mix appears once your holdings load.'; return; }
  e.textContent = core < tgt - 5
    ? 'Your index funds are ' + fmtP(core, 0) + ' of your money against a target of ' + fmtP(tgt, 0) + ', so for now put all of each fortnightly payment into the index fund until it is back near target.'
    : core > tgt + 5
      ? 'Your index funds are ' + fmtP(core, 0) + ', above your ' + fmtP(tgt, 0) + ' target, so new money can go to single shares and radar ideas for now.'
      : 'Your index funds are ' + fmtP(core, 0) + ', close to your ' + fmtP(tgt, 0) + ' target, so keep the normal split.';
});

const mixData = (k) => D('mixpf').data.filter((r) => r.mix === k);
// one line on chip companies: now, after the Best portfolio, and the limit
function chipLine() {
  const d = D('chips');
  if (!d || d.status !== 'ok' || !d.data[0]) return '';
  const c = d.data[0];
  const top = (ps) => ps.slice(0, 3).map((p) => p.ticker + ' ' + p.pct + '%').join(', ');
  return ' Chip companies are ' + c.now + '% of your portfolio now (' + top(c.now_parts) + ', counting what’s inside your funds)'
    + (c.after !== null ? ' and ' + c.after + '% after these trades' : '') + '; the plan keeps them under your ' + c.cap + '% limit.';
}
const mixLead = (k) => (e) => {
  if (!ready(e, ['mixpf'])) return;
  const rows = mixData(k);
  if (!rows.length) { e.textContent = 'Waiting for scores.'; return; }
  const r0 = rows[0], sh = rows.filter((r) => r.kind === 'Share');
  const secs = [...new Set(sh.map((r) => r.sector))];
  e.replaceChildren(el('b', { text: 'Index funds ' + r0.index_pct + '%, ' + sh.length + ' shares ' + r0.shares_pct + '%' + (r0.safe_pct ? ', safe money ' + r0.safe_pct + '%' : '') + (r0.radar_pct ? ', radar ideas ' + r0.radar_pct + '%' : '') + '. ' }),
    rows.length + ' holdings, every one at least 2.5%. Shares cover ' + secs.length + ' sectors (' + secs.join(', ') + '). Built from cash: it ignores what you own now. ',
    (() => { const x = chipExposure(rows.map((r) => ({ ticker: r.ticker, pct: r.target_pct, kind: r.kind })), D('scores').data || []); const cap = (row0('settings') || {}).chip_cap_pct || 15;
      return 'Chip companies: ' + x.total + '% (' + x.direct + '% as single shares, ' + x.funds + '% inside the funds), within your ' + cap + '% limit.'; })(),
    (() => { const t = (D('mixtrack').data || []).find((r) => r.key === k); return t ? ' Tested since ' + t.since + ' in A$: ' + t.ret_all + '% a year, biggest fall ' + fallTxt(t) + ', back to its high after ' + recTxt(t) + '.' : ''; })());
};
const mixRows = (k) => (tb) => {
  if (!readyBody(tb, ['mixpf'], 3)) return;
  const rows = mixData(k);
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Waiting for scores.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.ticker },
    el('td', { class: 'wrap' }, tkLink(r.ticker), ' ', el('span', { class: 'muted small', text: r.kind }), el('br'), whyEl(r.why)),
    el('td', { class: 'num', text: r.target_pct + '%' }),
    el('td', { class: 'num', text: fmtA(r.per10k) }))));
};
['A', 'M', 'S'].forEach((k) => { dash.draw('mixLead' + k, mixLead(k)); dash.draw('mixRows' + k, mixRows(k)); });
const trk = (k) => (D('mixtrack').data || []).find((r) => r.key === k);
const fallTxt = (t) => t.max_fall + '% (' + t.fall_from + ' to ' + t.fall_to + ')';
const recTxt = (t) => (t.recover_months != null ? Math.round(t.recover_months / 12 * 10) / 10 + ' yrs' : 'not yet');
dash.draw('mixTrackLead', (e) => {
  if (!ready(e, ['mixtrack'])) return;
  const t = trk('A');
  if (!t) { e.textContent = 'Waiting for the monthly price history.'; return; }
  e.replaceChildren(el('b', { text: 'Tested on real prices, ' + t.since + ' to ' + t.through + ' (' + t.years + ' years). ' }),
    'In A$ with dividends reinvested and rebalanced each January, before tax. That covers the 2008–09 crash, the 2020 COVID fall and 2022, when shares and bonds fell together. Single shares are stood in for by SPY, so this tests the mix, not this week’s picks. Past returns don’t promise future ones; the falls show what each mix can do to your balance.');
});
dash.draw('mixTrackRows', (tb) => {
  if (!readyBody(tb, ['mixtrack'], 4)) return;
  const rows = D('mixtrack').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 4, class: 'muted', text: 'Waiting for the monthly price history.' }))); return; }
  tb.replaceChildren(...rows.map((t) => el('tr', { 'data-key': t.key, class: t.key === 'X' ? 'muted' : '' },
    el('td', { class: 'wrap' }, el('b', { text: t.name }), el('span', { class: 'muted block small', text: 'A$10k grew to ' + fmtA(t.grow10k) + '. Worst calendar year ' + t.worst_year + '% (' + t.worst_year_y + '). A loss over 12 months ' + t.loss12_pct + '% of the time. Back to its high after ' + recTxt(t) + '.' })),
    el('td', { class: 'num', text: t.ret_all + '%' }),
    el('td', { class: 'num down', text: t.worst12 + '%' }),
    el('td', { class: 'num down', text: t.max_fall + '%' }, el('span', { class: 'muted block small', text: t.fall_from.slice(-4) + (t.fall_to.slice(-4) !== t.fall_from.slice(-4) ? '–' + t.fall_to.slice(-2) : '') })))));
});
['A', 'M', 'S'].forEach((k) => dash.draw('mixRisk' + k, (e) => {
  if (!ready(e, ['mixtrack'])) return;
  const t = trk(k);
  e.textContent = t ? 'Since ' + t.since.slice(-4) + ' in A$: ' + t.ret_all + '% a year; worst 12 months ' + t.worst12 + '%; biggest fall ' + t.max_fall + '%.' : '';
}));


/* ---------- Detail sheet: tap any ticker for everything behind a decision ---------- */
let SHEET = null;
function openSheet(t) { SHEET = t; dash.setParams({}); }
window.openSheet = openSheet;
const tkLink = (t, label) => (t && !/^(Offset|Radar ideas|Cash)$/.test(t)
  ? el('a', { href: '#', class: 'tk', title: 'Open the details for ' + t, click: (ev) => { ev.preventDefault(); ev.stopPropagation(); openSheet(t); } }, el('b', { text: label || t }))
  : el('b', { text: label || t }));
const FUND_LINKS = {
  SPY: ['https://www.ssga.com/us/en/intermediary/etfs/spdr-sp-500-etf-trust-spy', 'State Street fund page'],
  VEA: ['https://investor.vanguard.com/investment-products/etfs/profile/vea', 'Vanguard fund page'],
  VWO: ['https://investor.vanguard.com/investment-products/etfs/profile/vwo', 'Vanguard fund page'],
  BND: ['https://investor.vanguard.com/investment-products/etfs/profile/bnd', 'Vanguard fund page']
};
const FUND_NAMES = { SPY: 'SPDR S&P 500 ETF (US large companies)', VEA: 'Vanguard FTSE Developed Markets ETF', VWO: 'Vanguard FTSE Emerging Markets ETF', BND: 'Vanguard Total Bond Market ETF (US bonds)' };
function mixPlaces(t) {
  const rows = D('mixpf').status === 'ok' ? D('mixpf').data.filter((r) => r.ticker === t) : [];
  const best = D('bestpf').status === 'ok' ? D('bestpf').data.find((r) => r.ticker === t) : null;
  const parts = rows.map((r) => r.mix_name + ' ' + r.target_pct + '%');
  if (best) parts.push('your Best portfolio: ' + (best.hold_only ? 'hold, no new money' : best.action + ' to ' + best.target_pct + '%'));
  return parts.length ? 'In the plans: ' + parts.join(' · ') + '.' : 'Not in any of the model mixes this week.';
}
function scoreVerdict(s) {
  const r = shareReasons(s, null, 3.5);
  const why = s.score >= 75 ? 'Top rated (' + s.score + '/100): it ranks in the top group on the app’s six measures this week.'
    : s.score >= 60 ? 'Good (' + s.score + '/100): good enough to be picked, but not top rated.'
    : s.score >= 45 ? 'Neutral (' + s.score + '/100): not strong enough to be picked for new money.'
    : 'Weak (' + s.score + '/100): below the 45 review line.';
  return el('div', {},
    el('p', {}, el('b', { text: 'Why the app rates it this way. ' }), why, ' Scores are relative: a 10 for value means cheap compared with the other shares on the watchlist, not cheap in absolute terms.'),
    el('div', { class: 'cols2' },
      el('div', {}, el('h4', { class: 'good-h', text: 'For (from the numbers)' }), el('ul', { class: 'bul' }, (r.pro.length ? r.pro : ['nothing stands out']).map((t) => el('li', { text: t })))),
      el('div', {}, el('h4', { class: 'bad-h', text: 'Against (from the numbers)' }), el('ul', { class: 'bul' }, (r.con.length ? r.con : ['nothing stands out']).map((t) => el('li', { text: t }))))));
}
const cap1 = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
function priceBlock(t) {
  const h = D('pricehist').status === 'ok' ? D('pricehist').data.find((x) => x.ticker === t) : null;
  if (!h || !h.c || h.c.length < 30) return [];
  const box = el('div', { class: 'chart' });
  const n = h.t.length;
  const cur = h.currency && h.currency !== 'USD' ? h.currency + ' ' : 'US$';
  setTimeout(() => lineChart(box, { label: t + ' price over 2 years', x: h.t, series: [{ name: t, cls: 's1', pts: h.c }],
    yFmt: (v, full) => cur + (full ? v.toFixed(2) : Math.round(v)), xTicks: [0, Math.round(n / 2), n - 1], xLab: (i) => fmtDate(h.t[i]), h: 180 }), 0);
  return [el('h4', { text: 'Price over 2 years (weekly, dividends reinvested)' }), box,
    el('p', { class: 'small' }, el('b', { text: 'Risk, from real prices: ' }),
      'swings about ' + h.vol_1y + '% a year (the S&P 500 usually swings 15–20%); biggest fall in 2 years ' + h.max_dd + '% (' + fmtDate(h.dd_from) + ' to ' + fmtDate(h.dd_to) + ')' + (h.ret_1y != null ? '; ' + fmtP(h.ret_1y, 1, true) + ' over the last year.' : '.'))];
}
function fundDetail(t) {
  const tr = D('fundtrack').status === 'ok' ? D('fundtrack').data.find((x) => x.ticker === t) : null;
  const mh = D('markethist').status === 'ok' ? D('markethist').data.find((x) => x.symbol === t) : null;
  const f = FUND_FACTS[t];
  const L = FUND_LINKS[t];
  const row = (k, v) => [el('dt', { text: k }), el('dd', { text: v })];
  return [
    el('h3', { text: (FUND_NAMES[t] || t) + ' (' + t + ')' }),
    el('p', { class: 'muted', text: mixPlaces(t) }),
    ...priceBlock(t),
    f ? el('div', { class: 'cols2' },
      el('div', {}, el('h4', { class: 'good-h', text: 'Why buy' }), el('p', { text: cap1(f.pro) + '.' })),
      el('div', {}, el('h4', { class: 'bad-h', text: 'Against' }), el('p', { text: cap1(f.con) + '.' }))) : null,
    tr ? el('h4', { text: 'Track record in A$ (dividends reinvested, before tax)' }) : null,
    tr ? el('dl', { class: 'facts' }, ...[].concat(
      row('Since ' + tr.since, tr.ret_all + '% a year'),
      row('Last 10 years', tr.ret10 != null ? tr.ret10 + '% a year' + (tr.ret10_usd != null ? ' (' + tr.ret10_usd + '% in US$)' : '') : '—'),
      row('Last 5 years', tr.ret5 != null ? tr.ret5 + '% a year' : '—'),
      row('Last 12 months', tr.ret1 != null ? tr.ret1 + '%' : '—'),
      row('Worst 12 months', tr.worst12 + '%'),
      row('Worst calendar year', tr.worst_year != null ? tr.worst_year + '% (' + tr.worst_year_y + ')' : '—'),
      row('Biggest fall', tr.max_fall + '% (' + tr.fall_from + ' to ' + tr.fall_to + ')'),
      row('Back to its high', tr.recover_months != null ? tr.recover_months + ' months after the peak' : 'not yet'),
      row('12-month periods with a loss', tr.loss12_pct + '%'),
      row('A$10,000 grew to', fmtA(tr.grow10k)))) : el('p', { class: 'muted', text: 'Track record appears after the monthly price history has been fetched.' }),
    mh ? el('p', { class: 'small' }, el('b', { text: 'Longer history in US$ (since ' + mh.since + '): ' }), mh.avg_year + '% a year; ' + mh.bear_markets + ' falls of 20% or more, the worst ' + mh.max_fall + '% (' + mh.max_fall_from + ' to ' + mh.max_fall_to + '); 12 months after a 20% fall it was up ' + (mh.after_20_fall_pos != null ? mh.after_20_fall_pos + '% of the time.' : '—')) : null,
    el('p', { class: 'muted small' }, L ? el('a', { href: L[0], target: '_blank', rel: 'noopener', text: L[1] }) : null, L ? ' · ' : '',
      el('a', { href: 'https://finance.yahoo.com/quote/' + encodeURIComponent(t), target: '_blank', rel: 'noopener', text: 'Yahoo Finance' }),
      '. Past returns don’t predict future ones.')
  ];
}
dash.draw('sheet', (box) => {
  if (!SHEET) { box.hidden = true; box.replaceChildren(); return; }
  const t = SHEET;
  const close = () => { SHEET = null; box.hidden = true; box.replaceChildren(); };
  let body;
  if (FUND_FACTS[t]) body = fundDetail(t);
  else if (D('scores').status === 'ok' && D('stocks').status === 'ok' && D('scores').data.find((r) => r.ticker === t)) {
    const s = D('scores').data.find((r) => r.ticker === t);
    body = [el('p', { class: 'muted', text: mixPlaces(t) })].concat(shareDetail(t) || [], priceBlock(t), [scoreVerdict(s),
      el('p', { class: 'muted small' }, el('a', { href: 'https://finance.yahoo.com/quote/' + encodeURIComponent(s.market === 'US' ? t : t), target: '_blank', rel: 'noopener', text: 'Yahoo Finance' }), ' for the full price history, financials and news. General information, not financial advice.')]);
  } else body = [el('p', { class: 'muted', text: 'No details for ' + t + ' yet: it isn’t on the watchlist.' })];
  box.hidden = false;
  box.onclick = (ev) => { if (ev.target === box) close(); };
  box.replaceChildren(el('div', { class: 'sheet-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': t + ' details' },
    el('button', { class: 'sheet-x', type: 'button', 'aria-label': 'Close', text: '×', click: close }), ...body.filter(Boolean)));
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && SHEET) { SHEET = null; dash.setParams({}); } });

/* ---------- Line chart with hover readout: 2px lines, optional 10% bands, end labels, legend for 2+ series ---------- */
function lineChart(box, opt) {
  box._chart = opt;
  if (!box._ro && window.ResizeObserver) {
    box._ro = new ResizeObserver(() => { const w = Math.round(box.getBoundingClientRect().width); if (w && w !== box._w) lineChart(box, box._chart); });
    box._ro.observe(box);
  }
  const W = Math.round(box.getBoundingClientRect().width) || 0;
  box._w = W;
  if (!W) return;   // hidden tab: drawn when it becomes visible
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (t, a, txt) => { const n = document.createElementNS(ns, t); Object.entries(a || {}).forEach(([k, v]) => n.setAttribute(k, v)); if (txt !== undefined) n.textContent = txt; return n; };
  const H = opt.h || 220, S = opt.series, N = opt.x.length;
  const labW = S.length > 1 ? 64 : 8;
  const m = { l: 50, r: labW, t: 10, b: 24 };
  const all = [];
  S.forEach((s) => { s.pts.forEach((v) => v != null && all.push(v)); (s.band || []).forEach((b) => b && all.push(b[0], b[1])); });
  let lo = Math.min(...all), hi = Math.max(...all);
  if (opt.zero) lo = Math.min(0, lo);
  const span = hi - lo || 1;
  const step0 = span / 4, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= step0) || mag * 10;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (i) => m.l + (N > 1 ? (i / (N - 1)) * (W - m.l - m.r) : 0);
  const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = mk('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, class: 'lc', role: 'img', 'aria-label': opt.label || '' });
  for (let v = lo; v <= hi + step / 2; v += step) {
    svg.appendChild(mk('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'lc-grid' }));
    svg.appendChild(mk('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'lc-ax' }, opt.yFmt(v)));
  }
  const tk = (opt.xTicks || []).filter((i) => i < N);
  const keep = [];
  tk.forEach((i) => { if (!keep.length || X(i) - X(keep[keep.length - 1]) >= 34) keep.push(i); });
  if (tk.length && keep[keep.length - 1] !== tk[tk.length - 1]) { if (keep.length > 1 && X(tk[tk.length - 1]) - X(keep[keep.length - 1]) < 34) keep.pop(); keep.push(tk[tk.length - 1]); }
  keep.forEach((i) => svg.appendChild(mk('text', { x: X(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === N - 1 ? 'end' : 'middle', class: 'lc-ax' }, opt.xLab(i))));
  S.forEach((s) => {
    if (!s.band) return;
    const up = s.band.map((b, i) => X(i) + ',' + Y(b[1])), dn = s.band.map((b, i) => X(i) + ',' + Y(b[0])).reverse();
    svg.appendChild(mk('polygon', { points: up.concat(dn).join(' '), class: 'lc-band ' + s.cls }));
  });
  S.forEach((s) => {
    const d = s.pts.map((v, i) => (v == null ? '' : X(i) + ',' + Y(v))).filter(Boolean).join(' ');
    svg.appendChild(mk('polyline', { points: d, class: 'lc-line ' + s.cls }));
  });
  if (S.length > 1) {   // end labels, nudged apart so they don't collide
    const ends = S.map((s) => ({ s, y: Y(s.pts[N - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    ends.forEach((e) => svg.appendChild(mk('text', { x: W - m.r + 6, y: e.y + 4, class: 'lc-end' }, e.s.short || e.s.name)));
  }
  const cross = mk('line', { y1: m.t, y2: H - m.b, class: 'lc-cross', visibility: 'hidden' });
  svg.appendChild(cross);
  const dots = S.map((s) => { const c = mk('circle', { r: 4, class: 'lc-dot ' + s.cls, visibility: 'hidden' }); svg.appendChild(c); return c; });
  const hit = mk('rect', { x: m.l, y: 0, width: Math.max(1, W - m.l - m.r), height: H, fill: 'transparent' });
  svg.appendChild(hit);
  const tip = el('div', { class: 'lc-tip', hidden: true });
  const show = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(N - 1, Math.round(((ev.clientX - r.left - m.l) / (W - m.l - m.r)) * (N - 1))));
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
    S.forEach((s, k) => { const v = s.pts[i]; if (v == null) { dots[k].setAttribute('visibility', 'hidden'); return; } dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', Y(v)); dots[k].setAttribute('visibility', 'visible'); });
    tip.replaceChildren(el('b', { text: opt.xLab(i, true) }), ...S.map((s) => el('div', {}, el('span', { class: 'sw ' + s.cls }), (s.short || s.name) + ': ' + (s.pts[i] == null ? '—' : opt.yFmt(s.pts[i], true)) + (s.band && s.band[i] ? ' (' + opt.yFmt(s.band[i][0], true) + ' to ' + opt.yFmt(s.band[i][1], true) + ')' : ''))));
    tip.hidden = false;
    const x = X(i);
    tip.style.left = (x > W / 2 ? Math.max(0, x - tip.offsetWidth - 10) : x + 10) + 'px';
    tip.style.top = m.t + 'px';
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); };
  hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', hide);
  const legend = S.length > 1 ? el('div', { class: 'lc-leg' }, ...S.map((s) => el('span', {}, el('span', { class: 'sw ' + s.cls }), s.name))) : null;
  box.replaceChildren(...[legend, el('div', { class: 'lc-wrap' }, svg, tip)].filter(Boolean));
}
const fmtK = (v, full) => (full ? fmtA(v) : Math.abs(v) >= 1000 ? 'A$' + Math.round(v / 1000) + 'k' : 'A$' + Math.round(v));

dash.draw('mixTrackChart', (box) => {
  if (!ready(box, ['mixtrack'])) return;
  const rows = D('mixtrack').data;
  if (!rows.length || !rows[0].path) { box.textContent = ''; return; }
  const months = rows[0].path.map((p) => p[0]);
  const cls = { A: 's1', M: 's2', S: 's3', X: 'sref' };
  const yearIdx = months.map((mm, i) => (mm.slice(5, 7) === '01' && Number(mm.slice(0, 4)) % 4 === 0 ? i : -1)).filter((i) => i >= 0);
  lineChart(box, {
    label: 'Growth of A$10,000 in each mix since ' + monName(months[0]),
    x: months, series: rows.map((r) => ({ name: r.name, short: r.key === 'X' ? 'SPY' : r.name, cls: cls[r.key] || 'sref', pts: r.path.map((p) => p[1]) })),
    yFmt: fmtK, xTicks: [0].concat(yearIdx, [months.length - 1]).filter((v, i, a) => a.indexOf(v) === i && (i === 0 || v - a[i - 1] > 20 || v === months.length - 1)),
    xLab: (i, full) => (full ? monName(months[i]) : months[i].slice(0, 4)), h: 230
  });
});

dash.draw('outlookLead', (e) => {
  if (!ready(e, ['outlook'])) return;
  const rows = D('outlook').data;
  const a = rows.find((r) => r.key === 'A');
  if (!a) { e.textContent = 'Waiting for the forecasts and price history.'; return; }
  e.replaceChildren(el('b', { text: 'Middle forecast for the aggressive mix: about ' + a.exp_mid + '% a year' }),
    ' (' + a.by_house + '). The three forecasters disagree a lot, mainly about how expensive US shares are, so read the range, not the single number. ',
    (() => { const t = (D('mixtrack').data || []).find((r) => r.key === 'A'); const w = t ? t.worst12 : null;
      return 'In a 1-in-20 bad year the model has the aggressive mix falling about ' + Math.abs(a.bad_year) + '%' + (w == null ? '.' : w < a.bad_year - 1 ? '; real falls have been deeper (the worst 12 months since 2007 was ' + w + '%), so plan for that.' : '; the worst 12 months since 2007 was ' + w + '%.'); })());
});
dash.draw('outlookRows', (tb) => {
  if (!readyBody(tb, ['outlook'], 3)) return;
  const rows = D('outlook').data;
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Waiting for the forecasts and price history.' }))); return; }
  tb.replaceChildren(...rows.map((r) => el('tr', { 'data-key': r.key },
    el('td', { class: 'wrap' }, el('b', { text: r.name }), el('span', { class: 'muted block small', text: 'Swings about ' + r.swing + '% a year. Bad year (1 in 20): ' + r.bad_year + '%. Chance of having less than you put in: ' + r.loss_1y + '% after 1 year, ' + r.loss_5y + '% after 5, ' + r.loss_10y + '% after 10.' })),
    el('td', { class: 'num', text: r.exp_mid + '%' }, el('span', { class: 'muted block small', text: r.exp_low + '–' + r.exp_high })),
    el('td', { class: 'num', text: fmtK(r.y10_mid) }, el('span', { class: 'muted block small', text: fmtK(r.y10_low) + '–' + fmtK(r.y10_high) })))));
});
dash.draw('outlookChart', (box) => {
  if (!ready(box, ['outlook'])) return;
  const rows = D('outlook').data;
  if (!rows.length) { box.textContent = ''; return; }
  const cls = { A: 's1', M: 's2', S: 's3' };
  const sel = box._sel || 'A';
  const r = rows.find((x) => x.key === sel) || rows[0];
  const host = box._host || (box._host = el('div', {}));
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Mix' }, ...rows.map((x) => el('button', { type: 'button', 'aria-pressed': x.key === r.key ? 'true' : 'false',
    click: () => { box._sel = x.key; dash.setParams({}); }, text: x.name })));
  box.replaceChildren(seg, host);
  lineChart(host, {
    label: 'Likely range for A$10,000 over 10 years in the ' + r.name + ' mix',
    x: r.path.map((p) => p[0]), series: [{ name: r.name, cls: cls[r.key], pts: r.path.map((p) => p[2]), band: r.path.map((p) => [p[1], p[3]]) }],
    yFmt: fmtK, xTicks: [0, 2, 4, 6, 8, 10], xLab: (i, full) => (full ? 'After ' + i + (i === 1 ? ' year' : ' years') : i + 'y'), h: 200, zero: false
  });
  return;
  lineChart(box, {
    label: 'Likely range for A$10,000 over 10 years in each mix',
    x: rows[0].path.map((p) => p[0]), series: rows.map((r) => ({ name: r.name, cls: cls[r.key], pts: r.path.map((p) => p[2]), band: r.path.map((p) => [p[1], p[3]]) })),
    yFmt: fmtK, xTicks: [0, 2, 4, 6, 8, 10], xLab: (i, full) => (full ? 'After ' + i + (i === 1 ? ' year' : ' years') : i + 'y'), h: 230, zero: false
  });
});

/* ---------- Money tab ---------- */
const MONEY_FIELDS = [['m-gross', 'gross_salary'], ['m-freq', 'pay_freq'], ['m-take', 'take_home'], ['m-repay', 'loan_repay'], ['m-loanbal', 'loan_balance'],
  ['m-offset', 'offset_balance'], ['m-savings', 'savings_balance'], ['m-employer', 'employer_super'], ['m-sac', 'salary_sacrifice'],
  ['m-needs', 'essentials_month'], ['m-wants', 'wants_month'], ['m-gold', 'gold_week'], ['m-emerg', 'emergency_months'], ['m-from', 'tx_from'],
  ['m-payacct', 'pay_account'], ['m-partner', 'partner_name'], ['m-pfrom', 'partner_from'], ['m-goldg', 'gold_grams']];
const MONEY_TEXT = { tx_from: 'date', partner_from: 'date', pay_account: 'text', partner_name: 'text' };
dash.onData(() => {
  const d = D('money');
  const m = d.status === 'ok' && d.data[0] ? d.data[0] : { gold_week: 75, emergency_months: 6, pay_freq: 'fortnight' };
  MONEY_FIELDS.forEach(([id, k]) => document.querySelectorAll('#' + id).forEach((inp) => {
    if (document.activeElement !== inp && inp.dataset.touched !== '1') inp.value = m[k] === null || m[k] === undefined ? (k === 'gold_week' ? 75 : k === 'emergency_months' ? 6 : k === 'pay_freq' ? 'fortnight' : k === 'tx_from' ? TX_FROM : k === 'pay_account' ? 'Smart Access' : k === 'partner_from' ? '2027-01-01' : '') : m[k];
  }));
});
MONEY_FIELDS.forEach(([id]) => document.querySelectorAll('#' + id).forEach((inp) => inp.addEventListener('input', () => { inp.dataset.touched = '1'; })));
async function saveMoney(patch) {
  const d = D('money');
  const cur = d.status === 'ok' && d.data[0] ? Object.assign({}, d.data[0]) : {};
  delete cur.id;
  const { db, uid } = await userDb();
  await db.doc('data/users/' + uid + '/money').set(Object.assign(cur, patch, { updated: new Date().toISOString() }));
}
document.querySelectorAll('#money-form').forEach((form) => form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  show('money-ok', false); show('money-err', false);
  const row = {};
  MONEY_FIELDS.forEach(([id, k]) => {
    const n = document.getElementById(id); if (!n) return;
    const v = String(n.value).trim();
    row[k] = k === 'pay_freq' ? (v || 'fortnight') : MONEY_TEXT[k] === 'date' ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '') : MONEY_TEXT[k] === 'text' ? v.slice(0, 60) : v === '' || isNaN(Number(v)) ? null : Math.max(0, Math.min(10000000, Number(v)));
  });
  try { await saveMoney(row); MONEY_FIELDS.forEach(([id]) => document.querySelectorAll('#' + id).forEach((inp) => { inp.dataset.touched = '0'; })); show('money-ok', true); }
  catch (e) { show('money-err', true); }
}));

/* Frollo export: read in the browser, then sent to your private repository and merged there */
function parseCsv(text) {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((x) => x.trim() !== '')) out.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some((x) => x.trim() !== '')) out.push(row);
  return out;
}
/* Reads the export into transactions. Pending ones are kept but marked: they can still change when they post, so
   GitHub replaces them with each newer upload instead of merging them. Categories:
   Frollo's own where it has one, with four set aside: Income, Transfers (between your own accounts, including
   credit-card repayments), Investing (Webull, IBKR, bullion dealers) and Home loan repayments. */
const TRANSFER_RE = /transfer|internal|\btfr\b|credit ?card (re)?payment|card repayment|payment received|thank ?you payment|payment - thank you/i;
const INVEST_RE = /webull|bullion|ibkr|interactive brokers|commsec|stake|raiz|spaceship|superhero|selfwealth/i;
function frolloTx(rows) {
  if (!rows.length) throw new Error('The file is empty.');
  const h = rows[0].map((x) => x.trim().toLowerCase());
  const col = (re, not) => h.findIndex((x) => re.test(x) && !(not && not.test(x)));
  const iDate = col(/transaction date|^date$|posted date|date$/), iPosted = col(/posted/), iStatus = col(/status|pending/);
  const iDesc = col(/desc|narrat|details|payee|reference/), iMer = col(/merchant/, /categor|id$/), iAmt = col(/^amount$|amount/);
  const iDebit = col(/debit|withdraw/), iCredit = col(/credit|deposit/, /card/), iCat = [col(/^(transaction )?category( name)?$/), col(/sub ?-?categor/), col(/categor|budget/)].find((i) => i >= 0) ?? -1;
  const iAcct = col(/account name/) >= 0 ? col(/account name/) : col(/account/, /number|bsb|id$|type/);
  if (iDate < 0 || (iAmt < 0 && iDebit < 0)) throw new Error('This file doesn’t look like a transaction export: it needs a date and an amount column.');
  const num = (x) => { const v = Number(String(x || '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return isNaN(v) ? 0 : v; };
  const day = (x) => { const s = String(x || '').trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); return null; };
  const cell = (r, i) => (i >= 0 ? String(r[i] || '').trim() : '');
  const tx = []; let pending = 0;
  rows.slice(1).forEach((r) => {
    const d = day(r[iDate]); if (!d) return;
    const pend = (iPosted >= 0 && iPosted !== iDate && !cell(r, iPosted)) || /pending/i.test(cell(r, iStatus));
    const desc = (cell(r, iDesc) || cell(r, iMer)).replace(/\s+/g, ' ').slice(0, 60), mer = iMer >= 0 && iMer !== iDesc ? cell(r, iMer).slice(0, 40) : '';
    const cat0 = cell(r, iCat), acc = cell(r, iAcct).slice(0, 40), both = cat0 + ' ' + desc;
    const amt = iAmt >= 0 ? num(r[iAmt]) : num(r[iCredit]) - num(r[iDebit]);
    const a = Math.round(amt * 100); if (!a) return;
    let c;
    if (INVEST_RE.test(desc + ' ' + mer)) c = 'Investing';
    else if (LOAN_RE.test(both)) c = a < 0 ? 'Home loan repayments' : 'Transfers';   // the money-in on the loan account
    else if (TRANSFER_RE.test(both)) c = 'Transfers';
    else if (a > 0 && (/income|salary|wage|pay\b|interest|dividend|government|centrelink|tax return/i.test(cat0) || SALARY_RE.test(desc))) c = 'Income';
    else c = cat0 || (KEYWORD_CATS.find(([, re]) => re.test(desc + ' ' + mer)) || [a > 0 ? 'Other income' : 'Other'])[0];
    if (pend) pending++;
    tx.push({ d, a, m: desc, c, acc, n: mer, p: pend ? 1 : 0 });
  });
  if (!tx.length) throw new Error('No transactions with a date and an amount were found in this file.');
  tx.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
  return { tx, pending, first: tx[0].d, last: tx[tx.length - 1].d };
}
async function gzip64(text) {
  let bytes = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'function') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const PART = 55000;
async function uploadTx(tx, say) {
  const lists = { cats: [], accts: [], merch: [] }, maps = { cats: new Map(), accts: new Map(), merch: new Map() };
  const ix = (k, v) => { if (!v) return null; if (!maps[k].has(v)) { maps[k].set(v, lists[k].length); lists[k].push(v); } return maps[k].get(v); };
  const b0 = dayNum(tx[0].d);
  const rows = tx.map((t) => [dayNum(t.d) - b0, t.a, t.m, ix('cats', t.c), ix('accts', t.acc), ix('merch', t.n), t.p ? 1 : 0]);
  const b64 = await gzip64(JSON.stringify({ v: 1, base: tx[0].d, cats: lists.cats, accts: lists.accts, merch: lists.merch, rows }));
  const n = Math.ceil(b64.length / PART);
  if (n > 40) throw new Error('This file is too big to send in one go. Export a shorter period from Frollo.');
  const u = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let watched = true;
  for (let i = 0; i < n; i++) {
    const tag = n > 1 ? ' (part ' + (i + 1) + ' of ' + n + ')' : '';
    let res = null;
    for (let tries = 0; tries < 3; tries++) {
      say('Sending to your private GitHub repository' + tag + '…');
      res = await dash.runJob('txupload', JSON.stringify({ u, i, n, d: b64.slice(i * PART, (i + 1) * PART) }),
        (st) => say(st === 'in_progress' ? 'GitHub is merging it' + tag + '…' : 'Waiting for GitHub to start' + tag + ' (another update may be running)…'));
      if (res.status !== 'cancelled') break;
    }
    if (res.status === 'failure' || res.status === 'cancelled') throw new Error('GitHub couldn’t finish the merge' + tag + '. Please try again in a few minutes.');
    if (res.status !== 'success' && res.status !== true) {
      watched = false;
      if (i < n - 1) { say('Sent' + tag + '. Waiting 3 minutes before the next part…'); await new Promise((ok) => setTimeout(ok, 180000)); }
    }
  }
  return watched;
}
document.querySelectorAll('#frollo-file').forEach((inp) => inp.addEventListener('change', async () => {
  const msg = document.getElementById('frollo-msg');
  const f = inp.files && inp.files[0]; if (!f) return;
  inp.disabled = true;
  let head = '';
  const say = (t) => { msg.textContent = head + t; };
  try {
    const p = frolloTx(parseCsv(await f.text()));
    const tr = p.tx.filter((t) => t.c === 'Transfers').length;
    head = 'Read ' + p.tx.length + ' transactions, ' + p.first + ' to ' + p.last + (tr ? ' (' + tr + ' marked as transfers between your accounts)' : '') + (p.pending ? ', ' + p.pending + ' of them pending' : '') + '. ';
    const watched = await uploadTx(p.tx, say);
    say(watched ? 'Merged with what was already saved, with no double counting. Reload the page in a minute or two to see the new figures.'
      : 'Sent. GitHub merges it in a few minutes; reload the page then to see the new figures.');
  } catch (e) { head = ''; say('That file couldn’t be uploaded: ' + (e && e.message ? e.message : e)); }
  inp.disabled = false; inp.value = '';
}));

/* ---------- What your transactions say ---------- */
const noTx = (e) => { e.classList.remove('dash-skeleton'); e.replaceChildren(el('span', { class: 'muted', text: 'Upload a Frollo export above to see this.' })); };
const spend0 = () => row0('spending');
const dayName = (d) => Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);
const fmtC = (x) => fmtA(x, Math.round(x) === x ? 0 : 2);
dash.draw('txMonths', (box) => {
  if (!ready(box, ['spending'])) return;
  const s = spend0(); if (!s) return noTx(box);
  const k = (label, v, cls) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-l', text: label }), el('span', { class: 'kpi-v' + (cls ? ' ' + cls : ''), text: v === null || v === undefined ? '—' : fmtA(v) }));
  const c = s.cur, mName = MON[Number(c.month.slice(5, 7)) - 1];
  const out = [el('h3', { text: 'This month so far' + (c.has ? ' (1–' + c.up_to + ' ' + mName + ')' : '') })];
  if (!c.has) out.push(el('p', { class: 'muted small', text: 'No transactions for ' + mName + ' yet: your latest upload runs to ' + dayName(s.last) + '.' }));
  else {
    out.push(el('div', { class: 'kpis' }, k('Pay', c.pay), k('Other money in', c.other_in), k('Spending', c.spend), k('Investing', c.invest), k('Left', c.left, signCls(c.left))));
    const bits = [];
    if (c.usual_by_now !== null) {
      const d = c.spend - c.usual_by_now;
      bits.push('By day ' + c.up_to + ' you’ve usually spent ' + fmtA(c.usual_by_now) + ' (average of the same days in the last ' + s.n3 + ' months), so you’re ' + (Math.abs(d) < 25 ? 'on track.' : fmtA(Math.abs(d)) + (d > 0 ? ' ahead of usual.' : ' below usual.')));
    }
    if (c.top.length) bits.push('Biggest so far: ' + c.top.map((x) => x.cat + ' ' + fmtA(x.amount)).join(', ') + '.');
    if (c.pending) bits.push(c.pending + ' pending included.');
    out.push(el('p', { class: 'small', text: bits.join(' ') }));
  }
  out.push(el('h3', { text: 'Last ' + (s.n3 > 1 ? s.n3 + ' months' : 'month') + (s.period3 ? ' (' + s.period3 + '), a month' : '') }));
  out.push(el('div', { class: 'kpis' }, k('Pay', s.pay3), k('Other money in', s.other3), k('Spending', s.spend3), k('Investing', s.invest3), k('Left', s.left3, signCls(s.left3))));
  out.push(el('p', { class: 'muted small', text: '“Pay” is only money into your pay account described as salary or payroll (and, once set, your wife’s salary transfers). “Other money in” is money from other people, refunds and interest. “Left” is all money in less spending and investing: what went to savings or your offset, or is still in your accounts.' }));
  box.replaceChildren(...out);
});
dash.draw('txLead', (e) => {
  if (!ready(e, ['spending'])) return;
  const s = spend0(); if (!s) return noTx(e);
  e.replaceChildren(el('p', { class: 'lead' }, el('b', { text: s.count.toLocaleString('en-AU') + ' transactions, ' + dayName(s.first) + ' to ' + dayName(s.last) + '. ' }),
    s.period3 ? 'A month over ' + s.period3 + ': pay ' + fmtA(s.pay3) + (s.other3 >= 1 ? ' plus ' + fmtA(s.other3) + ' other money in' : '') + ', spending ' + fmtA(s.spend3) + ', investing ' + fmtA(s.invest3) + (s.kept3 != null ? ' (' + s.kept3 + '% of pay kept)' : '') + '.' : ''),
  s.notes.length ? el('ul', { class: 'small' }, ...s.notes.map((t) => el('li', { text: t }))) : '',
  s.pending ? el('p', { class: 'small', text: 'Includes ' + s.pending + ' pending transaction' + (s.pending > 1 ? 's' : '') + ' (' + fmtA(s.pending_out) + ' out' + (s.pending_in ? ', ' + fmtA(s.pending_in) + ' in' : '') + '), counted as they stand now. Holds such as fuel or hotel deposits can change or drop off when they post; your next upload brings them in as posted.' }) : '',
  el('p', { class: 'muted small', text: 'From ' + dayName(s.from) + ' (change this in Your money details below). ' + s.pairs + ' transfers between your own accounts were matched and left out; money from other people counts as received.' + (s.untagged ? ' ' + s.untagged + ' transactions have no merchant: tag them in the search below.' : '') + (s.full_months < 3 ? ' Averages firm up once 3 full months are in.' : '') }));
});
dash.draw('txChart', (box) => {
  if (!ready(box, ['spending'])) return;
  const s = spend0(); const fm = s ? s.months.filter((b) => b.full) : [];
  if (fm.length < 2) { box.textContent = ''; return; }
  const ms = fm.map((b) => b.month);
  lineChart(box, {
    label: 'Pay, spending and investing each month', x: ms, zero: true, h: 210,
    series: [{ name: 'Pay', cls: 's1', pts: fm.map((b) => b.pay) }, { name: 'Spending', cls: 's2', pts: fm.map((b) => b.spend) }, { name: 'Investing', short: 'Invest', cls: 's3', pts: fm.map((b) => b.invest) }],
    yFmt: fmtK, xTicks: ms.map((_, i) => i), xLab: (i, full) => (full ? monName(ms[i]) : MON[Number(ms[i].slice(5, 7)) - 1])
  });
});
dash.draw('txCats', (tb) => {
  if (!readyBody(tb, ['spending'], 3)) return;
  const s = spend0(); if (!s) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Upload a Frollo export above to see this.' }))); return; }
  tb.replaceChildren(...s.cats.map((c) => el('tr', { 'data-row-key': c.cat },
    el('td', {}, c.cat, el('div', { class: 'muted small', text: c.group + ' · last month ' + fmtA(c.last) })),
    el('td', { class: 'num' }, fmtA(c.avg3), c.change != null && Math.abs(c.change) >= 10 ? el('div', { class: 'small ' + (c.change > 0 ? 'down' : 'up'), text: (c.change > 0 ? '↑ ' : '↓ ') + Math.abs(c.change) + '%' }) : ''),
    el('td', { class: 'num', text: fmtA(c.avg12) }))));
});
dash.draw('txRecurring', (tb) => {
  if (!readyBody(tb, ['spending'], 3)) return;
  const s = spend0(); const r = s ? s.recurring : [];
  if (!r.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: s ? 'None found yet: needs 3 or more months of transactions.' : 'Upload a Frollo export above to see this.' }))); return; }
  tb.replaceChildren(...r.map((x) => el('tr', { 'data-row-key': x.name },
    el('td', {}, x.name, el('div', { class: 'muted small', text: x.cat + ' · last ' + dayName(x.last).slice(0, -5) })),
    el('td', { class: 'num', text: fmtC(x.typical) }), el('td', { class: 'num', text: fmtA(x.year) }))));
});
dash.draw('txPlaces', (tb) => {
  if (!readyBody(tb, ['spending'], 3)) return;
  const s = spend0(); if (!s) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Upload a Frollo export above to see this.' }))); return; }
  tb.replaceChildren(...s.places.map((x) => el('tr', { 'data-row-key': x.name },
    el('td', {}, x.name, el('div', { class: 'muted small', text: x.cat })), el('td', { class: 'num', text: fmtA(x.total) }), el('td', { class: 'num', text: String(x.times) }))));
});
dash.draw('txInvest', (tb) => {
  if (!readyBody(tb, ['spending'], 3)) return;
  const s = spend0(); const r = s ? s.invest : [];
  if (!r.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: s ? 'No payments to Webull, IBKR or a bullion dealer found in the last 12 months.' : 'Upload a Frollo export above to see this.' }))); return; }
  tb.replaceChildren(...r.map((x) => el('tr', { 'data-row-key': x.where }, el('td', { text: x.where }), el('td', { class: 'num', text: fmtA(x.total) }), el('td', { class: 'num', text: fmtA(x.month) }))));
});
let txQuery = '', txOnlyUntagged = false, txOpen = null;
const TAG_SPECIAL = [['Transfers', 'Between my own accounts (not counted)'], ['Money received', 'Money received from someone'], ['Salary', 'My salary (working income)'], ['Partner salary', 'My wife’s salary'], ['Other income', 'Other income (interest, refunds)']];
async function saveTag(key, cat) {
  const d = D('money'), cur = d.status === 'ok' && d.data[0] ? d.data[0] : {};
  const tags = txTags(cur);
  if (cat) tags[key] = cat.slice(0, 40); else delete tags[key];
  await saveMoney({ tags_json: JSON.stringify(tags) });
}
function tagBox(s, t, done) {
  const n = s.tx.filter((x) => x.key === t.key).length;
  const sel = el('select', { 'aria-label': 'Category for ' + t.name });
  sel.append(el('option', { value: '', text: 'Choose a category…' }));
  TAG_SPECIAL.forEach(([v, label]) => sel.append(el('option', { value: v, text: label })));
  s.cat_list.filter((c) => !TAG_SPECIAL.some(([v]) => v === c)).forEach((c) => sel.append(el('option', { value: c, text: c })));
  sel.append(el('option', { value: '__new', text: 'New category…' }));
  if (t.tag) sel.append(el('option', { value: '__clear', text: 'Remove my tag' }));
  const nw = el('input', { type: 'text', maxlength: '40', placeholder: 'New category name', hidden: '' });
  const go = el('button', { class: 'btn small', type: 'button', text: 'Save' });
  const msg = el('span', { class: 'muted small' });
  sel.addEventListener('change', () => { nw.hidden = sel.value !== '__new'; });
  go.addEventListener('click', async () => {
    const v = sel.value === '__new' ? nw.value.trim() : sel.value === '__clear' ? '' : sel.value;
    if (!v && sel.value !== '__clear') { msg.textContent = 'Pick a category first.'; return; }
    go.disabled = true; msg.textContent = 'Saving…';
    try { await saveTag(t.key, v); txOpen = null; done(); } catch (e) { msg.textContent = 'That wasn’t saved. Please try again.'; go.disabled = false; }
  });
  return el('div', { class: 'tagbox' }, el('div', { class: 'muted small', text: 'Applies to ' + n + ' transaction' + (n === 1 ? '' : 's') + (t.a > 0 ? ' from ' : ' to ') + t.name + ', and to future uploads.' }), sel, nw, go, msg);
}
dash.draw('txList', (box) => {
  if (!ready(box, ['spending'])) return;
  const s = spend0(); if (!s) return noTx(box);
  const tb = el('tbody'), info = el('p', { class: 'muted small' });
  const fill = () => {
    const q = txQuery.trim().toLowerCase();
    const hits = s.tx.filter((t) => (!txOnlyUntagged || t.unk) && (!q || (t.m + ' ' + t.name + ' ' + t.c + ' ' + t.acc + ' ' + (t.a / 100).toFixed(2)).toLowerCase().includes(q)));
    const tot = hits.reduce((x, t) => x + t.a, 0) / 100;
    info.textContent = hits.length.toLocaleString('en-AU') + ' match' + (hits.length === 1 ? '' : 'es') + (q ? ', adding up to ' + fmtA(tot, 2) : '') + (hits.length > 100 ? '; showing the latest 100' : '') + '.';
    tb.replaceChildren(...hits.slice(0, 100).map((t, i) => {
      const id = t.key + '|' + t.d + '|' + i;
      const tagBtn = el('button', { class: 'linkbtn small', type: 'button', text: t.unk ? 'Tag' : t.tag ? 'Change tag' : 'Re-tag' });
      tagBtn.addEventListener('click', () => { txOpen = txOpen === id ? null : id; fill(); });
      return el('tr', {},
        el('td', {}, el('span', { text: t.name }), t.unk ? el('span', { class: 'badge', text: 'untagged' }) : '',
          el('div', { class: 'muted small', text: dayName(t.d) + (t.p ? ' · pending' : '') + ' · ' + t.c + (t.pair ? ' (between your accounts)' : t.tag ? ' (your tag)' : '') + (t.acc ? ' · ' + t.acc : '') }),
          t.name !== t.m ? el('div', { class: 'muted small', text: t.m }) : '',
          t.pair ? '' : tagBtn, txOpen === id ? tagBox(s, t, () => dash.setParams({})) : ''),
        el('td', { class: 'num ' + (t.a > 0 ? 'up' : ''), text: (t.a > 0 ? '+' : '') + fmtA(t.a / 100, 2) }));
    }));
  };
  const q = el('input', { type: 'search', placeholder: 'Search: a shop, category, account or amount', 'aria-label': 'Search your transactions' });
  q.value = txQuery;
  q.addEventListener('input', () => { txQuery = q.value; fill(); });
  const only = el('label', { class: 'small' }, el('input', { type: 'checkbox' }), ' Only untagged (' + s.untagged + ')');
  only.firstChild.checked = txOnlyUntagged;
  only.firstChild.addEventListener('change', () => { txOnlyUntagged = only.firstChild.checked; fill(); });
  fill();
  box.replaceChildren(q, only, info, el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', { text: 'What' }), el('th', { class: 'num', text: 'Amount' }))), tb)));
});

dash.draw('moneyLead', (e) => {
  if (!ready(e, ['moneyplan'])) return;
  const p = D('moneyplan').data[0];
  if (!p || p.month_in == null) { e.textContent = 'Add your pay below (or upload a Frollo export) to see where your money goes and what to do with each extra dollar.'; return; }
  e.replaceChildren(el('b', { text: 'Take-home about ' + fmtA(p.month_in) + ' a month' + (p.from_frollo ? ' (from your transactions, average of ' + p.period + ')' : '') + '. ' }),
    'Needs ' + fmtA(p.needs) + ' (' + p.needs_pct + '%), wants ' + fmtA(p.wants) + ' (' + p.wants_pct + '%), saving and investing ' + fmtA(p.saved) + '. ',
    p.left != null ? (p.left >= 0 ? 'About ' + fmtA(p.left) + ' a month isn’t assigned yet: that’s money to direct on purpose (see "Your next dollar").' : 'You’re spending about ' + fmtA(-p.left) + ' a month more than comes in.') : '',
    p.gross ? ' Tax this year about ' + fmtA(p.tax) + ' on ' + fmtA(p.taxable) + '; your top rate is ' + p.marginal + '% including Medicare.' : '');
});
dash.draw('moneyBars', (box) => {
  if (!ready(box, ['moneyplan'])) return;
  const p = D('moneyplan').data[0];
  if (!p || !p.month_in) { box.replaceChildren(); return; }
  const rows = [['Needs', p.needs_pct, 50, 'at most'], ['Wants', p.wants_pct, 30, 'at most'], ['Saving and investing', p.saved_pct, 20, 'at least']];
  box.replaceChildren(...rows.map(([name, v, guide, how]) => {
    const ok = how === 'at most' ? v <= guide : v >= guide;
    return el('div', { class: 'bullet' },
      el('div', { class: 'bullet-l' }, el('b', { text: name }), ' ' + v + '% ', el('span', { class: 'muted small', text: '(guide: ' + how + ' ' + guide + '%) ' }), el('span', { class: ok ? 'up small' : 'down small', text: ok ? '✓ on track' : '✗ off track' })),
      el('div', { class: 'bullet-t', role: 'img', 'aria-label': name + ' ' + v + '% of take-home; guide ' + how + ' ' + guide + '%' },
        el('div', { class: 'bullet-f', style: 'width:' + Math.max(0, Math.min(100, v)) + '%' }), el('div', { class: 'bullet-g', style: 'left:' + guide + '%' })));
  }));
});
dash.draw('moneyCats', (tb) => {
  if (!readyBody(tb, ['moneyplan'], 3)) return;
  const p = D('moneyplan').data[0];
  if (!p || !p.cats.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'Import a Frollo export (or add your spending below) to see each category.' }))); return; }
  const over = p.wants_pct != null && p.wants_pct > 30 ? 30 / p.wants_pct : 1;
  tb.replaceChildren(...p.cats.map((c) => el('tr', { 'data-key': c.cat },
    el('td', { class: 'wrap' }, el('b', { text: c.cat }), el('span', { class: 'muted block small', text: c.group + (c.pct != null ? ' · ' + c.pct + '% of take-home' : '') })),
    el('td', { class: 'num', text: fmtA(c.month) }),
    el('td', { class: 'num', text: c.group === 'Wants' && over < 1 ? fmtA(Math.round(c.month * over / 10) * 10) : c.group === 'Wants' ? 'keep ≤ ' + fmtA(c.month) : '—' }))));
});
dash.draw('moneySuper', (e) => {
  if (!ready(e, ['moneyplan'])) return;
  const p = D('moneyplan').data[0];
  if (!p || p.room == null) { e.textContent = 'Add your yearly salary and your employer’s super contributions above to work out your salary-sacrifice room.'; return; }
  e.replaceChildren(el('b', { text: 'Room left this year: ' + fmtA(p.room) + '. ' }),
    'Your employer pays about ' + fmtA(p.employer) + ' a year' + (p.sac_now ? ' and you already sacrifice ' + fmtA(p.sac_now) : '') + ', against the A$32,500 cap. ',
    'Sacrificing all of the room would cost about ' + fmtA(p.sac_takehome_cost) + ' of take-home pay but put ' + fmtA(p.room * (p.div293 ? 0.7 : 0.85)) + ' into super after its tax: about ' + fmtA(p.sac_tax_saved) + ' a year less tax. ',
    p.div293 ? 'Because your income plus super is over A$250,000, contributions are taxed 30% (Division 293), which cuts the gain. ' : '',
    'Under A$500,000 in super, unused room from the past 5 years can also be used (ATO online services shows how much). The money stays in super until at least 60.');
});
dash.draw('moneyLadder', (tb) => {
  if (!readyBody(tb, ['moneyplan'], 2)) return;
  const p = D('moneyplan').data[0];
  tb.replaceChildren(...(p ? p.ladder : []).map((s, i) => el('tr', { 'data-key': s.step },
    el('td', { class: 'wrap' }, el('b', { text: (i + 1) + '. ' + s.step }), el('span', { class: 'muted block small', text: s.why })),
    el('td', { class: 'wrap small', text: s.ret }))));
});
dash.draw('moneyGold', (e) => {
  if (!ready(e, ['moneyplan'])) return;
  const p = D('moneyplan').data[0];
  const g = D('markethist').status === 'ok' ? D('markethist').data.find((x) => x.symbol === 'GLD') : null;
  const t = D('goldtrack').status === 'ok' ? D('goldtrack').data[0] : null;
  const out = [];
  if (t && t.has_price) {
    const shown = t.exact_grams ? { g: t.exact_grams, v: t.exact_value, gain: t.exact_gain } : { g: t.grams, v: t.value, gain: t.gain };
    out.push(el('p', {}, el('b', { text: (t.exact_grams ? 'Your gold: ' : 'Your gold (estimate): about ') + fmtN(shown.g, 1) + ' g, worth ' + fmtA(shown.v) + ' at today’s gold price. ' }),
      'You’ve put in ' + fmtA(t.net) + ' over ' + t.n_buys + ' payments since ' + dayName(t.first) + ' (about ' + fmtA(t.per_week) + ' a week lately), so you’re ' + (shown.gain >= 0 ? 'up ' : 'down ') + fmtA(Math.abs(shown.gain)) + (t.net > 0 ? ' (' + (shown.gain >= 0 ? '+' : '') + Math.round((shown.gain / t.net) * 1000) / 10 + '%)' : '') + '. ',
      'Your average price was about ' + fmtA(t.avg_oz) + ' an ounce; gold is ' + fmtA(t.now_oz) + ' now (' + dayName(t.price_date) + ').'));
    out.push(el('p', { class: 'muted small', text: t.exact_grams
      ? 'From the grams you entered (your ABC account). The estimate from the market price was ' + fmtN(t.grams, 1) + ' g, so ABC’s margin on your purchases works out at about ' + t.margin_pct + '%.'
      : 'Estimated from the market price on each payment day. ABC uses its own 5pm price, which adds a margin, so you hold a little less than this. For the exact figure, enter the grams your ABC online account shows under Your money details below.' }));
    const box = el('div', { class: 'chart' });
    out.push(box);
    setTimeout(() => { if (t.series.length >= 2) lineChart(box, { label: 'Money put into gold and what it was worth', x: t.series.map((r) => r.month), zero: true, h: 190,
      series: [{ name: 'Put in', cls: 's2', pts: t.series.map((r) => r.put) }, { name: 'Worth', cls: 's1', pts: t.series.map((r) => r.value) }],
      yFmt: fmtK, xTicks: t.series.map((_, i) => i), xLab: (i, full) => (full ? monName(t.series[i].month) : MON[Number(t.series[i].month.slice(5, 7)) - 1]) }); }, 0);
  } else if (t) {
    out.push(el('p', {}, el('b', { text: 'You’ve put ' + fmtA(t.net) + ' into gold over ' + t.n_buys + ' payments since ' + dayName(t.first) + '. ' }), 'Its value appears after the next morning update brings in the gold price history.'));
  }
  const tot = p ? p.gold_year + p.invest_year : 0;
  out.push(el('p', { class: 'small' }, 'Gold' + (p && p.gold_year ? ' (' + fmtA(p.gold_year) + ' a year' + (tot ? ', ' + Math.round(100 * p.gold_year / tot) + '% of what you invest' : '') + ')' : '') + ' earns no income, so its return is only the price. ',
    g ? 'In US$, gold (GLD) has returned ' + g.avg_year + '% a year since ' + g.since.slice(0, 4) + ', with a worst fall of ' + g.max_fall + '% (' + g.max_fall_from + ' to ' + g.max_fall_to + '). ' : '',
    'ABC’s Gold Saver buys pool-allocated gold at its daily 5pm price with no storage fee; your cost is the gap between ABC’s buy and sell prices, paid when you buy and when you sell.'));
  e.replaceChildren(...out);
});

dash.draw('kChips', (e) => {
  if (!ready(e, ['chips'])) return;
  const c = D('chips').data[0];
  e.textContent = c.now + '%';
  e.className = 'kpi-v ' + (c.now > c.cap ? 'down' : '');
  e.title = 'Chip companies, counting what’s inside your funds; your limit is ' + c.cap + '%';
});

/* ---------- Portfolio simulator ---------- */
const SIM_EXAMPLES = [
  ['Your Webull DIY (8 Dec)', 'SPY 35.1, VEA 23, VWO 5.4, TSM 3.5, LLY 3.5, V 3.5, IBN 3.5, MFG 3.5, ANET 3.5, STX 3.5, ABBV 3.5, TXN 3.5, AMAT 2.5, NEM 2.5'],
  ['With the suggested swaps', 'SPY 35.1, VEA 23, VWO 5.4, TSM 3.5, LLY 3.5, V 3.5, IBN 3.5, MFG 3.5, ANET 3.5, STX 3.5, ABBV 3.5, TXN 3.5, GOOGL 2.5, CB 2.5'],
  ['Whole world in one fund', 'VT 100']
];
const SIM_PRESETS = [['now', 'Your holdings now'], ['best', 'Best portfolio'], ['A', 'Aggressive'], ['M', 'Medium'], ['S', 'Safer'], ['custom', 'Your own mix']];
const sim0 = () => { const d = D('simulate'); return d && d.status === 'ok' ? d.data[0] : null; };
dash.draw('simForm', (box) => {
  const P = dash.params(), cur = P.simPreset || 'custom';
  const btns = el('div', { class: 'seg' }, ...SIM_PRESETS.map(([k, label]) => {
    const b = el('button', { type: 'button', class: 'btn small' + (k === cur ? ' on' : ''), 'aria-pressed': k === cur ? 'true' : 'false', text: label });
    b.addEventListener('click', () => dash.setParams({ simPreset: k }));
    return b;
  }));
  const ta = el('textarea', { rows: '3', 'aria-label': 'Your mix: a ticker and a % for each holding', placeholder: 'SPY 35, VEA 23, VWO 5, TSM 3.5, ...' });
  ta.value = P.simMix || SIM_EXAMPLES[0][1];
  const ex = el('div', { class: 'small' }, 'Fill in: ', ...SIM_EXAMPLES.map(([label, txt], i) => {
    const b = el('button', { type: 'button', class: 'linkbtn small', text: label });
    b.addEventListener('click', () => { ta.value = txt; });
    return [i ? ' · ' : '', b];
  }));
  const st = el('input', { type: 'number', min: '0', step: '1000', inputmode: 'decimal', placeholder: 'your portfolio total' });
  st.value = P.simStart || '';
  const ad = el('input', { type: 'number', min: '0', step: '50', inputmode: 'decimal', placeholder: 'from your settings' });
  ad.value = P.simAdd === undefined ? '' : P.simAdd;
  const go = el('button', { type: 'button', class: 'btn', text: 'Run' });
  go.addEventListener('click', () => dash.setParams({ simPreset: cur === 'custom' ? 'custom' : cur, simMix: ta.value, simStart: st.value, simAdd: ad.value }));
  const custom = cur === 'custom';
  box.replaceChildren(btns,
    custom ? el('label', { class: 'block' }, 'Your mix: a ticker and a % for each holding (anything under 100% counts as cash)', ta) : '',
    custom ? ex : '',
    el('div', { class: 'sim-row' }, el('label', {}, 'Starting amount (A$)', st), el('label', {}, 'Added each month (A$)', ad)),
    go);
});
dash.draw('simMix', (e) => {
  if (!ready(e, ['simulate'])) return;
  const x = sim0();
  if (!x) { e.textContent = 'Enter a mix above and press Run.'; return; }
  e.replaceChildren(el('span', { class: 'muted small', text: x.mix.map((m) => m.ticker + ' ' + m.pct + '%').join(' · ') + ' · starting with ' + fmtA(x.start) + ', adding ' + fmtA(x.add) + ' a month' + (x.assumed.length ? '. No price history for ' + x.assumed.join(', ') + ': treated as swinging like an average share.' : '.') }));
});
dash.draw('simScore', (box) => {
  if (!ready(box, ['simulate'])) return;
  const x = sim0();
  if (!x) { box.textContent = '—'; return; }
  const tb = el('tbody', {}, ...x.comp.map((c) => el('tr', {}, el('td', {}, c.part, el('div', { class: 'muted small', text: c.why })), el('td', { class: 'num', text: c.score + '/10' }), el('td', { class: 'num', text: c.weight + '%' }))));
  box.replaceChildren(el('p', { class: 'lead' }, el('b', { class: 'big', text: x.score + ' / 10' }), ' for this mix. Expected about ' + x.exp_mid + '% a year (forecasters: ' + x.by_house + '), with swings of about ' + x.swing + '% a year.'),
    el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', { text: 'Part' }), el('th', { class: 'num', text: 'Score' }), el('th', { class: 'num', text: 'Weight' }))), tb)));
});
dash.draw('simAdvice', (box) => {
  if (!ready(box, ['simulate'])) return;
  const x = sim0(), a = x && x.advice;
  if (!a) { box.textContent = '—'; return; }
  const out = [el('h3', { text: 'What’s missing' }), a.missing.length ? el('ul', { class: 'small' }, ...a.missing.map((m) => el('li', { text: m }))) : el('p', { class: 'small', text: 'Nothing stands out: every part scores 8 or more.' })];
  if (a.steps.length) {
    out.push(el('h3', { text: a.reach9 && a.start_score < 9 ? 'To reach 9 or more' : 'Changes that lift the score most, one after another' }));
    out.push(el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', { text: 'Change' }), el('th', { class: 'num', text: 'Score after' }))),
      el('tbody', {}, ...a.steps.map((s, i) => el('tr', {}, el('td', { text: (i + 1) + '. ' + s.text }), el('td', { class: 'num', text: s.after + ' (' + (s.after >= s.before ? '+' : '') + Math.round((s.after - s.before) * 10) / 10 + ')' })))))));
    out.push(el('p', { class: 'small' }, (a.reach9 ? 'Together: ' : 'Together they reach ') + a.start_score + ' → ', el('b', { text: String(a.reach) }), a.reach9 ? '.' : ', short of 9: the rest of the gap is how far an all-share mix falls in a crash.',
      ' ', el('button', { class: 'btn small', type: 'button', text: 'Try this mix', click: () => { dash.setParams({ simPreset: 'custom', simMix: a.mix_text }); const f = document.getElementById('sim-input'); if (f) f.scrollIntoView({ behavior: 'smooth' }); } })));
  } else out.push(el('p', { class: 'small', text: 'None of the changes tried (swaps for high-scoring shares outside chips and AI hardware, selling a share into the index funds, trimming a share over 5%, 5-10% in bonds) lifts the score.' }));
  const other = a.singles.filter((s) => !a.steps.some((t) => t.text === s.text));
  if (other.length) out.push(el('details', { class: 'small' }, el('summary', { text: 'Other single changes that help' }),
    el('ul', {}, ...other.map((s) => el('li', { text: s.text + ': ' + s.score })))));
  out.push(el('p', { class: 'muted small', text: 'Each change is scored with the same rules as your mix. Replacement shares are the highest-scoring US-listed shares (so they fit the Webull DIY) that aren’t chips or AI hardware and don’t move in step with your other shares, preferring a sector you don’t have; the weight stays the same, so the 2.5% minimum holds. General information from fixed rules, not personal financial advice.' }));
  box.replaceChildren(...out);
});
dash.draw('simRange', (box) => {
  if (!ready(box, ['simulate'])) return;
  const x = sim0();
  if (!x) { box.textContent = '—'; return; }
  const tb = el('tbody', {}, ...x.horizons.map((h) => el('tr', {}, el('td', {}, h.years + ' years', el('div', { class: 'muted small', text: 'put in ' + fmtK(h.put) + '; ' + h.below_put + '% chance of less' })),
    el('td', { class: 'num down', text: fmtK(h.low) }), el('td', { class: 'num', text: fmtK(h.mid) }), el('td', { class: 'num up', text: fmtK(h.high) }))));
  const chart = el('div', { class: 'chart' });
  box.replaceChildren(el('div', { class: 'tablewrap' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', { text: 'After' }), el('th', { class: 'num', text: 'Bad case' }), el('th', { class: 'num', text: 'Middle' }), el('th', { class: 'num', text: 'Good case' }))), tb)), chart,
    el('p', { class: 'muted small', text: 'Bad case: 1 in 10 outcomes are worse. Good case: 1 in 10 are better. In A$, before tax, after nothing is taken out.' }));
  setTimeout(() => lineChart(chart, { label: 'What it could be worth, year by year', x: x.path.map((p) => p[0]), zero: true, h: 210,
    series: [{ name: 'Good case', short: 'Good', cls: 's3', pts: x.path.map((p) => p[3]) }, { name: 'Middle', cls: 's1', pts: x.path.map((p) => p[2]) }, { name: 'Bad case', short: 'Bad', cls: 's2', pts: x.path.map((p) => p[1]) }],
    yFmt: fmtK, xTicks: x.path.map((_, i) => i).filter((i) => i % 2 === 0 || i === x.path.length - 1), xLab: (i, full) => (full ? 'Year ' + x.path[i][0] : String(x.path[i][0])) }), 0);
});
dash.draw('simStress', (tb) => {
  if (!readyBody(tb, ['simulate'], 3)) return;
  const x = sim0();
  if (!x) { tb.replaceChildren(); return; }
  tb.replaceChildren(...x.stress.map((t) => el('tr', {},
    el('td', {}, t.name, el('div', { class: 'muted small', text: t.when + (t.worst.length ? '. Hit hardest: ' + t.worst.join(', ') : '') + (t.back_years ? '. Back to even in about ' + t.back_years + ' years at the middle forecast (adding nothing).' : '') })),
    el('td', { class: 'num ' + (t.ret < 0 ? 'down' : 'up'), text: (t.ret > 0 ? '+' : '') + t.ret + '%' }),
    el('td', { class: 'num', text: (t.aud < 0 ? '−' : '+') + fmtK(Math.abs(t.aud)) }))));
});
