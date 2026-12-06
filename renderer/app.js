'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const css = getComputedStyle(document.documentElement);
  const cssVar = (name) => css.getPropertyValue(name).trim();
  const SERIES = [null, 1, 2, 3, 4, 5, 6].map((n) => (n ? cssVar(`--series-${n}`) : cssVar('--series-other')));
  const colorForSlot = (slot) => SERIES[slot] || SERIES[0];

  const state = { range: 30, measure: 'cost', snap: null, settings: null, showDailyTable: false };

  // ---------- formatting ----------
  function compact(v) {
    const a = Math.abs(v);
    // strip trailing zeros only after a decimal point ("2.50" -> "2.5", "640" stays "640")
    const trim = (str) => (str.includes('.') ? str.replace(/0+$/, '').replace(/\.$/, '') : str);
    const f = (x, s) => trim(x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + s;
    if (a >= 1e9) return f(v / 1e9, 'B');
    if (a >= 1e6) return f(v / 1e6, 'M');
    if (a >= 1e3) return f(v / 1e3, 'K');
    return String(Math.round(v));
  }
  const money = (v) => (v >= 1000 ? '$' + compact(v) : v >= 100 ? '$' + v.toFixed(0) : '$' + v.toFixed(2));
  const moneyTick = (v) => (v >= 1000 ? '$' + compact(v) : Number.isInteger(v) || v >= 10 ? '$' + Math.round(v) : '$' + v.toFixed(2).replace(/0$/, ''));
  const int = (v) => Math.round(v).toLocaleString();
  const measureFmt = () => (state.measure === 'cost' ? money : compact);
  const measureTick = () => (state.measure === 'cost' ? moneyTick : compact);
  const pick = (o) => (state.measure === 'cost' ? o.cost : o.tokens);

  function duration(ms) {
    if (ms <= 0) return 'now';
    const m = Math.round(ms / 60000);
    if (m < 1) return '<1m';
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60), mm = m % 60;
    if (h < 48) return mm ? `${h}h ${mm}m` : `${h}h`;
    const d = Math.floor(h / 24), hh = h % 24;
    return hh ? `${d}d ${hh}h` : `${d}d`;
  }
  const ago = (ts) => (Date.now() - ts < 60000 ? 'just now' : `${duration(Date.now() - ts)} ago`);
  const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const when = (ts) => {
    const d = new Date(ts), now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay ? clock(ts) : d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // ---------- plan limits ----------
  const SEV = {
    normal:   { label: 'Normal',   color: cssVar('--accent'),   icon: 'check' },
    warning:  { label: 'Warning',  color: cssVar('--warning'),  icon: 'alert' },
    serious:  { label: 'High',     color: cssVar('--serious'),  icon: 'alert' },
    critical: { label: 'Critical', color: cssVar('--critical'), icon: 'stop' },
  };
  function severityOf(l) {
    if (l.severity && SEV[l.severity]) return l.severity;
    return l.percent >= 90 ? 'critical' : l.percent >= 75 ? 'serious' : l.percent >= 50 ? 'warning' : 'normal';
  }
  function sevIcon(kind, color) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', '14'); s.setAttribute('height', '14'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('fill', color);
    p.setAttribute('d', {
      check: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm3.3 5.2-3.9 4.2a.8.8 0 0 1-1.1 0L4.6 8.7a.8.8 0 1 1 1.1-1.1l1.1 1.1 3.4-3.6a.8.8 0 0 1 1.1 1.1z',
      alert: 'M8.9 1.6a1 1 0 0 0-1.8 0L.6 13.5a1 1 0 0 0 .9 1.5h13a1 1 0 0 0 .9-1.5zM8 5.2c.5 0 .8.4.8.8v3.6a.8.8 0 0 1-1.6 0V6c0-.4.3-.8.8-.8zm0 6.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8z',
      stop: 'M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1zM8 4.2a.8.8 0 0 0-.8.8v3.8a.8.8 0 0 0 1.6 0V5a.8.8 0 0 0-.8-.8zm0 6.4a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8z',
    }[kind]);
    s.appendChild(p);
    return s;
  }

  function renderLimits() {
    const L = state.snap.limits || { status: 'loading', limits: [] };
    const box = $('limits');
    box.replaceChildren();

    const plan = $('plan');
    if (L.plan) { plan.hidden = false; plan.textContent = `Claude ${L.plan}`; } else plan.hidden = true;

    const banner = $('banner');
    if (L.status && L.status !== 'ok' && L.status !== 'loading' && L.message) {
      banner.hidden = false;
      banner.textContent = L.message + (L.limits.length ? ' Showing the last numbers received.' : '');
    } else banner.hidden = true;

    $('limits-updated').textContent = L.fetchedAt ? `Checked ${ago(L.fetchedAt)} · updates every 3 min` : '';

    if (!L.limits.length) {
      box.appendChild(el('div', 'limit placeholder', L.status === 'loading' ? 'Checking your plan limits…' : 'Plan limits are not available right now.'));
      return;
    }
    for (const l of L.limits) {
      const sevKey = severityOf(l), sev = SEV[sevKey];
      const pct = Math.max(0, Math.min(100, l.percent));
      const card = el('div', 'limit');
      card.style.setProperty('--fill', sev.color);
      // "Normal" meters sweep electric blue -> cyan; warning levels stay their status color.
      card.style.setProperty('--fill-end', sevKey === 'normal' ? cssVar('--accent-2') : sev.color);

      const top = el('div', 'limit-top');
      top.appendChild(el('span', 'tile-label', l.label));
      const s = el('span', 'sev');
      s.appendChild(sevIcon(sev.icon, sev.color));
      s.appendChild(document.createTextNode(sev.label));
      top.appendChild(s);
      card.appendChild(top);

      const v = el('div', 'limit-value', `${Math.round(l.percent)}`);
      v.appendChild(el('small', null, '% used'));
      card.appendChild(v);

      const meter = el('div', 'meter');
      meter.setAttribute('role', 'meter');
      meter.setAttribute('aria-valuemin', '0'); meter.setAttribute('aria-valuemax', '100');
      meter.setAttribute('aria-valuenow', String(Math.round(pct)));
      meter.setAttribute('aria-label', `${l.label} ${Math.round(pct)}% used`);
      const fill = el('div');
      fill.style.width = pct + '%';
      meter.appendChild(fill);
      card.appendChild(meter);

      const foot = el('div', 'limit-foot');
      if (l.resetsAt) {
        const left = l.resetsAt - Date.now();
        foot.appendChild(el('span', null, left > 0 ? `Resets in ${duration(left)}` : 'Resetting…'));
        foot.appendChild(el('span', null, when(l.resetsAt)));
      } else foot.appendChild(el('span', null, 'No reset time given'));
      card.appendChild(foot);
      box.appendChild(card);
    }
    if (L.extra) {
      const c = el('div', 'limit');
      c.appendChild(el('span', 'tile-label', 'Extra usage this month'));
      c.appendChild(el('div', 'limit-value', `${L.extra.used ?? 0} / ${L.extra.limit ?? '–'} ${L.extra.currency || ''}`));
      box.appendChild(c);
    }
  }

  // ---------- tiles ----------
  function renderTiles() {
    const t = state.snap.tiles;
    const box = $('tiles');
    box.replaceChildren();
    const defs = [['Today', t.today], ['Last 7 days', t.d7], ['Last 30 days', t.d30], ['All time', t.all], ['Last hour', t.lastHour]];
    for (const [label, v] of defs) {
      const tile = el('div', label === 'Today' ? 'tile featured' : 'tile');
      tile.appendChild(el('span', 'tile-label', label));
      tile.appendChild(el('span', 'tile-value', state.measure === 'cost' ? money(v.cost) : compact(v.tokens)));
      const other = state.measure === 'cost' ? `${compact(v.tokens)} tokens` : `${money(v.cost)} API cost`;
      tile.appendChild(el('span', 'tile-sub', `${other} · ${int(v.msgs)} responses`));
      box.appendChild(tile);
    }
  }

  // ---------- charts ----------
  function renderHourly() {
    const hours = state.snap.hours;
    $('hourly-sub').textContent = state.measure === 'cost' ? 'API cost per hour' : 'Tokens per hour';
    Charts.columnChart($('hourly'), {
      ariaLabel: 'Usage per hour over the last 24 hours',
      categories: hours.map((h) => ({ label: clock(h.start), title: `${when(h.start)} – ${clock(h.start + 3600000)}` })),
      series: [{ key: 'v', label: state.measure === 'cost' ? 'API cost' : 'Tokens', color: cssVar('--muted-bar') }],
      highlight: { index: hours.length - 1, color: cssVar('--accent') },   // this hour glows
      value: (i) => pick(hours[i]),
      fmt: measureFmt(),
      tickFmt: measureTick(),
      labelEvery: 4,
      emptyText: 'No Claude Code usage in the last 24 hours',
    });
  }

  function dailySeries() {
    return state.snap.daily.series.map((s) => ({ key: s.key, label: s.label, color: colorForSlot(s.slot) }));
  }

  function renderDaily() {
    const { days } = state.snap.daily;
    const series = dailySeries();
    $('daily-sub').textContent = `${state.measure === 'cost' ? 'API cost' : 'Tokens'} per day, last ${state.range} days`;

    const legend = $('daily-legend');
    legend.replaceChildren();
    if (series.length > 1) {
      for (const s of series) {
        const item = el('span');
        const sw = el('i'); sw.style.background = s.color;
        item.appendChild(sw); item.appendChild(document.createTextNode(s.label));
        legend.appendChild(item);
      }
    } else if (series.length === 1) {
      $('daily-sub').textContent += ` · all ${series[0].label}`;
    }

    const dayLabel = (d) => new Date(d.start).toLocaleDateString([], { day: 'numeric', month: 'short' });
    Charts.columnChart($('daily'), {
      ariaLabel: `Daily usage by model, last ${state.range} days`,
      categories: days.map((d) => ({ label: dayLabel(d), title: new Date(d.start).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) })),
      series,
      value: (i, key) => { const b = days[i].byModel[key]; return b ? pick(b) : 0; },
      fmt: measureFmt(),
      tickFmt: measureTick(),
    });

    // table view of the same data
    const fmt = measureFmt();
    const rows = days.slice().reverse().map((d) => [
      { v: new Date(d.start).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) },
      ...series.map((s) => ({ v: d.byModel[s.key] ? fmt(pick(d.byModel[s.key])) : '–', num: true })),
      { v: fmt(pick(d)), num: true },
    ]);
    $('daily-table').replaceChildren(table([{ h: 'Day' }, ...series.map((s) => ({ h: s.label, num: true, color: s.color })), { h: 'Total', num: true }], rows));
    $('daily').hidden = state.showDailyTable;
    $('daily-legend').hidden = state.showDailyTable || series.length <= 1;
    $('daily-table').hidden = !state.showDailyTable;
    $('daily-toggle').textContent = state.showDailyTable ? 'Show chart' : 'Show table';
    $('daily-toggle').setAttribute('aria-pressed', String(state.showDailyTable));
  }

  // ---------- tables ----------
  function table(cols, rows, emptyText) {
    const t = el('table');
    const thead = el('thead'), tr = el('tr');
    for (const c of cols) {
      const th = el('th', [c.num ? 'num' : '', c.key ? 'key' : ''].join(' ').trim() || null, c.h);
      tr.appendChild(th);
    }
    thead.appendChild(tr); t.appendChild(thead);
    const tb = el('tbody');
    if (!rows.length) {
      const r = el('tr'), td = el('td', 'empty-row', emptyText || 'Nothing in this period');
      td.colSpan = cols.length; r.appendChild(td); tb.appendChild(r);
    }
    for (const row of rows) {
      const r = el('tr');
      row.forEach((cell) => {
        const td = el('td', [cell.num ? 'num' : '', cell.key ? 'key' : '', cell.cls || ''].join(' ').trim() || null);
        if (cell.swatch) { const sw = el('span', 'sw'); sw.style.background = cell.swatch; td.appendChild(sw); }
        if (cell.share !== undefined) {
          const bar = el('span', 'share'), i = el('i'); i.style.width = Math.max(0, Math.min(100, cell.share)) + '%';
          bar.appendChild(i); td.appendChild(bar);
        }
        td.appendChild(document.createTextNode(cell.v));
        if (cell.title) td.title = cell.title;
        r.appendChild(td);
      });
      tb.appendChild(r);
    }
    t.appendChild(tb);
    return t;
  }

  function renderTables() {
    const s = state.snap;
    document.querySelectorAll('.range-note').forEach((n) => { n.textContent = `Last ${state.range} days`; });

    $('projects').replaceChildren(table(
      [{ h: 'Project' }, { h: 'Sessions', num: true }, { h: 'Responses', num: true }, { h: 'Input', num: true }, { h: 'Output', num: true },
        { h: 'Cache write', num: true }, { h: 'Cache read', num: true }, { h: 'Total tokens', num: true }, { h: 'API cost', num: true, key: true }, { h: 'Last active' }],
      s.projects.map((p) => [
        { v: p.name, cls: 'name', title: p.name }, { v: int(p.sessions), num: true }, { v: int(p.msgs), num: true },
        { v: compact(p.input), num: true }, { v: compact(p.output), num: true }, { v: compact(p.cacheWrite), num: true },
        { v: compact(p.cacheRead), num: true }, { v: compact(p.tokens), num: true }, { v: money(p.cost), num: true, key: true }, { v: ago(p.lastActive) },
      ])));

    const totalCost = s.models.reduce((a, m) => a + m.cost, 0) || 1;
    $('models').replaceChildren(table(
      [{ h: 'Model' }, { h: 'Responses', num: true }, { h: 'Input', num: true }, { h: 'Output', num: true }, { h: 'Cache write', num: true },
        { h: 'Cache read', num: true }, { h: 'Total tokens', num: true }, { h: 'API cost', num: true, key: true }, { h: 'Share of cost' }],
      s.models.map((m) => [
        { v: m.label, swatch: colorForSlot(m.slot), title: m.model }, { v: int(m.msgs), num: true }, { v: compact(m.input), num: true },
        { v: compact(m.output), num: true }, { v: compact(m.cacheWrite), num: true }, { v: compact(m.cacheRead), num: true },
        { v: compact(m.tokens), num: true }, { v: money(m.cost), num: true, key: true }, { v: `${Math.round((m.cost / totalCost) * 100)}%`, share: (m.cost / totalCost) * 100 },
      ])));

    $('sessions').replaceChildren(table(
      [{ h: 'Last active' }, { h: 'Project' }, { h: 'Length', num: true }, { h: 'Responses', num: true }, { h: 'Tokens', num: true }, { h: 'API cost', num: true, key: true }],
      s.sessions.map((x) => [
        { v: when(x.end) }, { v: x.project, cls: 'name', title: x.project }, { v: duration(x.end - x.start), num: true },
        { v: int(x.msgs), num: true }, { v: compact(x.tokens), num: true }, { v: money(x.cost), num: true, key: true },
      ])));
  }

  function renderMeta() {
    const s = state.snap;
    $('updated').textContent = `Updated ${clock(s.generatedAt)}`;
    $('footer').textContent =
      `Reading ${s.fileCount} Claude Code log files (${int(s.recordCount)} responses) from your user folder. ` +
      `Nothing is uploaded or stored anywhere else.` +
      (s.unpriced ? ` ${s.unpriced} responses use a model with no known price and count as $0.` : '');
  }

  function renderControls() {
    document.querySelectorAll('[data-measure]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.measure === state.measure)));
    document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.range) === state.range)));
    if (state.settings) {
      $('pin').checked = !!state.settings.alwaysOnTop;
      $('startup').checked = !!state.settings.openAtLogin;
      $('startup').disabled = !state.settings.canStartWithWindows;
      $('startup-wrap').classList.toggle('disabled', !state.settings.canStartWithWindows);
      $('startup-wrap').title = state.settings.canStartWithWindows ? 'Open automatically when you sign in to your computer' : 'Available in the installed app';
      if (state.settings.loginLabel) $('startup-label').textContent = state.settings.loginLabel;
    }
  }

  function renderAll() {
    if (!state.snap) return;
    renderControls();
    renderLimits();
    renderTiles();
    renderHourly();
    renderDaily();
    renderTables();
    renderMeta();
  }

  // ---------- data ----------
  let loading = false, again = false;
  async function load() {
    if (loading) { again = true; return; }
    loading = true;
    document.querySelectorAll('.chart').forEach((c) => c.classList.add('refreshing'));
    try {
      state.snap = await window.monitor.getSnapshot(state.range);
      renderAll();
    } finally {
      document.querySelectorAll('.chart').forEach((c) => c.classList.remove('refreshing'));
      loading = false;
      if (again) { again = false; load(); }
    }
  }

  async function init() {
    document.body.classList.add('platform-' + (window.monitor.platform || 'web'));
    state.settings = await window.monitor.getSettings();
    state.range = state.settings.rangeDays || 30;
    state.measure = state.settings.measure || 'cost';
    renderControls();

    document.querySelectorAll('[data-measure]').forEach((b) => b.addEventListener('click', () => {
      state.measure = b.dataset.measure; window.monitor.setSettings({ measure: state.measure }); renderAll();
    }));
    document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
      state.range = Number(b.dataset.range); window.monitor.setSettings({ rangeDays: state.range }); renderControls(); load();
    }));
    $('pin').addEventListener('change', async (e) => { state.settings = await window.monitor.setSettings({ alwaysOnTop: e.target.checked }); renderControls(); });
    $('startup').addEventListener('change', async (e) => { state.settings = await window.monitor.setSettings({ openAtLogin: e.target.checked }); renderControls(); });
    $('daily-toggle').addEventListener('click', () => { state.showDailyTable = !state.showDailyTable; renderDaily(); });
    $('refresh').addEventListener('click', async () => {
      const b = $('refresh'); b.disabled = true; b.textContent = 'Refreshing…';
      try { await window.monitor.refresh(); await load(); } finally { b.disabled = false; b.textContent = 'Refresh'; }
    });

    window.monitor.onUpdate(async () => { state.settings = await window.monitor.getSettings(); load(); });
    // keep countdowns and "x min ago" text current between data updates
    setInterval(() => { if (state.snap) { renderLimits(); renderMeta(); } }, 30000);
    window.addEventListener('scroll', Charts.hideTooltip, { passive: true });

    await load();
  }

  init();
})();
