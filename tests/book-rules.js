/* 06 · Book Rules checks.
   1. Engine files are the checksummed Coin Zones copies (the workflow checks the bytes; here: they load and build zones).
   2. No look-ahead: replayed from 1 May 2019, every trade closed before a cut-off is identical when the build only sees
      candles closed by that cut-off (A, B and C), at three cut-offs.
   3. Rules on small made-up series: the 200-day switch, and the zone trade's +1R half, breakeven and stop.
   4. The live public/book-rules.json (if built) has the three accounts.
   usage: node tests/book-rules.js <market-data dir> */
'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const BR = require('../build/book-rules.js');
const md = path.resolve(process.argv[2] || '../market-data');
const S0 = Date.parse('2019-05-01T00:00:00Z') / 1000;
const lastT = (() => { const L = fs.readFileSync(path.join(md, 'data/binance/BTCUSDT_4H.csv'), 'utf8').trim().split('\n'); return +L[L.length - 1].split(',')[0] + 14400; })();
const full = BR.build(md, lastT, { start: S0, all: true }).pub;
assert.ok(full.zones.closed > 30, 'zones: expected 30+ first-tap trades since 2019, got ' + full.zones.closed);
const key = (t) => t.sym + '@' + t.entry_t;
for (const cut of [Date.parse('2021-06-01T00:00:00Z') / 1000, Date.parse('2023-01-01T00:00:00Z') / 1000, Date.parse('2025-03-01T00:00:00Z') / 1000]) {
  const p = BR.build(md, cut, { start: S0, all: true }).pub;
  // B: trades closed by the cut-off are the same in both builds
  const a = p.zones.all.filter((t) => t.done), fm = new Map(full.zones.all.map((t) => [key(t), t]));
  for (const t of a) { const f = fm.get(key(t)); assert.ok(f, 'zones: ' + key(t) + ' missing in the full build'); assert.deepEqual(f.legs, t.legs, 'zones legs ' + key(t)); assert.equal(f.usd, t.usd); }
  // and no closed trade of the full build that entered and ended before the cut-off is missing
  const am = new Set(a.map(key));
  for (const f of fm.values()) if (f.done && f.legs[f.legs.length - 1].t <= cut) assert.ok(am.has(key(f)), 'zones: ' + key(f) + ' missing before the cut-off');
  // A: switches before the cut-off identical
  for (const s of ['BTC', 'ETH', 'SOL']) {
    const x = p.trend.per.find((q) => q.sym === s), y = full.trend.per.find((q) => q.sym === s);
    const yt = y.trades.filter((t) => t.t <= cut), xt = x.trades.filter((t) => t.t <= cut);
    assert.deepEqual(xt, yt, 'trend ' + s);
  }
  // C: rebalances before the cut-off identical
  const xr = p.slice.rebalances, yr = full.slice.rebalances.filter((r) => r.t <= cut);
  assert.deepEqual(xr.filter((r) => r.t <= cut), yr, 'slice rebalances');
}
// 3a. 200-day switch on a made-up series: 250 days up, then 100 down
{
  const c = []; for (let i = 0; i < 250; i++) c.push(100 + i); for (let i = 0; i < 100; i++) c.push(349 - i * 3);
  const B = { t: c.map((_, i) => 1e9 - (1e9 % 86400) + i * 86400), o: c, h: c, l: c, c, v: c.map(() => 0) };
  const r = BR.trend({ sma: 200, fee_pct: 0.1, size: 1000, join: true }, B, B.t[0], 'X');
  assert.equal(r.trades[0].kind, 'buy'); assert.equal(r.trades[1].kind, 'sell'); assert.equal(r.trades.length, 2);
  const r2 = BR.trend({ sma: 200, fee_pct: 0.1, size: 1000, join: false }, B, B.t[0], 'X');
  assert.equal(r2.trades.length, 0, 'join false: the standing long is not taken, and the next change is a sell signal with nothing held');
}
// 3b. zone trade: entry 100, stop 90 -> +1R at 110 sells half, then breakeven at 100
{
  const T = { t: [], o: [], h: [], l: [], c: [] }; const add = (o, h, l, c) => { T.t.push(T.t.length * 14400); T.o.push(o); T.h.push(h); T.l.push(l); T.c.push(c); };
  add(101, 101, 99, 100); add(100, 111, 100, 109); add(109, 109, 99.5, 101);
  const m = BR.manage({ fee_pct: 0.1, size: 1000, max_bars: 120 }, T, T.c.map(() => null), 0, 100, 90);
  assert.equal(m.done, true); assert.deepEqual(m.legs.map((g) => [g.px, g.share, g.how]), [[110, 0.5, '+1R (half)'], [100, 0.5, 'breakeven stop']]);
  const s = BR.manage({ fee_pct: 0.1, size: 1000, max_bars: 120 }, { t: [0, 14400], o: [100, 95], h: [100, 96], l: [99, 85], c: [99, 86] }, [null, null], 0, 100, 90);
  assert.deepEqual(s.legs.map((g) => [g.px, g.how]), [[90, 'stop']]);
}
// 4. live file
const pf = path.join(__dirname, '../public/book-rules.json');
if (fs.existsSync(pf)) { const j = JSON.parse(fs.readFileSync(pf, 'utf8')); assert.ok(j.trend && j.zones && j.slice, 'book-rules.json has the three accounts'); }
console.log('book-rules: ok (' + full.zones.closed + ' first-tap trades since May 2019, avg ' + full.zones.avg_R + 'R; no look-ahead at 3 cut-offs; rule checks)');
