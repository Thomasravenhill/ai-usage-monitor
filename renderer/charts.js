'use strict';
// Small hand-rolled SVG column chart (single or stacked), with hover/focus tooltips.
// Mark specs: columns <= 24px, 4px rounded top, square at baseline, 2px surface gap
// between stacked segments, hairline grid, one y-axis.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const GAP = 2;
  const css = getComputedStyle(document.documentElement);
  const GRID = css.getPropertyValue('--grid').trim() || '#1c2b57';
  const AXIS = css.getPropertyValue('--axis').trim() || '#2c3f78';
  let gradId = 0;
  const tooltip = () => document.getElementById('tooltip');

  function svgEl(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function niceMax(max, ticks) {
    if (!(max > 0)) return { top: 1, step: 0.25 };
    const raw = max / ticks;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / p;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
    return { top: step * Math.ceil(max / step), step };
  }

  // Column with rounded top corners and a square base.
  function colPath(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
  }

  function showTooltip(evtOrRect, title, rows, total) {
    const tt = tooltip();
    tt.replaceChildren();
    const t = document.createElement('div');
    t.className = 'tt-title';
    t.textContent = title;
    tt.appendChild(t);
    const addRow = (value, label, color, cls) => {
      const r = document.createElement('div');
      r.className = 'tt-row' + (cls ? ' ' + cls : '');
      if (color) { const k = document.createElement('i'); k.className = 'tt-key'; k.style.background = color; r.appendChild(k); }
      const b = document.createElement('b'); b.textContent = value; r.appendChild(b);
      const s = document.createElement('span'); s.textContent = label; r.appendChild(s);
      tt.appendChild(r);
    };
    rows.forEach((row) => addRow(row.value, row.label, row.color));
    if (total) addRow(total.value, total.label, null, 'tt-total');
    tt.hidden = false;
    const box = tt.getBoundingClientRect();
    let x, y;
    if (evtOrRect.clientX !== undefined) { x = evtOrRect.clientX + 14; y = evtOrRect.clientY + 14; }
    else { x = evtOrRect.right + 8; y = evtOrRect.top; }
    if (x + box.width > window.innerWidth - 8) x = (evtOrRect.clientX ?? evtOrRect.left) - box.width - 14;
    if (y + box.height > window.innerHeight - 8) y = window.innerHeight - box.height - 8;
    tt.style.left = Math.max(8, x) + 'px';
    tt.style.top = Math.max(8, y) + 'px';
  }
  function hideTooltip() { tooltip().hidden = true; }

  /**
   * opts: {
   *   categories: [{ label, title }],          // x positions
   *   series: [{ key, label, color }],         // stacked bottom -> top
   *   value(catIndex, seriesKey) -> number,
   *   fmt(v) -> string,  tickFmt(v) -> string,
   *   labelEvery?: number,  emptyText?: string, ariaLabel: string
   * }
   */
  function columnChart(container, opts) {
    container.__opts = opts;
    if (!container.__ro) {
      container.__ro = new ResizeObserver(() => draw(container));
      container.__ro.observe(container);
    }
    draw(container);
  }

  function draw(container) {
    const opts = container.__opts;
    if (!opts) return;
    const W = Math.max(200, container.clientWidth);
    const H = Math.max(120, container.clientHeight);
    const m = { top: 22, right: 8, bottom: 26, left: 56 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const n = opts.categories.length;

    const totals = opts.categories.map((_, i) => opts.series.reduce((s, sr) => s + (opts.value(i, sr.key) || 0), 0));
    const max = Math.max(0, ...totals);
    const { top, step } = niceMax(max, 4);
    const y = (v) => m.top + ph - (v / top) * ph;

    const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.ariaLabel });

    // Each series gets a subtle vertical gradient of its own hue (full color at the top).
    const defs = svgEl('defs', {}, svg);
    const fillOf = new Map();
    for (const s of opts.series) {
      const id = `g${++gradId}`;
      const lg = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      svgEl('stop', { offset: '0%', 'stop-color': s.color }, lg);
      svgEl('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0.55 }, lg);
      fillOf.set(s.key, `url(#${id})`);
    }
    // Optional emphasis: one column drawn in an accent color (e.g. the current hour).
    const hl = opts.highlight && opts.series.length === 1 ? opts.highlight : null;
    let hlFill = null;
    if (hl) {
      const id = `g${++gradId}`;
      const lg = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      svgEl('stop', { offset: '0%', 'stop-color': hl.color }, lg);
      svgEl('stop', { offset: '100%', 'stop-color': hl.color, 'stop-opacity': 0.6 }, lg);
      hlFill = `url(#${id})`;
    }

    // gridlines + y ticks
    for (let v = 0; v <= top + step / 2; v += step) {
      const yy = Math.round(y(v)) + 0.5;
      svgEl('line', { x1: m.left, x2: W - m.right, y1: yy, y2: yy, stroke: v === 0 ? AXIS : GRID, 'stroke-width': 1 }, svg);
      const t = svgEl('text', { x: m.left - 8, y: yy + 4, 'text-anchor': 'end', class: 'tick' }, svg);
      t.textContent = opts.tickFmt(v);
    }

    const band = pw / n;
    const bw = Math.max(2, Math.min(24, band - GAP - Math.max(0, band * 0.25)));
    const labelEvery = opts.labelEvery || Math.max(1, Math.ceil(46 / band));

    if (max === 0) {
      const t = svgEl('text', { x: m.left + pw / 2, y: m.top + ph / 2, 'text-anchor': 'middle', class: 'empty' }, svg);
      t.textContent = opts.emptyText || 'No usage in this period';
    }

    let maxIdx = -1;
    totals.forEach((t, i) => { if (t > 0 && (maxIdx < 0 || t >= totals[maxIdx])) maxIdx = i; });

    const cols = [];
    for (let i = 0; i < n; i++) {
      const cx = m.left + band * i + band / 2;
      const x = cx - bw / 2;
      const isHl = hl && hl.index === i;
      const g = svgEl('g', { class: isHl ? 'col emph' : 'col' }, svg);
      cols.push(g);

      // stacked segments, bottom -> top
      const segs = opts.series.map((s) => ({ s, v: opts.value(i, s.key) || 0 })).filter((d) => d.v > 0);
      let cum = 0;
      segs.forEach((d, j) => {
        const isTop = j === segs.length - 1;
        const y0 = y(cum), y1 = y(cum + d.v);
        let h = y0 - y1;
        cum += d.v;
        if (!isTop) h -= GAP;                // surface gap above every non-top segment
        if (h < 0.75) h = 0.75;
        const yTop = y0 - h;
        svgEl('path', { d: isTop ? colPath(x, yTop, bw, h, 4) : `M${x},${yTop}h${bw}v${h}h${-bw}Z`, fill: isHl ? hlFill : fillOf.get(d.s.key) }, g);
      });

      // x labels, counted back from the latest column so "today/now" is always labelled
      if ((n - 1 - i) % labelEvery === 0) {
        const t = svgEl('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'tick' }, svg);
        t.textContent = opts.categories[i].label;
      }

      // one direct label: the highest column
      if (i === maxIdx) {
        const t = svgEl('text', { x: cx, y: y(totals[i]) - 6, 'text-anchor': 'middle', class: 'cap' }, svg);
        t.textContent = opts.fmt(totals[i]);
      }
    }

    // hit targets: the whole band, larger than the mark
    for (let i = 0; i < n; i++) {
      const hit = svgEl('rect', { x: m.left + band * i, y: m.top, width: band, height: ph, class: 'hit', tabindex: 0 }, svg);
      const rows = opts.series
        .map((s) => ({ s, v: opts.value(i, s.key) || 0 }))
        .filter((d) => d.v > 0)
        .reverse()                                   // top of stack first, like the picture
        .map((d) => ({ value: opts.fmt(d.v), label: d.s.label, color: hl && hl.index === i ? hl.color : d.s.color }));
      const title = opts.categories[i].title || opts.categories[i].label;
      const total = opts.series.length > 1 ? { value: opts.fmt(totals[i]), label: 'Total' } : null;
      hit.setAttribute('aria-label', `${title}: ${opts.fmt(totals[i])}`);
      const on = (e) => {
        container.classList.add('hovering');
        cols.forEach((c, k) => c.classList.toggle('hot', k === i));
        showTooltip(e.clientX !== undefined ? e : hit.getBoundingClientRect(), title, rows.length ? rows : [{ value: opts.fmt(0), label: 'No usage' }], rows.length > 1 ? total : null);
      };
      const off = () => { container.classList.remove('hovering'); cols.forEach((c) => c.classList.remove('hot')); hideTooltip(); };
      hit.addEventListener('pointermove', on);
      hit.addEventListener('focus', on);
      hit.addEventListener('pointerleave', off);
      hit.addEventListener('blur', off);
    }

    container.replaceChildren(svg);
  }

  window.Charts = { columnChart, hideTooltip };
})();
