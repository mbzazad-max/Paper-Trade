/* 06 · Book Rules tab (display only; every number comes from book-rules.json, built on GitHub by build/book-rules.js).
   Three rule-run paper accounts from the book backtests; no owner buttons. */
(function () {
  'use strict';
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(v, sign) { if (v == null || isNaN(v)) return '—'; var a = Math.abs(v); return (v < 0 ? '-' : sign && v > 0 ? '+' : '') + '$' + (a >= 1000 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : a.toFixed(2)); }
  function px(v) { if (v == null) return '—'; return '$' + (v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(3) : v >= 0.01 ? v.toFixed(5) : v.toPrecision(3)); }
  function pct(v) { return v == null || isNaN(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%'; }
  function cls(v) { return v > 0 ? 'good' : v < 0 ? 'bad' : ''; }
  function when(t) { if (!t) return '—'; var d = new Date(t * 1000); return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function kpi(l, v, k) { return '<div><b>' + l + '</b><span class="' + (k || '') + '">' + v + '</span></div>'; }

  function render(d) {
    if (!d) return '<div class="card"><h2>06 · Book Rules</h2><p class="note">No build yet. The next GitHub build creates these accounts.</p></div>';
    var h = '<div class="card"><div class="row"><div class="grow"><h2 style="margin:0">06 · Book Rules · run by the rules, no buttons</h2>'
      + '<p class="note">The three rules that passed the backtests of the five trading books (Murphy, Burniske, Brooks, Douglas, Abee): A · 200-day trend on ' + esc((d.trend && d.trend.coins || ['BTC','ETH','SOL']).join(', ')) + ' · B · first tap of a fresh daily support · C · 5% BTC slice next to the S&amp;P 500. Closed candles from Market-Data only.</p></div>'
      + '<span class="pill acc">Paper only</span></div>';
    if (!d.started) return h + '<p>These accounts start empty at <b>' + esc(when(d.start)) + '</b> (your time). Nothing before then is counted.</p></div>';
    var T = d.trend, Z = d.zones, C = d.slice;
    h += '<div class="kv">' + kpi('A · 200-day trend', usd(T.value) + ' <span class="note">' + usd(T.pnl, true) + '</span>', cls(T.pnl))
      + kpi('B · First-tap zones', usd(Z.net, true) + ' <span class="note">' + Z.closed + ' closed, ' + Z.open.length + ' open</span>', cls(Z.net))
      + kpi('C · S&amp;P + 5% BTC', C.value != null ? usd(C.value) + ' <span class="note">' + pct(C.return_pct) + '</span>' : '—', cls(C.pnl)) + '</div>'
      + '<p class="note" style="margin:10px 0 0">Started ' + esc(when(d.start)) + ' · built ' + esc(d.generated) + ' UTC · ' + esc(d.source) + '</p></div>';

    // A
    h += '<div class="card"><h2>A · 200-day trend (' + usd(T.size) + ' per coin)</h2><p class="note">Hold the coin while its daily close is above its ' + T.sma + '-day average; hold cash while it is below. Decided and filled at the daily close, ' + T.fee_pct + '% fee each side. Backtest 2018–2026: about 3–4 buys and 3–4 sells a year per coin; BTC 23.6% a year vs 16.7% buy and hold, worst fall −64% vs −77%.</p>'
      + '<div class="scroll"><table><thead><tr><th>Coin</th><th>Rule now</th><th class="r">Last daily close</th><th class="r">200-day avg</th><th class="r">Distance</th><th>Position</th><th class="r">Value</th><th class="r">P&amp;L</th></tr></thead><tbody>';
    T.per.forEach(function (c) {
      h += '<tr><td><b>' + esc(c.sym) + '</b><div class="note">' + esc(when(c.last_close)) + '</div></td><td>' + (c.above ? '<span class="pill sup">Hold</span>' : '<span class="pill res">Cash</span>') + (c.waiting ? '<div class="note">waiting for the next change</div>' : '') + '</td>'
        + '<td class="r num">' + px(c.price) + '</td><td class="r num">' + px(c.sma) + '</td><td class="r num ' + cls(c.dist_pct) + '">' + pct(c.dist_pct) + '</td>'
        + '<td>' + (c.held ? 'Held since ' + esc(when(c.entry_t)) + ' at ' + px(c.entry) : 'Cash') + '</td><td class="r num">' + usd(c.value) + '</td><td class="r num ' + cls(c.pnl) + '">' + usd(c.pnl, true) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    var sw = []; T.per.forEach(function (c) { c.trades.forEach(function (t) { sw.push({ sym: c.sym, t: t }); }); }); sw.sort(function (a, b) { return b.t.t - a.t.t; });
    h += sw.length ? '<p class="note" style="margin:8px 0 0">Switches: ' + sw.slice(0, 12).map(function (x) { return esc(x.sym + ' ' + (x.t.kind === 'buy' ? 'bought' : 'sold') + ' ' + when(x.t.t) + ' at ' + px(x.t.px)) + (x.t.pnl != null ? ' <span class="' + cls(x.t.pnl) + '">' + usd(x.t.pnl, true) + '</span>' : ''); }).join(' · ') + '</p>' : '<p class="note" style="margin:8px 0 0">No switches yet.</p>';
    h += '</div>';

    // B
    h += '<div class="card"><h2>B · First tap of a fresh daily support (' + usd(Z.size) + ' a trade)</h2><p class="note">Coin Zones\' own 1D support zones, rebuilt every Sunday 00:00 UTC from closed candles. When price, after closing at least 1 daily ATR above a zone, trades into it for the first time in 365 days, the account buys at the zone top on that 4H candle. Stop ' + Z.stop_atr + ' daily ATR under the zone; half sold at +1R, then breakeven and a trail under each new 4H swing low; max ' + Z.max_bars + ' 4H candles. One trade per coin at a time, ' + Z.fee_pct + '% fee each side. Backtest 2019–2026: about 10 trades a year across these coins (very uneven), +0.24R a trade after costs vs −0.05R for random levels.</p>'
      + '<div class="kv">' + kpi('Realised', usd(Z.realized, true), cls(Z.realized)) + kpi('Open P&amp;L', usd(Z.open_pnl, true), cls(Z.open_pnl)) + kpi('Closed', Z.closed + (Z.closed ? ' · ' + Z.wins + ' won' : '')) + kpi('Avg R', Z.avg_R == null ? '—' : (Z.avg_R > 0 ? '+' : '') + Z.avg_R + 'R', cls(Z.avg_R)) + '</div>';
    if (Z.open.length) {
      h += '<h3>Open</h3><div class="scroll"><table><thead><tr><th>Coin</th><th>Zone</th><th>Bought</th><th class="r">Entry</th><th class="r">Stop now</th><th class="r">+1R</th><th class="r">Left</th><th class="r">Last 4H close</th><th class="r">P&amp;L</th></tr></thead><tbody>';
      Z.open.forEach(function (t) { h += '<tr><td><b>' + esc(t.sym) + '</b></td><td class="num">' + px(t.zone.lo) + '–' + px(t.zone.hi) + ' <span class="note">' + t.zone.count + ' methods</span></td><td class="num">' + esc(when(t.entry_t)) + '</td><td class="r num">' + px(t.entry) + '</td><td class="r num">' + px(t.now_stop) + '</td><td class="r num">' + (t.half ? 'done' : px(t.tp1)) + '</td><td class="r num">' + t.left_pct + '%</td><td class="r num">' + px(t.mark) + '</td><td class="r num ' + cls(t.usd) + '">' + usd(t.usd, true) + '</td></tr>'; });
      h += '</tbody></table></div>';
    }
    var w = Z.watch.filter(function (c) { return c.zones && c.zones.length; });
    h += '<h3>Fresh supports this week</h3>';
    if (!w.length) h += '<p class="note">No untested daily support under any coin this week.</p>';
    else {
      h += '<div class="scroll"><table><thead><tr><th>Coin</th><th class="r">Price</th><th>Zone (first tap would buy)</th><th class="r">Below price</th><th>Armed</th></tr></thead><tbody>';
      w.forEach(function (c) { c.zones.forEach(function (z, i) { h += '<tr><td>' + (i ? '' : '<b>' + esc(c.sym) + '</b>') + '</td><td class="r num">' + (i ? '' : px(c.price)) + '</td><td class="num">' + px(z.lo) + '–' + px(z.hi) + ' <span class="note">' + z.count + ' methods: ' + esc(z.methods.join(', ')) + '</span></td><td class="r num">' + pct(z.d_pct) + '</td><td>' + (z.armed ? '<span class="pill sup">yes</span>' : '<span class="pill">not yet</span>') + '</td></tr>'; }); });
      h += '</tbody></table></div><p class="note" style="margin:8px 0 0">Armed = price has closed at least 1 daily ATR above the zone since its last tap, so the next touch counts as a tap.</p>';
    }
    h += '<h3>Closed trades</h3>';
    if (!Z.trades.length) h += '<p class="note" style="margin:0">No closed trades yet.</p>';
    else {
      h += '<div class="scroll"><table><thead><tr><th>Coin</th><th>Bought</th><th class="r">Entry</th><th class="r">Stop</th><th>Exits</th><th class="r">R</th><th class="r">P&amp;L</th></tr></thead><tbody>';
      Z.trades.forEach(function (t) { h += '<tr><td><b>' + esc(t.sym) + '</b></td><td class="num">' + esc(when(t.entry_t)) + '</td><td class="r num">' + px(t.entry) + '</td><td class="r num">' + px(t.stop) + '</td><td class="note">' + t.legs.map(function (g) { return esc(Math.round(g.share * 100) + '% ' + g.how + ' ' + px(g.px)); }).join(' · ') + '</td><td class="r num ' + cls(t.R) + '">' + (t.R > 0 ? '+' : '') + t.R + 'R</td><td class="r num ' + cls(t.usd) + '">' + usd(t.usd, true) + '</td></tr>'; });
      h += '</tbody></table></div>';
    }
    h += '</div>';

    // C
    h += '<div class="card"><h2>C · S&amp;P 500 with a ' + Math.round(C.btc_weight * 100) + '% BTC slice (' + usd(C.capital) + ')</h2><p class="note">' + Math.round((1 - C.btc_weight) * 100) + '% S&amp;P 500 and ' + Math.round(C.btc_weight * 100) + '% BTC, set back to those weights at the first common daily close of each quarter (Burniske). S&amp;P 500 is the price index from the owner\'s PC upload, so it can lag a day or two and has no dividends. Backtest 2017–2026: Sharpe 0.83 vs 0.70 for the S&amp;P 500 alone, about the same worst fall.</p>';
    if (C.value == null) h += '<p class="note">Waiting for the first common daily close.</p>';
    else h += '<div class="kv">' + kpi('Value', usd(C.value)) + kpi('Return', pct(C.return_pct), cls(C.return_pct)) + kpi('S&amp;P 500 alone', pct(C.spx_only_pct), cls(C.spx_only_pct)) + kpi('BTC weight now', C.w_now.toFixed(1) + '%') + kpi('Next rebalance', esc(C.next_rebalance)) + '</div>'
      + '<p class="note" style="margin:8px 0 0">Last common close ' + esc(when(C.last_close)) + ': S&amp;P 500 ' + px(C.spx) + ', BTC ' + px(C.btc) + '. Rebalances: ' + C.rebalances.map(function (r) { return esc(when(r.t) + ' ' + usd(r.value)); }).join(' · ') + '</p>';
    return h + '<p class="note" style="margin:8px 0 0">Paper only, not financial advice. Backtests: Trading project notes, knowledge/claude/books/.</p></div>';
  }
  window.BookRulesView = { render: render };
})();
