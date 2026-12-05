'use strict';
// Turns the collector's raw records into everything the dashboard draws.
// All day/hour buckets use this PC's local time zone.
const { modelLabel } = require('./pricing');

const DAY = 86400000;
const HOUR = 3600000;
const MAX_MODEL_SLOTS = 6; // matches the 6 validated chart colors; the rest fold into "Other"

function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
function dayKey(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

function emptyTotals() { return { cost: 0, tokens: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, msgs: 0 }; }
function add(t, r) {
  t.cost += r.cost; t.tokens += r.tokens; t.input += r.input; t.output += r.output;
  t.cacheWrite += r.cw5m + r.cw1h; t.cacheRead += r.cacheRead; t.msgs += 1;
}

function buildSnapshot(collector, rangeDays, now = Date.now()) {
  const recs = [...collector.records.values()];
  const today0 = startOfDay(now);
  const rangeStart = startOfDay(now - (rangeDays - 1) * DAY);

  // Model color slots are fixed by all-time cost rank, so changing the date range
  // never repaints a model in a different color.
  const allByModel = new Map();
  for (const r of recs) allByModel.set(r.model, (allByModel.get(r.model) || 0) + r.cost + r.tokens * 1e-12);
  const ranked = [...allByModel.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  const slotOf = new Map();
  ranked.slice(0, MAX_MODEL_SLOTS).forEach((m, i) => slotOf.set(m, i + 1));
  const seriesKey = (m) => (slotOf.has(m) ? m : 'other');

  const tiles = { today: emptyTotals(), d7: emptyTotals(), d30: emptyTotals(), all: emptyTotals(), lastHour: emptyTotals() };
  const d7Start = startOfDay(now - 6 * DAY), d30Start = startOfDay(now - 29 * DAY);

  const days = [];
  const dayIndex = new Map();
  for (let t = rangeStart; t <= today0; t = startOfDay(t + DAY + 2 * HOUR)) { // +2h survives DST shifts
    dayIndex.set(dayKey(t), days.length);
    days.push({ date: dayKey(t), start: t, byModel: {}, cost: 0, tokens: 0 });
  }

  const hourStart = Math.floor(now / HOUR) * HOUR - 23 * HOUR;
  const hours = Array.from({ length: 24 }, (_, i) => ({ start: hourStart + i * HOUR, cost: 0, tokens: 0, msgs: 0 }));

  const projects = new Map(), models = new Map(), sessions = new Map();
  let unpriced = 0;
  const seriesSeen = new Set();

  for (const r of recs) {
    add(tiles.all, r);
    if (r.ts >= today0) add(tiles.today, r);
    if (r.ts >= d7Start) add(tiles.d7, r);
    if (r.ts >= d30Start) add(tiles.d30, r);
    if (r.ts >= now - HOUR) add(tiles.lastHour, r);

    if (r.ts >= hourStart) {
      const h = hours[Math.floor((r.ts - hourStart) / HOUR)];
      if (h) { h.cost += r.cost; h.tokens += r.tokens; h.msgs += 1; }
    }

    if (r.ts < rangeStart) continue;
    // Everything below is scoped to the selected date range.
    if (!r.priced) unpriced += 1;
    const di = dayIndex.get(dayKey(r.ts));
    if (di !== undefined) {
      const day = days[di];
      const k = seriesKey(r.model);
      seriesSeen.add(k);
      const b = day.byModel[k] || (day.byModel[k] = { cost: 0, tokens: 0 });
      b.cost += r.cost; b.tokens += r.tokens; day.cost += r.cost; day.tokens += r.tokens;
    }

    let p = projects.get(r.project);
    if (!p) { p = { ...emptyTotals(), name: collector.projectName(r.project), sessions: new Set(), lastActive: 0 }; projects.set(r.project, p); }
    add(p, r); p.sessions.add(r.session); p.lastActive = Math.max(p.lastActive, r.ts);

    let m = models.get(r.model);
    if (!m) { m = { ...emptyTotals(), model: r.model, label: modelLabel(r.model), slot: slotOf.get(r.model) || 0 }; models.set(r.model, m); }
    add(m, r);

    if (r.session) {
      let s = sessions.get(r.session);
      if (!s) { s = { ...emptyTotals(), id: r.session, project: collector.projectName(r.project), start: r.ts, end: r.ts }; sessions.set(r.session, s); }
      add(s, r); s.start = Math.min(s.start, r.ts); s.end = Math.max(s.end, r.ts);
    }
  }

  const series = ranked.slice(0, MAX_MODEL_SLOTS)
    .filter((m) => seriesSeen.has(m))
    .map((m) => ({ key: m, label: modelLabel(m), slot: slotOf.get(m) }));
  if (seriesSeen.has('other')) series.push({ key: 'other', label: 'Other', slot: 0 });

  return {
    generatedAt: now,
    rangeDays,
    recordCount: recs.length,
    fileCount: collector.files.size,
    unpriced,
    tiles,
    hours,
    daily: { days, series },
    projects: [...projects.values()].map((p) => ({ ...p, sessions: p.sessions.size })).sort((a, b) => b.cost - a.cost),
    models: [...models.values()].sort((a, b) => b.cost - a.cost),
    sessions: [...sessions.values()].sort((a, b) => b.end - a.end).slice(0, 10),
  };
}

module.exports = { buildSnapshot };
