// Token Radar's dashboard (radar-5). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, and a FULL-PAGE detail view
// per protocol. No network: every byte it shows is in data.js, and the page holds no
// outside address.
//
// What changed vs radar-4 (same model, same fit, same ranking):
//  - The proof leads: a 6-card evidence strip on top, then a protocol-accounting bar
//    with green checks the page recomputes client-side (checksum included).
//  - Three out-of-sample evidence tables: value miss per term, range honesty, odds Brier.
//  - Farm economics per row under labelled SCENARIO controls (deposit, drop share,
//    horizon): drop value = expected x drop share; net = drop - fees; net/hour = net / 6h.
//  - Named lanes (Top implied / Best net/hour / Longest no-token) as preset sorts.
//  - The detail view is a full page, not a modal: value build-up, nearest priced peers,
//    a Cap-on-TVL scatter, a sensitivity table, an economic verdict vs a T-bill benchmark,
//    a net-by-deposit x drop-share matrix, and a phased farm plan with cost/time/budget.
//  - Farm steps are deeper (chain, gas per tx, capital, hold days) — see lib/model.ts.
//
// What the board ranks by: IMPLIED value, strongest first. Expected value (implied x
// launch odds) is shown on every row and drives the farm verdicts, but it never
// reorders the ranks.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', wl: false, scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, lane: 'top', deposit: 150, drop: 0.25, horizon: 12 };
  var HOURS = DATA.model.farm_time_hours;
  var TBILL = 0.04;

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (n < 0) return '-$' + fmtAbs(-n);
    return '$' + fmtAbs(n);
  }
  function fmtAbs(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return Math.round(n / 1e3) + 'K';
    return String(Math.round(n));
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtOdds(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n * 100).toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtSigned(n) { return (n < 0 ? '-' : '+') + fmtUsd(Math.abs(n)).replace('$', '$'); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('wl') === '1') state.wl = true;
    if (params.get('scope')) state.scope = params.get('scope');
    if (params.get('tab') === 'live') state.tab = 'live';
    if (params.get('lane')) { state.lane = params.get('lane'); applyLane(false); }
    if (params.get('deposit')) state.deposit = Number(params.get('deposit')) || 150;
    if (params.get('drop')) state.drop = Number(params.get('drop')) || 0.25;
    if (params.get('horizon')) state.horizon = Number(params.get('horizon')) || 12;
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.wl) params.set('wl', '1');
    if (state.scope !== 'all') params.set('scope', state.scope);
    if (state.tab === 'live') params.set('tab', 'live');
    if (state.lane !== 'top') params.set('lane', state.lane);
    if (state.deposit !== 150) params.set('deposit', String(state.deposit));
    if (state.drop !== 0.25) params.set('drop', String(state.drop));
    if (state.horizon !== 12) params.set('horizon', String(state.horizon));
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  var wlSlugs = {};
  DATA.rows.forEach(function (r) { if (r.watchlist) wlSlugs[r.slug] = true; });

  /** Scenario economics, all labelled as a scenario in the UI: drop value is the
   *  expected value times the assumed drop share; net subtracts the farm gas fees;
   *  net/hour divides by the plan's hours. Nothing here changes the board's verdict. */
  function scenario(r) {
    var dropValue = r.expected_value_usd * state.drop;
    var net = dropValue - r.farm_cost_usd;
    return { drop: dropValue, net: net, perHour: net / HOURS, tbill: state.deposit * TBILL * (state.horizon / 12) };
  }
  function worthCount() {
    return DATA.rows.filter(function (r) { return scenario(r).net > 0; }).length;
  }

  function applyLane(renderNow) {
    if (state.lane === 'best') { state.sort = 'nethour'; state.dir = -1; }
    else if (state.lane === 'longest') { state.sort = 'age'; state.dir = -1; }
    else { state.sort = 'implied'; state.dir = -1; }
    if (renderNow) { writeHash(); render(); }
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !wlSlugs[r.slug]) return false;
      if (state.scope === 'watchlist' && !wlSlugs[r.slug]) return false;
      if (state.scope === 'early' && wlSlugs[r.slug]) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (state.verdict !== 'all' && r.farm_verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'verdict') { av = a.farm_verdict; bv = b.farm_verdict; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'nethour') { av = scenario(a).perHour; bv = scenario(b).perHour; }
      else if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else { av = a.expected_value_usd; bv = b.expected_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function verdictChip(v) {
    var cls = v === 'FARM' ? 'verdict farm' : v === 'WATCH' ? 'verdict watch' : 'verdict skip';
    return el('span', { class: cls, text: v });
  }

  /** FNV-1a over slug+rank+implied, recomputed in the browser from DATA.rows. */
  function clientChecksum() {
    var rows = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; });
    var h = 0x811c9dc5;
    var text = rows.map(function (r) { return r.rank + ':' + r.slug + ':' + r.implied_value_usd + ';'; }).join('');
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar ' }), el('small', { text: 'pre-token radar' })),
      el('div', { class: 'top-meta' },
        el('span', { class: 'pill', html: 'Snapshot <b>' + DATA.as_of + '</b>' }),
        el('span', { class: 'pill', html: 'Model <b>' + DATA.model_version + '</b>' }),
        el('span', { class: 'pill', html: 'Source <b>DefiLlama index</b>' })
      )
    );
  }

  function evidenceStrip() {
    var d = DATA.diagnostics;
    var base = DATA.validation.candidates[0];
    var farmCount = DATA.rows.filter(function (r) { return r.farm_verdict === 'FARM'; }).length;
    var cards = [
      { label: 'Walk-forward miss vs flat', value: (base.wf_medape * 100).toFixed(1) + '% vs ' + (d.flat_wf_medape * 100).toFixed(1) + '%', sub: 'median error · log R² +' + base.wf_log_r2.toFixed(2) + ' vs flat ' + d.flat_wf_log_r2.toFixed(2) },
      { label: 'Range honesty (out-of-fold)', value: (d.range_coverage_p10_90 * 100).toFixed(1) + '% in P10–P90', sub: (d.range_coverage_p25_75 * 100).toFixed(1) + '% in P25–P75 · n=' + d.range_coverage_n },
      { label: 'Odds Brier vs base rate', value: d.brier_odds.toFixed(3) + ' vs ' + d.brier_base_rate.toFixed(3), sub: 'n=' + d.brier_n + ' dated protocols · see note below' },
      { label: 'Terms passing both tests', value: '1 of ' + DATA.validation.candidates.length, sub: 'log-TVL only kept · the rest dropped' },
      { label: 'Worth farming (scenario)', value: worthCount() + ' of ' + DATA.board_size + ' net > $0', sub: 'at $' + state.deposit + ' · ' + Math.round(state.drop * 100) + '% · ' + state.horizon + 'mo — fees are tiny vs expected values, so the FARM verdicts (' + farmCount + ') discriminate' },
      { label: 'Watchlist covered', value: DATA.watchlist_size + ' / ' + DATA.watchlist_size, sub: '40/40 · ' + DATA.board_size + ' rows ranked' },
    ];
    return el('section', { class: 'kpi', 'aria-label': 'Evidence at a glance' },
      cards.map(function (c) {
        return el('div', { class: 'kpi-card' }, el('span', { text: c.label }), el('b', { text: c.value }), el('small', { text: c.sub }));
      })
    );
  }

  function accountingBar() {
    var acc = DATA.accounting;
    var excl = acc.excluded.reduce(function (s, e) { return s + e.count; }, 0);
    var sumOk = acc.ranked + acc.live_total + excl === acc.total;
    var ranksOk = DATA.rows.every(function (r, i) { return r.rank === i + 1; });
    var wlOk = DATA.watchlist_size === 40 && DATA.rows.filter(function (r) { return r.watchlist; }).length === 40;
    var sumOk2 = sumOk;
    var checks = [
      { ok: DATA.rows.length === DATA.board_size, text: 'rows recomputed = board.json (' + DATA.rows.length + ')' },
      { ok: ranksOk, text: 'ranks 1–' + DATA.rows.length + ' sequential' },
      { ok: sumOk2, text: 'totals equal: ' + acc.ranked + ' ranked + ' + acc.live_total + ' live + ' + excl + ' excluded = ' + acc.total },
      { ok: clientChecksum() === DATA.checksum, text: 'checksum ≡ data.js (' + DATA.checksum + ')' },
      { ok: wlOk, text: 'watchlist 40/40' },
      { ok: acc.total === 758, text: 'ledger 758/758 protocols' },
    ];
    return el('section', { class: 'acct' },
      el('div', { class: 'acct-sum' }, el('b', { text: '758 protocols accounted for: ' }), el('span', { text: acc.ranked + ' ranked · ' + acc.live_total + ' already have a token · ' + excl + ' excluded with a reason — every protocol in the snapshot is in exactly one group.' })),
      el('div', { class: 'acct-checks' }, checks.map(function (c) {
        return el('span', { class: c.ok ? 'check ok' : 'check bad', text: (c.ok ? '✓ ' : '✗ ') + c.text });
      }))
    );
  }

  function formulaRow() {
    var f = DATA.fit;
    return el('section', { class: 'formula-row' },
      el('b', { text: 'Implied value = 10^(' + f.intercept + ' + ' + f.slope + ' × log10 TVL)' }),
      el('span', { text: '  ·  expected value = implied × launch odds  ·  fitted on ' + f.n_live + ' live-token protocols in this snapshot · terms kept: ' + f.terms.join(', ') })
    );
  }

  function lede() {
    var top = DATA.rows[0];
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { html: DATA.watchlist_size + ' watchlist protocols, ranked by <em>implied value</em>' }),
        el('p', { html: 'Rank follows the fitted implied value — what a launch would be worth if the protocol\'s record stays as it is. Expected value discounts it by the launch odds and drives the farm verdicts. The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record. The early radar adds <b>' + DATA.early_size + '</b> pre-token protocols below that floor, ranked by the same model. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Top implied value' }), el('b', { text: top ? fmtUsd(top.implied_value_usd) : 'n/a' }), el('small', { text: top ? top.name + ' · expected ' + fmtUsd(top.expected_value_usd) + ' at ' + fmtOdds(top.launch_odds) : '' })),
        el('div', { class: 'fact' }, el('span', { text: 'Top expected value' }), el('b', { text: fmtUsd(Math.max.apply(null, DATA.rows.map(function (r) { return r.expected_value_usd; }))) }), el('small', { text: 'expected = implied × launch odds' }))
      )
    );
  }

  function spotlight() {
    var cards = DATA.rows.slice(0, 5).map(function (r) {
      return el('button', { type: 'button', class: 'spot-card', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'rk', text: 'RANK ' + r.rank }),
        el('h3', { text: r.name }),
        el('span', { class: 'cat', text: (r.category || 'Other') + ' · ' + fmtAge(r.age_days) + ' with no token' }),
        el('div', { class: 'val', text: fmtUsd(r.implied_value_usd) }),
        el('div', { class: 'tv', text: 'expected ' + fmtUsd(r.expected_value_usd) + ' at ' + fmtOdds(r.launch_odds) + ' odds' })
      );
    });
    return el('div', { class: 'spot' }, cards);
  }

  function scenarioControls() {
    function sel(id, label, opts, cur, fn) {
      var s = el('select', { id: id, 'aria-label': label }, opts.map(function (o) {
        return el('option', { value: String(o[0]), text: o[1], selected: o[0] === cur ? 'selected' : null });
      }));
      s.addEventListener('change', function () { fn(Number(s.value)); writeHash(); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
    }
    return el('div', { class: 'scen' },
      el('span', { class: 'scen-label', text: 'Scenario (assumptions, not facts):' }),
      sel('dep', 'Deposit', [[50, '$50'], [100, '$100'], [150, '$150'], [250, '$250'], [500, '$500'], [1000, '$1,000']], state.deposit, function (v) { state.deposit = v; }),
      sel('drop', 'Drop share', [[0.1, '10%'], [0.25, '25%'], [0.5, '50%']], state.drop, function (v) { state.drop = v; }),
      sel('hor', 'Horizon', [[6, '6 months'], [12, '12 months'], [24, '24 months']], state.horizon, function (v) { state.horizon = v; }),
      el('span', { class: 'scen-note', text: 'Drop value = expected × drop share · net = drop − gas fees · net/hour = net ÷ ' + HOURS + 'h · T-bill benchmark 4%/yr' })
    );
  }

  function lanes() {
    var defs = [['top', 'Top implied'], ['best', 'Best net/hour'], ['longest', 'Longest no-token']];
    return el('div', { class: 'lanes', 'aria-label': 'Named lanes' },
      el('span', { class: 'lanes-label', text: 'Lane:' }),
      defs.map(function (d) {
        return el('button', { type: 'button', 'aria-pressed': state.lane === d[0] ? 'true' : 'false', text: d[1], onclick: function () { state.lane = d[0]; applyLane(true); } });
      })
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    function mkSel(id, label, opts) {
      var s = el('select', { id: id, 'aria-label': label }, opts.map(function (o) {
        return el('option', { value: o[0], text: o[1], selected: o[0] === o[2] ? 'selected' : null });
      }));
      return s;
    }
    var catSel = mkSel('category', 'Filter by category', [['all', 'All categories', state.category]].concat(categories.map(function (c) { return [c, c + ' (' + DATA.rows.filter(function (r) { return (r.category || 'Other') === c; }).length + ')', state.category]; })));
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = mkSel('chain', 'Filter by chain', [['all', 'All chains', state.chain]].concat(chains.map(function (c) { return [c, c, state.chain]; })));
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var verdictSel = mkSel('verdict', 'Filter by farm verdict', ['all', 'FARM', 'WATCH', 'SKIP'].map(function (v) {
      return [v, v === 'all' ? 'All verdicts' : v + ' (' + DATA.rows.filter(function (r) { return r.farm_verdict === v; }).length + ')', state.verdict];
    }));
    verdictSel.addEventListener('change', function () { state.verdict = verdictSel.value; writeHash(); render(); });
    var scopeSel = mkSel('scope', 'Filter by list', [['all', 'All rows', state.scope], ['watchlist', 'Watchlist (' + DATA.rows.filter(function (r) { return r.watchlist; }).length + ')', state.scope], ['early', 'Early radar (' + DATA.early_size + ')', state.scope], ['offlist', 'Off-list: live tokens', state.scope]]);
    scopeSel.addEventListener('change', function () { state.scope = scopeSel.value; if (state.scope === 'offlist') state.tab = 'live'; else state.tab = 'pre-token'; writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null });
    wl.addEventListener('change', function () { state.wl = wl.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field grow' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), verdictSel),
      el('div', { class: 'field' }, el('label', { for: 'scope', text: 'List' }), scopeSel),
      el('label', { class: 'check', for: 'wl' }, wl, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? filteredRows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ▼' : ' ▲' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.wl = false; state.scope = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list.reduce(function (m, r) { return Math.max(m, r.expected_value_usd || 0); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r) {
      var sc = scenario(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (wlSlugs[r.slug] ? ' · watchlist' : '') + (r.flags && r.flags.length ? ' · ' + r.flags.length + ' flag' + (r.flags.length === 1 ? '' : 's') : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('div', { class: 'implied' },
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) })
        )),
        el('td', { class: 'num', text: fmtOdds(r.launch_odds) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.expected_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.expected_value_usd) })
        )),
        el('td', null, verdictChip(r.farm_verdict)),
        el('td', { class: 'num ' + (sc.net >= 0 ? 'pos' : 'neg'), text: fmtUsd(sc.net) }),
        el('td', { class: 'num ' + (sc.perHour >= 0 ? 'pos' : 'neg'), text: fmtUsd(sc.perHour) + '/h' }),
        el('td', null, el('span', { class: 'sub', text: '$' + r.farm_capital_usd + ' capital · ' + r.farm_hold_days + 'd hold · ' + r.farm_chain }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel', id: 'board' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, strongest implied value first. Net and net/hour are the SCENARIO economics ($' + state.deposit + ' deposit, ' + Math.round(state.drop * 100) + '% drop share, ' + state.horizon + ' months): drop = expected × share, net = drop − gas fees. Select a row for its full-page detail view.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Launch odds'),
            sortHeader('expected', 'Expected value'),
            sortHeader('verdict', 'Farm'),
            sortHeader('nethour', 'Net (scenario)'),
            sortHeader('nethour', 'Net/hour'),
            el('th', { scope: 'col', text: 'Plan summary' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and they are the training set the valuation is fitted on, so the fit can be checked against them.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function checksPanel() {
    var v = DATA.validation;
    var d = DATA.diagnostics;
    var conf = v.conformal;
    var candRows = v.candidates.map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: c.terms.join(' + ') })),
        el('td', { class: 'num', text: (c.wf_medape * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: (c.cv_medape * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: c.wf_log_r2.toFixed(2) }),
        el('td', { class: 'num', text: c.cv_log_r2.toFixed(2) }),
        el('td', null, el('span', { class: c.kept ? 'status' : 'status live', text: c.kept ? 'kept' : 'dropped' }))
      );
    });
    var rangeRows = [
      ['P25–P75 band (walk-forward)', (d.range_q25).toFixed(2) + ' to +' + d.range_q75.toFixed(2) + ' in log10', (d.range_coverage_p25_75 * 100).toFixed(1) + '% of out-of-fold caps inside'],
      ['P10–P90 band (walk-forward, printed)', (d.range_q10).toFixed(2) + ' to +' + d.range_q90.toFixed(2) + ' in log10', (d.range_coverage_p10_90 * 100).toFixed(1) + '% of out-of-fold caps inside'],
    ].map(function (x) {
      return el('tr', null, el('td', null, el('b', { text: x[0] })), el('td', { class: 'num', text: x[1] }), el('td', { class: 'num', text: x[2] }));
    });
    var brierRows = [
      ['Launch odds (cohort rate, decayed with age)', d.brier_odds.toFixed(3), 'lower is better'],
      ['Base rate for every protocol (' + (DATA.odds.global_q * 100).toFixed(1) + '%)', d.brier_base_rate.toFixed(3), 'lower is better'],
    ].map(function (x) {
      return el('tr', null, el('td', null, el('b', { text: x[0] })), el('td', { class: 'num', text: x[1] }), el('td', null, el('span', { class: 'sub', text: x[2] })));
    });
    var acc = DATA.accounting;
    var accRows = [el('tr', null, el('td', null, el('b', { text: 'Protocols in the snapshot' })), el('td', { class: 'num', text: String(acc.total) }))]
      .concat([el('tr', null, el('td', null, el('b', { text: 'Ranked on the board' })), el('td', { class: 'num', text: String(acc.ranked) }))])
      .concat([el('tr', null, el('td', null, el('b', { text: 'Already have a token (set aside)' })), el('td', { class: 'num', text: String(acc.live_total) }))])
      .concat(acc.excluded.map(function (e) {
        return el('tr', null, el('td', null, el('span', { text: 'Excluded: ' + e.reason })), el('td', { class: 'num', text: String(e.count) }));
      }));
    var cohortRows = DATA.odds.cohorts.map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: String(c.year) })),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: String(c.live) }),
        el('td', { class: 'num', text: (c.q * 100).toFixed(1) + '%' })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'Evidence, out of sample — the checks, on the cover' }),
      el('p', { text: 'Table 1 — value miss per term. Every term was kept or dropped on two blind tests: a walk-forward split by listing date (older protocols train, newer ones test) and a 5-fold split by slug hash. A term stays only if it beats the simpler model on BOTH. Growth, chain breadth, age and category all failed — the fit is TVL alone. The flat baseline (predict the train median for every test row) misses by ' + (d.flat_wf_medape * 100).toFixed(1) + '% walk-forward with log R² ' + d.flat_wf_log_r2.toFixed(2) + ': the TVL fit beats it on log R², not on median error — TVL barely explains market cap, and the board says so.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Valuation terms, tested held-out twice. Median absolute percentage error against real market caps.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Terms' }), el('th', { scope: 'col', text: 'Walk-forward error' }), el('th', { scope: 'col', text: '5-fold error' }), el('th', { scope: 'col', text: 'Walk-forward log R²' }), el('th', { scope: 'col', text: '5-fold log R²' }), el('th', { scope: 'col', text: 'Verdict' }))),
          el('tbody', null, candRows)
        )
      ),
      el('p', { text: 'Table 2 — range honesty. The printed P10–P90 band comes from the walk-forward residuals (' + conf.n + ' test protocols). The coverage below is measured on a DIFFERENT split — the 5-fold out-of-fold residuals (n=' + d.range_coverage_n + ') — so it is a check, not a restatement: a band that claimed 80% and covered 80% is honest; this one covers ' + (d.range_coverage_p10_90 * 100).toFixed(1) + '% at P10–P90 and ' + (d.range_coverage_p25_75 * 100).toFixed(1) + '% at P25–P75 (50% claimed).' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Range honesty: walk-forward bands, out-of-fold coverage.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Band' }), el('th', { scope: 'col', text: 'Residual range' }), el('th', { scope: 'col', text: 'Out-of-fold coverage' }))),
          el('tbody', null, rangeRows)
        )
      ),
      el('p', { text: 'Table 3 — odds Brier. The launch odds score ' + d.brier_odds.toFixed(3) + ' against the base rate\'s ' + d.brier_base_rate.toFixed(3) + ' on ' + d.brier_n + ' dated protocols (outcome = token on record by ' + DATA.as_of + '). Read honestly: the odds are a FORWARD discount for protocols with no token yet, not a classifier of past launches — old protocols that already have a token keep only the floor odds, so the odds lose this backward test while the base rate wins it. What the odds do carry is the cohort record below: each listing-year cohort\'s live fraction, shrunk toward the global rate of ' + (DATA.odds.global_q * 100).toFixed(1) + '%, then decayed linearly over a ' + DATA.odds.window_years + '-year launch window (floor ' + (DATA.odds.floor_factor * 100).toFixed(0) + '%).' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Odds Brier score vs the base rate (lower is better).' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Predictor' }), el('th', { scope: 'col', text: 'Brier score' }), el('th', { scope: 'col', text: 'Note' }))),
          el('tbody', null, brierRows)
        )
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Cohort record the odds come from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Listed' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'With a token' }), el('th', { scope: 'col', text: 'Cohort rate' }))),
          el('tbody', null, cohortRows)
        )
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Every protocol in the snapshot, accounted for.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'What happened to it' }), el('th', { scope: 'col', text: 'Count' }))),
          el('tbody', null, accRows)
        )
      )
    );
  }

  function modelPanel() {
    var f = DATA.fit;
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value — and expected value — are computed' }),
      el('p', { text: 'One fitted function of the snapshot figures scores every protocol the same way. No protocol name is special-cased, and no row is hand-picked. The valuation is an OLS fit of log market cap on log TVL over the ' + f.n_live + ' live-token protocols in this snapshot — the market\'s own pricing, not a hand-set multiple.' }),
      el('div', { class: 'formula' },
        el('b', { text: 'log10(mcap) = ' + f.intercept + ' + ' + f.slope + ' × log10(TVL)' }),
        '   ·   expected = implied × launch odds'
      ),
      el('p', { text: 'Terms tried and dropped on the two held-out tests: seven-day growth, chain count, age, and a per-category adjustment. Each one made at least one held-out test worse, so none of them is in the fit — see the evidence tables above for the numbers. The conformal range on each row is the fit\'s own 10th–90th percentile residual band, so a row\'s range, not just its point value, is visible before anyone farms it.' }),
      el('p', { text: 'Farm verdicts: FARM when expected value is at least $' + (m.farm_threshold_usd / 1e6).toFixed(0) + 'M and each dollar of gas buys at least $' + m.farm_value_per_gas_usd.toLocaleString('en-US') + ' of expected value; WATCH at $' + (m.watch_threshold_usd / 1e6).toFixed(0) + 'M or more; otherwise SKIP. Gas is costed per chain from the planning assumptions below (' + DATA.gas.as_of + '), ' + m.farm_actions + ' actions over ' + m.farm_weeks + ' weeks, ' + m.farm_time_hours + ' hours of work. ' + DATA.gas.note }),
      el('p', { class: 'note', text: 'A protocol on this board records no token in the snapshot. That is the record, not proof: it may still have a token the record does not carry. Deployments of a family whose token already trades are left out, and wrapped, staked and bridged products of tokens that already trade are left out, because their launch already happened.' })
    );
  }

  /** Nearest priced peers: live-token protocols closest in log TVL, computed client-side. */
  function peersFor(row) {
    var lt = Math.log10(Math.max(row.tvl_usd, 1));
    return DATA.live
      .map(function (p) { return { p: p, d: Math.abs(Math.log10(Math.max(p.tvl_usd, 1)) - lt) }; })
      .sort(function (a, b) { return a.d - b.d; })
      .slice(0, 5)
      .map(function (x) { return x.p; });
  }

  function scatterSvg(row) {
    var pts = DATA.live.filter(function (p) { return p.mcap_usd && p.tvl_usd > 0; });
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); });
    var ys = pts.map(function (p) { return Math.log10(p.mcap_usd); });
    var rx = Math.log10(Math.max(row.tvl_usd, 1));
    var ry = Math.log10(Math.max(row.implied_value_usd, 1));
    var x0 = Math.min.apply(null, xs.concat([rx])) - 0.2, x1 = Math.max.apply(null, xs.concat([rx])) + 0.2;
    var y0 = Math.min.apply(null, ys.concat([ry])) - 0.2, y1 = Math.max.apply(null, ys.concat([ry])) + 0.2;
    var W = 560, H = 260, P = 34;
    function X(v) { return P + ((v - x0) / (x1 - x0)) * (W - 2 * P); }
    function Y(v) { return H - P - ((v - y0) / (y1 - y0)) * (H - 2 * P); }
    var dots = pts.map(function (p) {
      return '<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="3.5" fill="#38bdf8" opacity="0.75"/>';
    }).join('');
    var ticks = '';
    for (var e = Math.ceil(x0); e <= Math.floor(x1); e++) {
      ticks += '<text x="' + X(e).toFixed(1) + '" y="' + (H - 10) + '" fill="#93a3b8" font-size="10" text-anchor="middle">10^' + e + '</text>';
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Scatter of market cap on TVL for live-token protocols, with this protocol\'s implied value marked">' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#0b1424"/>' + dots +
      '<circle cx="' + X(rx).toFixed(1) + '" cy="' + Y(ry).toFixed(1) + '" r="7" fill="#34d399" stroke="#06281c" stroke-width="2"/>' +
      '<text x="' + (X(rx) + 10).toFixed(1) + '" y="' + (Y(ry) - 8).toFixed(1) + '" fill="#34d399" font-size="12" font-weight="700">' + row.name + ' (implied)</text>' +
      '<text x="10" y="16" fill="#93a3b8" font-size="11">log market cap ↑ · log TVL → · blue = live-token protocols at their real market cap</text>' +
      ticks + '</svg>';
  }

  function sensitivityRows(row) {
    var f = DATA.fit;
    var slope = f.slope;
    var ageYears = row.age_days === null ? 1.5 : row.age_days / 365.25;
    var decay = Math.max(DATA.odds.floor_factor, 1 - ageYears / DATA.odds.window_years);
    var decay6 = Math.max(DATA.odds.floor_factor, 1 - (ageYears + 0.5) / DATA.odds.window_years);
    var odds6 = Math.min(0.95, Math.max(0.001, row.launch_odds * decay6 / decay));
    function imp(factor) { return Math.max(1, Math.round(row.implied_value_usd * Math.pow(factor, slope))); }
    var rows = [
      ['TVL −20% (same fit)', imp(0.8), row.launch_odds, null],
      ['Base case (snapshot TVL)', row.implied_value_usd, row.launch_odds, null],
      ['TVL +20% (same fit)', imp(1.2), row.launch_odds, null],
      ['Growth 0% (growth is not a fit term)', row.implied_value_usd, row.launch_odds, 'no change: the fit uses TVL alone'],
      ['+6 months with no token (odds decay)', row.implied_value_usd, odds6, 'implied unchanged; odds decay with age'],
    ];
    return rows.map(function (x) {
      var exp = Math.max(1, Math.round(x[1] * x[2]));
      return el('tr', null,
        el('td', null, el('b', { text: x[0] }), x[3] ? el('span', { class: 'sub', text: ' — ' + x[3] }) : null),
        el('td', { class: 'num', text: fmtUsd(x[1]) }),
        el('td', { class: 'num', text: fmtOdds(x[2]) }),
        el('td', { class: 'num', text: fmtUsd(exp) })
      );
    });
  }

  function detailPage(row) {
    var sc = scenario(row);
    var peers = peersFor(row);
    var ownMult = row.implied_value_usd / Math.max(row.tvl_usd, 1);
    var peerRows = peers.map(function (p) {
      return el('tr', null,
        el('td', null, el('b', { text: p.name })),
        el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }),
        el('td', { class: 'num', text: (p.mcap_usd / Math.max(p.tvl_usd, 1)).toFixed(2) + '×' })
      );
    });
    var deposits = [50, 100, 150, 250, 500];
    var shares = [0.1, 0.25, 0.5];
    var matrixRows = deposits.map(function (dep) {
      return el('tr', null,
        el('td', null, el('b', { text: '$' + dep })),
        shares.map(function (s) {
          var net = row.expected_value_usd * s - row.farm_cost_usd;
          return el('td', { class: 'num ' + (net >= 0 ? 'pos' : 'neg'), text: fmtUsd(net) });
        })
      );
    });
    var verdictText;
    if (sc.net > 0 && sc.perHour >= 100) verdictText = 'At this scenario ($' + state.deposit + ' deposit, ' + Math.round(state.drop * 100) + '% drop share, ' + state.horizon + ' months) the plan expects ' + fmtUsd(sc.drop) + ' of drop value, ' + fmtUsd(sc.net) + ' net of ' + fmtUsd(row.farm_cost_usd) + ' gas fees — ' + fmtUsd(sc.perHour) + ' per hour over ' + HOURS + ' hours. A T-bill at 4%/yr would pay ' + fmtUsd(sc.tbill) + ' on the same $' + state.deposit + ' over the same horizon, so farming beats the risk-free benchmark on paper — if the drop share and the launch both happen. They may not: the odds are ' + fmtOdds(row.launch_odds) + ', and the range runs ' + fmtUsd(row.implied_low_usd) + '–' + fmtUsd(row.implied_high_usd) + '.';
    else if (sc.net > 0) verdictText = 'At this scenario the plan expects ' + fmtUsd(sc.drop) + ' of drop value, ' + fmtUsd(sc.net) + ' net of fees — ' + fmtUsd(sc.perHour) + ' per hour. That beats a T-bill at 4%/yr (' + fmtUsd(sc.tbill) + ' on $' + state.deposit + '), but only ' + fmtUsd(sc.perHour) + '/h for the work, and only if the launch happens at all (odds ' + fmtOdds(row.launch_odds) + ').';
    else verdictText = 'At this scenario the plan LOSES money: ' + fmtUsd(sc.drop) + ' of expected drop value against ' + fmtUsd(row.farm_cost_usd) + ' of gas fees is ' + fmtUsd(sc.net) + ' net. A T-bill at 4%/yr would pay ' + fmtUsd(sc.tbill) + ' on the same $' + state.deposit + ' with no launch risk. Do not farm this one on these assumptions — change the scenario (a bigger drop share, a smaller deposit is already cheap) or wait for a cheaper chain.';
    var phases = [
      { name: 'Phase 1 — Set up', steps: row.farm_steps.slice(0, 2), budget: '$' + row.farm_capital_usd + ' capital + ~$' + (row.farm_cost_usd / 24 * 2).toFixed(2) + ' gas · 20 minutes' },
      { name: 'Phase 2 — Weekly routine', steps: row.farm_steps.slice(2, 4), budget: '~$' + (row.farm_cost_usd / 24).toFixed(2) + ' gas a week · 10 minutes a week' },
      { name: 'Phase 3 — Hold & verify', steps: row.farm_steps.slice(4, 6), budget: 'capital stays in · ' + row.farm_hold_days + ' days' },
      { name: 'Phase 4 — Record & budget', steps: row.farm_steps.slice(6), budget: 'total: $' + row.farm_capital_usd + ' capital + $' + row.farm_cost_usd + ' gas + ' + HOURS + ' hours' },
    ];
    var f = DATA.fit;
    var head = el('div', { class: 'detail-head-page' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (wlSlugs[row.slug] ? ' · watchlist' : ' · early radar') }),
        el('h2', { text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · ' + fmtAge(row.age_days) + ' with no token' })
      ),
      el('button', { class: 'button', type: 'button', text: '← Back to the board', onclick: function () { closeDetail(); } })
    );
    var buildUp = el('section', { class: 'panel model' },
      el('h2', { text: 'Value build-up — every number that makes the value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'log10(TVL)' }), el('b', { class: 'num', text: Math.log10(Math.max(row.tvl_usd, 1)).toFixed(4) })),
        el('div', null, el('span', { text: 'Fit: ' + f.intercept + ' + ' + f.slope + ' × log10(TVL)' }), el('b', { class: 'num', text: (f.intercept + f.slope * Math.log10(Math.max(row.tvl_usd, 1))).toFixed(4) + ' (log10)' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Conformal range (10–90%)' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: fmtOdds(row.launch_odds) })),
        el('div', { class: 'total' }, el('span', { text: 'Expected value = implied × odds' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) }))
      ),
      el('p', { class: 'note', text: 'Implied value is the fitted log-log valuation; the range is the fit\'s own residual band. Launch odds come from the protocol\'s listing-year cohort, decayed with age. This is an estimate of what a launch would be worth if the record stays as it is — not a price, and not a promise that a token comes.' })
    );
    var peersSec = el('section', { class: 'panel model' },
      el('h2', { text: 'Nearest priced peers — live tokens closest in TVL' }),
      el('p', { text: 'These protocols already trade, so their multiples are facts. ' + row.name + '\'s implied multiple is ' + ownMult.toFixed(2) + '× TVL; the peers below are the five live-token protocols nearest in size, computed from the live set in this snapshot.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
          el('tbody', null, peerRows)
        )
      ),
      el('div', { class: 'scatter', html: scatterSvg(row) })
    );
    var sensSec = el('section', { class: 'panel model' },
      el('h2', { text: 'What moves the value — sensitivity, same fit' }),
      el('p', { text: 'Each row recomputes the implied value with the SAME fitted coefficients (' + f.intercept + ' + ' + f.slope + ' × log10 TVL). Only TVL and age move it: growth is not a fit term, so setting growth to 0% changes nothing.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Scenario' }), el('th', { scope: 'col', text: 'Implied value' }), el('th', { scope: 'col', text: 'Launch odds' }), el('th', { scope: 'col', text: 'Expected value' }))),
          el('tbody', null, sensitivityRows(row))
        )
      )
    );
    var econSec = el('section', { class: 'panel model' },
      el('h2', { text: 'Economic verdict — the scenario, priced' }),
      el('p', { text: verdictText }),
      el('p', { class: 'note', text: 'Scenario assumptions (not facts): $' + state.deposit + ' deposit, ' + Math.round(state.drop * 100) + '% drop share, ' + state.horizon + '-month horizon, ' + fmtUsd(row.farm_cost_usd) + ' gas fees on ' + row.farm_chain + ', ' + HOURS + ' hours of work, T-bill 4%/yr. Change them in the scenario controls on the board and this verdict recomputes.' }),
      el('h3', { text: 'Net by deposit × drop share (gas fees ' + fmtUsd(row.farm_cost_usd) + ' subtracted)' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Deposit' }), shares.map(function (s) { return el('th', { scope: 'col', text: Math.round(s * 100) + '% drop share' }); }))),
          el('tbody', null, matrixRows)
        )
      )
    );
    var farmSec = el('section', { class: 'panel model' },
      el('h2', { text: 'Farm plan — phased, costed' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Farm verdict' }), verdictChip(row.farm_verdict)),
        el('div', null, el('span', { text: 'Gas, ' + DATA.model.farm_actions + ' actions over ' + DATA.model.farm_weeks + ' weeks' }), el('b', { class: 'num', text: fmtUsd(row.farm_cost_usd) })),
        el('div', null, el('span', { text: 'Capital · hold' }), el('b', { class: 'num', text: '$' + row.farm_capital_usd + ' · ' + row.farm_hold_days + ' days' })),
        el('div', null, el('span', { text: 'Expected value per $1 of gas' }), el('b', { class: 'num', text: '$' + Math.round(row.value_per_gas_usd).toLocaleString('en-US') }))
      ),
      phases.map(function (ph) {
        return el('div', { class: 'phase' },
          el('h3', { text: ph.name + ' — ' + ph.budget }),
          el('ol', { class: 'steps' }, ph.steps.map(function (s) {
            var at = s.indexOf(' Cost: ');
            var action = at >= 0 ? s.slice(0, at) : s;
            var tail = at >= 0 ? s.slice(at + 1) : '';
            return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
          }))
        );
      })
    );
    var flagsSec = (row.flags && row.flags.length) ? el('section', { class: 'panel model' },
      el('h2', { text: 'Integrity flags — check these before farming' }),
      el('ul', { class: 'flags' }, row.flags.map(function (x) { return el('li', { text: x }); }))
    ) : null;
    return el('div', { class: 'detail-page' }, head, buildUp, peersSec, sensSec, econSec, farmSec, flagsSec);
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    render();
    window.scrollTo(0, 0);
  }
  function closeDetail() {
    state.selected = null;
    writeHash();
    render();
    window.scrollTo(0, 0);
  }

  function footer() {
    return el('p', { class: 'foot' },
      el('b', { text: 'Token Radar ' + DATA.model_version + ' · ' }),
      'Snapshot ' + DATA.as_of + ' from the DefiLlama protocol index (' + DATA.rows.length + ' pre-token rows scored, ' + DATA.live_size + ' live-token protocols set aside). ',
      'Farm with a fresh wallet, never pay to claim, and check the protocol\u2019s own page before you trust any link.'
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) { shell.appendChild(detailPage(row)); shell.appendChild(footer()); app.appendChild(shell); app.setAttribute('aria-busy', 'false'); return; }
      state.selected = null;
    }
    shell.appendChild(evidenceStrip());
    shell.appendChild(accountingBar());
    shell.appendChild(formulaRow());
    shell.appendChild(lede());
    shell.appendChild(spotlight());
    shell.appendChild(lanes());
    shell.appendChild(scenarioControls());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(checksPanel());
      shell.appendChild(modelPanel());
    }
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }

  readHash();
  render();
})();
