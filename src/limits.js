'use strict';
// Reads your Claude plan limits (session / weekly %) the same way Claude Code's
// /usage command does, using the login Claude Code already saved on this computer:
//   Windows / Linux: ~/.claude/.credentials.json
//   macOS:           the login Keychain, item "Claude Code-credentials"
//
// This endpoint is not a documented public API, so it may change without notice;
// the app shows a clear message instead of breaking if it does.
//
// It never refreshes the login token itself: refresh tokens are single-use, and
// refreshing here could sign Claude Code out. If the token has expired, the app
// asks you to open Claude Code, which refreshes it.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const IS_MAC = process.platform === 'darwin';
const CRED_FILE = path.join(os.homedir(), '.claude', '.credentials.json');
const KEYCHAIN_SERVICE = 'Claude Code-credentials';
const URL = 'https://api.anthropic.com/api/oauth/usage';

const LABELS = {
  session: 'Current session (5-hour)',
  weekly_all: 'Weekly · all models',
  weekly_opus: 'Weekly · Opus',
  weekly_sonnet: 'Weekly · Sonnet',
};

function label(kind) {
  return LABELS[kind] || kind.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function parseLogin(text) {
  try {
    const o = JSON.parse(text).claudeAiOauth;
    return o && o.accessToken ? o : null;
  } catch {
    return null;
  }
}

function readLoginFile() {
  try { return parseLogin(fs.readFileSync(CRED_FILE, 'utf8')); } catch { return null; }
}

// macOS: ask the Keychain. The first time, macOS asks whether "security" may read
// this item; choosing "Always Allow" stops it asking again.
function readLoginKeychain() {
  return new Promise((resolve) => {
    execFile('/usr/bin/security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-w'], { timeout: 60000 }, (err, stdout, stderr) => {
      if (!err) return resolve({ login: parseLogin(stdout.trim()) });
      const msg = String(stderr || err.message || '');
      if (/could not be found/i.test(msg)) return resolve({ login: null });
      resolve({ login: null, denied: true });   // user clicked Deny, or Keychain locked
    });
  });
}

// On macOS the login is cached in memory so the Keychain is read only when needed
// (first run, token expired, or Anthropic rejected it), not every 3 minutes.
let cached = null;
let keychainDenied = false;

async function getLogin(force) {
  if (!IS_MAC) return { login: readLoginFile() };
  if (cached && (!cached.expiresAt || cached.expiresAt > Date.now() + 60000) && !force) return { login: cached };
  const file = readLoginFile();                       // some setups keep the file on macOS too
  if (file && (!file.expiresAt || file.expiresAt > Date.now())) { cached = file; return { login: file }; }
  if (keychainDenied && !force) return { login: null, denied: true };
  const r = await readLoginKeychain();
  keychainDenied = !!r.denied;
  if (r.login) cached = r.login;
  return r;
}

async function request(login) {
  return fetch(URL, {
    headers: {
      Authorization: 'Bearer ' + login.accessToken,
      'anthropic-beta': 'oauth-2025-04-20',
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });
}

/** force = true for a manual Refresh: re-reads the login, and retries the Keychain if it was denied. */
async function fetchLimits({ force = false } = {}) {
  let { login, denied } = await getLogin(force);
  const base = { fetchedAt: Date.now(), plan: login ? login.subscriptionType || null : null, limits: [] };
  if (denied) {
    return { ...base, status: 'keychain-denied', message: 'Plan limits need access to your Claude Code login in the macOS Keychain. Click Refresh, then choose "Always Allow".' };
  }
  if (!login) return { ...base, status: 'no-login', message: 'No Claude Code login found. Sign in to Claude Code first.' };
  if (login.expiresAt && login.expiresAt < Date.now()) {
    if (IS_MAC) cached = null;
    return { ...base, status: 'expired', message: 'Your Claude Code login has expired. Open Claude Code once to refresh it.' };
  }

  let res;
  try {
    res = await request(login);
    if ((res.status === 401 || res.status === 403) && IS_MAC) {
      // Claude Code may have refreshed the login since we cached it: read it again once.
      cached = null;
      const again = await getLogin(true);
      if (again.login && again.login.accessToken !== login.accessToken) { login = again.login; res = await request(login); }
    }
  } catch (e) {
    return { ...base, status: 'offline', message: 'Could not reach Anthropic (offline?).' };
  }
  if (res.status === 401 || res.status === 403) {
    if (IS_MAC) cached = null;
    return { ...base, status: 'expired', message: 'Claude rejected the saved login. Open Claude Code once to refresh it.' };
  }
  if (res.status === 429) return { ...base, status: 'rate-limited', message: 'Checked too often; will retry shortly.' };
  if (!res.ok) return { ...base, status: 'error', message: `Plan limits unavailable (HTTP ${res.status}).` };

  let j;
  try { j = await res.json(); } catch { return { ...base, status: 'error', message: 'Unexpected response from Anthropic.' }; }

  let limits = [];
  if (Array.isArray(j.limits) && j.limits.length) {
    limits = j.limits.map((l) => ({
      kind: l.kind,
      label: label(l.kind),
      percent: num(l.percent_precise ?? l.percent),
      severity: l.severity || null,
      resetsAt: l.resets_at ? Date.parse(l.resets_at) : null,
      active: !!l.is_active,
    }));
  } else {
    // Older response shape
    for (const [key, kind] of [['five_hour', 'session'], ['seven_day', 'weekly_all'], ['seven_day_opus', 'weekly_opus'], ['seven_day_sonnet', 'weekly_sonnet']]) {
      const w = j[key];
      if (w && w.utilization != null) {
        limits.push({ kind, label: label(kind), percent: num(w.utilization_precise ?? w.utilization), severity: null, resetsAt: w.resets_at ? Date.parse(w.resets_at) : null, active: false });
      }
    }
  }
  const extra = j.extra_usage && j.extra_usage.is_enabled ? {
    used: j.extra_usage.used_credits, limit: j.extra_usage.monthly_limit, currency: j.extra_usage.currency,
    percent: j.extra_usage.utilization,
  } : null;

  return { ...base, plan: login.subscriptionType || null, status: 'ok', limits, extra };
}

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

module.exports = { fetchLimits };
