'use strict';
// Anthropic first-party API prices, US$ per million tokens (as of Nov 2026).
// Used only to show what your Claude Code usage WOULD cost at API rates.
// A Pro/Max subscription is a flat fee, so this is "API-equivalent value", not a bill.
//   in = input, out = output, w5m = 5-minute cache write, w1h = 1-hour cache write, read = cache read
const PRICES = {
  'claude-fable-5-2':  { in: 8,    out: 40,   w5m: 10,    w1h: 16,   read: 0.20 },
  'claude-mythos-5-2': { in: 8,    out: 40,   w5m: 10,    w1h: 16,   read: 0.20 },
  'claude-fable-5-1':  { in: 10,   out: 50,   w5m: 12.5,  w1h: 20,   read: 0.25 },
  'claude-mythos-5-1': { in: 10,   out: 50,   w5m: 12.5,  w1h: 20,   read: 0.25 },
  'claude-fable-5':    { in: 10,   out: 50,   w5m: 12.5,  w1h: 20,   read: 1.00 },
  'claude-mythos-5':   { in: 10,   out: 50,   w5m: 12.5,  w1h: 20,   read: 1.00 },
  'claude-opus-5-5':   { in: 4,    out: 20,   w5m: 5,     w1h: 8,    read: 0.20 },
  'claude-opus-5':     { in: 5,    out: 25,   w5m: 6.25,  w1h: 10,   read: 0.50 },
  'claude-opus-4-8':   { in: 5,    out: 25,   w5m: 6.25,  w1h: 10,   read: 0.50 },
  'claude-opus-4-7':   { in: 5,    out: 25,   w5m: 6.25,  w1h: 10,   read: 0.50 },
  'claude-opus-4-6':   { in: 5,    out: 25,   w5m: 6.25,  w1h: 10,   read: 0.50 },
  'claude-sonnet-5-5': { in: 2,    out: 10,   w5m: 2.5,   w1h: 4,    read: 0.10 },
  'claude-sonnet-5':   { in: 2,    out: 10,   w5m: 2.5,   w1h: 4,    read: 0.20 },
  'claude-sonnet-4-6': { in: 3,    out: 15,   w5m: 3.75,  w1h: 6,    read: 0.30 },
  'claude-haiku-5-5':  { in: 0.10, out: 0.50, w5m: 0.125, w1h: 0.20, read: 0.01 },
  'claude-haiku-4-5':  { in: 1,    out: 5,    w5m: 1.25,  w1h: 2,    read: 0.10 },
};

// Fast mode bills at 2x standard on every model that offers it.
const FAST_MULTIPLIER = 2;

function priceFor(model) {
  if (!model) return null;
  if (PRICES[model]) return PRICES[model];
  const noDate = model.replace(/-\d{8}$/, '');      // e.g. claude-haiku-4-5-20251001
  if (PRICES[noDate]) return PRICES[noDate];
  return null;                                       // unknown model: counted, but not priced
}

/** Cost in US$ for one message's usage block. Returns null if the model has no price. */
function costOf(model, t, speed) {
  const p = priceFor(model);
  if (!p) return null;
  const usd = (t.input * p.in + t.output * p.out + t.cw5m * p.w5m + t.cw1h * p.w1h + t.cacheRead * p.read) / 1e6;
  return speed === 'fast' ? usd * FAST_MULTIPLIER : usd;
}

/** "claude-opus-5-5" -> "Opus 5.5", "claude-haiku-4-5-20251001" -> "Haiku 4.5" */
function modelLabel(model) {
  const m = /^claude-([a-z]+)-(\d+(?:-\d+)?)(?:-\d{8})?$/.exec(model || '');
  if (!m) return model || 'Unknown';
  return m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2].replace('-', '.');
}

module.exports = { PRICES, priceFor, costOf, modelLabel };
