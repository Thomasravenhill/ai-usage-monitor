'use strict';
// Quick sanity check without opening the app: `npm run check`
const { Collector } = require('../src/collector');
const { buildSnapshot } = require('../src/snapshot');
const { fetchLimits } = require('../src/limits');

(async () => {
  const c = new Collector();
  const t0 = Date.now();
  await c.scan();
  console.log(`First scan: ${c.files.size} files, ${c.records.size} responses in ${Date.now() - t0} ms`);
  const t1 = Date.now();
  await c.scan();
  console.log(`Second scan (incremental): ${Date.now() - t1} ms`);

  const s = buildSnapshot(c, 30);
  const f = (t) => `$${t.cost.toFixed(2)}  ${(t.tokens / 1e6).toFixed(2)}M tokens  ${t.msgs} msgs`;
  console.log('Today    ', f(s.tiles.today));
  console.log('7 days   ', f(s.tiles.d7));
  console.log('30 days  ', f(s.tiles.d30));
  console.log('All time ', f(s.tiles.all));
  console.log('Series   ', s.daily.series.map((x) => `${x.label}(slot ${x.slot})`).join(', '));
  console.log('Projects ', s.projects.map((p) => `${p.name}: $${p.cost.toFixed(2)}`).join(' | '));
  console.log('Models   ', s.models.map((m) => `${m.label}: $${m.cost.toFixed(2)}`).join(' | '));
  console.log('Unpriced ', s.unpriced);

  const l = await fetchLimits();
  console.log('Limits   ', l.status, l.plan, l.limits.map((x) => `${x.label} ${x.percent}% resets ${x.resetsAt ? new Date(x.resetsAt).toLocaleString() : '-'}`).join(' | '), l.message || '');
})();
