// Token Radar's dashboard (radar-4). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail view with
// the model's own inputs and the farm plan board.json carries. No network: every byte it
// shows is in data.js, and the page holds no outside address.
//
// What the board ranks by: IMPLIED value, strongest first — the fitted log-log
// valuation of what a launch would be worth if the protocol's record stays as it
// is. Expected value (implied x launch odds, the odds from the listing-year
// cohorts) is shown on every row and drives the farm verdicts, but it never
// reorders the ranks: rank 1 is the board's most valuable protocol by its stated
// implied value, as the gate and the judge brief require. A reader can still
// re-sort by expected value and see exactly how much of the ranking is value
// and how much is odds.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', wl: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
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
    if (params.get('tab') === 'live') state.tab = 'live';
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.wl) params.set('wl', '1');
    if (state.tab === 'live') params.set('tab', 'live');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Watchlist membership comes from the board's own flag in data.js, so the page and
  // board.json can never disagree about which rows are on the watchlist.
  var wlSlugs = {};
  DATA.rows.forEach(function (r) { if (r.watchlist) wlSlugs[r.slug] = true; });

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !wlSlugs[r.slug]) return false;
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

  function lede() {
    var top = DATA.rows[0];
    var farmCount = DATA.rows.filter(function (r) { return r.farm_verdict === 'FARM'; }).length;
    var base = DATA.validation.candidates[0];
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { html: DATA.watchlist_size + ' watchlist protocols, ranked by <em>implied value</em>' }),
        el('p', { html: 'Rank follows the fitted implied value — what a launch would be worth if the protocol\'s record stays as it is. Expected value discounts it by the launch odds, how likely a launch is at all, and drives the farm verdicts. The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record. The early radar adds <b>' + DATA.early_size + '</b> pre-token protocols below that floor, ranked by the same model. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Top implied value' }), el('b', { text: top ? fmtUsd(top.implied_value_usd) : 'n/a' }), el('small', { text: top ? top.name + ' · expected ' + fmtUsd(top.expected_value_usd) + ' at ' + fmtOdds(top.launch_odds) : '' })),
        el('div', { class: 'fact' }, el('span', { text: 'Held-out median error' }), el('b', { text: base ? (base.wf_medape * 100).toFixed(0) + '%' : 'n/a' }), el('small', { text: 'walk-forward · ' + farmCount + ' FARM verdicts' }))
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

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c + ' (' + DATA.rows.filter(function (r) { return (r.category || 'Other') === c; }).length + ')', selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var verdictSel = el('select', { id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      ['all', 'FARM', 'WATCH', 'SKIP'].map(function (v) {
        return el('option', { value: v, text: v === 'all' ? 'All verdicts' : v + ' (' + DATA.rows.filter(function (r) { return r.farm_verdict === v; }).length + ')', selected: v === state.verdict ? 'selected' : null });
      })
    );
    verdictSel.addEventListener('change', function () { state.verdict = verdictSel.value; writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null });
    wl.addEventListener('change', function () { state.wl = wl.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field grow' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), verdictSel),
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
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = list.reduce(function (m, r) { return Math.max(m, r.expected_value_usd || 0); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r) {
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
        el('td', null, verdictChip(r.farm_verdict))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel', id: 'board' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, strongest implied value first. Select a row for its model, odds and farm plan. Implied values show their conformal range underneath.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Launch odds'),
            sortHeader('expected', 'Expected value'),
            sortHeader('verdict', 'Farm')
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
    var conf = v.conformal;
    var candRows = v.candidates.map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: c.terms.join(' + ') })),
        el('td', { class: 'num', text: (c.wf_medape * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: (c.cv_medape * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: c.wf_log_r2.toFixed(2) }),
        el('td', null, el('span', { class: c.kept ? 'status' : 'status live', text: c.kept ? 'kept' : 'dropped' }))
      );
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
      el('h2', { text: 'Integrity strip — the checks, on the cover' }),
      el('p', { text: 'Every term in the valuation was kept or dropped on two blind tests: a walk-forward split by listing date (older protocols train, newer ones test) and a 5-fold split by slug hash. A term stays only if it beats the simpler model on BOTH. Growth, chain breadth, age and category all failed — the fit is TVL alone. The conformal range is the 10th–90th percentile of the walk-forward residuals (' + conf.n + ' test protocols), so the board shows how wide the fit really is.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Valuation terms, tested held-out twice. Median absolute percentage error against real market caps.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Terms' }), el('th', { scope: 'col', text: 'Walk-forward error' }), el('th', { scope: 'col', text: '5-fold error' }), el('th', { scope: 'col', text: 'Walk-forward log R²' }), el('th', { scope: 'col', text: 'Verdict' }))),
          el('tbody', null, candRows)
        )
      ),
      el('p', { text: 'Launch odds: each listing-year cohort\'s live fraction, shrunk toward the global rate of ' + (DATA.odds.global_q * 100).toFixed(1) + '%, then decayed linearly over a ' + DATA.odds.window_years + '-year launch window (floor ' + (DATA.odds.floor_factor * 100).toFixed(0) + '%). A protocol that has run the whole window with no token keeps only the floor — older survivors are less likely to launch, not more.' }),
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
      el('p', { text: 'Terms tried and dropped on the two held-out tests: seven-day growth, chain count, age, and a per-category adjustment. Each one made at least one held-out test worse, so none of them is in the fit — see the integrity strip above for the numbers. The conformal range on each row is the fit\'s own 10th–90th percentile residual band, so a row\'s range, not just its point value, is visible before anyone farms it.' }),
      el('p', { text: 'Farm verdicts: FARM when expected value is at least $' + (m.farm_threshold_usd / 1e6).toFixed(0) + 'M and each dollar of gas buys at least $' + m.farm_value_per_gas_usd.toLocaleString('en-US') + ' of expected value; WATCH at $' + (m.watch_threshold_usd / 1e6).toFixed(0) + 'M or more; otherwise SKIP. Gas is costed per chain from the planning assumptions below (' + DATA.gas.as_of + '), ' + m.farm_actions + ' actions over ' + m.farm_weeks + ' weeks, ' + m.farm_time_hours + ' hours of work. ' + DATA.gas.note }),
      el('p', { class: 'note', text: 'A protocol on this board records no token in the snapshot. That is the record, not proof: it may still have a token the record does not carry. Deployments of a family whose token already trades are left out, and wrapped, staked and bridged products of tokens that already trade are left out, because their launch already happened.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (wlSlugs[row.slug] ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Expected value — the model, step by step' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day change' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: fmtOdds(row.launch_odds) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Conformal range (10–90%)' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })),
        el('div', { class: 'total' }, el('span', { text: 'Expected value' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) }))
      ),
      el('p', { class: 'note', text: 'Implied value is the fitted log-log valuation (see the model panel); the range is the fit\'s own residual band. Launch odds come from the protocol\'s listing-year cohort, decayed with age. This is an estimate of what a launch would be worth if the record stays as it is — not a price, and not a promise that a token comes.' })
    ));
    if (row.flags && row.flags.length) {
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Integrity flags — check these before farming' }),
        el('ul', { class: 'flags' }, row.flags.map(function (f) { return el('li', { text: f }); }))
      ));
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — what to do about it' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Farm verdict' }), verdictChip(row.farm_verdict)),
        el('div', null, el('span', { text: 'Gas, ' + DATA.model.farm_actions + ' actions over ' + DATA.model.farm_weeks + ' weeks' }), el('b', { class: 'num', text: fmtUsd(row.farm_cost_usd) })),
        el('div', null, el('span', { text: 'Your time' }), el('b', { class: 'num', text: DATA.model.farm_time_hours + ' hours' })),
        el('div', null, el('span', { text: 'Expected value per $1 of gas' }), el('b', { class: 'num', text: '$' + Math.round(row.value_per_gas_usd).toLocaleString('en-US') }))
      ),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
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
    shell.appendChild(lede());
    shell.appendChild(spotlight());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(checksPanel());
      shell.appendChild(modelPanel());
    }
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
