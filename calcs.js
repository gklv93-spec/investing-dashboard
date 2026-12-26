dash.loader('balance', {
  description: 'Turns the Webull balance answer into one row: A$ totals plus the US$ market value, used for the live exchange rate.',
  fn: ({ answer }) => {
    const a = answer || {};
    if (a.error) throw new Error(typeof a.error === 'string' ? a.error : (a.error.message || 'Webull returned an error'));
    const usd = (a.account_currency_assets || []).find((c) => c.currency === 'USD') || {};
    return [{
      currency: a.total_asset_currency || 'AUD',
      market_value: Number(a.total_market_value || 0),
      cash: Number(a.total_cash_balance || 0),
      unrealized_pl: Number(a.total_unrealized_profit_loss || 0),
      usd_market_value: Number(usd.market_value || 0),
      usd_cash: Number(usd.cash_balance || 0)
    }];
  }
});

const rankingRows = ({ answer }) => {
  const a = answer || {};
  if (a.error) throw new Error(typeof a.error === 'string' ? a.error : (a.error.message || 'Webull returned an error'));
  return Array.isArray(a) ? a : (a.data || []);
};
dash.loader('gainers', { description: 'The US shares up the most on the last trading day (Yahoo Finance).', fn: rankingRows });
dash.loader('active', { description: 'US shares trading at the most times their usual volume (Yahoo Finance).', fn: rankingRows });

// Where to buy. The core mix (index funds) is built and rebalanced in Webull's DIY portfolio; single shares can go in
// either account, except markets Webull doesn't offer (Europe, the UK, Japan, Korea, Taiwan, India, Canada...): IBKR only.
const EITHER = 'Webull or IBKR';
const DIY_OR = 'Webull DIY or IBKR';
const isDiy = (v) => /^Webull DIY/.test(v || '');
const buyVia = (r) => { const v = r.buy_via || (['US', 'ASX', 'HK', 'CN'].includes(r.market) ? 'Webull' : 'IBKR'); return v === 'Webull' ? EITHER : v; };
const BOTH = 'Webull or IBKR (held in both)';
const sellVia = (h) => (h && h.account === 'Webull and IBKR' ? BOTH : (h && h.account) || 'Webull');
const heldVia = (h) => (h && h.account === 'Webull' ? 'Webull DIY' : sellVia(h));
const heldSplit = (h) => (h && h.account === 'Webull and IBKR' ? 'You hold ' + (Math.round(h.units_webull * 1000) / 1000) + ' units in Webull and ' + (Math.round(h.units_ibkr * 1000) / 1000) + ' in IBKR.' : '');
const minBuy = (c, held) => {
  if (c.buy_via === 'Not available') return Infinity;
  if (c.min_buy !== null && c.min_buy !== undefined && !isNaN(c.min_buy)) return held && c.market === 'ASX' ? 0 : c.min_buy;
  if (c.market === 'ASX') return held ? 0 : 500;
  if (['HK', 'CN', 'JP'].includes(c.market)) return Infinity;
  return 0;
};

dash.calc('settings', {
  inputs: ['prefs'],
  title: 'Your settings',
  description: 'Your saved choices, or the recommended plan where you have not saved one: 60% index funds, 5% limit per share, 20% per sector, 5% for radar ideas.',
  fn: (prefs) => {
    const p = (prefs && prefs[0]) || {};
    const n = (v, d) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? d : Number(v));
    return [{
      fortnightly_aud: n(p.fortnightly_aud, 400),
      core_pct: n(p.core_pct, 60),
      max_stock_pct: n(p.max_stock_pct, 5),
      max_sector_pct: n(p.max_sector_pct, 20),
      radar_pct: n(p.radar_pct, 5),
      tax_rate: n(p.tax_rate, 32),
      loan_rate: n(p.loan_rate, null),
      super_balance: n(p.super_balance, 50000),
      core_etf: p.core_etf || 'VT',
      skip_asx: p.skip_asx === false ? false : true,
      chip_cap_pct: n(p.chip_cap_pct, 15)
    }];
  }
});

dash.calc('scores', {
  inputs: ['stocks', 'quotes', 'model'],
  title: 'Stock scores (0-100)',
  description: 'Six-part score (value = price against forecast earnings, against growth, and free cash flow yield; quality loses up to 2 points for net debt above 2.5 times EBITDA): quality 25, growth 20, value 20, momentum 15, news and analysts 10, risk 10. A part with no figures is left out and the other parts are re-weighted, so missing data lowers the share’s coverage, not its score. Shares with figures for fewer than 4 of the 5 figure-based parts are marked low data and kept out of automatic buys. US prices are from Yahoo Finance at the last run.',
  fn: (stocks, quotes, model) => {
    const num = (x) => (x === null || x === undefined || x === '' || isNaN(Number(x)) ? null : Number(x));
    const M = (model && model[0]) || {};
    const W = ['w_quality', 'w_growth', 'w_value', 'w_momentum', 'w_news', 'w_risk'].map((k, i) => (M[k] === undefined || M[k] === null || isNaN(Number(M[k])) ? [25, 20, 20, 15, 10, 10][i] : Number(M[k])));
    const live = {};
    (quotes || []).forEach((q) => { live[q.symbol] = q; });
    return (stocks || []).map((r) => {
      const p0 = num(r.price);
      const lq = live[r.ticker];
      const pl = lq && num(lq.price) ? num(lq.price) : p0;
      const k = p0 ? pl / p0 : 1;
      // the same rules as the app's engine.py (part_scores): a part with no figures is null, never scored as bad results
      const roe = num(r.roe), opm = num(r.op_margin), de = num(r.debt_equity), gS = num(r.rev_growth), gE = num(r.eps_growth);
      // sales growing over 20% with earnings forecast to grow, but under a third as fast (an acquisition adding sales): the
      // earnings growth counts instead. A forecast fall in earnings is left alone (often a one-off in the year before).
      const gBought = gS !== null && gE !== null && gS > 20 && gE >= 0 && gE < gS / 3;
      const g0 = gBought ? gE : gS;
      const q = [];
      if (roe !== null) q.push(roe >= 30 ? 10 : roe >= 20 ? 8 : roe >= 12 ? 6 : roe >= 5 ? 4 : roe >= 0 ? 2 : 0);
      if (opm !== null) q.push(opm >= 30 ? 10 : opm >= 20 ? 8 : opm >= 10 ? 6 : opm >= 5 ? 4 : 2);
      // heavy debt: net debt against a year's EBITDA (debt/equity only as a fallback: buybacks shrink equity, even below zero)
      const nde = num(r.net_debt_ebitda);
      const lev = r.sector === 'Financials' ? 0 : nde !== null ? (nde > 3.5 ? -2 : nde > 2.5 ? -1 : 0) : de === null ? 0 : de > 2 ? -2 : de > 1 ? -1 : 0;
      const quality = q.length ? Math.max(0, Math.min(10, q.reduce((a, b) => a + b, 0) / q.length + lev)) : null;
      const growth = g0 === null ? null : g0 >= 25 ? 10 : g0 >= 15 ? 8 : g0 >= 8 ? 6 : g0 >= 3 ? 4 : g0 >= 0 ? 3 : 1;
      // a forward P/E under 40% of the past one for a listing abroad, with sales growing under 50%, is a data error (Keyence 8 vs 34)
      const fw = num(r.fwd_pe), tr = num(r.pe);
      const fwdOff = !!(fw && tr && fw > 0 && tr > 0 && r.market && r.market !== 'US' && fw < 0.4 * tr && (gS === null || gS < 50));
      const pe0 = (fwdOff ? null : fw) || tr;
      const pe = pe0 !== null ? pe0 * k : null;
      const losing = (opm !== null && opm < 0) || (roe !== null && roe < 0);
      let value = null;
      const f0 = num(r.fcf_yield);
      const fy = f0 !== null && k ? f0 / k : null;   // free cash flow yield moves inversely with the price
      const fcfS = fy === null ? null : fy >= 6 ? 10 : fy >= 4 ? 8 : fy >= 2.5 ? 6 : fy >= 1 ? 4 : fy >= 0 ? 2 : 1;
      if (pe !== null && pe > 0) {
        const peS = pe <= 12 ? 10 : pe <= 16 ? 8.5 : pe <= 20 ? 7 : pe <= 25 ? 6 : pe <= 32 ? 4.5 : pe <= 45 ? 3 : pe <= 70 ? 2 : 1;
        const vs = [peS];
        if (g0 !== null) { const peg = pe / Math.max(g0, 1); vs.push(peg <= 1 ? 10 : peg <= 1.5 ? 8 : peg <= 2 ? 6 : peg <= 3 ? 4 : 2); }
        if (fcfS !== null) vs.push(fcfS);   // cash actually left over after investment
        value = vs.reduce((a, b) => a + b, 0) / vs.length;
      } else if (pe !== null || losing) value = 1.5;
      const c0 = num(r.chg_52w);
      const chg = c0 === null ? null : ((1 + c0 / 100) * k - 1) * 100;
      const momentum = chg === null ? null : chg >= 60 ? 8 : chg >= 25 ? 10 : chg >= 10 ? 8 : chg >= 0 ? 6 : chg >= -15 ? 4 : chg >= -30 ? 2.5 : 1;
      const tgt = num(r.target);
      const upside = tgt ? (tgt / pl - 1) * 100 : null;
      const tone = num(r.news_tone);
      let news = tone === 1 ? 8 : tone === -1 ? 2 : 5;
      if (upside !== null) news += upside >= 20 ? 1 : upside < 0 ? -1 : 0;
      news = Math.max(0, Math.min(10, news));
      const b0 = num(r.beta);
      let risk = null;
      if (b0 !== null) {
        const b = b0 < 0.3 ? 0.8 : b0;
        risk = b <= 0.8 ? 9 : b <= 1.1 ? 7.5 : b <= 1.4 ? 6 : b <= 1.8 ? 4 : 2;
        if (r.em === true || r.em === 'true') risk = Math.max(0, risk - 1);
      }
      let wsum = 0, tot = 0;
      [quality, growth, value, momentum, news, risk].forEach((v, i) => { if (v !== null) { wsum += W[i]; tot += v * W[i]; } });
      const score = Math.round((tot * 10) / (wsum || 1));
      const coverage = [quality, growth, value, momentum, risk].filter((v) => v !== null).length;
      const lowData = coverage < 4;
      const band = score >= 75 ? 'Top rated' : score >= 60 ? 'Good' : score >= 45 ? 'Neutral' : 'Weak';
      const hi = lq ? num(lq.fifty_two_wk_high) : num(r.high_52w);
      const fromHigh = hi ? (pl / hi - 1) * 100 : null;
      return {
        ticker: r.ticker, name: r.name, market: r.market, exchange: r.exchange, sector: r.sector, industry: r.industry || null, country: r.country, currency: r.currency,
        buy_via: buyVia(r), min_buy: num(r.min_buy_aud),
        price: Math.round(pl * 100) / 100, live: !!lq,
        day_chg: lq && num(lq.change_ratio) !== null ? Math.round(num(lq.change_ratio) * 1000) / 10 : null,
        fwd_pe: pe ? Math.round(pe * 10) / 10 : null, pe_past_used: fwdOff, net_debt_ebitda: nde, growth_from_eps: gBought, eps_growth: gE, fcf_yield: fy === null ? null : Math.round(fy * 10) / 10, reinvest_pct: num(r.reinvest_pct),
        chg_52w: chg === null ? null : Math.round(chg * 10) / 10,
        upside: upside === null ? null : Math.round(upside),
        from_high: fromHigh === null ? null : Math.round(fromHigh),
        quality, growth, value, momentum, news, risk, score, band, coverage, low_data: lowData,
        dip: quality >= 7 && fromHigh !== null && fromHigh <= -25 && tone !== null && tone >= 0
      };
    }).sort((a, b) => b.score - a.score);
  }
});

dash.calc('holdings', {
  inputs: ['positions', 'quotes', 'etfquotes', 'stocks', 'etfs', 'scores', 'balance', 'fx'],
  title: 'Your holdings',
  description: 'Webull and IBKR positions as one portfolio, merged by symbol (each row says which account holds it), valued at live prices and converted to A$ at the rate implied by your Webull balance and the saved rates. Cash is both accounts’ cash.',
  fn: (positions, quotes, etfquotes, stocks, etfs, scores, balance, fx) => {
    const num = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
    const b = (balance && balance[0]) || {};
    const perAud = {};
    (fx || []).forEach((f) => { perAud[f.currency] = num(f.per_aud); });
    if (num(b.usd_market_value) > 0 && num(b.market_value) > 0) perAud.USD = num(b.usd_market_value) / num(b.market_value);
    const live = {};
    (quotes || []).concat(etfquotes || []).forEach((q) => { live[q.symbol] = q; });
    const st = {}; (stocks || []).forEach((r) => { st[r.ticker] = r; });
    const et = {}; (etfs || []).forEach((r) => { et[r.ticker] = r; });
    const sc = {}; (scores || []).forEach((r) => { sc[r.ticker] = r; });
    const by = {};
    perAud.AUD = 1;
    const put = (s, acct, units, cost, last, currency) => {
      const e = by[s] || (by[s] = { symbol: s, units: 0, cost: 0, currency: currency || 'USD', last: null, accts: {} });
      e.units += units; e.cost += cost; if (last) e.last = last;
      e.accts[acct] = (e.accts[acct] || 0) + units;
    };
    (positions || []).forEach((p) => put(p.symbol, 'Webull', num(p.quantity) || 0, num(p.total_cost) || 0, num(p.last_price), p.currency));
    // IBKR is read without making it a required input, so a missing IBKR answer never blanks the dashboard
    const ib = dash.data('ibpos'), ibs = dash.data('ibsum');
    (ib && ib.status === 'ok' ? ib.data : []).forEach((p) => put(p.symbol, 'IBKR', num(p.quantity) || 0, (num(p.quantity) || 0) * (num(p.avg_price) || 0), num(p.last_price), p.currency));
    const ib0 = ibs && ibs.status === 'ok' && ibs.data[0] ? ibs.data[0] : null;
    const cashAud = (num(b.cash) || 0) + (ib0 && perAud[ib0.currency || 'AUD'] ? (num(ib0.cash) || 0) / perAud[ib0.currency || 'AUD'] : 0);
    const rows = Object.values(by).map((e) => {
      const q = live[e.symbol];
      const price = q && num(q.price) ? num(q.price) : e.last;
      const rate = perAud[e.currency] || 1;
      const valueAud = (e.units * price) / rate;
      const costAud = e.cost / rate;
      const kind = et[e.symbol] ? et[e.symbol].kind : 'Stock';
      const sector = kind === 'Core' ? 'Index funds' : kind === 'Sector' ? 'Technology' : (st[e.symbol] ? st[e.symbol].sector : 'Not yet researched');
      const name = et[e.symbol] ? et[e.symbol].name : (st[e.symbol] ? st[e.symbol].name : e.symbol);
      const accts = Object.keys(e.accts).filter((k) => e.accts[k]);
      return {
        symbol: e.symbol, name, kind, sector, currency: e.currency,
        account: accts.length > 1 ? 'Webull and IBKR' : accts[0] || 'Webull',
        units_webull: Math.round((e.accts.Webull || 0) * 100000) / 100000, units_ibkr: Math.round((e.accts.IBKR || 0) * 100000) / 100000,
        units: Math.round(e.units * 100000) / 100000,
        price: Math.round(price * 100) / 100,
        value_aud: Math.round(valueAud * 100) / 100,
        cost_aud: Math.round(costAud * 100) / 100,
        pl_aud: Math.round((valueAud - costAud) * 100) / 100,
        pl_pct: costAud > 0 ? Math.round(((valueAud - costAud) / costAud) * 1000) / 10 : null,
        day_chg: q && num(q.change_ratio) !== null ? Math.round(num(q.change_ratio) * 1000) / 10 : null,
        score: sc[e.symbol] ? sc[e.symbol].score : null,
        news_tone: st[e.symbol] ? num(st[e.symbol].news_tone) : null
      };
    });
    const total = rows.reduce((s, r) => s + r.value_aud, 0) + cashAud;
    rows.forEach((r) => { r.weight = total > 0 ? Math.round((r.value_aud / total) * 1000) / 10 : 0; });
    return rows.sort((a, b2) => b2.value_aud - a.value_aud);
  }
});

dash.calc('summary', {
  inputs: ['holdings', 'balance', 'settings'],
  title: 'Portfolio summary',
  description: 'Totals and mix across your Webull and IBKR accounts. The index-fund share counts the core index funds (SPY, VEA, VWO, VT, EMXC and others marked as core).',
  fn: (holdings, balance, settings) => {
    const b = (balance && balance[0]) || {};
    const s = (settings && settings[0]) || {};
    const ibs = dash.data('ibsum'), ib0 = ibs && ibs.status === 'ok' && ibs.data[0] ? ibs.data[0] : null;
    const usd0 = Number(b.usd_market_value) > 0 && Number(b.market_value) > 0 ? Number(b.usd_market_value) / Number(b.market_value) : null;
    const ibRate = ib0 ? (ib0.currency === 'AUD' || !ib0.currency ? 1 : ib0.currency === 'USD' ? usd0 : null) : null;
    const ibCash = ib0 && ibRate ? Number(ib0.cash || 0) / ibRate : 0;
    const cash = Number(b.cash || 0) + ibCash;
    const invested = holdings.reduce((t, r) => t + r.value_aud, 0);
    const total = invested + cash;
    const core = holdings.filter((r) => r.kind === 'Core').reduce((t, r) => t + r.value_aud, 0);
    const stockRows = holdings.filter((r) => r.kind !== 'Core');
    const big = stockRows[0] || {};
    const secs = {};
    stockRows.forEach((r) => { secs[r.sector] = (secs[r.sector] || 0) + r.value_aud; });
    const topSec = Object.entries(secs).sort((x, y) => y[1] - x[1])[0] || ['', 0];
    const pl = holdings.reduce((t, r) => t + r.pl_aud, 0);
    const cost = holdings.reduce((t, r) => t + r.cost_aud, 0);
    const usdRate = Number(b.usd_market_value) > 0 && Number(b.market_value) > 0 ? Number(b.usd_market_value) / Number(b.market_value) : null;
    const pct = (v) => (total > 0 ? Math.round((v / total) * 1000) / 10 : 0);
    return [{
      total_aud: Math.round(total), invested_aud: Math.round(invested), cash_aud: Math.round(cash * 100) / 100,
      pl_aud: Math.round(pl), pl_pct: cost > 0 ? Math.round((pl / cost) * 1000) / 10 : null,
      core_aud: Math.round(core), core_pct: pct(core), picks_pct: pct(invested - core),
      core_target: s.core_pct, max_stock_pct: s.max_stock_pct, max_sector_pct: s.max_sector_pct, radar_pct: s.radar_pct,
      biggest_symbol: big.symbol || '', biggest_pct: big.weight || 0,
      top_sector: topSec[0], top_sector_pct: pct(topSec[1]),
      n_holdings: holdings.length, usd_per_aud: usdRate ? Math.round(usdRate * 10000) / 10000 : null,
      webull_aud: Math.round(holdings.reduce((t, r) => t + (r.units ? r.value_aud * (r.units_webull / r.units) : 0), 0) + Number(b.cash || 0)),
      ibkr_aud: ib0 ? Math.round(holdings.reduce((t, r) => t + (r.units ? r.value_aud * (r.units_ibkr / r.units) : 0), 0) + ibCash) : null,
      cash_webull: Math.round(Number(b.cash || 0) * 100) / 100, cash_ibkr: Math.round(ibCash * 100) / 100
    }];
  }
});

dash.calc('sectors', {
  inputs: ['holdings'],
  title: 'Mix by sector',
  description: 'Share of the whole portfolio in each sector; index funds shown as one group.',
  fn: (holdings) => {
    const total = holdings.reduce((t, r) => t + r.value_aud, 0);
    const m = {};
    holdings.forEach((r) => { m[r.sector] = (m[r.sector] || 0) + r.value_aud; });
    return Object.entries(m).map(([sector, v]) => ({ sector, value_aud: Math.round(v), pct: total > 0 ? Math.round((v / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.pct - a.pct);
  }
});

dash.calc('alerts', {
  inputs: ['holdings', 'summary', 'scores', 'stocks', 'settings'],
  title: 'Portfolio check',
  description: 'Rule checks: one share above your limit, one sector above your limit, index funds far from target, weak scores, bad news and big daily moves.',
  fn: (holdings, summary, scores, stocks, settings) => {
    const s = (settings && settings[0]) || {};
    const sm = (summary && summary[0]) || {};
    const st = {}; (stocks || []).forEach((r) => { st[r.ticker] = r; });
    const out = [];
    holdings.filter((r) => r.kind !== 'Core' && r.weight > s.max_stock_pct).forEach((r) => {
      out.push({ level: 'High', ticker: r.symbol, title: r.symbol + ' is ' + r.weight + '% of your portfolio', detail: 'The limit for one share is ' + s.max_stock_pct + '%. See Rebalance for a plan.' });
    });
    const total = holdings.reduce((t, r) => t + r.value_aud, 0);
    const secs = {};
    holdings.filter((r) => r.kind !== 'Core').forEach((r) => { secs[r.sector] = (secs[r.sector] || 0) + r.value_aud; });
    Object.entries(secs).forEach(([sec, v]) => {
      const p = total > 0 ? Math.round((v / total) * 1000) / 10 : 0;
      if (p > s.max_sector_pct) out.push({ level: 'High', ticker: '', title: sec + ' is ' + p + '% of your portfolio', detail: 'The sector limit is ' + s.max_sector_pct + '%. New money should go to other sectors.' });
    });
    if (sm.core_pct < s.core_pct - 10) out.push({ level: 'Medium', ticker: s.core_etf, title: 'Index funds are ' + sm.core_pct + '% (target ' + s.core_pct + '%)', detail: 'New money goes to ' + s.core_etf + ' first until this catches up.' });
    if (sm.core_pct > s.core_pct + 15) out.push({ level: 'Info', ticker: '', title: 'Index funds are ' + sm.core_pct + '% (target ' + s.core_pct + '%)', detail: 'No need to sell them: new money goes to single shares until the mix drifts toward target.' });
    holdings.filter((r) => r.score !== null && r.score < 45).forEach((r) => {
      out.push({ level: 'Medium', ticker: r.symbol, title: r.symbol + ' scores ' + r.score + '/100', detail: 'Weak on the model. Review whether you still want to hold it.' });
    });
    holdings.filter((r) => r.news_tone === -1).forEach((r) => {
      out.push({ level: 'Medium', ticker: r.symbol, title: 'Negative news on ' + r.symbol, detail: st[r.symbol] ? st[r.symbol].news_note : '' });
    });
    holdings.filter((r) => r.day_chg !== null && r.day_chg <= -5).forEach((r) => {
      out.push({ level: 'Info', ticker: r.symbol, title: r.symbol + ' is down ' + Math.abs(r.day_chg) + '% today', detail: 'Daily swings are normal; act on the rules, not on one day.' });
    });
    holdings.filter((r) => r.kind === 'Stock' && r.score === null).forEach((r) => {
      out.push({ level: 'Info', ticker: r.symbol, title: 'No score yet for ' + r.symbol, detail: 'It will be added at the next weekly refresh.' });
    });
    const order = { High: 0, Medium: 1, Info: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }
});

dash.calc('plan', {
  inputs: ['holdings', 'summary', 'scores', 'settings', 'etfs'],
  title: 'This fortnight’s buys',
  description: 'Splits this fortnight’s money (your fortnightly amount plus cash already in your Webull and IBKR accounts): the index fund first while it is below target (bought in Webull’s DIY portfolio), then the two best-scored shares that stay inside your limits (Webull or IBKR).',
  fn: (holdings, summary, scores, settings, etfs) => {
    const s = (settings && settings[0]) || {};
    const sm = (summary && summary[0]) || {};
    const cash = Math.max(0, Number(sm.cash_aud || 0));
    const A = s.fortnightly_aud + cash;
    const T = sm.total_aud || 0;
    const newT = T + s.fortnightly_aud;
    const byH = {}; holdings.forEach((r) => { byH[r.symbol] = r; });
    const secV = {}; holdings.filter((r) => r.kind !== 'Core').forEach((r) => { secV[r.sector] = (secV[r.sector] || 0) + r.value_aud; });
    const ce = (etfs || []).find((e) => e.ticker === s.core_etf);
    const coreAsxFirst = !!(ce && ce.market === 'ASX' && !byH[s.core_etf]);
    const coreNeed = Math.max(0, (s.core_pct / 100) * newT - (sm.core_aud || 0));
    const coreBuy = Math.floor(Math.min(A, coreNeed) / 10) * 10;
    const rows = [];
    let rest = A;
    if (coreBuy > 0) {
      if (coreAsxFirst && coreBuy < 500) {
        rows.push({ step: 1, action: 'Save', ticker: s.core_etf, amount_aud: coreBuy, via: 'Webull', score: null, note: 'Your first ' + s.core_etf + ' purchase must be at least A$500 (an ASX rule). Leave this in Webull as cash; next fortnight the plan adds it to the new money.' });
      } else {
        rows.push({ step: 1, action: 'Buy', ticker: s.core_etf, amount_aud: coreBuy, via: 'Webull', score: null, note: 'Brings your index funds toward ' + s.core_pct + '%.' });
      }
      rest -= coreBuy;
    }
    const picks = [];
    for (const c of scores) {
      if (picks.length >= 2 || rest < 50) break;
      if (c.score < 60 || c.low_data) continue;
      const held = byH[c.ticker];
      const alloc = picks.length === 0 && rest >= 200 ? Math.round(rest / 2) : Math.round(rest);
      if (alloc < minBuy(c, !!held)) continue;
      const after = ((held ? held.value_aud : 0) + alloc) / newT * 100;
      const secAfter = ((secV[c.sector] || 0) + alloc) / newT * 100;
      if (after > s.max_stock_pct || secAfter > s.max_sector_pct) continue;
      picks.push(c);
      rest -= alloc;
      rows.push({ step: rows.length + 1, action: 'Buy', ticker: c.ticker, amount_aud: alloc, via: c.buy_via, score: c.score, note: c.band + ' (' + c.score + '/100), ' + c.sector + '.' + (c.buy_via === 'IBKR' ? ' Buy it in IBKR.' : '') });
      secV[c.sector] = (secV[c.sector] || 0) + alloc;
    }
    if (rest >= 1) rows.push({ step: rows.length + 1, action: 'Hold cash', ticker: '', amount_aud: Math.round(rest), via: '', score: null, note: 'Nothing else passes the limits this fortnight.' });
    return rows;
  }
});

dash.calc('rebalance', {
  inputs: ['holdings', 'summary', 'scores', 'settings', 'etfs', 'fx', 'levels', 'ltmix'],
  title: 'Rebalance plan',
  description: 'Trim and spread: cut anything above your limits, top up the index fund, then spread the rest over top-scored shares. Best portfolio: every trade to reach the recommended long-term mix (SPY, VEA and VWO, plus the shares you own that still pass the rules). New money only: no selling. Only shares Webull can buy (the US, Hong Kong and China A-shares) go into these plans, since the rebalancing happens in Webull; shares only IBKR offers (Japan, Korea, Taiwan, Europe, the UK, Canada, Singapore) appear under Opportunities instead.',
  fn: (holdings, summary, scores, settings, etfs, fx, levels, ltmix) => {
    const s = (settings && settings[0]) || {};
    const sm = (summary && summary[0]) || {};
    const mode = dash.params().rbmode || 'trim';
    const T = sm.total_aud || 0;
    if (!T) return [];
    const perAud = { AUD: 1 };
    (fx || []).forEach((f) => { perAud[f.currency] = Number(f.per_aud); });
    if (sm.usd_per_aud) perAud.USD = sm.usd_per_aud;
    const units = (aud, price, cur) => (price && perAud[cur] ? Math.round(((aud * perAud[cur]) / price) * 1000) / 1000 : null);
    const pct = (v) => Math.round((v / T) * 1000) / 10;
    const byH = {}; holdings.forEach((r) => { byH[r.symbol] = r; });
    const secV = {}; holdings.filter((r) => r.kind !== 'Core').forEach((r) => { secV[r.sector] = (secV[r.sector] || 0) + r.value_aud; });
    const ce = (etfs || []).find((e) => e.ticker === s.core_etf) || null;
    const coreAsxFirst = !!(ce && ce.market === 'ASX' && !byH[s.core_etf]);
    const coreNow = sm.core_aud || 0;
    const coreHeldV = byH[s.core_etf] ? byH[s.core_etf].value_aud : 0;
    const taxNote = (h, sell) => {
      if (!(h.cost_aud > 0)) return 'Your broker shows no cost price for this holding. Check the gain or loss before selling.';
      const g = h.pl_aud * (sell / h.value_aud);
      if (g < 0) return 'Sells at a loss of about A$' + Math.round(-g) + ', which can offset future capital gains.';
      return 'Sells at a gain of about A$' + Math.round(g) + '. Estimated tax about A$' + Math.round(g * 0.5 * s.tax_rate / 100) + ' if held over 12 months, about A$' + Math.round(g * s.tax_rate / 100) + ' if not.';
    };
    const rows = [];
    const sellRow = (h, amt, afterW, why) => rows.push({ action: 'Sell', ticker: h.symbol, amount_aud: Math.round(amt), units: units(amt, h.price, h.currency), price: h.price, currency: h.currency, via: sellVia(h), split: heldSplit(h), weight_now: h.weight, weight_after: afterW, why, tax: taxNote(h, amt) });
    // the rebalance happens in Webull: only shares Webull can buy (no IBKR-only markets; ASX left out by your setting)
    // the Webull DIY portfolio holds US-listed shares and funds (Hong Kong and China A-shares, e.g. STAR-market 688825, can't go in it)
    const inWebull = (c) => (c.market === 'US' || !c.market) && c.buy_via !== 'IBKR' && c.buy_via !== 'Not available';
    const buyRow = (c, amt, nowW, afterW, why) => rows.push({ action: 'Buy', ticker: c.ticker, amount_aud: Math.round(amt), units: units(amt, c.price, c.currency), price: c.price, currency: c.currency, via: c.buy_via, weight_now: nowW, weight_after: afterW, why, tax: '' });
    const coreRow = (amt, why) => rows.push({ action: 'Buy', ticker: s.core_etf, amount_aud: Math.round(amt), units: null, currency: ce ? ce.currency : 'AUD', via: 'Webull', weight_now: pct(coreHeldV), weight_after: null, why, tax: '' });
    const keepRow = (h, why) => rows.push({ action: 'Keep', ticker: h.symbol, amount_aud: null, units: null, price: h.price, currency: h.currency, via: sellVia(h), weight_now: h.weight, weight_after: h.weight, why, tax: '' });

    if (mode === 'trim') {
      const tgt = {};
      holdings.filter((r) => r.kind !== 'Core').forEach((r) => { tgt[r.symbol] = Math.min(r.value_aud, (s.max_stock_pct / 100) * T); });
      const secT = {};
      holdings.filter((r) => r.kind !== 'Core').forEach((r) => { secT[r.sector] = (secT[r.sector] || 0) + tgt[r.symbol]; });
      const secCut = {};
      Object.keys(secT).forEach((sec) => {
        let extra = secT[sec] - (s.max_sector_pct / 100) * T;
        if (extra <= 0) return;
        holdings.filter((r) => r.kind !== 'Core' && r.sector === sec)
          .sort((a, b) => (a.score === null ? -1 : a.score) - (b.score === null ? -1 : b.score))
          .forEach((r) => { if (extra <= 0) return; const cut = Math.min(extra, tgt[r.symbol]); tgt[r.symbol] -= cut; extra -= cut; if (cut > 0) secCut[r.symbol] = true; });
      });
      let proceeds = 0;
      holdings.filter((r) => r.kind !== 'Core').forEach((r) => {
        const sell = r.value_aud - tgt[r.symbol];
        if (sell < 50) return;
        proceeds += sell;
        secV[r.sector] = (secV[r.sector] || 0) - sell;
        const why = r.weight > s.max_stock_pct
          ? 'Above the ' + s.max_stock_pct + '% limit for one share' + (secCut[r.symbol] ? ', and ' + r.sector + ' is above the ' + s.max_sector_pct + '% sector limit.' : '.')
          : r.sector + ' is above the ' + s.max_sector_pct + '% sector limit, and this has the lowest score there.';
        sellRow(r, sell, pct(tgt[r.symbol]), why);
      });
      if (proceeds >= 50) {
        const gap = Math.max(0, (s.core_pct / 100) * T - coreNow);
        let cb = Math.min(proceeds, gap);
        if (coreAsxFirst && cb < 500) cb = proceeds >= 500 ? 500 : 0;
        if (cb >= 50) { proceeds -= cb; coreRow(cb, 'Tops up your index funds toward ' + s.core_pct + '%.'); }
      }
      const usedSec = {};
      let chipNow = chipExposure(holdings.map((h) => ({ ticker: h.symbol, pct: h.weight, kind: h.kind })), scores).total;
      for (const c of scores) {
        if (proceeds < 50) break;
        if (c.score < 60 || !inWebull(c) || usedSec[c.sector] || rows.find((x) => x.ticker === c.ticker)) continue;
        if (isChip(c) && chipNow >= chipCap(settings)) continue;   // chips are at your limit already
        const held = byH[c.ticker];
        const nowV = held ? held.value_aud : 0;
        const room = Math.min((s.max_stock_pct / 100) * T - nowV, (s.max_sector_pct / 100) * T - (secV[c.sector] || 0));
        if (room < 50) continue;
        const buy = Math.min(proceeds, room);
        if (buy < minBuy(c, !!held)) continue;
        proceeds -= buy;
        secV[c.sector] = (secV[c.sector] || 0) + buy;
        usedSec[c.sector] = true;
        if (isChip(c)) chipNow += pct(buy);
        buyRow(c, buy, pct(nowV), pct(nowV + buy), c.band + ' (' + c.score + '/100) in ' + c.sector + ', a sector with room.' + (c.buy_via === 'IBKR' ? ' Buy it in IBKR.' : ''));
      }
      if (proceeds >= 50) {
        const ex = rows.find((x) => x.action === 'Buy' && x.ticker === s.core_etf);
        if (ex) ex.amount_aud += Math.round(proceeds);
        else if (coreAsxFirst && proceeds < 500) rows.push({ action: 'Keep as cash', ticker: '', amount_aud: Math.round(proceeds), units: null, currency: 'AUD', via: 'Webull', weight_now: null, weight_after: null, why: 'Too small for a first ASX purchase (A$500 minimum). It joins next fortnight’s money.', tax: '' });
        else coreRow(proceeds, 'Leftover money goes to your core index fund.');
      }
    } else if (mode === 'fresh') {
      const m = modelPortfolio(scores, ltmix, settings, T, byH);
      const tgt = {};
      m.lines.forEach((l) => { tgt[l.ticker] = l; });
      holdings.forEach((h) => {
        const l = tgt[h.symbol];
        const t = l ? (l.pct / 100) * T : 0;
        const d = t - h.value_aud;
        if (d <= -50) {
          const c = scores.find((x) => x.ticker === h.symbol);
          const why = l ? 'Trim to the recommended ' + l.pct + '%.' : leftOutWhy(h, c, m);
          sellRow(h, -d, l ? l.pct : 0, why);
        } else if (d >= 50) {
          buyRow({ ticker: h.symbol, price: h.price, currency: h.currency, buy_via: h.kind === 'Core' ? 'Webull' : sellVia(h) }, d, h.weight, l.pct, 'Top up to the recommended ' + l.pct + '%. ' + l.why);
        } else if (l) keepRow(h, 'Already at the recommended ' + l.pct + '%.');
      });
      m.lines.filter((l) => !byH[l.ticker]).forEach((l) => {
        const amt = (l.pct / 100) * T;
        if (amt >= 50) buyRow({ ticker: l.ticker, price: l.price, currency: l.currency || 'USD', buy_via: l.kind === 'Index fund' ? 'Webull' : l.via }, amt, 0, l.pct, l.why);
      });
    } else if (mode === 'fresh_old') {
      const coreTgt = Math.max(coreNow, (s.core_pct / 100) * T);
      const budget = Math.max(0, T - coreTgt);
      const per = Math.min((s.max_stock_pct / 100) * T, budget);
      const slots = per > 0 ? Math.floor(budget / per + 1e-6) : 0;
      const chosen = [];
      const secUse = {};
      const fits = (c) => c.score >= 60 && !c.low_data && inWebull(c) && per >= minBuy(c, !!byH[c.ticker]) && (secUse[c.sector] || 0) + per <= (s.max_sector_pct / 100) * T + 1;
      for (const c of scores) { if (chosen.length >= slots) break; if (secUse[c.sector] || !fits(c)) continue; chosen.push(c); secUse[c.sector] = (secUse[c.sector] || 0) + per; }
      for (const c of scores) { if (chosen.length >= slots) break; if (chosen.includes(c) || !fits(c)) continue; chosen.push(c); secUse[c.sector] = (secUse[c.sector] || 0) + per; }
      const target = {};
      chosen.forEach((c) => { target[c.ticker] = per; });
      const minPick = chosen.length ? Math.min(...chosen.map((c) => c.score)) : 101;
      holdings.filter((h) => h.kind !== 'Core').forEach((h) => {
        const t = target[h.symbol] || 0;
        const d = t - h.value_aud;
        if (d <= -50) {
          const better = chosen.filter((c) => c.sector === h.sector && h.score !== null && c.score > h.score).map((c) => c.ticker);
          const why = t ? 'Trim to the model weight of ' + s.max_stock_pct + '% per share.'
            : h.kind === 'Sector' ? 'A sector fund. The model holds the index fund plus single shares instead.'
            : h.score === null ? 'Not scored yet, so it is not in the model portfolio.'
            : better.length ? 'Other ' + h.sector + ' shares score higher (' + better.join(', ') + ').'
            : h.score < minPick ? 'Its score of ' + h.score + '/100 is below the model’s picks.'
            : 'Left out so the picks are spread across more sectors.';
          sellRow(h, -d, pct(t), why);
        } else if (d >= 50) {
          const c = scores.find((x) => x.ticker === h.symbol);
          buyRow(c, d, h.weight, pct(t), 'Top up to the model weight of ' + s.max_stock_pct + '% per share.');
        } else if (t) keepRow(h, 'Already at the model weight.');
      });
      chosen.filter((c) => !byH[c.ticker]).forEach((c) => buyRow(c, per, 0, pct(per), c.band + ' (' + c.score + '/100), ' + c.sector + '.' + (c.buy_via === 'IBKR' ? ' Buy it in IBKR.' : '')));
      const coreAdd = coreTgt - coreNow + (slots - chosen.length) * per;
      if (coreAdd >= 50) coreRow(coreAdd, 'Brings your index funds to ' + Math.round(pct(coreNow + coreAdd)) + '% (target ' + s.core_pct + '%).');
      holdings.filter((h) => h.kind === 'Core').forEach((h) => keepRow(h, 'Index funds are kept. They are never sold to buy single shares.'));
    } else {
      const A = s.fortnightly_aud;
      holdings.filter((r) => r.kind !== 'Core' && r.weight > s.max_stock_pct).forEach((r) => {
        const n = Math.ceil((r.value_aud / (s.max_stock_pct / 100) - T) / A);
        rows.push({ action: 'Wait', ticker: r.symbol, amount_aud: null, units: null, currency: r.currency, via: sellVia(r), weight_now: r.weight, weight_after: s.max_stock_pct,
          why: 'Without selling, this takes about ' + n + ' fortnights of new money (about ' + Math.round(n / 26 * 10) / 10 + ' years) at A$' + A + ' each, if prices stay the same.',
          tax: 'No tax to pay, because nothing is sold.' });
      });
      if (!rows.length) rows.push({ action: 'OK', ticker: '', amount_aud: null, units: null, currency: '', via: '', weight_now: null, weight_after: null, why: 'Nothing is over your limits. Keep following the fortnightly plan.', tax: '' });
    }
    const lvP = {};
    (levels || []).forEach((l) => { if (l.price) lvP[l.symbol] = l.price; });
    rows.filter((r) => r.action === 'Buy' && r.ticker === s.core_etf).forEach((r) => {
      r.weight_after = pct(coreHeldV + r.amount_aud);
      const px = (ce && Number(ce.price)) || (byH[s.core_etf] && Number(byH[s.core_etf].price)) || lvP[s.core_etf] || null;
      const cur = ce && ce.currency ? ce.currency : byH[s.core_etf] ? byH[s.core_etf].currency : 'USD';
      r.units = px ? units(r.amount_aud, px, cur) : null;
      r.price = px;
    });
    rows.forEach((r) => {
      if (r.price === undefined) r.price = null;
      if (r.units !== null && r.units !== undefined && r.currency && r.currency !== 'USD') r.units = Math.floor(r.units);
      r.local_amt = r.units !== null && r.units !== undefined && r.price ? Math.round(r.units * r.price * 100) / 100 : null;
    });
    const ord = { Sell: 0, Wait: 0, OK: 0, Buy: 1, 'Keep as cash': 2, Keep: 3 };
    return rows.sort((a, b) => (ord[a.action] - ord[b.action]) || ((b.amount_aud || 0) - (a.amount_aud || 0)));
  }
});

dash.calc('history', {
  inputs: ['snapshots'],
  title: 'Saved snapshots',
  description: 'Snapshots you saved before rebalancing, plus weekly ones, newest first.',
  fn: (snapshots) => (snapshots || []).map((r) => ({
    id: r.id, at: r.at, kind: r.kind || 'snapshot', total_aud: Number(r.total_aud || 0), core_pct: Number(r.core_pct || 0),
    biggest: r.biggest || '', note: r.note || '', holdings_json: r.holdings_json || '[]', plan_json: r.plan_json || '[]'
  })).sort((a, b) => String(b.at).localeCompare(String(a.at)))
});

dash.calc('superfees', {
  inputs: ['super', 'settings'],
  title: 'Super fees at your balance',
  description: 'Your super option’s yearly fees at your balance and at A$50k: the fixed member fee, plus the administration and trustee % (capped), plus investment and transaction costs (taken from the unit price).',
  fn: (rows, settings) => {
    const s = (settings && settings[0]) || {};
    return (rows || []).filter((r) => r.admin_fixed !== null && r.admin_fixed !== undefined).map((r) => {
      const B = Number(r.balance) || Number(s.super_balance) || 50000;
      const fee = Number(r.admin_fixed) + Math.min((Number(r.admin_pct) / 100) * B, Number(r.admin_cap)) + (Number(r.other_pct) / 100) * B;
      const f50 = Number(r.admin_fixed) + Math.min((Number(r.admin_pct) / 100) * 50000, Number(r.admin_cap)) + (Number(r.other_pct) / 100) * 50000;
      return { fund: r.fund, option: r.option, balance: B, fee_aud: Math.round(fee), fee_pct: Math.round((fee / B) * 10000) / 100, fee_50k: Math.round(f50) };
    });
  }
});

dash.calc('momentum', {
  inputs: ['trends', 'markets'],
  title: 'Market direction and momentum',
  description: 'Each market fund’s live Webull price against its 50- and 200-day averages (averages from the daily brief file), plus 1- and 3-month change.',
  fn: (trends, markets) => {
    const live = {};
    (markets || []).forEach((q) => { live[q.symbol] = q; });
    return (trends || []).map((t) => {
      const q = live[t.symbol];
      const p = q && Number(q.price) ? Number(q.price) : Number(t.close);
      const ma50 = Number(t.ma50);
      const ma200 = t.ma200 === null || t.ma200 === undefined ? null : Number(t.ma200);
      const v50 = (p / ma50 - 1) * 100;
      const v200 = ma200 ? (p / ma200 - 1) * 100 : null;
      const trend = ma200 && p > ma50 && ma50 > ma200 ? 'Uptrend' : ma200 && p < ma50 && ma50 < ma200 ? 'Downtrend' : p > ma50 ? 'Recovering' : 'Weakening';
      return {
        symbol: t.symbol, market: t.market, region: t.region, price: Math.round(p * 100) / 100, live: !!q,
        day_chg: q && q.change_ratio !== undefined ? Math.round(Number(q.change_ratio) * 1000) / 10 : null,
        vs_ma50: Math.round(v50 * 10) / 10, vs_ma200: v200 === null ? null : Math.round(v200 * 10) / 10,
        chg_1m: Number(t.chg_1m), chg_3m: Number(t.chg_3m), trend
      };
    });
  }
});

dash.calc('signals', {
  inputs: ['gainers', 'active', 'radar'],
  title: 'Live US signals',
  description: 'From Yahoo Finance, on the last trading day: the biggest US gainers and the stocks trading at 2 or more times their usual volume. Only companies worth over US$300M and priced above US$2 are kept, so penny stocks and very small companies are left out.',
  fn: (gainers, active, radar) => {
    const on = {};
    (radar || []).forEach((r) => { if (r.market === 'US') on[r.ticker] = r; });
    const m = {};
    const add = (q, sig) => {
      const mc = Number(q.market_value) / 1e6;
      const p = Number(q.price);
      if (!(mc >= 300) || !(p >= 2)) return;
      const e = m[q.symbol] || (m[q.symbol] = { symbol: q.symbol, name: q.name, price: Math.round(p * 100) / 100, change_pct: Math.round(Number(q.change_ratio) * 1000) / 10, mcap_usd_m: Math.round(mc), rel_vol: null, sigs: [] });
      if (q.relative_volume_10d !== undefined && q.relative_volume_10d !== null && q.relative_volume_10d !== '') e.rel_vol = Math.round(Number(q.relative_volume_10d) * 10) / 10;
      if (!e.sigs.includes(sig)) e.sigs.push(sig);
    };
    (gainers || []).forEach((q) => { if (Number(q.change_ratio) >= 0.05) add(q, 'Big gain'); });
    (active || []).forEach((q) => { if (Number(q.relative_volume_10d) >= 2) add(q, 'Unusual volume'); });
    return Object.values(m).map((e) => ({
      symbol: e.symbol, name: e.name, price: e.price, change_pct: e.change_pct, mcap_usd_m: e.mcap_usd_m, rel_vol: e.rel_vol,
      signal: e.sigs.join(' + '), on_radar: !!on[e.symbol], radar_verdict: on[e.symbol] ? (on[e.symbol].catalyst_type || 'On radar') : ''
    })).sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct)).slice(0, 20);
  }
});

dash.calc('ideas', {
  inputs: ['radar', 'model'],
  title: 'Opportunity radar',
  description: 'Sudden moves in companies worth over US$300M anywhere in the world, each with the news found behind it. Radar score: strength of the news 40%, business quality 30%, trading volume 30%, minus 8 points per red flag and 15 for a forum or social-media source. Ideas resting on buzz or unconfirmed news can be Watch at best.',
  fn: (rows, model) => {
    const M = (model && model[0]) || {};
    const par = (k, d) => (M[k] === undefined || M[k] === null || isNaN(Number(M[k])) ? d : Number(M[k]));
    const RT = par('radar_research', 60), WT = par('radar_watch', 35), FP = par('radar_flag_penalty', 8), SP = par('radar_social_penalty', 15);
    const weak = ['Unexplained', 'Unconfirmed', 'Buzz only'];
    const ord = { Research: 0, Watch: 1, Avoid: 2 };
    const nz = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    return (rows || []).filter((r) => nz(r.mcap_usd_m) === null || nz(r.mcap_usd_m) >= 300).map((r) => {
      const vx = nz(r.volume_x);
      const volume = vx === null ? 5 : vx >= 5 ? 10 : vx >= 3 ? 8 : vx >= 2 ? 6 : vx >= 1.5 ? 4 : 2;
      const flags = String(r.flags || '').split(';').map((x) => x.trim()).filter(Boolean);
      const mv = nz(r.move_pct);
      const days = nz(r.move_days) || 1;
      if (mv !== null && mv >= 30 && days <= 1) flags.push('Jumped ' + Math.round(mv) + '% in a day: let it settle for 2–3 days');
      const social = r.source_type === 'Forum/social';
      const cat = nz(r.catalyst_score) || 0;
      const qual = nz(r.quality_score) || 0;
      let score = Math.round(cat * 4 + qual * 3 + volume * 3) - FP * flags.length - (social ? SP : 0);
      score = Math.max(0, Math.min(100, score));
      const dir = r.direction || (mv !== null && mv < 0 ? 'Down' : 'Up');
      let verdict = score >= RT ? 'Research' : score >= WT ? 'Watch' : 'Avoid';
      if ((social || weak.includes(r.catalyst_type)) && verdict === 'Research') verdict = 'Watch';
      if (flags.length >= 3 || (dir === 'Down' && cat <= 3)) verdict = 'Avoid';
      return {
        found: r.found || '', ticker: r.ticker, name: r.name, exchange: r.exchange || '', market: r.market || '', country: r.country || '', sector: r.sector || '',
        buy_via: buyVia(r), currency: r.currency || '', price: nz(r.price), move_pct: mv, move_days: days, direction: dir,
        volume_x: vx, mcap_usd_m: nz(r.mcap_usd_m),
        catalyst: r.catalyst || '', catalyst_type: r.catalyst_type || 'News', source_type: r.source_type || 'News', source_name: r.source_name || '', source_url: r.source_url || '', news_date: r.news_date || '',
        catalyst_score: cat, quality_score: qual, volume_score: volume,
        flags_text: flags.join(' · '), flags_n: flags.length, score, verdict, note: r.note || ''
      };
    }).sort((a, b) => (ord[a.verdict] - ord[b.verdict]) || (b.score - a.score));
  }
});

dash.calc('trackrec', {
  inputs: ['track'],
  title: 'Track record of the scores',
  description: 'Each Saturday the five top-rated shares are recorded at that day’s prices, with VT (a global index fund) as the yardstick. Returns are updated at each weekly refresh, in each share’s own currency.',
  fn: (track) => (track || []).map((t) => {
    let picks = [];
    try { picks = JSON.parse(t.picks_json || '[]'); } catch (e) { picks = []; }
    const rets = picks.map((p) => (Number(p.price) > 0 && Number(p.price_now) > 0 ? (Number(p.price_now) / Number(p.price) - 1) * 100 : null)).filter((x) => x !== null);
    const avg = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : null;
    const bench = Number(t.bench_price) > 0 && Number(t.bench_now) > 0 ? (Number(t.bench_now) / Number(t.bench_price) - 1) * 100 : null;
    return {
      id: t.id, week: t.week, picks: picks.map((p) => p.ticker).join(', '), n: rets.length, updated: t.updated || '',
      picks_ret: avg === null ? null : Math.round(avg * 10) / 10,
      bench_ret: bench === null ? null : Math.round(bench * 10) / 10,
      diff: avg !== null && bench !== null ? Math.round((avg - bench) * 10) / 10 : null
    };
  }).sort((a, b) => String(b.week).localeCompare(String(a.week)))
});

dash.loader('ibpos', {
  description: 'Takes the open positions out of the IBKR answer, one row per holding.',
  fn: ({ answer }) => {
    const a = answer || {};
    if (a.error) throw new Error(typeof a.error === 'string' ? a.error : (a.error.message || 'IBKR returned an error'));
    return (a.positions || []).filter((p) => Number(p.position) !== 0).map((p) => ({
      symbol: String(p.contract_description || p.contract_id), conid: String(p.contract_id), asset_class: p.asset_class || '',
      quantity: Number(p.position), last_price: Number(p.market_price), market_value: Number(p.market_value),
      avg_price: Number(p.average_price), unrealized_pnl: Number(p.unrealized_pnl), currency: p.currency || 'USD'
    }));
  }
});
dash.loader('ibsum', {
  description: 'One row of IBKR account totals, in the account’s base currency.',
  fn: ({ answer }) => {
    const a = answer || {};
    if (a.error) throw new Error(typeof a.error === 'string' ? a.error : (a.error.message || 'IBKR returned an error'));
    return [{ currency: a.currency || 'AUD', net_liquidation: Number(a.net_liquidation || 0), cash: Number(a.total_cash_value || 0), positions_value: Number(a.gross_position_value || 0) }];
  }
});

dash.calc('ibhold', {
  inputs: ['ibpos', 'fx', 'balance'],
  title: 'Your IBKR holdings',
  description: 'IBKR positions valued in A$, at the US$ rate implied by your Webull balance and the saved rates for other currencies.',
  fn: (pos, fx, balance) => {
    const perAud = { AUD: 1 };
    (fx || []).forEach((f) => { perAud[f.currency] = Number(f.per_aud); });
    const b = (balance && balance[0]) || {};
    if (Number(b.usd_market_value) > 0 && Number(b.market_value) > 0) perAud.USD = Number(b.usd_market_value) / Number(b.market_value);
    return (pos || []).map((p) => {
      const rate = perAud[p.currency];
      const v = rate ? p.market_value / rate : null;
      const c = rate ? (p.quantity * p.avg_price) / rate : null;
      return {
        symbol: p.symbol, currency: p.currency, units: Math.round(p.quantity * 100000) / 100000, price: Math.round(p.last_price * 100) / 100,
        value_aud: v === null ? null : Math.round(v * 100) / 100, pl_aud: v === null ? null : Math.round((v - c) * 100) / 100,
        pl_pct: c > 0 ? Math.round(((v - c) / c) * 1000) / 10 : null
      };
    }).sort((a, b2) => (b2.value_aud || 0) - (a.value_aud || 0));
  }
});
dash.calc('combined', {
  inputs: ['summary', 'ibsum'],
  title: 'Both accounts',
  description: 'Your portfolio split by account: Webull, and IBKR (both valued at the same live prices and rates).',
  fn: (summary, ibsum) => {
    const w = (summary && summary[0]) || {};
    return [{ webull_aud: w.webull_aud || 0, ibkr_aud: w.ibkr_aud, total_aud: w.total_aud || 0 }];
  }
});

/* ---------- Model self-review, market levels and history, rebalance progress ---------- */
const MODEL_DEFAULTS = { w_quality: 25, w_growth: 20, w_value: 20, w_momentum: 15, w_news: 10, w_risk: 10, radar_research: 60, radar_watch: 35, radar_flag_penalty: 8, radar_social_penalty: 15, bear_pause_radar: true };
dash.calc('model', {
  inputs: ['mparams'],
  title: 'Model settings in use',
  description: 'The weights the scores use and the radar thresholds, inside fixed safety limits: each weight between 5 and 35, the Research line between 55 and 75. Starting values fill any gap.',
  fn: (mp) => {
    const p = (mp && mp[0]) || {};
    const out = {};
    Object.keys(MODEL_DEFAULTS).forEach((k) => {
      const d = MODEL_DEFAULTS[k], v = p[k];
      if (typeof d === 'boolean') out[k] = v === undefined || v === null || v === '' ? d : v === true || v === 'true';
      else out[k] = v === undefined || v === null || v === '' || isNaN(Number(v)) ? d : Number(v);
    });
    ['w_quality', 'w_growth', 'w_value', 'w_momentum', 'w_news', 'w_risk'].forEach((k) => { out[k] = Math.max(5, Math.min(35, out[k])); });
    out.radar_research = Math.max(55, Math.min(75, out.radar_research));
    out.radar_watch = Math.max(25, Math.min(out.radar_research - 10, out.radar_watch));
    out.radar_flag_penalty = Math.max(4, Math.min(15, out.radar_flag_penalty));
    out.radar_social_penalty = Math.max(5, Math.min(30, out.radar_social_penalty));
    out.w_total = out.w_quality + out.w_growth + out.w_value + out.w_momentum + out.w_news + out.w_risk;
    out.updated = p.updated || '';
    out.note = p.note || '';
    out.stored = !!(mp && mp.length);
    return [out];
  }
});

dash.calc('levels', {
  inputs: ['trends', 'markets'],
  title: 'Market levels: bull and bear lines',
  description: 'For each market fund, in its own US$ price: the uptrend line (above both its 50- and 200-day averages), the downtrend line (below both), the correction line (10% under its 52-week high), the bear-market line (20% under it) and the rally line (20% above its 52-week low, which marks a new bull market after a bear market). The stage follows from where the price sits.',
  fn: (trends, markets) => {
    const nz = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const r2 = (v) => (v === null || v === undefined ? null : Math.round(v * 100) / 100);
    const live = {};
    (markets || []).forEach((q) => { live[q.symbol] = q; });
    const today = new Date().toISOString().slice(0, 10);
    return (trends || []).map((t) => {
      const q = live[t.symbol];
      const p = q && nz(q.price) ? nz(q.price) : nz(t.close);
      const ma50 = nz(t.ma50), ma200 = nz(t.ma200);
      let hi = nz(t.high_52w), lo = nz(t.low_52w);
      let hiDate = t.high_date || '', loDate = t.low_date || '';
      if (hi === null && q && nz(q.fifty_two_wk_high)) hi = nz(q.fifty_two_wk_high);
      if (lo === null && q && nz(q.fifty_two_wk_low)) lo = nz(q.fifty_two_wk_low);
      if (p && hi !== null && p > hi) { hi = p; hiDate = today; }
      if (p && lo !== null && p < lo) { lo = p; loDate = today; }
      const fromHi = p && hi ? (p / hi - 1) * 100 : null;
      const fromLo = p && lo ? (p / lo - 1) * 100 : null;
      const upLine = ma50 !== null && ma200 !== null ? Math.max(ma50, ma200) : ma50;
      const downLine = ma50 !== null && ma200 !== null ? Math.min(ma50, ma200) : ma50;
      const bearLow = !!(hi && lo && lo <= hi * 0.8 && hiDate && loDate && loDate > hiDate);
      let stage;
      if (fromHi !== null && fromHi <= -20) stage = 'Bear market';
      else if (bearLow && fromLo !== null && fromLo >= 20) stage = 'New bull market';
      else if (fromHi !== null && fromHi <= -10) stage = 'Correction';
      else if ((fromHi !== null && fromHi <= -5) || (ma200 !== null && p < ma200)) stage = 'Pullback';
      else stage = 'Bull market';
      const trend = upLine !== null && p > upLine ? 'Above both averages' : downLine !== null && p < downLine ? 'Below both averages' : 'Between the averages';
      const lines = [
        { name: 'Trend weakens', v: upLine },
        { name: 'Downtrend starts', v: downLine },
        { name: 'Correction', v: hi ? hi * 0.9 : null },
        { name: 'Bear market', v: hi ? hi * 0.8 : null }
      ].filter((x) => x.v !== null && x.v < p).sort((a, b) => b.v - a.v);
      const next = lines[0] || null;
      return {
        symbol: t.symbol, market: t.market, region: t.region, price: r2(p), live: !!q, stage, trend, chg_1m: nz(t.chg_1m), chg_3m: nz(t.chg_3m),
        from_high: fromHi === null ? null : Math.round(fromHi * 10) / 10, from_low: fromLo === null ? null : Math.round(fromLo * 10) / 10,
        high_52w: r2(hi), high_date: hiDate, low_52w: r2(lo), low_date: loDate,
        up_line: r2(upLine), down_line: r2(downLine),
        corr_line: hi ? r2(hi * 0.9) : null, bear_line: hi ? r2(hi * 0.8) : null, rally_line: lo ? r2(lo * 1.2) : null,
        next_name: next ? next.name : '', next_line: next ? r2(next.v) : null, next_gap: next ? Math.round((next.v / p - 1) * 1000) / 10 : null
      };
    });
  }
});

dash.calc('regime', {
  inputs: ['levels', 'markethist', 'model'],
  title: 'Where the world market stands',
  description: 'The stage of the world share market (VT, a fund of about 9,000 companies worldwide), the plan’s rule for that stage, and what happened after similar falls in the past.',
  fn: (levels, hist, model) => {
    const M = (model && model[0]) || {};
    const v = (levels || []).find((r) => r.symbol === 'VT');
    if (!v) return [];
    const h = (hist || []).find((r) => r.symbol === 'VT') || {};
    const rules = {
      'Bull market': 'Normal conditions. Follow the fortnightly plan and your limits.',
      Pullback: 'A small dip, which happens most years. Keep to the fortnightly plan.',
      Correction: 'A fall of 10–20%. Keep investing every fortnight and do not sell in a panic. Quality shares on sale show up in Dip watch.',
      'Bear market': 'A fall of 20% or more. Keep investing every fortnight, index fund first. New radar ideas are paused until the market climbs 20% from its low.',
      'New bull market': 'World shares have climbed 20% from their bear-market low. Radar ideas are back on. Keep to the plan.'
    };
    const yr = String(h.since || '').slice(0, 4);
    const n10 = Number(h.after_10_fall_n) || 0, n20 = Number(h.after_20_fall_n) || 0;
    const ud = (x) => (Number(x) >= 0 ? 'up ' : 'down ') + Math.abs(Number(x)) + '%';
    let past = '';
    if ((v.stage === 'Bear market' || v.stage === 'New bull market') && n20) past = 'Since ' + yr + ', world shares first fell 20% ' + n20 + ' times. A year later they were ' + ud(h.after_20_fall_12m) + ' on average, and higher ' + Math.round((Number(h.after_20_fall_pos) / 100) * n20) + ' of those ' + n20 + ' times.';
    else if (v.stage === 'Correction' && n10) past = 'Since ' + yr + ', world shares first fell 10% ' + n10 + ' times. A year later they were ' + ud(h.after_10_fall_12m) + ' on average, and higher ' + Math.round((Number(h.after_10_fall_pos) / 100) * n10) + ' of those ' + n10 + ' times.';
    else if (h.avg_year !== undefined) past = 'Since ' + yr + ', world shares returned about ' + h.avg_year + '% a year with dividends (in US$), through ' + h.bear_markets + ' bear markets. The worst fall was ' + Math.abs(Number(h.max_fall)) + '%. After any 5 years they were higher ' + h.pos_5y_pct + '% of the time.';
    return [{ symbol: v.symbol, stage: v.stage, price: v.price, from_high: v.from_high, high_52w: v.high_52w, bear_line: v.bear_line, rally_line: v.rally_line,
      paused: v.stage === 'Bear market' && M.bear_pause_radar !== false, rule: rules[v.stage] || rules['Bull market'], past }];
  }
});

dash.calc('radarperf', {
  inputs: ['radarlog'],
  title: 'How the radar’s calls turned out',
  description: 'Each radar idea is logged with the verdict it had when first found, and the weekly self-review updates its price. An idea counts here once it is 4 weeks old. Returns are in each share’s own currency; VT over the same weeks is the yardstick.',
  fn: (log) => {
    const nz = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const g = { Research: [], Watch: [], Avoid: [] };
    const all = { Research: 0, Watch: 0, Avoid: 0 };
    (log || []).forEach((r) => {
      if (!(r.verdict in g)) return;
      all[r.verdict] += 1;
      const ret = nz(r.ret_pct), days = nz(r.days);
      if (ret === null || days === null || days < 28) return;
      g[r.verdict].push({ ret, vt: nz(r.vt_ret_pct) });
    });
    return ['Research', 'Watch', 'Avoid'].map((v) => {
      const a = g[v], n = a.length;
      const avg = n ? a.reduce((t, x) => t + x.ret, 0) / n : null;
      const b = a.filter((x) => x.vt !== null);
      const vt = b.length ? b.reduce((t, x) => t + x.vt, 0) / b.length : null;
      return { verdict: v, logged: all[v], n, avg_ret: avg === null ? null : Math.round(avg * 10) / 10,
        pos_pct: n ? Math.round((a.filter((x) => x.ret > 0).length / n) * 100) : null,
        vt_ret: vt === null ? null : Math.round(vt * 10) / 10, vs_vt: avg !== null && vt !== null ? Math.round((avg - vt) * 10) / 10 : null };
    });
  }
});

dash.calc('changelog', {
  inputs: ['mchanges'],
  title: 'Model change log',
  description: 'Each weekly self-review and every change it made to the model, newest first.',
  fn: (rows) => (rows || []).map((r) => ({ id: r.id, at: r.at || '', area: r.area || '', change: r.change || '', reason: r.reason || '' }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
});

dash.calc('rbtrack', {
  inputs: ['history', 'holdings'],
  title: 'Rebalance progress',
  description: 'Compares your holdings now (Webull and IBKR together) with the last “before” snapshot saved on the Rebalance tab, trade by trade. A trade counts as done once at least 90% of its planned units have moved.',
  fn: (hist, holdings) => {
    const snap = (hist || []).find((r) => r.kind === 'Before rebalance' && r.plan_json && r.plan_json !== '[]');
    if (!snap) return [];
    let plan = [], then = [];
    try { plan = JSON.parse(snap.plan_json); } catch (e) { plan = []; }
    try { then = JSON.parse(snap.holdings_json); } catch (e) { then = []; }
    const u0 = {}; (then || []).forEach((h) => { u0[h.symbol] = Number(h.units) || 0; });
    const u1 = {}; (holdings || []).forEach((h) => { u1[h.symbol] = Number(h.units) || 0; });
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return (plan || []).filter((p) => (p.action === 'Sell' || p.action === 'Buy') && p.ticker).map((p) => {
      const via = p.via || 'Webull';
      const planned = Number(p.units) > 0 ? Number(p.units) : null;
      const before = u0[p.ticker] || 0, now = u1[p.ticker] || 0;
      const moved = p.action === 'Sell' ? before - now : now - before;
      let status, pct = null;
      if (planned === null) status = moved > 0 ? 'Done' : 'Not yet';
      else {
        pct = Math.round(Math.max(-999, Math.min(999, (moved / planned) * 100)));
        status = pct >= 90 ? 'Done' : pct >= 10 ? 'Part done' : pct <= -10 ? 'Moved the other way' : 'Not yet';
      }
      return { key: p.action + '-' + p.ticker, snap_at: snap.at, action: p.action, ticker: p.ticker, via, amount_aud: Number(p.amount_aud) || null,
        planned_units: planned === null ? null : r3(planned), units_before: r3(before), units_now: r3(now), moved: r3(moved), pct, status };
    });
  }
});

dash.calc('diysplit', {
  inputs: ['scores', 'holdings', 'settings'],
  title: 'Webull DIY portfolio split',
  description: 'The % split for new money in a Webull DIY portfolio, using the plan’s own rules. DIY portfolios hold only US-listed shares and ETFs, so VT (the whole world in one fund) stands in for the index fund. Shares: scores of 60 or more, none already above the one-share limit, no sector already above the sector limit, at most 2 per sector, each at the one-share limit. Shares already held that get no new money show 0%.',
  fn: (scores, holdings, settings) => {
    const s = (settings && settings[0]) || {};
    const per = Number(s.max_stock_pct) || 5;
    const secLim = Number(s.max_sector_pct) || 20;
    const corePct = Number(s.core_pct) || 60;
    const radarPct = Number(s.radar_pct) || 0;
    const em = 5;
    const slots = Math.max(0, Math.floor((100 - corePct - radarPct) / per + 1e-6));
    const byH = {}; (holdings || []).forEach((h) => { byH[h.symbol] = h; });
    const secW = {}; (holdings || []).filter((h) => h.kind !== 'Core').forEach((h) => { secW[h.sector] = (secW[h.sector] || 0) + (Number(h.weight) || 0); });
    const isUS = (c) => c.currency === 'USD' && (c.market === 'US' || !c.market);
    const ok = (c) => isUS(c) && c.score >= 60 && !c.low_data && !(byH[c.ticker] && byH[c.ticker].weight >= per) && (secW[c.sector] || 0) < secLim;
    const chosen = [];
    const secN = {};
    for (const c of scores || []) { if (chosen.length >= slots) break; if (!ok(c) || secN[c.sector]) continue; chosen.push(c); secN[c.sector] = 1; }
    for (const c of scores || []) { if (chosen.length >= slots) break; if (!ok(c) || chosen.includes(c) || (secN[c.sector] || 0) >= 2) continue; chosen.push(c); secN[c.sector] = (secN[c.sector] || 0) + 1; }
    const spare = (slots - chosen.length) * per;
    const rows = [
      { ticker: 'VT', pct: Math.max(0, 100 - em - chosen.length * per), kind: 'Index fund', sector: '', score: null,
        why: 'The whole world in one fund. It stands in for your index fund, because a DIY portfolio can’t hold ASX funds such as DHHF.' + (spare > 0 ? ' It also takes the ' + spare + '% that no share qualifies for yet.' : '') },
      { ticker: 'EMXC', pct: em, kind: 'Index fund', sector: '', score: null, why: 'Emerging markets outside China, such as India, Taiwan and Korea.' }
    ];
    chosen.forEach((c) => rows.push({ ticker: c.ticker, pct: per, kind: 'Share', sector: c.sector, score: c.score, why: c.band + ' (' + c.score + '/100), ' + c.sector + '.' }));
    (holdings || []).slice().sort((a, b) => (b.weight || 0) - (a.weight || 0)).forEach((h) => {
      if (rows.find((r) => r.ticker === h.symbol)) return;
      const c = (scores || []).find((x) => x.ticker === h.symbol);
      let why;
      if (h.kind === 'Core') why = 'Keep it. VT covers the same ground, so new money goes to VT.';
      else if (h.kind === 'Sector') why = 'A sector fund. Keep it; new money goes to the index fund and single shares instead.';
      else if (h.weight >= per) why = 'Already ' + h.weight + '% of your portfolio, above the ' + per + '% limit for one share.';
      else if ((secW[h.sector] || 0) >= secLim) why = h.sector + ' is ' + Math.round(secW[h.sector]) + '% of your portfolio, above the ' + secLim + '% sector limit.';
      else if (!c) why = 'Not scored yet.';
      else if (c.score < 60) why = 'Its score of ' + c.score + '/100 is below 60.';
      else if (!isUS(c)) why = 'Not a US listing, so it can’t go in a DIY portfolio.';
      else why = 'Left out so the picks spread across more sectors.';
      rows.push({ ticker: h.symbol, pct: 0, kind: 'Keep, no new money', sector: h.sector || '', score: c ? c.score : null, why });
    });
    return rows;
  }
});

dash.calc('targetpf', {
  inputs: ['scores', 'holdings', 'summary', 'settings'],
  title: 'Recommended portfolio',
  description: 'Where the plan wants your Webull account to end up, using only shares and funds a Webull DIY portfolio can hold. Index funds make up your index target plus the radar share, which waits in VT until you use it. Index funds you already own are kept, and VT fills the rest. Shares: the top-scored US listings (60 or more), up to 2 per sector, each at the one-share limit. Everything else is 0%.',
  fn: (scores, holdings, summary, settings) => {
    const s = (settings && settings[0]) || {};
    const sm = (summary && summary[0]) || {};
    const T = Number(sm.total_aud) || 0;
    if (!T) return [];
    const per = Number(s.max_stock_pct) || 5;
    const idxPct = Math.min(100, (Number(s.core_pct) || 60) + (Number(s.radar_pct) || 0));
    const slots = Math.max(0, Math.floor((100 - idxPct) / per + 1e-6));
    const byH = {}; (holdings || []).forEach((h) => { byH[h.symbol] = h; });
    const w = (sym) => (byH[sym] ? Number(byH[sym].weight) || 0 : 0);
    const isUS = (c) => c.currency === 'USD' && (c.market === 'US' || !c.market);
    const ok = (c) => isUS(c) && c.score >= 60 && !c.low_data;
    const chosen = [];
    const secN = {};
    for (const c of scores || []) { if (chosen.length >= slots) break; if (!ok(c) || secN[c.sector]) continue; chosen.push(c); secN[c.sector] = 1; }
    for (const c of scores || []) { if (chosen.length >= slots) break; if (!ok(c) || chosen.includes(c) || (secN[c.sector] || 0) >= 2) continue; chosen.push(c); secN[c.sector] = (secN[c.sector] || 0) + 1; }
    const r1 = (x) => Math.round(x * 10) / 10;
    const rows = [];
    const add = (ticker, kind, nowW, tgtW, why) => {
      const d = tgtW - nowW;
      rows.push({ ticker, kind, now_pct: r1(nowW), target_pct: r1(tgtW), change_aud: Math.round((d / 100) * T),
        action: tgtW === 0 ? (nowW > per ? 'Cut' : 'No new money') : d >= 0.5 ? 'Build up' : d <= -0.5 ? 'Trim' : 'Hold', why });
    };
    const coreOther = (holdings || []).filter((h) => h.kind === 'Core' && h.symbol !== 'VT' && h.symbol !== 'EMXC');
    const emT = Math.max(5, w('EMXC'));
    const otherW = coreOther.reduce((t, h) => t + (Number(h.weight) || 0), 0);
    const vtT = Math.max(w('VT'), idxPct + (slots - chosen.length) * per - otherW - emT);
    coreOther.forEach((h) => add(h.symbol, 'Index fund', w(h.symbol), w(h.symbol), 'Keep. Index funds are never sold to buy single shares.'));
    add('VT', 'Index fund', w('VT'), vtT, 'The whole world in one fund. It fills the rest of your ' + idxPct + '% index target.');
    add('EMXC', 'Index fund', w('EMXC'), emT, 'Emerging markets outside China.');
    chosen.forEach((c) => add(c.ticker, 'Share', w(c.ticker), per, c.band + ' (' + c.score + '/100), ' + c.sector + '.'));
    (holdings || []).slice().sort((a, b) => (b.weight || 0) - (a.weight || 0)).forEach((h) => {
      if (rows.find((r) => r.ticker === h.symbol)) return;
      const c = (scores || []).find((x) => x.ticker === h.symbol);
      const better = chosen.filter((x) => x.sector === h.sector).map((x) => x.ticker);
      const why = h.kind === 'Sector' ? 'A sector fund. The plan uses the index fund plus single shares instead.'
        : h.weight > per ? 'Far above the ' + per + '% limit for one share.'
        : !c ? 'Not scored yet.'
        : c.score < 60 ? 'Its score of ' + c.score + '/100 is below 60.'
        : better.length ? h.sector + ' places go to higher scorers (' + better.join(', ') + ').'
        : 'Left out so the shares spread across more sectors.';
      add(h.symbol, h.kind === 'Sector' ? 'Sector fund' : 'Share', w(h.symbol), 0, why);
    });
    return rows;
  }
});

/* ---------- Recommended portfolio: core mix from long-term forecasts, plus shares to buy separately ---------- */
const CORE_FUNDS = [
  { key: 'us', ticker: 'SPY', name: 'US shares', world: 63, holds: 'the 500 biggest US companies' },
  { key: 'dev', ticker: 'VEA', name: 'Other developed markets', world: 27, holds: 'Europe, Japan, the UK, Canada, Australia and Korea' },
  { key: 'em', ticker: 'VWO', name: 'Emerging markets', world: 10, holds: 'China, India, Taiwan, Brazil and other emerging markets' }
];
const LT_TILT = 0.4;
const LISTED = { ASX: 'on the ASX', HK: 'in Hong Kong', CN: 'in mainland China', JP: 'in Japan', KR: 'in Korea', TW: 'in Taiwan', UK: 'in London', EU: 'in Europe', CA: 'in Canada', SG: 'in Singapore', BR: 'in Brazil', IN: 'in India' };

dash.calc('ltmix', {
  inputs: ['forecasts', 'markets'],
  title: 'Core mix from long-term forecasts',
  description: 'Starts from the world share market’s own split (about 63% US, 27% other developed markets, 10% emerging markets) and leans toward the markets that J.P. Morgan, Vanguard and GMO expect to return most over the next 7 to 15 years. Each forecaster’s figure for a market is compared with its own figure for US shares, and the middle of the three gaps is used, so one outlier cannot drive the mix. Each 1% a year above the world average raises a market’s share by 40% of its world weight, and each 1% below cuts it the same way, within 60% to 140% of its world weight. Price moves since each forecast are allowed for: a market that has fallen since is cheaper, so its yearly return over the forecast’s horizon is higher by about the fall divided by the years.',
  fn: (forecasts, markets) => {
    const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const r1 = (x) => (x === null || x === undefined || isNaN(x) ? null : Math.round(x * 10) / 10);
    const live = {};
    (markets || []).forEach((q) => { live[q.symbol] = num(q.price); });
    const F = (forecasts || []).filter((f) => f && f.house);
    const ret = F.map((f) => {
      const o = { key: f.key || f.house };
      const yrs = num(f.years) || 10;
      CORE_FUNDS.forEach((b) => {
        const v = num(f[b.key]);
        const p0 = num(f['px_' + b.key]);
        const p1 = live[b.ticker];
        const adj = p0 && p1 ? (-Math.log(p1 / p0) / yrs) * 100 : 0;
        o[b.key] = v === null ? null : v + adj;
        o['pub_' + b.key] = v;
      });
      return o;
    });
    const median = (a) => {
      const s = a.filter((x) => x !== null && !isNaN(x)).sort((x, y) => x - y);
      if (!s.length) return 0;
      const m = Math.floor(s.length / 2);
      return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    };
    const gap = {};
    const mid = {};
    CORE_FUNDS.forEach((b) => {
      gap[b.key] = ret.map((r) => (r[b.key] !== null && r.us !== null ? r[b.key] - r.us : null));
      mid[b.key] = median(gap[b.key]);
    });
    const avg = CORE_FUNDS.reduce((t, b) => t + (b.world / 100) * mid[b.key], 0);
    const raw = CORE_FUNDS.map((b) => b.world * Math.min(1.4, Math.max(0.6, 1 + LT_TILT * (mid[b.key] - avg))));
    const sum = raw.reduce((t, x) => t + x, 0) || 1;
    const exact = raw.map((x) => (x / sum) * 100);
    const pct = exact.map((x) => Math.floor(x));
    let left = 100 - pct.reduce((t, x) => t + x, 0);
    exact.map((x, i) => [x - pct[i], i]).sort((a, b) => b[0] - a[0]).forEach((p) => { if (left > 0) { pct[p[1]] += 1; left -= 1; } });
    const exp = {};
    ret.forEach((r) => {
      exp[r.key] = {
        mix: r1(CORE_FUNDS.reduce((t, b, i) => t + (pct[i] / 100) * (r[b.key] || 0), 0)),
        world: r1(CORE_FUNDS.reduce((t, b) => t + (b.world / 100) * (r[b.key] || 0), 0))
      };
    });
    const pub = (k, b) => { const r = ret.find((x) => x.key === k); return r ? r['pub_' + b] : null; };
    const ex = (k, f) => (exp[k] ? exp[k][f] : null);
    return CORE_FUNDS.map((b, i) => {
      const g = gap[b.key].filter((x) => x !== null);
      const m = mid[b.key];
      const n = g.filter((x) => (m > 0.05 ? x > 0 : m < -0.05 ? x < 0 : false)).length;
      const why = b.key === 'us'
        ? (pct[i] < b.world ? 'Below its world weight of ' + b.world + '%: the middle forecast expects the other markets to do a little better.'
          : pct[i] > b.world ? 'Above its world weight of ' + b.world + '%: the middle forecast expects US shares to do best.' : 'At its world weight of ' + b.world + '%.')
        : m > 0.05 ? 'Expected to beat US shares by about ' + r1(m) + '% a year (middle forecast; ' + n + ' of ' + g.length + ' forecasters agree).'
        : m < -0.05 ? 'Expected to trail US shares by about ' + r1(-m) + '% a year (middle forecast; ' + n + ' of ' + g.length + ' forecasters agree).'
        : 'About level with US shares in the middle forecast; the forecasters disagree, so it stays near its world weight of ' + b.world + '%.';
      return {
        ticker: b.ticker, name: b.name, holds: b.holds, world_pct: b.world, target_pct: pct[i], price: live[b.ticker] || null, currency: 'USD',
        jpm: pub('jpm', b.key), vanguard: pub('vanguard', b.key), gmo: pub('gmo', b.key),
        gap_mid: b.key === 'us' ? 0 : r1(m), why,
        exp_jpm: ex('jpm', 'mix'), exp_jpm_world: ex('jpm', 'world'), exp_vanguard: ex('vanguard', 'mix'), exp_vanguard_world: ex('vanguard', 'world'),
        exp_gmo: ex('gmo', 'mix'), exp_gmo_world: ex('gmo', 'world'), forecasts: F.length
      };
    });
  }
});

/* Shares: one ranking by score, with a 5-point head start for shares you own so near-ties don’t cause selling.
   Owned winners are kept; the other winners are opportunities to buy separately. */
/* ---------- Chip companies (semiconductors): one industry whose shares rise and fall together ----------
   Counted wherever you own them: single shares, and what's inside your funds (each fund's largest holdings; a
   chip-only fund such as SMH counts in full). The plans keep the total under your chip limit (15% unless you change
   it in your settings). The score judges each company alone, so without this limit it can fill a portfolio with chips. */
const CHIP_TICKERS = new Set(['NVDA', 'AVGO', 'AMD', 'TSM', 'ASML', 'MU', 'QCOM', 'TXN', 'ADI', 'KLAC', 'LRCX', 'AMAT', 'INTC', 'MRVL', 'ARM', 'NXPI',
  'ON', 'MCHP', 'MPWR', 'STM', '2330', '2454', '000660', '8035', '6857', '6723', 'IFX']);
const CHIP_NAME_RE = /semiconductor|nvidia|broadcom|advanced micro|\basml\b|sk ?hynix|mediatek|micron tech|qualcomm|texas instruments|analog devices|\bkla\b|lam research|applied materials|marvell|\bintel\b|arm holdings|tokyo electron|infineon|\bnxp\b|stmicro|microchip tech|monolithic power|advantest|renesas/i;
const CHIP_FUNDS = { SMH: 100, SOXX: 100, SOXQ: 100, PSI: 100, XSD: 100 };
const isChip = (c) => !!c && (/semiconductor/i.test(c.industry || '') || CHIP_TICKERS.has(String(c.ticker || c.symbol || '')) || CHIP_NAME_RE.test(c.name || ''));
function fundChip(t) {   // % of a fund in chip companies (its largest holdings only, so a floor)
  if (CHIP_FUNDS[t]) return CHIP_FUNDS[t];
  const d = dash.data('fundtop');
  return (d && d.status === 'ok' ? d.data : []).filter((r) => r.fund === t && isChip({ ticker: r.symbol, name: r.name })).reduce((x, r) => x + (Number(r.pct) || 0), 0);
}
const chipCap = (settings) => { const v = Number(((settings && settings[0]) || {}).chip_cap_pct); return v > 0 ? v : 15; };
const isFundRow = (r) => !!CHIP_FUNDS[r.ticker] || /fund|core|sector|index/i.test(r.kind || '');
// rows: [{ticker, pct, kind}] -> chip companies as % of the whole portfolio, single shares and inside funds
function chipExposure(rows, scores) {
  const sc = {};
  (scores || []).forEach((c) => { sc[c.ticker] = c; });
  let direct = 0, funds = 0;
  const parts = {};
  rows.forEach((r) => {
    const pct = Number(r.pct) || 0;
    if (!pct) return;
    if (isFundRow(r)) { const f = (pct * fundChip(r.ticker)) / 100; if (f) { funds += f; parts[r.ticker] = (parts[r.ticker] || 0) + f; } }
    else if (isChip(sc[r.ticker] || r)) { direct += pct; parts[r.ticker] = (parts[r.ticker] || 0) + pct; }
  });
  const r1 = (x) => Math.round(x * 10) / 10;
  return { total: r1(direct + funds), direct: r1(direct), funds: r1(funds),
    parts: Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ ticker: t, pct: r1(v) })) };
}
/* ---------- Near-twins: shares that move almost in step ----------
   Two shares whose weekly price moves over the last 2 years were very alike (correlation above 0.8), such as Visa and
   Mastercard or two Japanese megabanks. Owning both adds risk without adding variety, so the plans take only the
   higher-ranked one. Measured from the weekly price history, not from industry labels: Eli Lilly and AbbVie are both
   drug makers but moved much less alike (about 0.5), so both can stay. */
const TWIN_R = 0.8;
let twinCache = { src: undefined };
function twinPrep() {
  const d = dash.data('pricehist'), src = d && d.status === 'ok' ? d.data : null;
  if (twinCache.src !== src) twinCache = { src, rets: {}, pairs: new Map(), byT: Object.fromEntries((src || []).map((r) => [r.ticker, r])) };
}
function weeklyRets(t) {
  twinPrep();
  if (!(t in twinCache.rets)) {
    const r = twinCache.byT[t];
    let m = null;
    if (r && r.c && r.t && r.c.length > 30) { m = {}; for (let i = 1; i < r.c.length; i++) if (r.c[i - 1]) m[r.t[i]] = r.c[i] / r.c[i - 1] - 1; }
    twinCache.rets[t] = m;
  }
  return twinCache.rets[t];
}
function corrOf(a, b) {   // correlation of weekly returns over the shared weeks (at least 40), or null
  twinPrep();
  const k = a < b ? a + '|' + b : b + '|' + a;
  if (twinCache.pairs.has(k)) return twinCache.pairs.get(k);
  const A = weeklyRets(a), B = weeklyRets(b);
  let r = null;
  if (A && B) {
    const ks = Object.keys(A).filter((x) => x in B);
    if (ks.length >= 40) {
      const x = ks.map((q) => A[q]), y = ks.map((q) => B[q]), mx = x.reduce((s1, v) => s1 + v, 0) / x.length, my = y.reduce((s1, v) => s1 + v, 0) / y.length;
      let cv = 0, vx = 0, vy = 0;
      for (let i = 0; i < x.length; i++) { cv += (x[i] - mx) * (y[i] - my); vx += (x[i] - mx) ** 2; vy += (y[i] - my) ** 2; }
      r = vx && vy ? Math.round((cv / Math.sqrt(vx * vy)) * 100) / 100 : null;
    }
  }
  twinCache.pairs.set(k, r);
  return r;
}
const indexChipShare = (mix) => (mix || []).reduce((t, m) => t + ((Number(m.target_pct) || 0) / 100) * (fundChip(m.ticker) / 100), 0);

function pickShares(scores, settings, total, held, opts) {
  const o = opts || {};
  const s = Object.assign({}, (settings && settings[0]) || {}, o.set || {});
  const per = Number(s.max_stock_pct) || 5;
  const cap = Math.max(0, 100 - (Number(s.core_pct) || 60) - (Number(s.radar_pct) || 0));
  const secLim = Number(s.max_sector_pct) || 20;
  const isUS = (c) => c.currency === 'USD' && (c.market === 'US' || !c.market);
  const has = (t) => !!(held && held[t]);
  const minW = 2.5;
  const topW = Math.min(per, 3.5);
  const wOf = (c) => {
    const base = c.score >= 75 ? topW : minW;
    if (isUS(c)) return base;
    const m = minBuy(c, has(c.ticker));
    if (m === Infinity) return null;
    const w = Math.max(base, total ? Math.ceil((m / total) * 1000) / 10 : 0);
    return w <= per ? w : null;
  };
  const ok = (c) => c.score >= 60 && !c.low_data && !(c.quality < (o.strict ? 7 : 6)) && (!o.strict || c.risk >= 6)
    && !(s.skip_asx !== false && c.market === 'ASX') && c.buy_via !== 'Not available' && !(o.webull && (c.buy_via === 'IBKR' || (c.market && c.market !== 'US'))) && wOf(c) !== null;
  const perSec = o.perSector || 4;
  const rank = (c) => c.score + (has(c.ticker) ? 5 : 0);
  const pool = (scores || []).filter(ok).slice().sort((a, b) => rank(b) - rank(a));
  const secN = {};
  const secW = {};
  let used = 0, chipUsed = 0;
  const twins = {};
  const take = (list) => (c) => {
    const w = wOf(c);
    if ((secN[c.sector] || 0) >= perSec || used + w > cap + 1e-6 || (secW[c.sector] || 0) + w > secLim + 1e-6) return;
    const twin = kept.concat(opps).find((x) => { const r = corrOf(c.ticker, x.ticker); return r !== null && r > TWIN_R; });
    if (twin) { twins[c.ticker] = { with: twin.ticker, r: corrOf(c.ticker, twin.ticker) }; return; }   // a near-twin of a higher-ranked pick
    let ct = null;
    if (o.chipBudget !== undefined && isChip(c)) {   // the chip limit: highest-ranked chips first, until the room runs out
      const need = has(c.ticker) && o.tgtOf ? o.tgtOf(c, w) : w, avail = o.chipBudget - chipUsed;
      ct = Math.min(need, avail);
      if (ct < 2.5 - 1e-6 || (!has(c.ticker) && ct < w - 1e-6)) return;   // nothing under 2.5%; a new purchase is all or nothing
    }
    list.push(Object.assign({}, c, { w, chip_tgt: ct }));
    if (ct !== null) chipUsed += ct;
    used += w;
    secN[c.sector] = (secN[c.sector] || 0) + 1;
    secW[c.sector] = (secW[c.sector] || 0) + w;
  };
  const kept = [];
  const opps = [];
  pool.forEach((c) => take(has(c.ticker) ? kept : opps)(c));
  return { cap, per, secLim, kept, opps, used: Math.round(used * 10) / 10, secN, isUS, ok, chipUsed, twins, chipLeft: o.chipBudget === undefined ? null : o.chipBudget - chipUsed };
}

dash.calc('chips', {
  inputs: ['holdings', 'settings', 'scores', 'bestpf'],
  title: 'Chip companies in your portfolio',
  description: 'Chip companies (semiconductors) as a share of your whole portfolio: single shares, plus what’s inside your funds (each fund’s largest holdings from Yahoo Finance, so a floor; a chip-only fund such as SMH counts in full). Now, and after the Best portfolio. The plans keep it under your chip limit.',
  fn: (holdings, settings, scores, bestpf) => {
    const now = chipExposure((holdings || []).map((h) => ({ ticker: h.symbol, pct: h.weight, kind: h.kind })), scores);
    const b = { data: bestpf || [] };
    const after = b.data.length ? chipExposure(b.data.map((r) => ({ ticker: r.ticker, pct: r.hold_only ? Math.min(r.now_pct, HOLD_CEIL) : r.target_pct, kind: r.kind })), scores) : null;
    return [{ cap: chipCap(settings), now: now.total, now_direct: now.direct, now_funds: now.funds, now_parts: now.parts.slice(0, 6),
      after: after ? after.total : null, after_direct: after ? after.direct : null, after_funds: after ? after.funds : null, after_parts: after ? after.parts.slice(0, 6) : [] }];
  }
});

const HOLD_CEIL = 10;
function modelPortfolio(scores, ltmix, settings, total, held, withNew) {
  const r1 = (x) => Math.round(x * 10) / 10;
  const nowW = (t) => (held && held[t] ? Number(held[t].weight) || 0 : 0);
  const tgtOf = (c, w) => { const n = nowW(c.ticker); return n > w ? Math.min(n, HOLD_CEIL) : Math.max(2.5, n); };
  const mix0 = ltmix && ltmix.length ? ltmix : CORE_FUNDS.map((b) => ({ ticker: b.ticker, target_pct: b.world }));
  // the chip limit: what's left for chip shares after the chips inside the index funds and the other funds you keep
  const capC = chipCap(settings), idxShare = indexChipShare(mix0);
  const extraFunds = Object.values(held || {}).filter((h) => (h.kind === 'Core' || h.kind === 'Sector') && !CHIP_FUNDS[h.symbol] && !mix0.some((m) => m.ticker === h.symbol))
    .reduce((t, h) => t + (Math.min(Number(h.weight) || 0, HOLD_CEIL) * fundChip(h.symbol)) / 100, 0);
  const roomOf = (p) => Math.max(0, 100 - p.kept.reduce((t, c) => t + (c.chip_tgt !== null && c.chip_tgt !== undefined ? c.chip_tgt : tgtOf(c, c.w)), 0) - (withNew ? p.opps.reduce((t, c) => t + c.w, 0) : 0));
  let pk = pickShares(scores, settings, total, held, { webull: true, tgtOf });   // the rebalance happens in Webull
  const free = pk;
  for (let i = 0; i < 3; i++) pk = pickShares(scores, settings, total, held, { webull: true, tgtOf, chipBudget: Math.max(0, capC - idxShare * roomOf(pk) - extraFunds) });
  const chipFull = free.kept.concat(free.opps).filter(isChip).length > pk.kept.concat(pk.opps).filter(isChip).length
    || pk.kept.some((c) => c.chip_tgt !== null && c.chip_tgt < tgtOf(c, c.w) - 1e-6);
  // A share you own that still makes the cut keeps what it has (topped up to 2.5%), like any share you hold: selling
  // down a winner only because a new purchase would be smaller realises gains for nothing. Above HOLD_CEIL it's trimmed.
  const kept = pk.kept.map((c) => { const n = nowW(c.ticker), t0 = n > c.w ? Math.min(n, HOLD_CEIL) : Math.max(2.5, n);
    return Object.assign({}, c, { tgt: r1(c.chip_tgt !== null && c.chip_tgt !== undefined ? Math.min(t0, c.chip_tgt) : t0), chip_cut: c.chip_tgt !== null && c.chip_tgt < t0 - 1e-6, over: n > c.w }); });
  const keptPct = r1(kept.reduce((t, c) => t + c.tgt, 0));
  const newPct = withNew ? r1(pk.opps.reduce((t, c) => t + c.w, 0)) : 0;
  const room = Math.max(0, 100 - keptPct - newPct);
  const mix = ltmix && ltmix.length ? ltmix
    : CORE_FUNDS.map((b) => ({ ticker: b.ticker, name: b.name, target_pct: b.world, price: null, why: 'Its share of the world share market.' }));
  const lines = mix.map((m) => ({
    ticker: m.ticker, kind: 'Index fund', pct: r1((m.target_pct * room) / 100), core_pct: m.target_pct,
    price: m.price || (held && held[m.ticker] ? Number(held[m.ticker].price) || null : null), currency: 'USD', via: 'Webull DIY',
    why: m.name + ', ' + m.target_pct + '% of the core. ' + m.why + fundWhy(m.ticker, null)
  }));
  kept.forEach((c) => lines.push({
    ticker: c.ticker, kind: 'Share', pct: c.tgt, cap_pct: c.w, price: c.price, currency: c.currency, sector: c.sector, score: c.score,
    via: held && held[c.ticker] ? heldVia(held[c.ticker]) : c.buy_via === 'IBKR' ? 'IBKR' : pk.isUS(c) ? DIY_OR : EITHER, market: c.market,
    why: 'A share you own that still makes the cut: ' + c.band + ' (' + c.score + '/100), ' + c.sector + (pk.isUS(c) ? '' : ', listed ' + (LISTED[c.market] || 'in ' + c.market)) + '. '
      + (c.chip_cut ? 'Trim to ' + c.tgt + '%: chip companies are capped at ' + capC + '% of your portfolio, counting what’s inside your funds, and higher-ranked chip shares take the rest of that room.'
        : nowW(c.ticker) > HOLD_CEIL + 2 ? 'Trim to about ' + HOLD_CEIL + '%, not all of it: more than that in one share is a lot to lose if it falls; selling to ' + c.w + '% (the size of a new purchase) would realise gains for nothing.'
        : nowW(c.ticker) > c.w + 0.4 ? 'Hold, don’t add: above the ' + c.w + '% a new purchase would get, but no reason to sell. New money goes elsewhere, so its share falls over time.'
        : nowW(c.ticker) < 2.5 ? 'Top up to 2.5%, the smallest weighting a Webull DIY portfolio allows.' : nowW(c.ticker) < c.w - 0.4 ? 'Room to add up to ' + c.w + '% if you want.' : 'At its limit of ' + c.w + '%.')
      + reasonText(shareReasons(c, held && held[c.ticker], c.w))
  }));
  if (withNew) pk.opps.forEach((c) => lines.push({
    ticker: c.ticker, kind: 'Share', pct: c.w, cap_pct: c.w, price: c.price, currency: c.currency, sector: c.sector, score: c.score,
    via: c.buy_via === 'IBKR' ? 'IBKR' : pk.isUS(c) ? DIY_OR : EITHER, market: c.market, is_new: true,
    why: 'New pick: ' + c.band + ' (' + c.score + '/100), ' + c.sector + (pk.isUS(c) ? '' : ', listed ' + (LISTED[c.market] || 'in ' + c.market)) + '. Buy up to ' + c.w + '% with new money.' + reasonText(shareReasons(c, null, c.w))
  }));
  const diy = lines.filter((l) => isDiy(l.via)).reduce((t, l) => t + l.pct, 0);
  return { lines, kept, opps: pk.opps, keptPct, newPct, room: r1(room), cap: pk.cap, used: pk.used, secN: pk.secN, secLim: pk.secLim, diy, isUS: pk.isUS, ok: pk.ok, skipAsx: ((settings && settings[0]) || {}).skip_asx !== false,
    chipFull, chipCap: capC, chipLeft: Math.max(0, pk.chipLeft || 0), twins: pk.twins };
}


/* Plain-English reasons for and against a share, from its score parts and your position in it. */
function shareReasons(c, h, capPct) {
  const pro = [], con = [];
  if (!c) return { pro, con: ['not scored yet, so there is no evidence either way'] };
  if (c.quality >= 8) pro.push('strong, profitable business (quality ' + c.quality + '/10)');
  else if (c.quality <= 4) con.push('weak profits or balance sheet (quality ' + c.quality + '/10)');
  if (c.growth >= 8) pro.push('fast-growing earnings (growth ' + c.growth + '/10)');
  else if (c.growth <= 3) con.push('slow growth (' + c.growth + '/10)');
  if (c.value >= 8) pro.push('cheap for its earnings' + (c.fwd_pe ? ' (forward P/E ' + c.fwd_pe + ')' : ''));
  else if (c.value <= 3) con.push('expensive for its earnings' + (c.fwd_pe ? ' (forward P/E ' + c.fwd_pe + ')' : ''));
  if (c.fcf_yield != null) {
    if (c.fcf_yield >= 4) pro.push('strong free cash flow: ' + c.fcf_yield + '% of its market value a year');
    else if (c.fcf_yield < 1) con.push(c.fcf_yield < 0 ? 'spending more cash than it brings in (free cash flow ' + c.fcf_yield + '% of its value)' : 'little cash left after investment (free cash flow ' + c.fcf_yield + '% of its value), so earnings flatter it');
  }
  if (c.reinvest_pct != null && c.reinvest_pct >= 60) con.push('reinvests about ' + Math.round(c.reinvest_pct) + '% of its operating cash, a big bet that the spending pays off');
  if (c.upside >= 15) pro.push('analysts’ average target is ' + c.upside + '% above the price');
  else if (c.upside != null && c.upside < 0) con.push('trades above analysts’ average target');
  if (c.momentum >= 7) pro.push('price trending up');
  else if (c.momentum <= 3) con.push('price trend is weak' + (c.from_high != null ? ' (' + Math.abs(c.from_high) + '% below its high)' : ''));
  if (c.news >= 7) pro.push('recent news is positive');
  else if (c.news <= 3) con.push('recent news is negative');
  if (c.risk >= 7) pro.push('steadier price than most (risk ' + c.risk + '/10)');
  else if (c.risk <= 3) con.push('big price swings (risk ' + c.risk + '/10, where 10 is steadiest)');
  if (c.dip) pro.push('a quality share on a dip');
  const w = h ? Number(h.weight) || 0 : 0;
  if (capPct && w > capPct * 1.5) con.push('it is ' + w + '% of your money, ' + Math.round(w / capPct) + '× the ' + capPct + '% limit for one share');
  return { pro, con };
}
/* Sourced facts for the index and bond funds (fees and holdings from each fund's fact sheet; valuations as dated). */
const FUND_FACTS = {
  SPY: { pro: 'about 500 of the biggest US companies for a 0.09% yearly fee; the S&P 500’s forward P/E of 17.7 (FactSet, 5 Nov 2026) is below its 5- and 10-year averages (19.8 and 19.1)',
         con: 'the 10 largest companies are about 39% of the index, so it leans hard on big tech and AI' },
  VEA: { pro: 'about 3,700 companies in Europe, Japan, Canada, Australia and other developed markets for 0.03% a year; shares outside the US are priced at their lowest forward P/E in over 4 years (Janus Henderson, Nov 2026)',
         con: 'its currencies and economies differ from the US, and over long stretches it has trailed US shares' },
  VWO: { pro: 'about 6,000 companies in China, India, Taiwan, Brazil and other emerging markets for 0.06% a year; emerging markets trade at about 8.7 times forecast earnings against 17.4 for developed markets (MSCI, end Oct 2026)',
         con: 'bigger swings, weaker shareholder protections, and political risk including China–Taiwan tension' },
  BND: { pro: 'about 11,000 US government and investment-grade company bonds for 0.03% a year, with a 30-day yield of about 5.1% (Vanguard, Nov 2026); bonds usually hold up or rise when shares crash',
         con: 'its A$ value moves with the exchange rate, and it falls when interest rates rise (as in 2022)' }
};
const trackLine = (t) => (t ? 'Track record in A$ with dividends reinvested: ' + (t.ret10 != null ? t.ret10 + '% a year over 10 years' : t.ret_all + '% a year since ' + t.since)
  + (t.ret10_usd != null ? ' (' + t.ret10_usd + '% in US$)' : '') + '; worst 12 months ' + t.worst12 + '%; biggest fall ' + t.max_fall + '% (' + t.fall_from + ' to ' + t.fall_to + ')'
  + (t.recover_months != null ? ', back to its old high ' + t.recover_months + ' months after the peak.' : ', not yet back to that high.') : '');
const fundWhy = (tk, track) => {
  const f = FUND_FACTS[tk];
  const t = (track || []).find((x) => x.ticker === tk);
  return (t ? ' ' + trackLine(t) : '') + (f ? ' Why buy: ' + f.pro + '. Against: ' + f.con + '.' : '');
};

/* Month-by-month A$ returns from the month-end price table: funds converted from US$ at each month's exchange rate,
   cash earning the US 3-month bill yield of the month before. */
function monthlyAud(rows) {
  const out = [];
  for (let i = 1; i < (rows || []).length; i++) {
    const a = rows[i - 1], b = rows[i];
    const r = { month: b.month };
    ['SPY', 'VEA', 'VWO', 'BND'].forEach((k) => {
      r[k] = a[k] && b[k] && a.AUDUSD && b.AUDUSD ? (b[k] / b.AUDUSD) / (a[k] / a.AUDUSD) - 1 : null;
      r[k + '_usd'] = a[k] && b[k] ? b[k] / a[k] - 1 : null;
    });
    r.CASH = a.IRX != null ? a.IRX / 100 / 12 : null;
    out.push(r);
  }
  return out;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monName = (m) => (m ? MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : '');
/* Statistics of a value series (month-end values, oldest first, with their months). */
function trackStats(vals, months) {
  const n = vals.length - 1;
  if (n < 24) return null;
  const r1 = (x) => Math.round(x * 10) / 10;
  const ann = (k) => (n >= k ? r1((Math.pow(vals[n] / vals[n - k], 12 / k) - 1) * 100) : null);
  let peak = 0, worst = { dd: 0 }, rec = null;
  for (let i = 1; i <= n; i++) {
    if (vals[i] >= vals[peak]) peak = i;
    const dd = vals[i] / vals[peak] - 1;
    if (dd < worst.dd) worst = { dd, p: peak, t: i };
  }
  if (worst.p != null) for (let i = worst.t; i <= n; i++) if (vals[i] >= vals[worst.p]) { rec = i - worst.p; break; }
  const r12 = [];
  for (let i = 12; i <= n; i++) r12.push(vals[i] / vals[i - 12] - 1);
  const yrs = {};
  months.forEach((m, i) => { if (m.slice(5, 7) === '12') yrs[m.slice(0, 4)] = vals[i]; });
  const yk = Object.keys(yrs).sort();
  const cal = yk.slice(1).map((y, i) => ({ y, r: yrs[y] / yrs[yk[i]] - 1 }));
  const wy = cal.length ? cal.reduce((a, b) => (b.r < a.r ? b : a)) : null;
  return {
    since: monName(months[0]), through: monName(months[n]), years: r1(n / 12),
    ret_all: r1((Math.pow(vals[n] / vals[0], 12 / n) - 1) * 100), ret10: ann(120), ret5: ann(60), ret1: ann(12),
    worst12: r1(Math.min(...r12) * 100), best12: r1(Math.max(...r12) * 100), loss12_pct: Math.round((100 * r12.filter((x) => x < 0).length) / r12.length),
    worst_year: wy ? r1(wy.r * 100) : null, worst_year_y: wy ? wy.y : null,
    max_fall: r1(worst.dd * 100), fall_from: worst.p != null ? monName(months[worst.p]) : '', fall_to: worst.t != null ? monName(months[worst.t]) : '',
    recover_months: rec, grow10k: Math.round(10000 * vals[n] / vals[0])
  };
}
const valuesOf = (rets, start) => { const v = [start]; rets.forEach((r) => v.push(v[v.length - 1] * (1 + r))); return v; };

dash.calc('fundtrack', {
  inputs: ['fundmonthly'],
  title: 'Index and bond fund track records in A$',
  description: 'For SPY, VEA, VWO and BND: yearly return over 10 years and since the fund began, the worst 12 months, the worst calendar year, and the biggest fall from a high with how long it took to get back, all in A$ with dividends reinvested (converted from US$ at each month’s exchange rate), before tax. Month-end prices from Yahoo Finance.',
  fn: (rows) => {
    const m = monthlyAud(rows);
    return ['SPY', 'VEA', 'VWO', 'BND'].map((k) => {
      const i0 = m.findIndex((x) => x[k] != null);
      if (i0 < 0) return null;
      const part = m.slice(i0).filter((x) => x[k] != null);
      const months = [rows[rows.findIndex((r) => r.month === part[0].month) - 1].month].concat(part.map((x) => x.month));
      const st = trackStats(valuesOf(part.map((x) => x[k]), 1), months);
      const us = trackStats(valuesOf(part.map((x) => x[k + '_usd']), 1), months);
      return st ? Object.assign({ ticker: k, ret10_usd: us ? us.ret10 : null }, st) : null;
    }).filter(Boolean);
  }
});

dash.calc('mixtrack', {
  inputs: ['mixpf', 'fundmonthly'],
  title: 'How each model mix would have done since 2007, in A$',
  description: 'Each mix’s current targets run month by month from the first month all four funds traded (VEA, the youngest, began in July 2007), so the 2008–09 crash, the 2020 COVID fall and 2022 are all included. In A$, dividends reinvested, rebalanced back to target every January, before tax and fees beyond the funds’ own. Single shares are stood in for by SPY, because testing today’s picks on the past would flatter them (they score well partly because of how they did). The offset/cash part earns the US 3-month bill rate, a cautious stand-in for Australian cash and offset rates, which were mostly higher. All-SPY is shown for comparison.',
  fn: (mix, rows) => {
    const m = monthlyAud(rows);
    const i0 = m.findIndex((x) => ['SPY', 'VEA', 'VWO', 'BND', 'CASH'].every((k) => x[k] != null));
    if (i0 < 0 || !mix || !mix.length) return [];
    const part = m.slice(i0).filter((x) => ['SPY', 'VEA', 'VWO', 'BND', 'CASH'].every((k) => x[k] != null));
    const months = [rows[rows.findIndex((r) => r.month === part[0].month) - 1].month].concat(part.map((x) => x.month));
    const bucket = (r) => (r.kind === 'Index fund' ? r.ticker : r.kind === 'Share' ? 'SPY' : r.ticker === 'BND' ? 'BND' : 'CASH');
    const mixes = {};
    mix.forEach((r) => { const k = r.mix; mixes[k] = mixes[k] || { name: r.mix_name, w: {} }; const b = bucket(r); mixes[k].w[b] = (mixes[k].w[b] || 0) + r.target_pct / 100; });
    mixes.X = { name: 'All in SPY', w: { SPY: 1 } };
    return Object.entries(mixes).map(([key, M]) => {
      let hold = Object.assign({}, M.w), v = [1];
      part.forEach((x, i) => {
        if (i > 0 && x.month.slice(5, 7) === '01') { const tot = Object.values(hold).reduce((a, b) => a + b, 0); hold = {}; Object.entries(M.w).forEach(([k, w]) => { hold[k] = w * tot; }); }
        Object.keys(hold).forEach((k) => { hold[k] *= 1 + x[k]; });
        v.push(Object.values(hold).reduce((a, b) => a + b, 0));
      });
      const st = trackStats(v, months);
      const path = v.map((x, i) => [months[i], Math.round(x * 10000)]);
      return st ? Object.assign({ key, name: M.name, path, weights: Object.entries(M.w).map(([k, w]) => k + ' ' + Math.round(w * 1000) / 10 + '%').join(', ') }, st) : null;
    }).filter(Boolean);
  }
});

const reasonText = (r) => (r.pro.length ? ' Why buy: ' + r.pro.join('; ') + '.' : '') + (r.con.length ? ' Against: ' + r.con.join('; ') + '.' : '');

/* What to do with something you own that isn't in the target mix. Selling is only suggested for a real reason (an ASX share you chose to drop, or a score
   below the 45 review line); otherwise: hold it, stop adding, and let new money shrink it, so there is no tax bill or trading cost just to tidy up. */
function heldFate(h, c, m, capPct, ceil) {
  const pl = Number(h.pl_aud);
  const plTxt = isFinite(pl) && pl ? (pl < 0 ? ' Selling now would realise a loss of ' + fmtAud(-pl) + ' (usable against future gains).' : ' Selling now would make a taxable gain of about ' + fmtAud(pl) + '.') : '';
  const small = (Number(h.weight) || 0) < 2.5;
  const smallWhy = 'Sell: it’s under 2.5%, the smallest weighting a Webull DIY portfolio allows, and it isn’t in the mix, so topping it up would add to something the plan doesn’t want.';
  if (small && !(c && c.score >= 60 && c.quality >= 6 && !(c.market === 'ASX' && m.skipAsx))) return { action: 'Sell', why: smallWhy + (c ? reasonText(shareReasons(c, h, capPct)) : '') + plTxt };
  if (h.kind === 'Core') return { action: 'Hold', hold_only: true, why: 'Hold, don’t add: it covers the same markets as SPY, VEA and VWO, so it already does the core’s job. New money goes to those three instead.' + plTxt };
  if (h.kind === 'Sector') return { action: 'Hold', hold_only: true, why: 'Hold, don’t add: a one-industry fund that overlaps your shares and SPY (e.g. Nvidia, Broadcom, TSMC). Against: a single-industry bet the long-term forecasts don’t support; it falls hard when that industry does.' + plTxt };
  if (c && c.market === 'ASX' && m.skipAsx) return { action: 'Sell', why: 'Sell: you chose not to invest in ASX-listed shares.' + plTxt };
  if (c && c.score < 45) return { action: 'Sell', why: 'Sell: its score of ' + c.score + '/100 is below the 45 review line.' + reasonText(shareReasons(c, h, capPct)) + plTxt };
  const r = shareReasons(c, h, capPct);
  const wt = Number(h.weight) || 0;
  if (ceil && wt > ceil + 2) return { action: 'Trim', target: ceil, why: 'Trim to about ' + ceil + '%, not all of it: ' + (c ? c.band + ' (' + c.score + '/100), so it stays, but ' : '') + wt + '% in one share is far more than this mix should carry; if it fell 50%, you’d lose ' + Math.round(wt / 2) + '% of everything.' + reasonText(r) + plTxt + ' You can trim in steps over a few months.' };
  const left = !c ? 'not scored yet' : m && m.twins && m.twins[c.ticker] ? 'it has moved almost in step with ' + m.twins[c.ticker].with + ' (correlation ' + m.twins[c.ticker].r + ' over 2 years), which the plan holds instead'
    : c.score < 60 ? 'its score of ' + c.score + '/100 is under the 60 needed for new money'
    : c.quality < 6 ? 'its quality score is under 6' : 'higher-scored shares fill this mix’s places in ' + (c.sector || 'its sector');
  return { action: 'Hold', hold_only: true, why: 'Hold, don’t add: ' + left + ', but that’s no reason to sell.' + reasonText(r) + ' New money goes elsewhere, so its share falls over time.' + plTxt };
}
const fmtAud = (x) => 'A$' + Math.round(x).toLocaleString('en-AU');

const leftOutWhy = (h, c, m) => (h.kind === 'Core' ? 'Sell into the core: SPY, VEA and VWO cover the same markets, with the forecast lean.'
  : h.kind === 'Sector' ? 'Sell into the core: a one-industry fund is a bet the long-term forecasts don’t support.'
  : !c ? 'Sell into the core: not scored yet.'
  : c.score < 60 ? 'Sell into the core: its score of ' + c.score + '/100 is below 60.'
  : c.quality < 6 ? 'Sell into the core: its quality score of ' + c.quality + ' is below 6.'
  : c.market === 'ASX' && m.skipAsx ? 'Sell into the core: you chose not to invest in ASX-listed shares.'
  : !m.ok(c) ? 'Sell into the core: it can’t be bought at this size.'
  : m.twins && m.twins[c.ticker] ? 'Sell into the core: it has moved almost in step with ' + m.twins[c.ticker].with + ' (correlation ' + m.twins[c.ticker].r + ' over 2 years of weekly prices), which ranks higher; owning both adds risk without adding variety.'
  : m.chipFull && isChip(c) && m.ok(c) ? 'Sell into the core: chip companies are already at your ' + m.chipCap + '% limit, counting what’s inside your funds; higher-ranked chip shares take that room.'
  : (m.secN[c.sector] || 0) >= 4 ? 'Sell into the core: ' + c.sector + ' already has 4 higher-scored shares (' + m.kept.concat(m.opps).filter((x) => x.sector === c.sector).sort((a, b) => b.score - a.score).map((x) => x.ticker).join(', ') + ').'
  : 'Sell into the core: higher-scored shares fill the ' + m.secLim + '% sector limit or the ' + m.cap + '% limit for shares.');

dash.calc('bestpf', {
  inputs: ['scores', 'holdings', 'summary', 'settings', 'ltmix'],
  title: 'Recommended portfolio: the long-term mix and how to get there',
  description: 'The core is the forecast-based mix of three index funds: SPY (US), VEA (other developed markets) and VWO (emerging markets). Shares are ranked by score (60 or more, with a quality score of 6 or more), with a 5-point head start for shares you own so near-ties don’t cause selling, at up to 3.5% each for Top rated and 2.5% for Good, at most 4 shares and 20% per sector, and at most 35% in shares altogether. Shares you own that make the cut stay, the best shares you don’t own fill the remaining places (the same list as Opportunities), and the core fills the rest. Anything else you own is held with no new money rather than sold, unless it is ASX-listed (you chose to leave the ASX out) or scores under 45; a share above 10% of your money is trimmed to 10%. Each row lists reasons to buy and reasons against, from the score parts. Only shares Webull can buy (the US, Hong Kong and China A-shares) go into these plans, since the rebalancing happens in Webull; shares only IBKR offers (Japan, Korea, Taiwan, Europe, the UK, Canada, Singapore) appear under Opportunities instead.',
  fn: (scores, holdings, summary, settings, ltmix) => {
    const sm = (summary && summary[0]) || {};
    const T = Number(sm.total_aud) || 0;
    const byH = {};
    (holdings || []).forEach((h) => { byH[h.symbol] = h; });
    const m = modelPortfolio(scores, ltmix, settings, T, byH, true);
    const w = (sym) => (byH[sym] ? Number(byH[sym].weight) || 0 : 0);
    const r1 = (x) => Math.round(x * 10) / 10;
    const rows = m.lines.map((l) => {
      const now = w(l.ticker);
      const d = l.pct - now;
      return {
        ticker: l.ticker, kind: l.kind, now_pct: r1(now), target_pct: l.pct, change_aud: T ? Math.round((d / 100) * T) : null,
        action: d >= 0.5 ? 'Buy' : d <= -0.5 ? 'Trim' : 'Hold', why: l.why, via: l.via,
        diy_pct: isDiy(l.via) && m.diy ? r1((l.pct / m.diy) * 100) : null, kept_pct: m.keptPct, new_pct: m.newPct, is_new: !!l.is_new, core_room: m.room
      };
    });
    const scOf = (t) => (scores || []).find((x) => x.ticker === t);
    const chipFate = {};
    let chipLeft = m.chipLeft;
    (holdings || []).filter((h) => !rows.find((r) => r.ticker === h.symbol) && (CHIP_FUNDS[h.symbol] || (h.kind !== 'Core' && isChip(scOf(h.symbol) || h))))
      .map((h) => { const c = scOf(h.symbol); return { h, c, prio: CHIP_FUNDS[h.symbol] || !c || c.score < 60 || c.quality < 6 ? -1 : c.score + 5 }; })
      .sort((a, b) => b.prio - a.prio || (b.h.weight || 0) - (a.h.weight || 0))
      .forEach(({ h, c, prio }) => {
        const want = Math.min(Number(h.weight) || 0, HOLD_CEIL);
        const pl = Number(h.pl_aud);
        const plTxt = isFinite(pl) && pl ? (pl < 0 ? ' Selling realises a loss of about ' + fmtAud(-pl) + ', usable against gains.' : ' Selling makes a taxable gain of about ' + fmtAud(pl) + '.') : '';
        const over = 'chip companies are capped at ' + m.chipCap + '% of your portfolio, counting what’s inside your funds';
        if (prio >= 0 && chipLeft >= want - 1e-6) { chipLeft -= want; return; }   // fits: the usual rules decide
        if (prio >= 0 && chipLeft >= 2.5) { chipFate[h.symbol] = { action: 'Trim', target: r1(chipLeft), why: 'Trim to ' + r1(chipLeft) + '%: ' + over + ', and higher-ranked chip shares take the rest.' + plTxt }; chipLeft = 0; return; }
        chipFate[h.symbol] = { action: 'Sell', target: 0, why: 'Sell: ' + over + '. ' + (CHIP_FUNDS[h.symbol] ? 'It’s a chip-only fund that repeats the chip shares already in the plan.'
          : c && c.quality < 6 ? 'Its quality score of ' + c.quality + ' is under the 6 the plan needs.' : 'Higher-ranked chip shares take that room.') + plTxt };
      });
    (holdings || []).slice().sort((a, b) => (b.weight || 0) - (a.weight || 0)).forEach((h) => {
      if (rows.find((r) => r.ticker === h.symbol)) return;
      const c = scOf(h.symbol);
      const f = chipFate[h.symbol] || heldFate(h, c, m, 3.5, HOLD_CEIL);
      rows.push({
        ticker: h.symbol, kind: h.kind === 'Core' ? 'Index fund' : h.kind === 'Sector' ? 'Sector fund' : 'Share', now_pct: r1(w(h.symbol)),
        target_pct: f.hold_only ? 2.5 : f.target || 0, hold_only: !!f.hold_only, held_extra: true,
        change_aud: f.hold_only ? null : T ? -Math.round(f.target ? ((w(h.symbol) - f.target) / 100) * T : Number(h.value_aud) || 0) : null, action: f.action,
        why: f.why + (f.hold_only && h.account === 'Webull' ? ' In the DIY portfolio, set its weighting to 2.5%, the minimum, so it gets almost no new money.' : ''), via: heldVia(h), diy_pct: null, kept_pct: m.keptPct, core_room: m.room
      });
    });
    // A share worth keeping but under the DIY minimum is topped up to 2.5% rather than sold.
    rows.filter((r) => r.held_extra && r.hold_only && r.now_pct < r.target_pct).forEach((r) => {
      r.hold_only = false; r.action = 'Buy'; r.change_aud = T ? Math.round(((r.target_pct - r.now_pct) / 100) * T) : null;
      r.why = r.why.replace(/^Hold, don’t add: /, 'Top up to 2.5%, the smallest weighting a Webull DIY portfolio allows, then leave it: ').replace(/ New money goes elsewhere, so its share falls over time\.| In the DIY portfolio, set its weighting to 2\.5%, the minimum, so it gets almost no new money\./g, '');
    });
    // Held extras (2.5% minimums and part-trims) take room from the index funds, so the targets still add up to 100%.
    const extra = rows.filter((r) => r.held_extra).reduce((t, r) => t + r.target_pct, 0);
    const idxRows = rows.filter((r) => r.kind === 'Index fund' && !r.held_extra);
    const idxSum = idxRows.reduce((t, r) => t + r.target_pct, 0);
    if (extra && idxSum > 0) {
      const k = Math.max(0, idxSum - extra) / idxSum;
      idxRows.forEach((r) => {
        r.target_pct = r1(Math.max(2.5, r.target_pct * k));
        const d = r.target_pct - r.now_pct;
        r.change_aud = T ? Math.round((d / 100) * T) : null;
        r.action = d >= 0.5 ? 'Buy' : d <= -0.5 ? 'Hold' : 'Hold';
        if (d <= -0.5) { r.hold_only = true; r.why += ' Above its target: don’t sell, just send new money to the other parts.'; r.change_aud = null; }
      });
      rows.forEach((r) => { r.core_room = r1(idxRows.reduce((t, x) => t + x.target_pct, 0)); });
    }
    const diy = rows.filter((r) => isDiy(r.via) && r.target_pct > 0).reduce((t, r) => t + r.target_pct, 0);
    rows.forEach((r) => { r.diy_pct = isDiy(r.via) && r.target_pct > 0 && diy ? r1((r.target_pct / diy) * 100) : null; });
    return rows;
  }
});

/* Three ready-made mixes (aggressive, medium, safer), each as a holding-by-holding target with the change from what you own. */
const MIXES = [
  { key: 'A', name: 'Aggressive', shares: 35, radar: 5, safe: [], per: 3.5, perSector: 4, strict: false, ceil: 10 },
  { key: 'M', name: 'Medium', shares: 15, radar: 0, safe: [['Offset', 20]], per: 3, perSector: 1, strict: false, ceil: 5 },
  { key: 'S', name: 'Safer', shares: 10, radar: 0, safe: [['Offset', 40]], per: 3, perSector: 1, strict: true, ceil: 5 }
];
dash.calc('mixpf', {
  inputs: ['scores', 'settings', 'ltmix', 'fundtrack'],
  title: 'Three model portfolios, holding by holding',
  description: 'Model portfolios that ignore what you own, so anyone starting from cash would build the same thing. For each mix (aggressive, medium, safer): the index part split across SPY, VEA and VWO in the forecast-based proportions; single shares from this week’s scores with no head start for anything you own (at least 60/100 and a quality score of 6 or more; the medium mix takes one share per sector; the safer mix only shares with a quality score of 7 or more and a risk score of 6 or more); and safe money in a home-loan offset or savings account plus BND (US bonds). Every holding is at least 2.5%, the smallest weighting a Webull DIY portfolio allows. ASX-listed shares are left out unless you turn that off. Only shares Webull can buy (the US, Hong Kong and China A-shares) go into these plans, since the rebalancing happens in Webull; shares only IBKR offers (Japan, Korea, Taiwan, Europe, the UK, Canada, Singapore) appear under Opportunities instead.',
  fn: (scores, settings, ltmix, track) => {
    const T = 50000;   // a model portfolio of A$50k, so minimum purchase sizes are judged the same way for everyone
    const r1 = (x) => Math.round(x * 10) / 10;
    const MIN = 2.5;
    const mix = ltmix && ltmix.length ? ltmix : CORE_FUNDS.map((b) => ({ ticker: b.ticker, name: b.name, target_pct: b.world, why: '' }));
    const out = [];
    MIXES.forEach((M) => {
      const idxPart = 100 - M.shares - M.radar - M.safe.reduce((t, x) => t + x[1], 0);
      const pk = pickShares(scores, settings, T, {}, { set: { core_pct: 100 - M.shares, radar_pct: 0, max_stock_pct: M.per }, perSector: M.perSector, strict: M.strict, webull: true,
        chipBudget: Math.max(0, chipCap(settings) - idxPart * indexChipShare(ltmix)) });
      const picks = pk.opps.slice().sort((a, b) => b.score - a.score);
      const shPct = r1(picks.reduce((t, c) => t + Math.max(MIN, c.w), 0));
      const safePct = M.safe.reduce((t, x) => t + x[1], 0);
      const idx = r1(100 - shPct - M.radar - safePct);
      // Split the index part by the forecast weights, with no fund under the DIY minimum; the largest fund absorbs rounding.
      let parts = mix.map((m) => ({ m, t: Math.max(MIN, r1((m.target_pct * idx) / 100)) }));
      const big = parts.reduce((a, b) => (b.t > a.t ? b : a), parts[0]);
      big.t = r1(big.t + idx - parts.reduce((t, x) => t + x.t, 0));
      const rows = [];
      const add = (r) => rows.push(Object.assign({ mix: M.key, mix_name: M.name, per10k: Math.round(r.target_pct * 100) }, r));
      parts.forEach(({ m, t }) => add({ ticker: m.ticker, kind: 'Index fund', target_pct: t,
        why: m.name + ', ' + m.target_pct + '% of the index part. Buy in Webull DIY.' + fundWhy(m.ticker, track) }));
      picks.forEach((c) => add({ ticker: c.ticker, kind: 'Share', target_pct: Math.max(MIN, c.w), sector: c.sector, score: c.score,
        why: c.band + ' (' + c.score + '/100), ' + c.sector + (pk.isUS(c) ? '' : ', listed ' + (LISTED[c.market] || 'in ' + c.market)) + '. Buy in ' + (c.buy_via === 'IBKR' ? 'IBKR' : pk.isUS(c) ? 'Webull DIY or IBKR' : 'Webull or IBKR') + '.' + reasonText(shareReasons(c, null, c.w)) }));
      if (M.radar) add({ ticker: 'Radar ideas', kind: 'Radar', target_pct: M.radar, why: 'Small short-term ideas from the Radar tab, bought outside the DIY portfolio (in Webull or IBKR); keep as cash until one comes up.' });
      M.safe.forEach(([t, p]) => add({ ticker: t, kind: 'Safe', target_pct: p,
        why: t === 'BND' ? 'Vanguard Total Bond Market fund (US bonds). Buy in Webull DIY.' + fundWhy('BND', track)
          : 'Money kept in a home-loan offset or high-interest savings account, outside your brokers. Why buy: no risk and no currency swings, and an offset saves your loan rate tax-free (about 6.7% on an average variable loan). It replaces US bonds (BND) here because in A$ they are not safe: BND fell 33% between 2009 and 2011 purely because the A$ rose. Against: no growth beyond that rate.' }));
      rows.forEach((r) => { r.index_pct = idx; r.shares_pct = shPct; r.safe_pct = safePct; r.radar_pct = M.radar; r.n_diy = rows.filter((x) => x.kind === 'Index fund' || (x.kind === 'Share' && /DIY/.test(x.why)) || x.ticker === 'BND').length; out.push(r); });
    });
    return out;
  }
});

/* Forecasts for each mix: the long-term forecasters' expected returns for each market, combined with how much each
   fund has swung (and moved together) in A$ since 2007, give a likely range of outcomes. */
const BND_YIELD = 5.06;   // Vanguard, 30-day SEC yield, 19 Nov 2026: a bond fund's return over the next decade starts from its yield
const normCdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
dash.calc('outlook', {
  inputs: ['mixpf', 'fundmonthly', 'forecasts', 'markets', 'settings'],
  title: 'What each mix might return: forecasts and likely range',
  description: 'Expected return for each mix from the three long-term forecasters (J.P. Morgan, Vanguard, GMO): their yearly figure for US, other developed and emerging-market shares (GMO’s after-inflation figures plus 2.5% inflation), allowing for price moves since each forecast, with single shares counted as US shares and the offset at your home-loan rate (tax-free) or 4.85% if you haven’t set one. The range around it comes from how much each fund actually swung, and how they moved together, month by month in A$ since 2007. Outcomes are worked out as a log-normal spread around the middle forecast: a model, not a promise. Real markets have fatter tails than this, so the backtest’s worst falls are the better guide to bad years.',
  fn: (mix, rows, forecasts, markets, settings) => {
    const s = (settings && settings[0]) || {};
    const r1 = (x) => Math.round(x * 10) / 10;
    const num = (x) => (x === null || x === undefined || x === '' || isNaN(Number(x)) ? null : Number(x));
    const live = {};
    (markets || []).forEach((q) => { live[q.symbol] = num(q.price); });
    const cashRate = num(s.loan_rate) || 4.85;
    const F = (forecasts || []).filter((f) => f && f.house);
    const exp = F.map((f) => {
      const real = /after inflation/i.test(String(f.basis || ''));
      const yrs = num(f.years) || 10;
      const o = { house: f.house };
      [['us', 'SPY'], ['dev', 'VEA'], ['em', 'VWO']].forEach(([k, t]) => {
        const v = num(f[k]);
        const p0 = num(f['px_' + k]), p1 = live[t];
        o[t] = v === null ? null : v + (real ? 2.5 : 0) + (p0 && p1 ? (-Math.log(p1 / p0) / yrs) * 100 : 0);
      });
      o.BND = BND_YIELD; o.CASH = cashRate;
      return o;
    });
    // monthly A$ returns since all four funds traded, for the swings and how they move together
    const m = monthlyAud(rows).filter((x) => ['SPY', 'VEA', 'VWO', 'BND'].every((k) => x[k] != null));
    const K = ['SPY', 'VEA', 'VWO', 'BND'];
    const mean = {}, cov = {};
    K.forEach((a) => { mean[a] = m.reduce((t, x) => t + x[a], 0) / (m.length || 1); });
    K.forEach((a) => K.forEach((b) => { cov[a + b] = m.reduce((t, x) => t + (x[a] - mean[a]) * (x[b] - mean[b]), 0) / Math.max(1, m.length - 1) * 12; }));
    const bucket = (r) => (r.kind === 'Index fund' ? r.ticker : r.kind === 'Share' ? 'SPY' : r.ticker === 'BND' ? 'BND' : 'CASH');
    const W = {};
    (mix || []).forEach((r) => { W[r.mix] = W[r.mix] || { name: r.mix_name, w: {} }; const b = bucket(r); W[r.mix].w[b] = (W[r.mix].w[b] || 0) + r.target_pct / 100; });
    if (!m.length || !exp.length) return [];
    return Object.entries(W).map(([key, M]) => {
      const per = exp.map((e) => ({ house: e.house, r: Object.entries(M.w).reduce((t, [b, w]) => t + w * (e[b] != null ? e[b] : 0), 0) }));
      const rs = per.map((p) => p.r).sort((a, b) => a - b);
      const mid = rs.length % 2 ? rs[(rs.length - 1) / 2] : (rs[rs.length / 2 - 1] + rs[rs.length / 2]) / 2;
      let v2 = 0;
      K.forEach((a) => K.forEach((b) => { v2 += (M.w[a] || 0) * (M.w[b] || 0) * cov[a + b]; }));
      const sd = Math.sqrt(Math.max(v2, 0));                 // yearly swing of the mix, as a fraction
      const mu = Math.log(1 + mid / 100);                    // middle forecast, compounded
      const sl = Math.sqrt(Math.log(1 + sd * sd / Math.pow(1 + mid / 100, 2)));   // log-scale swing
      const q = (n, z) => Math.round(10000 * Math.exp(n * mu + z * sl * Math.sqrt(n)));
      const loss = (n) => Math.round(100 * normCdf(-n * mu / (sl * Math.sqrt(n))));
      const path = []; for (let n = 0; n <= 10; n++) path.push([n, q(n, -1.2816), q(n, 0), q(n, 1.2816)]);
      return {
        key, name: M.name, exp_mid: r1(mid), exp_low: r1(rs[0]), exp_high: r1(rs[rs.length - 1]),
        by_house: per.map((p) => p.house + ' ' + r1(p.r) + '%').join(', '), swing: r1(sd * 100),
        bad_year: r1((Math.exp(mu - 1.645 * sl) - 1) * 100), good_year: r1((Math.exp(mu + 1.645 * sl) - 1) * 100),
        loss_1y: loss(1), loss_5y: loss(5), loss_10y: loss(10),
        y5_low: q(5, -1.2816), y5_mid: q(5, 0), y5_high: q(5, 1.2816),
        y10_low: q(10, -1.2816), y10_mid: q(10, 0), y10_high: q(10, 1.2816), path, cash_rate: cashRate
      };
    });
  }
});

/* ---------- Portfolio simulator: a score, the likely range over 3-10 years, and stress tests for any mix ----------
   Expected returns: the three long-term forecasters' figures for US, other developed and emerging shares (as in the
   forecast section); a single share is expected to earn the cash rate plus its beta times its market's extra return,
   so no share is assumed to beat its market. Swings: the funds' monthly A$ history since 2007 (how SPY, VEA, VWO and
   BND move together), plus each share's own swings from 2 years of weekly prices beyond what its market explains.
   Ranges: 3,000 simulated paths of monthly returns, with your monthly addition. Stress tests: each holding through
   real past crashes (funds' actual A$ returns; shares as their beta times their market), plus a chip crash and a
   jump in the A$. */
const SIM_BROAD = { SPY: { SPY: 1 }, VOO: { SPY: 1 }, IVV: { SPY: 1 }, VTI: { SPY: 1 }, VEA: { VEA: 1 }, VWO: { VWO: 1 }, EMXC: { VWO: 1 }, IEMG: { VWO: 1 },
  VT: { SPY: 0.63, VEA: 0.27, VWO: 0.10 }, BND: { BND: 1 }, CASH: { CASH: 1 }, OFFSET: { CASH: 1 } };
const SIM_STRESS = [
  ['Global financial crisis', '2007-11', '2009-02', 'Nov 2007 to Feb 2009'],
  ['European debt crisis', '2011-05', '2011-09', 'May to Sep 2011'],
  ['Covid crash', '2020-02', '2020-03', 'Feb to Mar 2020'],
  ['2022 interest-rate rises', '2022-01', '2022-09', 'Jan to Sep 2022']
];
const AI_HW_RE = /computer hardware|communication equipment|electronic components/i;
function parseMix(text) {   // "SPY 35.1, VEA 23; TSM 3.5" (commas, semicolons or new lines)
  const out = [];
  String(text || '').split(/[,;\n]+/).forEach((p) => {
    const m = p.trim().match(/^([A-Za-z0-9.\-]+)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?$/);
    if (m && Number(m[2]) > 0) out.push({ ticker: m[1].toUpperCase(), pct: Number(m[2]) });
  });
  return out;
}
function simPreset(key) {   // the mix behind each preset button, as [{ticker, pct}]
  const D = (n) => { const d = dash.data(n); return d && d.status === 'ok' ? d.data : []; };
  const r1 = (x) => Math.round(x * 10) / 10;
  if (key === 'now') {
    const sm = D('summary')[0] || {}, h = D('holdings');
    const out = h.filter((x) => x.weight > 0).map((x) => ({ ticker: x.symbol, pct: r1(x.weight) }));
    if (sm.total_aud && sm.cash_aud) out.push({ ticker: 'CASH', pct: r1((sm.cash_aud / sm.total_aud) * 100) });
    return out;
  }
  if (key === 'best') return D('bestpf').filter((x) => x.target_pct > 0 || x.hold_only).map((x) => ({ ticker: x.ticker, pct: x.hold_only ? Math.min(x.now_pct, 10) : x.target_pct }));
  if (['A', 'M', 'S'].includes(key)) return D('mixpf').filter((x) => x.mix === key).map((x) => ({ ticker: x.kind === 'Radar' ? 'SPY' : x.kind === 'Safe' ? 'CASH' : x.ticker, pct: x.target_pct }));
  return [];
}
/* What a mix is missing, and changes that lift its score: each change is scored with the same rules as the mix itself.
   Changes tried: swap a share for a high-scoring one that isn't chips or AI hardware and isn't a near-twin of the others
   (same %, so the 2.5% minimum holds; US-listed, so it fits the Webull DIY), sell a share into the index funds, trim a
   share over 5%, or hold 5-10% in bonds. The best change is taken, then the best on top of that, up to three. */
function simAdvice(mix0, E0, evalMix, ctx) {
  const r1 = (x) => Math.round(x * 10) / 10, r0 = (x) => Math.round(x);
  const sum = (mx) => mx.reduce((u, x) => u + x.pct, 0);
  const norm = (mx) => { const s = sum(mx); return mx.filter((x) => x.pct > 0.001).map((x) => ({ ticker: x.ticker, pct: (x.pct / s) * 100 })); };
  const isShare = (t) => !SIM_BROAD[t];
  const coreF = (mx) => mx.filter((x) => SIM_BROAD[x.ticker] && !['CASH', 'OFFSET', 'BND'].includes(x.ticker));
  const toFunds = (mx, pct) => {   // add (or take, if negative) pct across the share index funds in proportion
    const f = coreF(mx), fs = sum(f);
    if (!fs) return pct > 0 ? mx.concat([{ ticker: 'VT', pct }]) : null;
    if (pct < 0 && fs + pct < 0) return null;
    return mx.map((x) => (f.includes(x) ? { ticker: x.ticker, pct: x.pct + (pct * x.pct) / fs } : x));
  };
  const sc = ctx.sc, nm = (t) => (sc[t] && sc[t].name) || t;
  const pool = (ctx.scores || []).filter((c) => c.market === 'US' && c.buy_via !== 'IBKR' && c.score >= 60 && !(c.quality < 6) && !c.low_data
    && !isChip(c) && !AI_HW_RE.test(c.industry || '') && ctx.ph[c.ticker]);
  const candFor = (mx, out) => {
    const tick = new Set(mx.map((x) => x.ticker)), secs = {};
    mx.forEach((x) => { const c = sc[x.ticker]; if (c && isShare(x.ticker) && x.ticker !== out) secs[c.sector] = (secs[c.sector] || 0) + 1; });
    return pool.filter((c) => !tick.has(c.ticker) && !mx.some((x) => x.ticker !== out && isShare(x.ticker) && (corrOf(c.ticker, x.ticker) || 0) > TWIN_R))
      .map((c) => ({ c, rank: c.score + (secs[c.sector] ? -3 * secs[c.sector] : 6) }))   // a sector the mix lacks comes first
      .sort((a, b) => b.rank - a.rank).slice(0, 6).map((q) => q.c);
  };
  const moves = (mx) => {
    const out = [];
    mx.filter((x) => isShare(x.ticker)).forEach((x) => {
      const p = r1(x.pct);
      candFor(mx, x.ticker).forEach((c) => out.push({ kind: 'swap', from: x.ticker, to: c.ticker,
        text: 'Swap ' + x.ticker + ' (' + p + '%) for ' + c.ticker + ' (' + c.name + ', score ' + c.score + ', ' + (c.sector || 'no sector') + ')',
        mx: mx.map((y) => (y === x ? { ticker: c.ticker, pct: y.pct } : y)) }));
      const d = toFunds(mx.filter((y) => y !== x), x.pct);
      if (d) out.push({ kind: 'drop', from: x.ticker, text: 'Move ' + x.ticker + '’s ' + p + '% into the index funds', mx: d });
      if (x.pct > 5.05) {
        const t = toFunds(mx.map((y) => (y === x ? { ticker: y.ticker, pct: 5 } : y)), x.pct - 5);
        if (t) out.push({ kind: 'trim', from: x.ticker, text: 'Trim ' + x.ticker + ' to 5% (the rest into the index funds)', mx: t });
      }
    });
    const b0 = (mx.find((x) => x.ticker === 'BND') || {}).pct || 0;
    [5, 10].forEach((p) => {
      if (b0 >= p - 0.01) return;
      const t = toFunds(mx.filter((x) => x.ticker !== 'BND'), -(p - b0));
      if (t) out.push({ kind: 'bonds', from: 'BND', text: 'Hold ' + p + '% in bonds (BND, a US bond fund in Webull), taken from the index funds', mx: t.concat([{ ticker: 'BND', pct: p }]) });
    });
    const o0 = (mx.find((x) => x.ticker === 'OFFSET') || {}).pct || 0;
    if (o0 < 9.99) {   // the safe money the model mixes use: steadier than US bonds in A$, but no help from a falling A$ in a crash
      const t = toFunds(mx.filter((x) => x.ticker !== 'OFFSET'), -(10 - o0));
      if (t) out.push({ kind: 'offset', from: 'OFFSET', text: 'Keep 10% in your home-loan offset instead of the index funds (outside Webull)', mx: t.concat([{ ticker: 'OFFSET', pct: 10 }]) });
    }
    return out;
  };
  let cur = mix0, curScore = E0.total, curE = E0;
  const steps = [], first = [];
  for (let step = 0; step < 3; step++) {
    let best = null;
    moves(cur).forEach((mv) => {
      const e = evalMix(norm(mv.mx));
      mv.score = e.total; mv.e = e;
      if (step === 0) first.push(mv);
      if (!best || e.total > best.score + 1e-9 || (Math.abs(e.total - best.score) < 1e-9 && mv.kind === 'swap' && best.kind !== 'swap')) best = mv;
    });
    if (!best || best.score < curScore + 0.05) break;
    steps.push({ text: best.text, before: curScore, after: best.score });
    cur = norm(best.mx); curScore = best.score; curE = best.e;
    if (curScore >= 9.6) break;
  }
  // the best single change for each holding (and for bonds), best first
  const byFrom = {};
  first.filter((mv) => mv.score > E0.total + 0.04).forEach((mv) => { if (!byFrom[mv.from] || mv.score > byFrom[mv.from].score) byFrom[mv.from] = mv; });
  const singles = Object.values(byFrom).sort((a, b) => b.score - a.score).slice(0, 6).map((mv) => ({ text: mv.text, score: mv.score, kind: mv.kind }));
  // what's missing: facts about the mix
  const missing = [];
  E0.comp.filter((c) => c.score < 8).forEach((c) => missing.push(c.part + ' ' + c.score + '/10: ' + c.why));
  const shares = E0.shares || [], buffer = mix0.filter((x) => ['BND', 'CASH', 'OFFSET'].includes(x.ticker)).reduce((u, x) => u + x.pct, 0);
  const gfc = E0.stressOut[0];
  if (buffer < 5 && gfc) {
    const t = toFunds(mix0.filter((x) => x.ticker !== 'BND'), -10);
    const e10 = t ? evalMix(norm(t.concat([{ ticker: 'BND', pct: 10 }]))) : null;
    missing.push('A crash buffer: ' + (buffer > 0.05 ? 'only ' + r1(buffer) + '%' : 'nothing') + ' in bonds or cash, so the ' + gfc.name.toLowerCase() + ' replay takes ' + Math.abs(gfc.ret) + '% off'
      + (e10 ? '; with 10% in bonds it would have been ' + e10.stressOut[0].ret + '% (and the middle forecast ' + r1(e10.mid) + '% a year instead of ' + r1(E0.mid) + '%)' : '') + '.');
  }
  if (shares.length) {
    const secN = {};
    shares.forEach((it) => { const s = (it.c && it.c.sector) || 'Unknown'; secN[s] = (secN[s] || 0) + 1; });
    const all = Array.from(new Set((ctx.scores || []).map((c) => c.sector).filter(Boolean)));
    const none = all.filter((s) => !secN[s]).sort();
    const ai = shares.filter(ctx.isAiHw);
    missing.push('Single shares by sector: ' + Object.entries(secN).sort((a, b) => b[1] - a[1]).map(([s, n]) => s + ' ' + n).join(', ') + '.'
      + (none.length ? ' None in ' + none.join(', ') + ' (the index funds still hold them).' : '')
      + (ai.length ? ' ' + ai.length + ' of the ' + shares.length + ' shares (' + r1(ai.reduce((u, it) => u + it.w * 100, 0)) + '% of the mix) depend on spending on chips and AI hardware.' : ''));
  }
  const assumed = E0.items.filter((it) => /assumed/.test(it.kind)).map((it) => it.t);
  if (assumed.length) missing.push('No price history yet for ' + assumed.join(', ') + ': treated as an average share (beta 1) until the next weekly research run.');
  const g = dash.data('goldtrack'), gold = g && g.status === 'ok' && g.data[0] ? g.data[0] : null;
  if (gold && (gold.exact_value || gold.value)) missing.push('Your gold at ABC Bullion (about A$' + r0(gold.exact_value || gold.value).toLocaleString('en-AU') + ') isn’t in this mix, so none of these figures include it.');
  return {
    missing, singles, steps, reach: curScore, reach9: curScore >= 9, start_score: E0.total,
    mix_text: cur.map((x) => x.ticker + ' ' + r1(x.pct)).join(', '),
    reach_comp: curE.comp.map((c) => ({ part: c.part, score: c.score }))
  };
}
let simRand = 1;
const rnd01 = () => { simRand = (simRand + 0x6D2B79F5) | 0; let t = Math.imul(simRand ^ (simRand >>> 15), 1 | simRand); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => { let u = 0; while (u === 0) u = rnd01(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd01()); };
dash.calc('simulate', {
  inputs: ['fundmonthly', 'forecasts', 'settings', 'scores'],
  title: 'Portfolio simulator',
  description: 'For the mix you choose: a 1-10 score with its reasons; what it could be worth after 3, 5, 7 and 10 years (bad case, middle and good case: 1 in 10 outcomes are worse than the bad case, 1 in 10 better than the good case), with your monthly addition; and stress tests. Expected returns come from J.P. Morgan, Vanguard and GMO (the middle one), with a single share expected to earn the cash rate plus its beta times its market’s extra return (no share is assumed to beat its market). Swings come from the funds’ monthly A$ prices since 2007 and each share’s own swings over 2 years of weekly prices. Stress tests replay real crashes (funds’ actual A$ returns; shares as their beta times their market) plus a chip crash and a 20% jump in the A$. It’s a model of the range, not a prediction.',
  fn: (rows, forecasts, settings, scores) => {
    const P = dash.params(), s0 = (settings && settings[0]) || {};
    const r1 = (x) => Math.round(x * 10) / 10, r0 = (x) => Math.round(x);
    const preset = P.simPreset || 'custom';
    let mix = preset === 'custom' ? parseMix(P.simMix || (typeof SIM_EXAMPLES !== 'undefined' ? SIM_EXAMPLES[0][1] : '')) : simPreset(preset);
    mix = mix.filter((x) => x.pct > 0);
    if (!mix.length) return [];
    const tot = mix.reduce((t, x) => t + x.pct, 0);
    if (tot < 99.5) mix.push({ ticker: 'CASH', pct: r1(100 - tot) });
    const sum = mix.reduce((t, x) => t + x.pct, 0);
    mix = mix.map((x) => ({ ticker: x.ticker, pct: (x.pct / sum) * 100 }));
    const sm = (dash.data('summary') || {}).data || [];
    const start = Number(P.simStart) > 0 ? Number(P.simStart) : Math.round(((sm[0] || {}).total_aud) || 10000);
    const add = Number(P.simAdd) >= 0 && P.simAdd !== undefined && P.simAdd !== '' ? Number(P.simAdd) : Math.round(((Number(s0.fortnightly_aud) || 0) * 26) / 12);
    const cashRate = Number(s0.loan_rate) || 4.85;
    // expected yearly return (A$) for each market fund, per forecaster, as in the forecast section
    const mk = dash.data('markets'), live = {};
    (mk && mk.status === 'ok' ? mk.data : []).forEach((q) => { live[q.symbol] = Number(q.price) || null; });
    const houses = (forecasts || []).filter((f) => f && f.house).map((f) => {
      const real = /after inflation/i.test(String(f.basis || '')), yrs = Number(f.years) || 10, o = { house: f.house, BND: BND_YIELD, CASH: cashRate };
      [['us', 'SPY'], ['dev', 'VEA'], ['em', 'VWO']].forEach(([k, t]) => {
        const v = Number(f[k]), p0 = Number(f['px_' + k]), p1 = live[t];
        o[t] = isNaN(v) ? null : v + (real ? 2.5 : 0) + (p0 && p1 ? (-Math.log(p1 / p0) / yrs) * 100 : 0);
      });
      return o;
    });
    if (!houses.length) return [];
    // how the market funds swing and move together (monthly A$, since all four traded)
    const m = monthlyAud(rows).filter((x) => ['SPY', 'VEA', 'VWO', 'BND'].every((k) => x[k] != null));
    const K = ['SPY', 'VEA', 'VWO', 'BND'], mean = {}, cov = {};
    K.forEach((a) => { mean[a] = m.reduce((t, x) => t + x[a], 0) / (m.length || 1); });
    K.forEach((a) => K.forEach((b) => { cov[a + b] = (m.reduce((t, x) => t + (x[a] - mean[a]) * (x[b] - mean[b]), 0) / Math.max(1, m.length - 1)) * 12; }));
    // each holding: its market, beta and own swing (worked out once per ticker)
    const sc = {};
    (scores || []).forEach((c) => { sc[c.ticker] = c; });
    const ph = (() => { const d = dash.data('pricehist'); return d && d.status === 'ok' ? Object.fromEntries(d.data.map((x) => [x.ticker, x])) : {}; })();
    const statOf = {};
    const shareStat = (t) => {
      if (statOf[t]) return statOf[t];
      const c = sc[t] || {};
      const fac = c.market === 'US' && (!c.country || /united states/i.test(c.country)) ? 'SPY' : c.em || ['CN', 'HK', 'IN', 'BR', 'TW', 'KR'].includes(c.market) ? 'VWO' : c.market ? 'VEA' : 'SPY';
      let raw = null, idio = 0.25;
      const A = weeklyRets(t), B = weeklyRets(fac);
      if (A && B) {
        const ks = Object.keys(A).filter((q) => q in B);
        if (ks.length >= 40) {
          const xa = ks.map((q) => A[q]), xb = ks.map((q) => B[q]);
          const ma = xa.reduce((u, v) => u + v, 0) / xa.length, mb = xb.reduce((u, v) => u + v, 0) / xb.length;
          let cab = 0, vb = 0, va = 0;
          for (let i = 0; i < xa.length; i++) { cab += (xa[i] - ma) * (xb[i] - mb); vb += (xb[i] - mb) ** 2; va += (xa[i] - ma) ** 2; }
          if (vb) {
            raw = cab / vb;
            const rc = Math.max(0, Math.min(3, raw));
            idio = Math.sqrt(Math.max(0, (va - rc * rc * vb) / Math.max(1, xa.length - 1)) * 52);
          }
        }
      }
      // a 2-year beta is noisy (Waste Management measured about 0, Seagate 2.4): two-thirds measured plus one-third 1, the
      // usual adjustment, and never under 0.3, so no share is treated as a hedge against a crash
      const beta = raw === null ? 1 : Math.max(0.3, Math.min(3, 0.67 * raw + 0.33));
      return (statOf[t] = { fac, beta, beta_raw: raw, idio, kind: ph[t] || sc[t] ? 'share' : 'share (no history: assumed)', c: sc[t] || null });
    };
    const mkItems = (mx) => mx.map((x) => {
      const t = x.ticker, w = x.pct / 100;
      return SIM_BROAD[t] ? { t, w, broad: SIM_BROAD[t], beta: 1, idio: 0, fac: null, kind: 'fund' } : Object.assign({ t, w }, shareStat(t));
    });
    const expOf = (h, it) => it.broad ? Object.entries(it.broad).reduce((u, [f, k]) => u + k * (h[f] != null ? h[f] : 0), 0)
      : cashRate + it.beta * ((h[it.fac] != null ? h[it.fac] : cashRate) - cashRate);
    // stress tests: the market funds' actual A$ returns over each window (worked out once)
    const monthly = monthlyAud(rows);
    const winRet = (f, a, b) => { let g = 1; monthly.forEach((x) => { if (x.month >= a && x.month <= b && x[f] != null) g *= 1 + x[f]; }); return g - 1; };
    const hit = (it, R) => (it.broad ? Object.entries(it.broad).reduce((u, [f, k]) => u + k * (R[f] || 0), 0) : Math.max(-0.95, it.beta * (R[it.fac] || 0)));
    const stress = SIM_STRESS.map(([name, a, b, when]) => {
      const R = { SPY: winRet('SPY', a, b), VEA: winRet('VEA', a, b), VWO: winRet('VWO', a, b), BND: winRet('BND', a, b), CASH: 0 };
      return { name, when, R, f: (it) => hit(it, R) };
    });
    const isAiHw = (it) => it.c && (isChip(it.c) || AI_HW_RE.test(it.c.industry || ''));
    stress.push({ name: 'Chip crash', when: 'chip companies −50% (Nvidia fell 46% in Sep–Nov 2026), other AI hardware −35%, the rest of the market −5%',
      f: (it) => it.broad ? Object.entries(it.broad).reduce((u, [f, k]) => { if (f === 'CASH' || f === 'BND') return u; const cf = (fundChip(it.t) || fundChip(f)) / 100; return u + k * (cf * -0.5 + (1 - cf) * -0.05); }, 0)
        : it.c && isChip(it.c) ? -0.5 : isAiHw(it) ? -0.35 : it.beta * -0.05 });
    stress.push({ name: 'The A$ rises 20%', when: 'against the US$ and other currencies: everything priced abroad is worth 16.7% less in A$',
      f: (it) => (it.t === 'CASH' || it.t === 'OFFSET' || (it.c && it.c.market === 'ASX') ? 0 : 1 / 1.2 - 1) });
    const capC = chipCap(settings);
    // piecewise-straight scales: pw(x, [[x0, score0], [x1, score1], ...]), flat beyond the ends
    const pw = (x, pts) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return pts[i - 1][1] + ((x - pts[i - 1][0]) * (pts[i][1] - pts[i - 1][1])) / (pts[i][0] - pts[i - 1][0]); return pts[pts.length - 1][1]; };
    // everything the score needs for one mix ([{ticker, pct}] adding to 100); the 3,000 paths aren't part of it
    const evalMix = (mx) => {
      const items = mkItems(mx);
      const per = houses.map((h) => ({ house: h.house, r: items.reduce((u, it) => u + it.w * expOf(h, it), 0) }));
      const rs = per.map((q) => q.r).sort((a, b) => a - b);
      const mid = rs.length % 2 ? rs[(rs.length - 1) / 2] : (rs[rs.length / 2 - 1] + rs[rs.length / 2]) / 2;
      const W = { SPY: 0, VEA: 0, VWO: 0, BND: 0 };
      let idioVar = 0;
      items.forEach((it) => {
        if (it.broad) Object.entries(it.broad).forEach(([f, k]) => { if (f in W) W[f] += it.w * k; });
        else { W[it.fac] += it.w * it.beta; idioVar += (it.w * it.idio) ** 2; }
      });
      let v2 = idioVar;
      K.forEach((a) => K.forEach((b) => { v2 += W[a] * W[b] * cov[a + b]; }));
      const sd = Math.sqrt(Math.max(0, v2));
      const stressOut = stress.map((st) => {
        const parts = items.map((it) => ({ t: it.t, v: it.w * st.f(it) }));
        const R = parts.reduce((u, q) => u + q.v, 0);
        const worst = parts.filter((q) => q.v < -0.0005).sort((a, b) => a.v - b.v).slice(0, 3).map((q) => q.t + ' ' + r1(q.v * 100) + '%');
        const back = R < 0 && mid > 0 ? r1(Math.log(1 / (1 + R)) / Math.log(1 + mid / 100)) : null;
        return { name: st.name, when: st.when, ret: r1(R * 100), aud: r0(start * R), worst, back_years: back };
      });
      const shares = items.filter((it) => !it.broad && it.t !== 'CASH');
      const fundsPct = items.filter((it) => it.broad && it.t !== 'CASH').reduce((u, it) => u + it.w * 100, 0);
      const maxShare = shares.reduce((u, it) => Math.max(u, it.w * 100), 0);
      const chips = chipExposure(mx.map((x) => ({ ticker: x.ticker, pct: x.pct, kind: SIM_BROAD[x.ticker] ? 'Index fund' : 'Share' })), scores);
      const aiHw = shares.filter(isAiHw).reduce((u, it) => u + it.w * 100, 0);
      const twins = [];
      shares.forEach((a, i) => shares.slice(i + 1).forEach((b) => { const r = corrOf(a.t, b.t); if (r !== null && r > TWIN_R) twins.push(a.t + '–' + b.t + ' ' + r); }));
      const sw = shares.reduce((u, it) => u + it.w, 0);
      const avgScore = sw ? shares.reduce((u, it) => u + it.w * ((it.c && it.c.score) || 50), 0) / sw : null;
      const weak = shares.filter((it) => it.c && (it.c.score < 60 || it.c.quality < 6)).map((it) => it.t);
      // 2 points off for each share below the bar, in proportion to how far: 10 score points under 60, or 2 quality points under 6, is the full 2
      const shortfall = shares.reduce((u, it) => (it.c ? u + 2 * Math.min(1, Math.max(0, (60 - it.c.score) / 10, (6 - (it.c.quality == null ? 6 : it.c.quality)) / 2)) : u), 0);
      const worst = Math.min(...stressOut.map((t) => t.ret));
      const comp = [
        { part: 'Spread', weight: 20, score: r1((pw(fundsPct, [[0, 0], [50, 10]]) + pw(maxShare, [[5, 10], [10, 7], [20, 3], [30, 0]])) / 2),
          why: r0(fundsPct) + '% in broad index funds; the biggest single share is ' + r1(maxShare) + '%.' },
        { part: 'Concentration', weight: 25, score: r1((pw(chips.total, [[7, 10], [capC, 6], [30, 1]]) + pw(aiHw, [[5, 10], [15, 6], [30, 1]]) + (twins.length === 0 ? 10 : twins.length === 1 ? 6 : 3)) / 3),
          why: 'Chip companies ' + chips.total + '% (about 7% of the world market; your limit ' + capC + '%); AI hardware as single shares ' + r1(aiHw) + '%; ' + (twins.length ? 'near-twins: ' + twins.join(', ') : 'no near-twins') + '.' },
        { part: 'Quality of the shares', weight: 20, score: avgScore === null ? 7 : r1(Math.max(0, pw(avgScore, [[45, 0], [80, 10]]) - shortfall)),
          why: avgScore === null ? 'No single shares: index funds only (scored 7, neither a plus nor a minus).' : 'Average score ' + r0(avgScore) + '/100' + (weak.length ? '; below the plan’s bar: ' + weak.join(', ') : '; all pass the plan’s bar') + '.' },
        { part: 'Return for the risk', weight: 35, score: r1((pw(mid, [[3.5, 2], [6.5, 10]]) + pw(sd * 100, [[10, 10], [15, 7], [20, 3], [25, 1]]) + pw(worst, [[-60, 0], [-45, 2], [-30, 6], [-20, 10]])) / 3),
          why: 'Middle forecast ' + r1(mid) + '% a year; swings about ' + r1(sd * 100) + '% a year; worst stress test ' + r1(worst) + '%.' }
      ];
      // the total from unrounded parts would differ by a hair; the shown parts add up to the shown total
      const total = r1(comp.reduce((u, c) => u + (c.score * c.weight) / 100, 0));
      return { items, per, rs, mid, sd, stressOut, comp, total, chips, aiHw, twins, weak, avgScore, fundsPct, maxShare, worst, shares };
    };
    const E = evalMix(mix);
    const { mid, sd, rs, per } = E;
    const mu = Math.log(1 + mid / 100), sl = Math.sqrt(Math.log(1 + (sd * sd) / Math.pow(1 + mid / 100, 2)));
    // 3,000 simulated paths, monthly, with the monthly addition
    simRand = 20261208;
    const N = 3000, months = 120, marks = [12, 24, 36, 48, 60, 72, 84, 96, 108, 120];
    const at = marks.map(() => []);
    for (let n = 0; n < N; n++) {
      let v = start;
      for (let k = 1; k <= months; k++) {
        v = v * Math.exp(mu / 12 + (sl / Math.sqrt(12)) * gauss()) + add;
        const j = marks.indexOf(k);
        if (j >= 0) at[j].push(v);
      }
    }
    const pctl = (arr, p) => { const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
    const path = [[0, start, start, start]].concat(marks.map((mo, j) => [mo / 12, r0(pctl(at[j], 0.1)), r0(pctl(at[j], 0.5)), r0(pctl(at[j], 0.9))]));
    const horizons = [3, 5, 7, 10].map((y) => {
      const j = marks.indexOf(y * 12), put = start + add * y * 12;
      return { years: y, put: r0(put), low: r0(pctl(at[j], 0.1)), mid: r0(pctl(at[j], 0.5)), high: r0(pctl(at[j], 0.9)), below_put: r0((at[j].filter((v) => v < put).length / N) * 100) };
    });
    return [{
      preset, start, add, mix: mix.map((x) => ({ ticker: x.ticker, pct: r1(x.pct) })), score: E.total, comp: E.comp,
      exp_mid: r1(mid), exp_low: r1(rs[0]), exp_high: r1(rs[rs.length - 1]), by_house: per.map((q) => q.house + ' ' + r1(q.r) + '%').join(', '),
      swing: r1(sd * 100), horizons, path, stress: E.stressOut, chips: E.chips.total, ai_hw: r1(E.aiHw), cash_rate: cashRate,
      assumed: E.items.filter((it) => /assumed/.test(it.kind)).map((it) => it.t),
      advice: simAdvice(mix, E, evalMix, { scores, sc, ph, start, isAiHw })
    }];
  }
});

/* ---------- Money plan: pay, tax, spending and where each extra dollar does most ---------- */
const TAX_2027 = [[18200, 0], [45000, 0.15], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];   // 2026–27 resident rates (ATO)
const CC_CAP = 32500;   // concessional contributions cap from 1 July 2026 (ATO)
function incomeTax(x) {
  let t = 0, lo = 0;
  TAX_2027.forEach(([hi, r]) => { if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; });
  const lito = x <= 37500 ? 700 : x <= 45000 ? 700 - (x - 37500) * 0.05 : x <= 66667 ? 325 - (x - 45000) * 0.015 : 0;
  return Math.max(0, t - lito) + (x > 27222 ? 0.02 * x : 0);   // plus the 2% Medicare levy (low-income reduction left out)
}
const marginal = (x) => (TAX_2027.find(([hi]) => x <= hi) || [0, 0.45])[1] + 0.02;
const KEYWORD_CATS = [
  ['Home loan', /mortgage|home ?loan|loan repay/i], ['Groceries', /woolworths|coles|aldi|\biga\b|harris farm|costco|grocer|supermarket|big apple|fresh|butcher/i],
  ['Eating out', /cafe|coffee|restaurant|uber ?eats|menulog|doordash|eatclub|mcdonald|kfc|hungry jack|domino|grill|sushi|thai|pizza|guzman|nando|subway|bakery/i],
  ['Transport', /fuel|petrol|\bbp\b|shell|ampol|7[- ]?eleven|caltex|opal|transport|toll|linkt|uber(?! ?eats)|didi|parking|rego/i],
  ['Utilities and phone', /origin|agl|energy|electric|water|\bgas\b|telstra|optus|vodafone|tpg|aussie broadband|nbn|internet/i],
  ['Insurance', /insurance|nrma|aami|allianz|budget direct|bupa|medibank|\bhcf\b|\bnib\b|\bhbf\b/i], ['Health and fitness', /chemist|pharmac|medical|doctor|dental|physio|hospital|fitness|gym/i],
  ['Subscriptions', /netflix|spotify|disney|stan\b|binge|youtube|apple\.com|google|amazon prime|microsoft|adobe|chatgpt|claude/i],
  ['Shopping', /amazon|kmart|target|big w|jb hi|harvey norman|ikea|bunnings|myer|david jones|officeworks|temu|shein|ebay|apple|temple & webster|e living|amart|fantastic furniture|freedom furniture|koala|nick scali/i],
  ['Investing', /webull|bullion|\bbulli\b|australian bulli|ibkr|interactive brokers|commsec|stake|raiz|spaceship|vanguard|etoro/i], ['Travel', /qantas|virgin|jetstar|airbnb|booking\.com|hotel|expedia/i],
  ['Kids and education', /school|childcare|child care|tuition|university|tafe/i], ['Entertainment', /cinema|event|ticket|hoyts|bar\b|pub\b|club/i],
  ['Bank fees', /\bfee\b|fees|interest charge|overseas transaction|intnl tran|international transaction/i]
];
const keywordCat = (text) => (KEYWORD_CATS.find(([, re]) => re.test(text)) || [null])[0];
const SPEND_GROUPS = [
  ['Needs', /essential|mortgage|home ?loan|loan repay|rent|groceri|supermarket|utilit|electric|gas|water|council|rates|insur|health|medical|pharm|doctor|dental|transport|fuel|petrol|toll|car|vehicle|registration|rego|phone|internet|nbn|mobile|child ?care|school|education|bill/i],
  ['Saving and investing', /invest|webull|ibkr|interactive brokers|bullion|gold|super|saving|shares|stock/i],
  ['Wants', /.*/]
];
const groupOf = (cat) => (SPEND_GROUPS.find(([, re]) => re.test(cat || '')) || ['Wants'])[0];
/* ---------- Your transactions (from Frollo uploads) ----------
   Between-account transfers are removed in two layers. The upload marks rows Frollo labels or words as a transfer
   (credit-card repayments included: the card purchases already count). Then, every time the figures are worked
   out, each money-out is paired with a money-in of the same amount into another of your accounts within 3 days,
   and both are left out. Home-loan repayments stay counted as a need (the money-in on the loan account is dropped). */
const SALARY_RE = /salary|payroll|wages|\bpay\b/i;
const LOAN_RE = /home ?loan|mortgage|loan repay|loan instal/i;
const INCOME_RE = /^(salary|partner salary|income|other income|money received)$/i;
const PAY_RE = /^(salary|partner salary)$/i;
const PAYROLL_RE = /salary|payroll|pay ?roll|wages/i;   // only these narratives are working income
const NOT_SPEND = /^(salary|partner salary|income|other income|money received|transfers|investing)$/i;
const TX_FROM = '2026-08-01';   // you chose to look at transactions from August 2026 (changeable on the Money plan tab)
const FROLLO_GROUP = /^(living|lifestyle|uncategori[sz]ed|other|one[- ]?off)$/i;   // Frollo's broad budget groups, not categories
// Accounts Frollo tracks for their value (Webull, IBKR, super): their rows are balance changes, not money in or out.
const INVEST_ACCT_RE = /webull|market shares|ibkr|interactive brokers|superannuation|\bsuper\b|bullion/i;
const isUnknown = (n) => !n || /^unknown$/i.test(String(n).trim());
const EVERYDAY_RE = /groceri|supermarket|eating|restaurant|takeaway|food|dining|coffee|fuel|petrol|transport|shopping|general/i;
const MERCH_NOISE = /\b(visa|eftpos|purchase|debit|credit|card|pos|ref|receipt|value|date|direct|payment|pymt|to|from|aus?|australia|nsw|vic|qld|tas|act|pty|ltd|sq|sp|paypal|osko|bpay|fast|transfer|payid|phone|email|em|commbank|app|ph|westpac|nab|anz|the)\b/gi;
function merchKey(t) {
  if (!isUnknown(t.n)) return String(t.n).trim();
  const raw = String(t.m || '').split(',')[0].replace(/\b[A-Za-z]?\d[A-Za-z\d#-]*/g, ' ').replace(/\d+/g, ' ').replace(/[^A-Za-z& ]/g, ' ');   // bank descriptions put the payee before the first comma
  const w = (raw.replace(MERCH_NOISE, ' ').replace(/\s+/g, ' ').trim() || raw.replace(/\s+/g, ' ').trim()).split(' ').slice(0, 2).join(' ');
  return w ? w.split(' ').map((x) => (x.length <= 3 ? x.toUpperCase() : x[0].toUpperCase() + x.slice(1).toLowerCase())).join(' ') : 'Unknown';
}
const dayNum = (d) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 864e5;
function markTransfers(rows) {
  const tx = rows.map((t) => Object.assign({}, t, { day: dayNum(t.d) }));
  const ins = new Map();
  tx.forEach((t, i) => { if (t.a > 0 && !t.tag && !t.skip && !PAY_RE.test(t.c || '')) { const l = ins.get(t.a) || []; l.push(i); ins.set(t.a, l); } });
  let pairs = 0;
  tx.forEach((t) => {
    if (t.a >= 0 || t.tag || t.skip || /^investing$/i.test(t.c || '') || t.pair) return;
    const l = ins.get(-t.a); if (!l) return;
    const j = l.find((k) => !tx[k].pair && Math.abs(tx[k].day - t.day) <= 3 && !(t.acc && tx[k].acc === t.acc));
    if (j === undefined) return;
    const u = tx[j]; t.pair = u.pair = true; pairs++;
    u.c = 'Transfers';
    if (LOAN_RE.test([t.c, t.m, t.acc, u.c, u.m, u.acc].join(' '))) { if (!LOAN_RE.test(t.c || '')) t.c = 'Home loan repayments'; }
    else t.c = 'Transfers';
  });
  return { tx, pairs };
}
// No merchant and no confident category: yours to tag. Pay, investing, loan payments and money received are already clear.
const needsTag = (t) => isUnknown(t.n) && !t.pair && !t.tag && /^(other|other essentials|other lifestyle|transfers)$/i.test(t.c || '');
const tagKey = (t) => (t.a > 0 ? 'in:' : 'out:') + merchKey(t);
function txTags(money) { try { const x = JSON.parse((money && money.tags_json) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; } }
/* Working income: money into your pay account (CommBank Smart Access unless you change it) whose narrative says
   salary or payroll. Salary-worded money into any other account (NAB) is your own pay moved across, not pay. Your
   wife's pay: from the date you set, transfers from her name into your other accounts. */
const payAcct = (money) => String((money && money.pay_account) || 'Smart Access').trim().toLowerCase();
const inPayAcct = (t, money) => !!payAcct(money) && String(t.acc || '').toLowerCase().includes(payAcct(money));
function partnerMatch(t, money) {
  const nm = String((money && money.partner_name) || '').trim().toLowerCase();
  if (!nm || !(t.a > 0) || inPayAcct(t, money)) return false;
  const from = /^\d{4}-\d{2}-\d{2}$/.test((money && money.partner_from) || '') ? money.partner_from : '2027-01-01';
  const words = nm.split(/\s+/).filter((w) => w.length > 1);
  const text = String(t.m || '').toLowerCase();
  return t.d >= from && words.length > 0 && words.every((w) => text.includes(w.slice(0, 8)));
}
function txFrom(money) { const f = money && money.tx_from; return /^\d{4}-\d{2}-\d{2}$/.test(f || '') ? f : f === '' ? '0000-00-00' : TX_FROM; }
/* Your view of the transactions: from your start date, Frollo's broad groups (living, lifestyle) turned into
   categories by merchant, your own tags on top, transfers paired, and money from other people counted as received. */
function txFacts(rows0, money) {
  const from = txFrom(money), tags = txTags(money);
  const rows = (rows0 || []).filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.d || '') && typeof t.a === 'number' && t.d >= from)
    .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)).map((t0) => {
      const t = Object.assign({}, t0), c = String(t.c || '');
      const text = (isUnknown(t.n) ? '' : t.n + ' ') + t.m, kw = keywordCat(text), loose = FROLLO_GROUP.test(c) || /^(transfers|income)$/i.test(c) || !c;
      if (INVEST_ACCT_RE.test(t.acc || '')) { t.c = 'Transfers'; t.skip = 1; }   // value changes inside an investment account
      else if (t.a < 0 && kw === 'Investing' && !/^investing$/i.test(c)) t.c = 'Investing';   // gold, eToro (Frollo files some as income or transfers)
      else if (t.a < 0 && loose && LOAN_RE.test(text)) t.c = /home ?loan|mortgage/i.test(text) ? 'Home loan repayments' : 'Loan repayments';
      else if (t.a > 0 && PAYROLL_RE.test(t.m || '')) t.c = inPayAcct(t, money) ? 'Salary' : 'Transfers';   // NAB: your own pay moved across
      else if (t.a > 0 && kw && kw !== 'Investing' && (FROLLO_GROUP.test(c) || /^income$/i.test(c) || !c)) t.c = kw;   // a refund: lowers that category's spending
      else if (/^income$/i.test(c) && t.a > 0) t.c = 'Other income';   // interest, refunds, cashback, Medicare: money in, not pay
      else if (FROLLO_GROUP.test(c) || /^income$/i.test(c) || !c) {
        t.c = kw || (t.a > 0 ? 'Other income' : /^living$/i.test(c) ? 'Other essentials' : /^lifestyle$/i.test(c) ? 'Other lifestyle' : 'Other');
      }
      const tg = tags[tagKey(t)];
      if (tg) { t.c = tg; t.tag = 1; }
      return t;
    });
  if (!rows.length) return null;
  const { tx, pairs } = markTransfers(rows);
  tx.forEach((t) => {
    if (t.a > 0 && !t.pair && !t.tag && partnerMatch(t, money)) t.c = 'Partner salary';
    else if (t.a > 0 && !t.pair && !t.tag && !t.skip && /^transfers$/i.test(t.c || '') && !PAYROLL_RE.test(t.m || '')) t.c = 'Money received';   // from someone else
  });
  const first = tx[0].d, last = tx[tx.length - 1].d;
  const byM = {};
  const blank = (k) => ({ month: k, income: 0, pay: 0, spend: 0, invest: 0, cats: {}, tout: 0 });
  tx.forEach((t) => {
    const k = t.d.slice(0, 7), b = byM[k] || (byM[k] = blank(k)), c = t.c || 'Other', v = t.a / 100;
    if (INCOME_RE.test(c)) { b.income += v; if (PAY_RE.test(c)) b.pay += v; t.k = PAY_RE.test(c) ? 'pay' : 'in'; }
    else if (/^transfers$/i.test(c)) { if (v < 0 && !t.pair) b.tout -= v; t.k = 'tr'; }
    else if (/^investing$/i.test(c)) { b.invest -= v; t.k = 'inv'; }
    else { b.spend -= v; b.cats[c] = (b.cats[c] || 0) - v; t.k = 'sp'; }
  });
  const months = [];
  let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7));
  for (let n = 0; n < 600; n++) {
    const k = y + '-' + String(m).padStart(2, '0');
    months.push(byM[k] || blank(k));
    if (k >= last.slice(0, 7)) break;
    if (++m > 12) { m = 1; y++; }
  }
  const dim = (k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getDate();
  const full = months.filter((b) => (b.month > first.slice(0, 7) || Number(first.slice(8)) <= 3) && (b.month < last.slice(0, 7) || Number(last.slice(8)) >= dim(b.month) - 2));
  return { tx, pairs, first, last, months, full, base: full.length ? full : months, from };
}
const txKind = (where) => (/webull/i.test(where) ? 'Webull' : /ibkr|interactive/i.test(where) ? 'IBKR' : /bullion|abc ?b|gold/i.test(where) ? 'ABC Bullion (gold)' : null);
dash.calc('spending', {
  inputs: [],
  title: 'Your spending, from your transactions',
  description: 'Every transaction from your Frollo uploads, merged without double counting. Pending transactions from the latest upload are included as they stand and replaced by the next upload. Transfers between your own accounts are left out: rows labelled or worded as transfers (including credit-card repayments), and any money-out matched by the same amount arriving in another of your accounts within 3 days. Averages use full calendar months only. Regular payments are places charged in at least 3 of the last 6 months at a similar amount (within 25%), leaving out everyday spending such as groceries, eating out and fuel.',
  fn: () => {
    const st = dash.data('transactions');
    const md = dash.data('money'), money = md && md.status === 'ok' && md.data[0] ? md.data[0] : {};
    const f = txFacts(st && st.status === 'ok' ? st.data : [], money);
    if (!f) return [];
    const r0 = (x) => Math.round(x), r2 = (x) => Math.round(x * 100) / 100;
    const sumOf = (arr, get) => arr.reduce((t, b) => t + get(b), 0);
    const avg = (arr, get) => (arr.length ? sumOf(arr, get) / arr.length : 0);
    const L1 = f.base.slice(-1), L3 = f.base.slice(-3), L12 = f.base.slice(-12);
    const income3 = avg(L3, (b) => b.income), pay3 = avg(L3, (b) => b.pay), spend3 = avg(L3, (b) => b.spend), invest3 = avg(L3, (b) => b.invest);
    const catNames = new Set(); L12.forEach((b) => Object.keys(b.cats).forEach((c) => catNames.add(c)));
    const cats = [...catNames].map((c) => {
      const a3 = avg(L3, (b) => b.cats[c] || 0), a12 = avg(L12, (b) => b.cats[c] || 0);
      return { cat: c, group: groupOf(c), last: r0(L1.length ? L1[0].cats[c] || 0 : 0), avg3: r0(a3), avg12: r0(a12), change: a12 >= 20 && L12.length >= 6 ? r0((a3 / a12 - 1) * 100) : null };
    }).filter((r) => r.avg3 > 0 || r.avg12 > 0).sort((a, b) => b.avg3 - a.avg3 || b.avg12 - a.avg12);
    // regular payments
    const keys6 = new Set(f.months.slice(-7).map((b) => b.month));
    const groups = new Map();
    f.tx.forEach((t) => { if (t.a >= 0 || /^transfers$/i.test(t.c || '') || INCOME_RE.test(t.c || '') || !keys6.has(t.d.slice(0, 7))) return; const k = merchKey(t); const g = groups.get(k) || []; g.push(t); groups.set(k, g); });
    const recurring = [...groups.entries()].map(([name, ts]) => {
      const ms = new Set(ts.map((t) => t.d.slice(0, 7)));
      if (ms.size < 3) return null;
      const amts = ts.map((t) => -t.a / 100).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)];
      if (amts.filter((a) => Math.abs(a - med) <= Math.max(2, 0.25 * med)).length / amts.length < 0.6) return null;
      const per = ts.length / ms.size;
      const lt = ts[ts.length - 1];
      if (per > 6 || EVERYDAY_RE.test(lt.c || '')) return null;   // everyday spending (coffee, groceries, fuel), not a bill
      return { name, cat: lt.c, typical: r2(med), month: r0(med * per), year: r0(med * per * 12), last: lt.d, invest: /^investing$/i.test(lt.c || '') };
    }).filter(Boolean).sort((a, b) => b.year - a.year);
    // top places, last 12 months
    const keys12 = new Set(f.months.slice(-12).map((b) => b.month));
    const pl = new Map();
    f.tx.forEach((t) => { if (NOT_SPEND.test(t.c || '') || !keys12.has(t.d.slice(0, 7))) return; const k = merchKey(t); const x = pl.get(k) || { name: k, cat: t.c, total: 0, times: 0 }; x.total -= t.a / 100; if (t.a < 0) x.times++; pl.set(k, x); });
    const places = [...pl.values()].filter((x) => x.total > 0).sort((a, b) => b.total - a.total).slice(0, 12).map((x) => ({ name: x.name, cat: x.cat, total: r0(x.total), times: x.times }));
    // investing, last 12 months
    const inv = new Map();
    f.tx.forEach((t) => { if (!/^investing$/i.test(t.c || '') || !keys12.has(t.d.slice(0, 7))) return; const k = txKind([t.n, t.m, t.acc].join(' ')) || merchKey(t); inv.set(k, (inv.get(k) || 0) - t.a / 100); });
    const nm12 = Math.max(1, Math.min(12, f.months.length));
    const invest = [...inv.entries()].filter(([, v]) => v > 0).map(([where, v]) => ({ where, total: r0(v), month: r0(v / nm12) })).sort((a, b) => b.total - a.total);
    // this month so far, against the same days of the last 3 full months
    const now = new Date(), curKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const curTx = f.tx.filter((t) => t.d.slice(0, 7) === curKey);
    const upTo = curTx.length ? Number(f.last.slice(0, 7) === curKey ? f.last.slice(8) : now.getDate()) : now.getDate();
    const sumK = (ts, k) => -ts.filter((t) => t.k === k).reduce((x, t) => x + t.a, 0) / 100;
    const curCats = {}; curTx.filter((t) => t.k === 'sp').forEach((t) => { curCats[t.c] = (curCats[t.c] || 0) - t.a / 100; });
    const sameDays = L3.filter((b) => b.month !== curKey).map((b) => sumK(f.tx.filter((t) => t.d.slice(0, 7) === b.month && Number(t.d.slice(8)) <= upTo), 'sp'));
    const cur = {
      month: curKey, has: curTx.length > 0, up_to: upTo, pay: r0(-sumK(curTx, 'pay')), other_in: r0(-sumK(curTx, 'in')), spend: r0(sumK(curTx, 'sp')), invest: r0(sumK(curTx, 'inv')),
      pending: curTx.filter((t) => t.p).length,
      usual_by_now: sameDays.length ? r0(sameDays.reduce((x, v) => x + v, 0) / sameDays.length) : null,
      top: Object.entries(curCats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, v]) => ({ cat: c, amount: r0(v) }))
    };
    cur.income = cur.pay + cur.other_in;
    cur.left = cur.income - cur.spend - cur.invest;
    // things worth knowing
    const notes = [];
    const fm = (x) => fmtAudPlain(x);
    cats.filter((c) => c.change != null && c.change >= 20 && c.avg3 - c.avg12 >= 50).slice(0, 2).forEach((c) => notes.push(c.cat + ' is up ' + c.change + '%: ' + fm(c.avg3) + ' a month over the last 3 months against ' + fm(c.avg12) + ' over 12.'));
    cats.filter((c) => c.change != null && c.change <= -20 && c.avg12 - c.avg3 >= 50).slice(0, 1).forEach((c) => notes.push(c.cat + ' is down ' + -c.change + '% (' + fm(c.avg3) + ' a month against ' + fm(c.avg12) + ').'));
    const bills = recurring.filter((r) => !r.invest && !/loan/i.test(r.cat || '') && !LOAN_RE.test(r.name));
    if (bills.length) notes.push(bills.length + ' regular payments come to about ' + fm(sumOf(bills, (r) => r.month)) + ' a month (' + fm(sumOf(bills, (r) => r.year)) + ' a year). Worth checking you still use each one.');
    if (pay3 > 0) notes.push('Over the last ' + L3.length + ' month' + (L3.length > 1 ? 's' : '') + ' you kept ' + r0((1 - spend3 / pay3) * 100) + '% of your pay after spending, and invested ' + r0((invest3 / pay3) * 100) + '% of it. The usual guide is at least 20% kept.' + (income3 - pay3 >= 50 ? ' Another ' + fm(income3 - pay3) + ' a month came in from other people, refunds and interest; it isn’t counted as pay.' : ''));
    else if (income3 > 0) notes.push('No pay found: only money into ' + payAcct(money) + ' described as salary or payroll counts as pay. Change the pay account under Your money details if your pay goes elsewhere.');
    const over = L12.filter((b) => b.income > 0 && b.spend + b.invest > b.income);
    if (over.length && L12.length >= 3) notes.push('Spending and investing were more than income in ' + over.length + ' of the last ' + L12.length + ' months (' + over.slice(-3).map((b) => monName(b.month)).join(', ') + ').');
    const tout3 = avg(L3, (b) => b.tout);
    if (tout3 >= 50) notes.push('About ' + fm(tout3) + ' a month went out as transfers that don’t match a deposit into another of your accounts (to someone else, or to an account not linked in Frollo). They aren’t counted as spending; search “transfer” below to check them.');
    return [{
      count: f.tx.length, first: f.first, last: f.last, pairs: f.pairs, full_months: f.full.length,
      pending: f.tx.filter((t) => t.p).length, pending_out: r0(-sumOf(f.tx.filter((t) => t.p && t.a < 0 && !t.pair && !/^transfers$/i.test(t.c || '')), (t) => t.a) / 100),
      pending_in: r0(sumOf(f.tx.filter((t) => t.p && t.a > 0 && !t.pair && !/^transfers$/i.test(t.c || '')), (t) => t.a) / 100),
      period3: L3.length ? monName(L3[0].month) + (L3.length > 1 ? ' to ' + monName(L3[L3.length - 1].month) : '') : '',
      income3: r0(income3), pay3: r0(pay3), other3: r0(income3 - pay3), spend3: r0(spend3), invest3: r0(invest3), kept3: pay3 > 0 ? r0((1 - spend3 / pay3) * 100) : null,
      left3: r0(income3 - spend3 - invest3), n3: L3.length, cur,
      months: f.months.slice(-24).map((b) => ({ month: b.month, income: r0(b.income), pay: r0(b.pay), spend: r0(b.spend), invest: r0(b.invest), full: f.full.includes(b) })),
      cats, recurring, places, invest, notes,
      from: f.from, tags: Object.keys(txTags(money)).length,
      cat_list: [...new Set(f.tx.map((t) => t.c).concat(KEYWORD_CATS.map(([c]) => c), ['Salary', 'Partner salary', 'Other income', 'Money received', 'Other essentials', 'Other lifestyle']))].filter((c) => !/^transfers$/i.test(c)).sort(),
      untagged: f.tx.filter(needsTag).length,
      tx: f.tx.slice().reverse().map((t) => ({ d: t.d, a: t.a, m: t.m, n: isUnknown(t.n) ? '' : t.n, name: merchKey(t), key: tagKey(t), c: t.c, acc: t.acc || '', pair: !!t.pair, p: !!t.p, tag: !!t.tag, unk: needsTag(t) }))
    }];
  }
});

/* ---------- Your gold (ABC Bullion) ---------- */
const GOLD_RE = /bullion|\bbulli\b|perth mint|ainslie|gold saver/i;
const OZ = 31.1035;   // grams in a troy ounce
dash.calc('goldtrack', {
  inputs: [],
  title: 'Your gold (ABC Bullion)',
  description: 'Every payment to ABC Bullion in your transactions (all of them, not only those after your start date, since gold builds up), each turned into grams at the gold price in A$ that day, then valued at the latest price. ABC prices each purchase at its own 5pm price, which adds a margin over the market price, so the real grams are a little fewer: enter the grams your ABC account shows for the exact value. Money back from ABC (a sale) reduces the grams. Pending payments are left out.',
  fn: () => {
    const T = dash.data('transactions'), G = dash.data('goldhist'), M = dash.data('money');
    const tx = T && T.status === 'ok' ? T.data : [], gh = G && G.status === 'ok' ? G.data : [];
    const money = M && M.status === 'ok' && M.data[0] ? M.data[0] : {};
    const deals = tx.filter((t) => t && t.d && typeof t.a === 'number' && !t.p && GOLD_RE.test((t.m || '') + ' ' + (t.n || '')) && !INVEST_ACCT_RE.test(t.acc || ''))
      .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
    if (!deals.length) return [];
    const r0 = (x) => Math.round(x), r2 = (x) => Math.round(x * 100) / 100, r1 = (x) => Math.round(x * 10) / 10;
    const paid = deals.filter((t) => t.a < 0).reduce((x, t) => x - t.a / 100, 0), back = deals.filter((t) => t.a > 0).reduce((x, t) => x + t.a / 100, 0);
    const base = { n_buys: deals.filter((t) => t.a < 0).length, first: deals[0].d, last: deals[deals.length - 1].d, paid: r0(paid), back: r0(back), net: r0(paid - back) };
    const wk = deals.filter((t) => t.a < 0 && dayNum(t.d) >= dayNum(deals[deals.length - 1].d) - 56);
    base.per_week = r0(wk.reduce((x, t) => x - t.a / 100, 0) / 8);
    if (gh.length < 2) return [Object.assign(base, { has_price: false })];
    let i = 0;
    const priceOn = (d) => { while (i + 1 < gh.length && gh[i + 1].d <= d) i++; return gh[i].aud_oz; };
    let grams = 0;
    const months = {};
    deals.forEach((t) => { grams += (-t.a / 100) / (priceOn(t.d) / OZ); const k = t.d.slice(0, 7); months[k] = { paid: 0, grams }; });
    // month by month: money put in so far against what the gold was worth at that month's last price
    const series = [];
    let g = 0, put = 0, j = 0;
    const keys = Object.keys(months).sort();
    const allMonths = [];
    for (let y = Number(keys[0].slice(0, 4)), m = Number(keys[0].slice(5, 7)), n = 0; n < 240; n++) {
      const k = y + '-' + String(m).padStart(2, '0'); allMonths.push(k);
      if (k >= gh[gh.length - 1].d.slice(0, 7)) break;
      if (++m > 12) { m = 1; y++; }
    }
    i = 0;
    allMonths.forEach((k) => {
      while (j < deals.length && deals[j].d.slice(0, 7) <= k) { const t = deals[j]; put -= t.a / 100; g += (-t.a / 100) / (priceOn(t.d) / OZ); j++; }
      const endRow = gh.filter((r) => r.d.slice(0, 7) <= k).pop();
      if (endRow) series.push({ month: k, put: r0(put), value: r0(g * endRow.aud_oz / OZ) });
    });
    const now = gh[gh.length - 1], value = grams * now.aud_oz / OZ;
    const exact = Number(money.gold_grams) > 0 ? Number(money.gold_grams) : null;
    return [Object.assign(base, {
      has_price: true, grams: r2(grams), value: r0(value), gain: r0(value - (paid - back)), gain_pct: paid - back > 0 ? r1((value / (paid - back) - 1) * 100) : null,
      avg_oz: grams > 0 ? r0((paid - back) / (grams / OZ)) : null, now_oz: r0(now.aud_oz), price_date: now.d,
      exact_grams: exact, exact_value: exact ? r0(exact * now.aud_oz / OZ) : null, exact_gain: exact ? r0(exact * now.aud_oz / OZ - (paid - back)) : null,
      margin_pct: exact && grams > 0 ? r1((1 - exact / grams) * 100) : null, series
    })];
  }
});

dash.calc('moneyplan', {
  inputs: ['money', 'settings', 'offset', 'super'],
  optional: ['super'],   // without super details, your employer's contributions come from the Money plan form
  title: 'Your money plan',
  description: 'From your pay, repayments, balances and (if you imported one) a Frollo export: tax at 2026–27 rates with the Medicare levy, room under the A$32,500 before-tax super cap, spending against the 50/30/20 guide (50% needs, 30% wants, 20% saving and investing, of take-home pay), and a ranking of where each extra dollar earns most after tax.',
  fn: (money, settings, offset, sup) => {
    const m = (money && money[0]) || {};
    const st = (settings && settings[0]) || {};
    const num = (x) => (x === null || x === undefined || x === '' || isNaN(Number(x)) ? null : Number(x));
    const r0 = (x) => Math.round(x), r1 = (x) => Math.round(x * 10) / 10;
    const PER = { week: 52, fortnight: 26, month: 12 }[m.pay_freq || 'fortnight'] || 26;
    const gross = num(m.gross_salary);
    const sup0 = (sup || []).find((x) => x.kind === 'Your option') || {};
    const employer = num(m.employer_super) != null ? num(m.employer_super) : num(sup0.contrib_each) ? num(sup0.contrib_each) * 26 : null;
    const sacNow = (num(m.salary_sacrifice) || 0) * PER;
    const taxable = gross != null ? gross - sacNow : null;
    const tax = taxable != null ? incomeTax(taxable) : null;
    const mr = taxable != null ? marginal(taxable) : (num(st.tax_rate) || 32) / 100;
    const takeHomeYr = num(m.take_home) != null ? num(m.take_home) * PER : taxable != null ? taxable - tax : null;
    const monthIn = takeHomeYr != null ? takeHomeYr / 12 : null;
    // spending: from the Frollo summary if there is one, else the figures typed in
    let sp = null;
    const txs = dash.data('transactions');
    const f = txFacts(txs && txs.status === 'ok' ? txs.data : [], m);
    if (f) {   // your transactions: average of the last 3 full months, transfers between your accounts left out
      const b3 = f.base.slice(-3), n3 = b3.length, tot = {};
      b3.forEach((b) => { Object.entries(b.cats).forEach(([c, v]) => { tot[c] = (tot[c] || 0) + v; }); if (b.invest) tot.Investing = (tot.Investing || 0) + b.invest; });
      sp = { months: n3, start: monName(b3[0].month), end: monName(b3[n3 - 1].month), income_month: b3.reduce((t, b) => t + b.pay, 0) / n3 || null,
        cats: Object.entries(tot).filter(([, v]) => v > 0).map(([cat, v]) => ({ cat, month: v / n3 })) };
    } else {
      try { sp = m.spend_json ? JSON.parse(m.spend_json) : null; } catch (e) { sp = null; }
    }
    const cats = sp && sp.cats ? sp.cats.map((c) => ({ cat: c.cat, month: c.month, group: c.group || groupOf(c.cat) })) : [];
    if (!cats.length) {
      if (num(m.loan_repay)) cats.push({ cat: 'Home loan repayments', month: num(m.loan_repay) * PER / 12, group: 'Needs' });
      if (num(m.essentials_month)) cats.push({ cat: 'Other essentials', month: num(m.essentials_month), group: 'Needs' });
      if (num(m.wants_month)) cats.push({ cat: 'Wants (eating out, shopping, fun)', month: num(m.wants_month), group: 'Wants' });
    }
    const invPay = num(st.fortnightly_aud) || 0;
    const goldWk = num(m.gold_week) || 0;
    if (!sp) {
      if (invPay) cats.push({ cat: 'Investing (IBKR and Webull)', month: invPay * 26 / 12, group: 'Saving and investing' });
      if (goldWk) cats.push({ cat: 'Gold (ABC Bullion)', month: goldWk * 52 / 12, group: 'Saving and investing' });
    }
    const sum = (g) => cats.filter((c) => c.group === g).reduce((t, c) => t + c.month, 0);
    const needs = sum('Needs'), wants = sum('Wants'), saved = sum('Saving and investing');
    const income = sp && sp.income_month ? sp.income_month : monthIn;
    const left = income != null ? income - needs - wants - saved : null;
    const pct = (x) => (income ? r1((x / income) * 100) : null);
    // where each extra dollar does most, after tax
    const loanRate = num(st.loan_rate);
    const off = (offset || []).filter((x) => x.after_tax != null).map((x) => x.after_tax).sort((a, b) => a - b);
    const sharesMid = off.length ? off[Math.floor(off.length / 2)] : null;
    const room = employer != null ? Math.max(0, CC_CAP - employer - sacNow) : null;
    const div293 = taxable != null && taxable + (employer || 0) + sacNow > 250000;
    const sacGain = r1((mr - (div293 ? 0.30 : 0.15)) * 100);
    const ladder = [
      { step: 'Emergency fund', why: 'Keep 3–6 months of essential spending in your offset or savings before investing more. It stops a job loss or big bill from forcing you to sell shares in a fall.', ret: loanRate != null ? 'Your loan rate, ' + loanRate + '%, tax-free (in the offset)' : 'Savings rate' },
      { step: 'Salary sacrifice into super', why: (room != null ? 'About ' + fmtAudPlain(room) + ' of room left under the A$32,500 cap this year. ' : '') + 'Each A$1 of pay put in before tax is taxed ' + (div293 ? 30 : 15) + '% instead of ' + r1(mr * 100) + '%, so you keep about ' + sacGain + 'c more of every dollar straight away, and earnings in super are taxed at 15% at most. Locked until at least 60.', ret: '+' + sacGain + '% on day one, then your super’s returns' },
      { step: 'Home-loan offset', why: 'Every dollar saves your loan rate, guaranteed and tax-free. ' + (loanRate != null && sharesMid != null ? (sharesMid < loanRate ? 'On the middle long-term forecast shares return about ' + sharesMid + '% after tax, less than the offset’s ' + loanRate + '%.' : 'On the middle long-term forecast shares return about ' + sharesMid + '% after tax, a little more than the offset, with the risk of falls.') : ''), ret: loanRate != null ? loanRate + '%, no risk' : 'Your loan rate' },
      { step: 'Shares (your Webull mix)', why: 'Higher long-run growth and spread beyond property and Australia, but with falls of 20–35% along the way (see the mix track records). Best for money you won’t need for 7+ years.', ret: sharesMid != null ? 'About ' + sharesMid + '% after tax (middle forecast), range shown on the Rebalance tab' : 'See the forecasts' },
      { step: 'Gold', why: 'No income and no earnings; it can hold up when shares fall. Small bars and coins cost 8–18% over the gold price, which must be made back before you profit.', ret: 'Long-run like shares in some decades, flat in others; see GLD in Market history' }
    ];
    return [{
      per_year: PER, gross, taxable, tax: tax != null ? r0(tax) : null, marginal: r1(mr * 100), take_home_year: takeHomeYr != null ? r0(takeHomeYr) : null,
      month_in: income != null ? r0(income) : null, needs: r0(needs), wants: r0(wants), saved: r0(saved), left: left != null ? r0(left) : null,
      needs_pct: pct(needs), wants_pct: pct(wants), saved_pct: pct(saved + Math.max(0, left || 0)),
      cats: cats.map((c) => ({ cat: c.cat, group: c.group, month: r0(c.month), pct: pct(c.month) })).sort((a, b) => b.month - a.month),
      from_frollo: !!sp, months: sp ? sp.months : null, period: sp ? sp.start + ' to ' + sp.end : '',
      employer, sac_now: sacNow, room, sac_gain: sacGain, div293,
      sac_takehome_cost: room != null ? r0(room * (1 - mr)) : null, sac_tax_saved: room != null ? r0(room * sacGain / 100) : null,
      loan_rate: loanRate, shares_mid: sharesMid, gold_year: r0(goldWk * 52), invest_year: r0(invPay * 26),
      offset_balance: num(m.offset_balance), savings_balance: num(m.savings_balance), emergency_months: num(m.emergency_months) || 6,
      ladder, saved_at: m.updated || ''
    }];
  }
});
const fmtAudPlain = (x) => 'A$' + Math.round(x).toLocaleString('en-AU');

dash.calc('opps', {
  inputs: ['scores', 'holdings', 'summary', 'settings'],
  title: 'Opportunities: shares to buy separately',
  description: 'Optional extras outside the core: the highest-scored shares worldwide that you don’t own yet and that make the cut in the same ranking as your own shares (a score of 60 or more and a quality score of 6 or more; at most 4 shares and 20% per sector; at most 35% in shares altogether), sized at 3.5% of your money for Top rated and 2.5% for Good. Pay for them with new money, or buy that much less of the core.',
  fn: (scores, holdings, summary, settings) => {
    const sm = (summary && summary[0]) || {};
    const T = Number(sm.total_aud) || 0;
    const byH = {};
    (holdings || []).forEach((h) => { byH[h.symbol] = h; });
    const pk = pickShares(scores, settings, T, byH);
    return pk.opps.map((c) => ({
      ticker: c.ticker, name: c.name, market: c.market, sector: c.sector, score: c.score, band: c.band, quality: c.quality,
      pct: c.w, amount_aud: T ? Math.round((c.w / 100) * T) : null,
      via: c.buy_via === 'IBKR' ? 'IBKR' : EITHER,
      listed: pk.isUS(c) ? 'in the US' : LISTED[c.market] || 'in ' + c.market,
      price: c.price, currency: c.currency, upside: c.upside, from_high: c.from_high, dip: !!c.dip,
      shares_used: pk.used, shares_cap: pk.cap
    }));
  }
});

dash.calc('offset', {
  inputs: ['settings', 'ltmix', 'forecasts'],
  title: 'Home-loan offset or shares',
  description: 'Compares the guaranteed, tax-free saving on money kept in a home-loan offset account with what each long-term forecaster expects world shares to return a year, after tax at your rate. Assumes about 2% a year arrives as dividends (taxed at your full rate) and the rest as growth. Growth is taxed under the capital gains rules that start on 1 July 2027 (most growth over a 7+ year horizon comes after that date): the cost base rises with inflation (taken as 2.5%, the middle of the RBA’s target), and the gain above inflation is taxed at your rate, at least 30% plus the 2% Medicare levy. Growth up to 30 June 2027 keeps the 50% discount, which this leaves out. Franking credits, fees and the timing of tax are left out too. GMO forecasts after inflation, so 2.5% is added; Vanguard forecasts in US$, taken as about the same in A$.',
  fn: (settings, ltmix, forecasts) => {
    const s = (settings && settings[0]) || {};
    const r = Number(s.loan_rate);
    if (!(r > 0)) return [];
    const t = Math.min(0.6, Math.max(0, (Number(s.tax_rate) || 0) / 100));
    const tcg = Math.max(t, 0.32);   // from 1 July 2027: real gains at your rate, at least 30% (plus the Medicare levy)
    const DIV = 2, INFL = 2.5;
    const L = (ltmix && ltmix[0]) || {};
    const F = {};
    (forecasts || []).forEach((f) => { if (f && f.key) F[f.key] = f; });
    const r1 = (x) => Math.round(x * 10) / 10;
    const after = (R) => { const g = R - DIV; return DIV * (1 - t) + g - tcg * Math.max(0, g - INFL); };
    let gNeed = (r - DIV * (1 - t) - tcg * INFL) / (1 - tcg);   // growth needed to match the offset
    if (gNeed < INFL) gNeed = r - DIV * (1 - t);                  // growth below inflation is not taxed
    const hurdle = DIV + gNeed;
    return [['jpm', 'J.P. Morgan', L.exp_jpm_world], ['vanguard', 'Vanguard', L.exp_vanguard_world], ['gmo', 'GMO', L.exp_gmo_world]]
      .filter((x) => x[2] !== null && x[2] !== undefined && x[2] !== '' && !isNaN(Number(x[2])))
      .map(([key, house, v]) => {
        const f = F[key] || {};
        const real = /after inflation/i.test(String(f.basis || ''));
        const R = Number(v) + (real ? INFL : 0);
        const a = after(R);
        return { key, house, as_of: f.as_of || '', horizon: f.horizon || '', added_inflation: real, before_tax: r1(R), after_tax: r1(a),
          loan_rate: r, tax_pct: r1(t * 100), vs_offset: r1(a - r), hurdle: r1(hurdle), hurdle_all_income: r1(r / (1 - t)) };
      });
  }
});

dash.calc('perf', {
  inputs: ['snapshots'],
  title: 'Your shares against the world index',
  description: 'Each Saturday snapshot prices the previous snapshot’s holdings at the new prices, in A$, so deposits, buys and sells don’t count as gains, and compares that with VT (a world index fund) over the same days. Dividends are left out of both. Weeks are chained to give the total since the first comparison. Newest first.',
  fn: (snaps) => {
    const n = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const rows = (snaps || []).filter((d) => d.kind === 'Weekly' && n(d.week_ret) !== null)
      .map((d) => ({ id: d.id, since: d.since || '', to: String(d.at || '').slice(0, 10), mine: n(d.week_ret), bench: n(d.bench_ret), covered: n(d.covered_pct) }))
      .sort((a, b) => a.to.localeCompare(b.to));
    let cm = 1, cb = 1, all = true;
    rows.forEach((r) => {
      cm *= 1 + r.mine / 100;
      if (r.bench === null) all = false; else cb *= 1 + r.bench / 100;
      r.cum_mine = Math.round((cm - 1) * 1000) / 10;
      r.cum_bench = all ? Math.round((cb - 1) * 1000) / 10 : null;
      r.diff = r.bench === null ? null : Math.round((r.mine - r.bench) * 10) / 10;
    });
    return rows.reverse();
  }
});
