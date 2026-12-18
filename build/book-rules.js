/* 06 · Book Rules (owner, 18 Dec 2026). Three paper accounts from the rules that passed the book backtests
   (Trading project notes: knowledge/claude/books/Book Investing Rules Backtest.md and Book Trigger at First-Tap Zones Backtest.md).
   No owner buttons: every buy and sell is made by the rules, on closed candles from Market-Data only.

   A · 200-day trend (BTC, ETH, SOL, ADA, DOGE, SUI, FET, RAY; config trend.coins): hold the coin while its daily close is above its 200-day simple average,
       hold cash while it is below. Decided at each daily close, filled at that close, fee each side. With join = true the account
       takes the position the rule says at the first close after the start (the rule is a state, not an event).
   B · First-tap daily support (config zones.coins): Coin Zones' own zone engine (public/engine.js + public/holdodds.js,
       byte-identical, in reference/SOURCE_SHA256SUMS) builds the 1D support zones from closed daily candles every week
       (from the Saturday candle, so they are ready at 00:00 UTC Sunday) and Hold Odds' own tap rule decides when price taps one:
       price first closes at least 1 daily ATR above the zone, then trades into it. Only the first tap of a zone in 365 days is
       bought: a limit buy at the zone top on the first closed 4H candle that trades into it, stop 0.75 daily ATR under the zone.
       50% sold at +1R, the stop then moves to breakeven and trails under each new confirmed 4H swing low (3 candles each side);
       anything still open after 120 4H candles is sold at that close. $1,000 a trade, one trade per coin at a time.
   C · Small BTC slice: 95% S&P 500 (Market-Data tv/SP_SPX 1D, from the owner's PC upload) + 5% BTC, rebalanced to those
       weights at the first common daily close of each quarter. Price index, no dividends.
   Fresh start: the first build sets state/book-rules.json start to the next 00:00 UTC; nothing before it is counted.
   Everything is recomputed from the start and the closed candles each build (no journal: no manual actions here).
   Writes public/book-rules.json. On any failure nothing is written (the last good files stay).
   usage: node build/book-rules.js <market-data dir> */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CFG = path.join(ROOT, 'config', 'book-rules.json'), STATE = path.join(ROOT, 'state', 'book-rules.json'), PUB = path.join(ROOT, 'public', 'book-rules.json');
const HO = require(path.join(ROOT, 'public', 'holdodds.js'));
const DAY = 86400, H4 = 4 * 3600;
const rd = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const save = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); };
const clock = () => (process.env.BUILD_NOW ? Number(process.env.BUILD_NOW) : Math.floor(Date.now() / 1000));
const r2 = (v) => Math.round(v * 100) / 100, r6 = (v) => +(+v).toPrecision(8);
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ');

/* Market-Data CSV (closed candles only) -> bars {t,o,h,l,c,v}; only candles closed by `now` (open + dur <= now) */
function bars(md, id, tf, now) {
  const p = id.split('/'), f = path.join(md, 'data', p[0], p[1] + '_' + tf + '.csv');
  if (!fs.existsSync(f)) throw new Error('missing ' + path.relative(md, f));
  const dur = tf === '1D' ? DAY : H4, L = fs.readFileSync(f, 'utf8').trim().split('\n'); L.shift();
  const B = { t: [], o: [], h: [], l: [], c: [], v: [] };
  for (const ln of L) { const x = ln.split(','), t = +x[0]; if (!(t + dur <= now) || x[4] === '') continue;
    B.t.push(t); B.o.push(+x[1]); B.h.push(+x[2]); B.l.push(+x[3]); B.c.push(+x[4]); B.v.push(+x[5] || 0); }
  return B;
}
function sma(c, n, i) { if (i + 1 < n) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) s += c[k]; return s / n; }

/* ---------- A · 200-day trend ---------- */
function trend(cfg, B, start, sym) {
  const n = cfg.sma, fee = cfg.fee_pct / 100, out = { sym, trades: [], qty: 0, cash: cfg.size, entry: null, entry_t: null };
  let first = true;
  for (let i = 0; i < B.c.length; i++) {
    const close_t = B.t[i] + DAY; if (close_t <= start) continue;
    const m = sma(B.c, n, i); if (m == null) continue;
    const want = B.c[i] > m;
    if (first) { first = false; if (!cfg.join) { out.wait = want; } }
    if (out.wait != null) { if (want === out.wait) continue; out.wait = null; }
    if (want && out.qty === 0) {
      const f = out.cash * fee; out.qty = (out.cash - f) / B.c[i]; out.entry = B.c[i]; out.entry_t = close_t; out.cost = out.cash; out.cash = 0;
      out.trades.push({ kind: 'buy', t: close_t, px: B.c[i], sma: r6(m), usd: r2(out.cost) });
    } else if (!want && out.qty > 0) {
      const g = out.qty * B.c[i], f = g * fee; out.cash = g - f;
      out.trades.push({ kind: 'sell', t: close_t, px: B.c[i], sma: r6(m), usd: r2(out.cash), pnl: r2(out.cash - out.cost) });
      out.qty = 0; out.entry = null; out.entry_t = null;
    }
  }
  const i = B.c.length - 1, m = sma(B.c, n, i);
  out.price = B.c[i]; out.last_close = B.t[i] + DAY; out.sma_now = m == null ? null : r6(m); out.above = m != null && B.c[i] > m;
  out.value = out.qty > 0 ? out.qty * out.price : out.cash; out.pnl = out.value - cfg.size;
  out.dist_pct = m ? (out.price / m - 1) * 100 : null;
  return out;
}

/* ---------- B · first-tap daily support ---------- */
function pivotLows(T, k) { const n = T.c.length, pl = new Array(n).fill(null);
  for (let i = k; i < n - k; i++) { let m = Infinity; for (let j = i - k; j <= i + k; j++) m = Math.min(m, T.l[j]); if (T.l[i] === m) pl[i + k] = T.l[i]; } return pl; }
/* Hold Odds' armed rule (holdodds.js episodes): armed after a daily close at least 1 ATR above the zone; a tap disarms it */
function armedAfter(Bd, z, a, s, e) { let armed = false;
  for (let j = Math.max(0, s); j <= e && j < Bd.c.length; j++) {
    if (armed && Bd.l[j] <= z.hi) { armed = false; continue; }
    if (Bd.c[j] >= z.hi + a) armed = true;
  } return armed; }
/* one trade from the tap candle k (limit fill at the zone top), managed to its end or to the last closed 4H candle */
function manage(cfg, T, pl, k, entry, stop) {
  const risk = entry - stop, tp1 = entry + risk, fee = cfg.fee_pct / 100, qty0 = cfg.size * (1 - fee) / entry;
  let half = false, st = stop, legs = [];
  const end = Math.min(T.c.length, k + cfg.max_bars);
  for (let j = k; j < end; j++) {
    if (j > k && half && pl[j - 1] !== null) st = Math.max(st, pl[j - 1]);
    if (T.l[j] <= st) { const px = (j > k && T.o[j] < st) ? T.o[j] : st; legs.push({ t: T.t[j] + H4, px, share: half ? 0.5 : 1, how: half ? (st > entry ? 'trailing stop' : 'breakeven stop') : 'stop' }); return { legs, done: true, stop: st, half }; }
    if (!half && T.h[j] >= tp1) { legs.push({ t: T.t[j] + H4, px: tp1, share: 0.5, how: '+1R (half)' }); half = true; st = Math.max(st, entry); }
  }
  if (end - k >= cfg.max_bars) { const j = end - 1; legs.push({ t: T.t[j] + H4, px: T.c[j], share: half ? 0.5 : 1, how: cfg.max_bars + ' candles' }); return { legs, done: true, stop: st, half }; }
  return { legs, done: false, stop: st, half, qty0 };
}
function zonesCoin(cfg, md, sym, start, now) {
  const id = 'binance/' + sym + 'USDT', Bd = bars(md, id, '1D', now), T = bars(md, id, '4H', now);
  if (Bd.c.length < 450 || T.c.length < 200) return { sym, skipped: 'not enough history (' + Bd.c.length + ' daily candles)' };
  const pl = pivotLows(T, 3), fee = cfg.fee_pct / 100;
  const dIdx = new Map(Bd.t.map((t, i) => [t, i]));
  const rebuildCache = new Map();
  const rebuildFor = (j) => { // last Saturday daily candle before day j
    let i = j - 1; while (i >= 0 && new Date(Bd.t[i] * 1000).getUTCDay() !== 6) i--;
    if (i < 400) return null;
    if (!rebuildCache.has(i)) rebuildCache.set(i, HO.zonesAt(Bd, i, '1D', 9));
    return { i, r: rebuildCache.get(i) };
  };
  const trades = []; let busyUntil = -1; const used = new Set();
  const k0 = T.t.findIndex((t) => t >= start);
  if (k0 < 0) return { sym, trades, zones: [] };
  for (let k = k0; k < T.c.length; k++) {
    if (k <= busyUntil) continue;
    const dt = T.t[k] - (T.t[k] % DAY), j = dIdx.get(dt); if (j === undefined) continue;
    const R = rebuildFor(j); if (!R || !R.r) continue;
    for (const z of R.r.S) {
      const key = R.i + '|' + z.lo;
      if (used.has(key) || T.l[k] > z.hi) continue;
      // earlier 4H candles of this day already traded into it -> this is not the tap candle
      let earlier = false; for (let q = k - 1; q >= 0 && T.t[q] >= dt; q--) if (T.l[q] <= z.hi) earlier = true;
      if (earlier) { used.add(key); continue; }
      if (!armedAfter(Bd, z, R.r.a, R.i - 365, j - 1)) continue;
      used.add(key);
      const prior = HO.episodes(Bd, z, R.r.a, j - 365, j - 1).length;
      if (prior !== 0) continue;   // only the first tap in 365 days
      const entry = Math.min(T.o[k], z.hi), stop = z.lo - cfg.stop_atr * R.r.a; if (!(entry > stop)) continue;
      const m = manage(cfg, T, pl, k, entry, stop), qty = cfg.size * (1 - fee) / entry;
      let got = 0, sold = 0; for (const g of m.legs) { const q = qty * g.share, v = q * g.px; got += v * (1 - fee); sold += q; }
      const tr = { sym, zone: { lo: r6(z.lo), hi: r6(z.hi), count: z.count, methods: z.methods, built: Bd.t[R.i] + DAY }, entry_t: T.t[k] + H4, entry: r6(entry), stop: r6(stop), tp1: r6(2 * entry - stop),
        legs: m.legs.map((g) => ({ t: g.t, px: r6(g.px), share: g.share, how: g.how })), done: m.done, now_stop: r6(m.stop), half: m.half };
      if (m.done) { tr.usd = r2(got - cfg.size); tr.R = r2((got - cfg.size) / (cfg.size * (1 - stop / entry))); }
      else { const left = qty - sold, mark = T.c[T.c.length - 1]; tr.left_pct = Math.round(left / qty * 100); tr.mark = mark; tr.usd = r2(got + left * mark - cfg.size); }
      trades.push(tr);
      busyUntil = m.done ? T.t.findIndex((t) => t + H4 >= m.legs[m.legs.length - 1].t) : T.c.length;
      break;
    }
  }
  // the current week's zones (for the table)
  const jn = Bd.c.length; const Rn = rebuildFor(jn);
  const spot = Bd.c[jn - 1], zones = Rn && Rn.r ? Rn.r.S.slice(0, 3).map((z) => {
    const prior = HO.episodes(Bd, z, Rn.r.a, jn - 1 - 365, jn - 1).length, armed = armedAfter(Bd, z, Rn.r.a, Rn.i - 365, jn - 1);
    return { lo: r6(z.lo), hi: r6(z.hi), count: z.count, methods: z.methods, d_pct: r2((z.hi / spot - 1) * 100), taps_365: prior, armed, fresh: prior === 0 };
  }) : [];
  return { sym, trades, zones, price: T.c[T.c.length - 1], last_close: T.t[T.c.length - 1] + H4, built: Rn ? Bd.t[Rn.i] + DAY : null };
}

/* ---------- C · small BTC slice ---------- */
function slice(cfg, md, start, now, all) {
  const S = bars(md, cfg.stock, '1D', now), B = bars(md, 'binance/BTCUSDT', '1D', now);
  const bm = new Map(B.t.map((t, i) => [t, B.c[i]]));
  const w = [1 - cfg.btc_weight, cfg.btc_weight], fee = cfg.fee_pct / 100;
  let hold = null, q = null, val = cfg.capital, rebal = [], last = null, bench = null, b0 = null;
  for (let i = 0; i < S.t.length; i++) {
    const t = S.t[i]; if (t + DAY <= start) continue; const b = bm.get(t); if (b == null) continue;
    const px = [S.c[i], b];
    if (hold) val = hold[0] * px[0] + hold[1] * px[1];
    if (!b0) b0 = px[0];
    const d = new Date(t * 1000), qq = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3);
    if (q !== qq) {
      const tgt = [val * w[0] / px[0], val * w[1] / px[1]];
      if (hold) { const turn = Math.abs(tgt[0] - hold[0]) * px[0] + Math.abs(tgt[1] - hold[1]) * px[1]; val -= turn * fee; }
      else val -= val * fee;
      hold = [val * w[0] / px[0], val * w[1] / px[1]]; q = qq;
      rebal.push({ t: t + DAY, spx: px[0], btc: px[1], value: r2(val) });
    }
    last = { t: t + DAY, spx: px[0], btc: px[1] };
  }
  const out = { stock: cfg.stock, btc_weight: cfg.btc_weight, capital: cfg.capital, rebalances: all ? rebal : rebal.slice(-12).reverse(), n_rebalances: rebal.length };
  if (hold && last) {
    out.value = r2(hold[0] * last.spx + hold[1] * last.btc); out.pnl = r2(out.value - cfg.capital); out.return_pct = r2((out.value / cfg.capital - 1) * 100);
    out.w_now = r2(hold[1] * last.btc / out.value * 100); out.last_close = last.t; out.spx = last.spx; out.btc = last.btc;
    out.spx_only_pct = r2((last.spx / b0 * (1 - fee) - 1) * 100);
    const d = new Date(last.t * 1000), nq = new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 3, 1)); out.next_rebalance = nq.toISOString().slice(0, 10);
  }
  out.stock_last = S.t.length ? S.t[S.t.length - 1] + DAY : null;
  return out;
}

function build(md, now, opt) {
  const cfg = rd(CFG);
  let st = opt && opt.start ? { start: opt.start } : rd(STATE, null);
  if (!st) st = { version: 1, about: 'Book Rules fresh start (build/book-rules.js). Nothing before start is counted.', start: (Math.floor(now / DAY) + 1) * DAY };
  const start = st.start, started = now >= start;
  const pub = { generated: iso(now), start, started, source: 'Market-Data closed candles only: Binance <COIN>USDT 1D and 4H, ' + cfg.slice.stock + ' 1D (owner PC upload). Zones: Coin Zones engine + Hold Odds tap rule (byte-identical copies).' };
  // A
  const A = cfg.trend.coins.map((s) => trend(cfg.trend, bars(md, 'binance/' + s + 'USDT', '1D', now), start, s));
  pub.trend = { coins: cfg.trend.coins, size: cfg.trend.size, sma: cfg.trend.sma, fee_pct: cfg.trend.fee_pct, join: cfg.trend.join,
    capital: cfg.trend.size * A.length, value: r2(A.reduce((s, x) => s + x.value, 0)),
    per: A.map((x) => ({ sym: x.sym, price: x.price, last_close: x.last_close, sma: x.sma_now, above: x.above, dist_pct: x.dist_pct == null ? null : r2(x.dist_pct), held: x.qty > 0, entry: x.entry, entry_t: x.entry_t,
      qty: r6(x.qty), value: r2(x.value), pnl: r2(x.pnl), waiting: x.wait != null, switches: x.trades.length, trades: opt && opt.all ? x.trades : x.trades.slice(-20).reverse() })) };
  pub.trend.pnl = r2(pub.trend.value - pub.trend.capital);
  // B
  const Z = cfg.zones.coins.map((s) => zonesCoin(cfg.zones, md, s, start, now));
  const all = [].concat(...Z.map((z) => z.trades || [])), closed = all.filter((t) => t.done), open = all.filter((t) => !t.done);
  pub.zones = { coins: cfg.zones.coins, size: cfg.zones.size, capital: cfg.zones.capital, fee_pct: cfg.zones.fee_pct, stop_atr: cfg.zones.stop_atr, max_bars: cfg.zones.max_bars,
    realized: r2(closed.reduce((s, t) => s + t.usd, 0)), open_pnl: r2(open.reduce((s, t) => s + t.usd, 0)), closed: closed.length, wins: closed.filter((t) => t.usd > 0).length,
    avg_R: closed.length ? r2(closed.reduce((s, t) => s + t.R, 0) / closed.length) : null,
    open: open, trades: closed.sort((a, b) => b.legs[b.legs.length - 1].t - a.legs[a.legs.length - 1].t).slice(0, 60),
    watch: Z.map((z) => ({ sym: z.sym, price: z.price, last_close: z.last_close, built: z.built, skipped: z.skipped || null, zones: (z.zones || []).filter((x) => x.fresh) })) };
  pub.zones.net = r2(pub.zones.realized + pub.zones.open_pnl);
  if (opt && opt.all) pub.zones.all = all;   // tests only
  // C
  pub.slice = slice(cfg.slice, md, start, now, opt && opt.all);
  return { st, pub };
}

function main() {
  const md = path.resolve(process.argv[2] || '../market-data'), now = clock();
  const { st, pub } = build(md, now);
  save(STATE, st); save(PUB, pub);
  console.log('Book Rules: ' + (pub.started ? 'trend $' + pub.trend.value + ', zones net $' + pub.zones.net + ' (' + pub.zones.closed + ' closed, ' + pub.zones.open.length + ' open), slice $' + pub.slice.value : 'starts ' + iso(pub.start) + ' UTC'));
}
module.exports = { build, trend, zonesCoin, slice, manage, armedAfter, bars };
if (require.main === module) { try { main(); } catch (e) { console.error('::error::Book Rules not updated, last good kept: ' + (e.stack || e)); process.exit(1); } }
