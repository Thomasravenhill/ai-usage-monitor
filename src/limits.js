'use strict';
// Reads your Claude plan limits (session / weekly %) the same way Claude Code's
// /usage command does, using the login Claude Code already saved on this PC.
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

const CRED_FILE = path.join(os.homedir(), '.claude', '.credentials.json');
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

function readLogin() {
  try {
    const o = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')).claudeAiOauth;
    return o && o.accessToken ? o : null;
  } catch {
    return null;
  }
}

async function fetchLimits() {
  const login = readLogin();
  const base = { fetchedAt: Date.now(), plan: login ? login.subscriptionType || null : null, limits: [] };
  if (!login) return { ...base, status: 'no-login', message: 'No Claude Code login found. Sign in to Claude Code first.' };
  if (login.expiresAt && login.expiresAt < Date.now()) {
    return { ...base, status: 'expired', message: 'Your Claude Code login has expired. Open Claude Code once to refresh it.' };
  }

  let res;
  try {
    res = await fetch(URL, {
      headers: {
        Authorization: 'Bearer ' + login.accessToken,
        'anthropic-beta': 'oauth-2025-04-20',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    return { ...base, status: 'offline', message: 'Could not reach Anthropic (offline?).' };
  }
  if (res.status === 401 || res.status === 403) {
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

  return { ...base, status: 'ok', limits, extra };
}

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

module.exports = { fetchLimits };
