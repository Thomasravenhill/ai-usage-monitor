'use strict';
// Only used in the browser preview (npm run preview). In the desktop app,
// window.monitor already exists (from preload.js) and this file does nothing.
if (!window.monitor) {
  const settings = { alwaysOnTop: false, openAtLogin: false, rangeDays: 30, measure: 'cost', canStartWithWindows: false };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('aium-settings') || '{}')); } catch { /* ignore */ }
  const listeners = [];
  window.monitor = {
    getSnapshot: (range) => fetch(`/api/snapshot?range=${range}`).then((r) => r.json()),
    getSettings: async () => ({ ...settings }),
    setSettings: async (patch) => {
      Object.assign(settings, patch, { alwaysOnTop: false, openAtLogin: false });
      localStorage.setItem('aium-settings', JSON.stringify({ rangeDays: settings.rangeDays, measure: settings.measure }));
      return { ...settings };
    },
    refresh: () => fetch('/api/refresh', { method: 'POST' }),
    onUpdate: (fn) => { listeners.push(fn); },
  };
  setInterval(() => listeners.forEach((fn) => fn()), 15000);
  document.addEventListener('DOMContentLoaded', () => {
    // Window controls only work in the desktop app.
    document.querySelectorAll('.switch').forEach((s) => { s.hidden = true; });
  });
}
