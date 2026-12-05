'use strict';
// Reads Claude Code's own session logs (~/.claude/projects/**/*.jsonl) and keeps
// one record per API response. Files are read incrementally: after the first scan
// only the bytes appended since the last scan are read.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { costOf } = require('./pricing');

const CHUNK = 4 * 1024 * 1024;

class Collector {
  constructor(root = path.join(os.homedir(), '.claude', 'projects')) {
    this.root = root;
    this.files = new Map();     // file path -> { offset, remainder }
    this.records = new Map();   // messageId:requestId -> record
    this.projectNames = new Map(); // project dir -> friendly name (from cwd)
    this.scanning = false;
    this.lastScanMs = 0;
  }

  async scan() {
    if (this.scanning) return false;
    this.scanning = true;
    const t0 = Date.now();
    let changed = false;
    try {
      const files = await listJsonl(this.root);
      for (const file of files) {
        if (await this.readFile(file)) changed = true;
      }
    } finally {
      this.scanning = false;
      this.lastScanMs = Date.now() - t0;
    }
    return changed;
  }

  async readFile(file) {
    let st;
    try { st = await fs.promises.stat(file); } catch { return false; }
    let state = this.files.get(file);
    if (!state || st.size < state.offset) {         // new file, or file was rewritten
      state = { offset: 0, remainder: '' };
      this.files.set(file, state);
    }
    if (st.size === state.offset) return false;

    const project = path.relative(this.root, file).split(path.sep)[0];
    const fh = await fs.promises.open(file, 'r');
    let added = false;
    try {
      const buf = Buffer.alloc(CHUNK);
      while (state.offset < st.size) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(CHUNK, st.size - state.offset), state.offset);
        if (!bytesRead) break;
        state.offset += bytesRead;
        const text = state.remainder + buf.toString('utf8', 0, bytesRead);
        const lines = text.split('\n');
        state.remainder = lines.pop();               // last piece may be an incomplete line
        for (const line of lines) {
          if (this.ingest(line, project)) added = true;
        }
      }
    } finally {
      await fh.close();
    }
    return added;
  }

  ingest(line, project) {
    // Cheap pre-filter: only assistant responses carry a usage block.
    if (line.length < 20 || !line.includes('"usage"') || !line.includes('"assistant"')) return false;
    let d;
    try { d = JSON.parse(line); } catch { return false; }
    const m = d.message;
    if (d.type !== 'assistant' || !m || !m.usage || !m.model || m.model === '<synthetic>') return false;

    if (d.cwd && !this.projectNames.has(project)) this.projectNames.set(project, path.basename(d.cwd));

    const u = m.usage;
    const cwTotal = u.cache_creation_input_tokens || 0;
    const cw1h = (u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0;
    const t = {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      cw1h,
      cw5m: Math.max(0, cwTotal - cw1h),
      cacheRead: u.cache_read_input_tokens || 0,
    };
    const cost = costOf(m.model, t, u.speed);
    const ts = Date.parse(d.timestamp);
    if (!Number.isFinite(ts)) return false;

    // One response is often written as several lines (one per content block) that
    // repeat the same usage; later lines carry the final numbers, so the last one wins.
    const key = (m.id || d.uuid) + ':' + (d.requestId || '');
    this.records.set(key, {
      ts,
      model: m.model,
      project,
      session: d.sessionId || '',
      ...t,
      tokens: t.input + t.output + t.cw1h + t.cw5m + t.cacheRead,
      cost: cost || 0,
      priced: cost !== null,
    });
    return true;
  }

  projectName(dir) {
    return this.projectNames.get(dir) || dir;
  }
}

async function listJsonl(dir) {
  const out = [];
  async function walk(d) {
    let entries;
    try { entries = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
    }
  }
  await walk(dir);
  return out;
}

module.exports = { Collector };
