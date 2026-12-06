'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { Collector } = require('./collector');
const { buildSnapshot } = require('./snapshot');
const { fetchLimits } = require('./limits');

const IS_MAC = process.platform === 'darwin';
const LOGIN_LABEL = IS_MAC ? 'Open at login' : 'Start with Windows';
const LOG_POLL_MS = 15 * 1000;          // re-read Claude Code logs (cheap: only new bytes)
const LIMITS_POLL_MS = 3 * 60 * 1000;   // plan limits; matches roughly what /usage would cost

// Test runs keep their settings away from the real ones.
if (process.env.AIUM_SCREENSHOT) app.setPath('userData', path.join(require('os').tmpdir(), 'ai-usage-monitor-test'));

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// ---------- settings (Windows: %APPDATA%\AI Usage Monitor\settings.json, macOS: ~/Library/Application Support/AI Usage Monitor/) ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = { alwaysOnTop: false, openAtLogin: false, rangeDays: 30, measure: 'cost', bounds: null };
let settings = { ...DEFAULTS };
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* non-fatal */ }
}

// ---------- state ----------
const collector = new Collector();
let limits = { status: 'loading', limits: [], plan: null, fetchedAt: 0 };
let win = null, tray = null, quitting = false;
let limitsTimer = null, resetTimer = null;

const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
const appIcon = () => (fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty());
// macOS menu bar wants a black-and-transparent "template" image (it recolors it for light/dark menu bars).
const trayTemplatePath = path.join(__dirname, '..', 'build', 'trayTemplate.png');

function boundsOnScreen(b) {
  if (!b) return false;
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width - 50 && b.x + b.width > a.x + 50 && b.y >= a.y - 10 && b.y < a.y + a.height - 50;
  });
}

function createWindow() {
  const b = boundsOnScreen(settings.bounds) ? settings.bounds : { width: 1280, height: 900 };
  win = new BrowserWindow({
    ...b,
    minWidth: 560,
    minHeight: 480,
    backgroundColor: '#0a0c12',
    title: 'AI Usage Monitor',
    icon: appIcon(),
    autoHideMenuBar: true,
    // macOS: hide the title bar but keep the traffic-light buttons, inset into the dashboard's top bar
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 24 } } : {}),
    alwaysOnTop: settings.alwaysOnTop,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (settings.bounds && settings.bounds.maximized) win.maximize();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // Links (none expected) open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  const remember = () => {
    if (!win || win.isMinimized()) return;
    settings.bounds = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    saveSettings();
  };
  win.on('resized', remember);
  win.on('moved', remember);
  win.on('maximize', remember);
  win.on('unmaximize', remember);

  // Closing the window keeps the app running in the tray / menu bar; quit from its menu (or Cmd+Q on a Mac).
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function setAlwaysOnTop(on) {
  settings.alwaysOnTop = !!on; saveSettings();
  if (win) win.setAlwaysOnTop(settings.alwaysOnTop);
  rebuildTray(); notify();
}

function setOpenAtLogin(on) {
  settings.openAtLogin = !!on; saveSettings();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  rebuildTray(); notify();
}

function trayTooltip() {
  const parts = limits.limits.map((l) => `${l.label}: ${Math.round(l.percent)}%`);
  return ['AI Usage Monitor', ...parts].join('\n');
}

function rebuildTray() {
  if (!tray) return;
  tray.setToolTip(trayTooltip());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show dashboard', click: showWindow },
    { label: 'Refresh now', click: () => refreshAll(true) },
    { type: 'separator' },
    { label: 'Always on top', type: 'checkbox', checked: settings.alwaysOnTop, click: (i) => setAlwaysOnTop(i.checked) },
    { label: LOGIN_LABEL, type: 'checkbox', checked: settings.openAtLogin, enabled: app.isPackaged, click: (i) => setOpenAtLogin(i.checked) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  let img;
  if (IS_MAC && fs.existsSync(trayTemplatePath)) {
    img = nativeImage.createFromPath(trayTemplatePath);   // also loads trayTemplate@2x.png
    img.setTemplateImage(true);
  } else {
    img = appIcon();
    if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  }
  tray = new Tray(img);
  tray.on('click', () => (win && win.isVisible() && win.isFocused() ? win.hide() : showWindow()));
  rebuildTray();
}

function notify() {
  if (win && !win.isDestroyed()) win.webContents.send('data:updated');
}

// ---------- refresh loops ----------
async function refreshLogs() {
  try { if (await collector.scan()) notify(); } catch (e) { console.error('log scan failed', e); }
}

async function refreshLimits(force = false) {
  clearTimeout(resetTimer);
  const next = await fetchLimits({ force: force === true }).catch((e) => ({ status: 'error', message: String(e.message || e), limits: [], fetchedAt: Date.now() }));
  // Keep showing the last good numbers if a later check fails.
  if (next.status === 'ok' || !limits.limits.length) limits = next;
  else limits = { ...limits, status: next.status, message: next.message };
  rebuildTray();
  notify();
  // When a limit is due to reset, check again just after, so the dashboard drops to 0% promptly.
  const soonest = Math.min(...limits.limits.map((l) => l.resetsAt || Infinity).filter((t) => t > Date.now()));
  if (Number.isFinite(soonest) && soonest - Date.now() < LIMITS_POLL_MS) {
    resetTimer = setTimeout(() => refreshLimits(false), soonest - Date.now() + 20000);
  }
}

let lastManual = 0;
async function refreshAll(manual) {
  if (manual && Date.now() - lastManual < 10000) { await refreshLogs(); return; } // don't hammer the API
  if (manual) lastManual = Date.now();
  await Promise.all([refreshLogs(), refreshLimits(!!manual)]);
}

// ---------- IPC ----------
ipcMain.handle('snapshot:get', (_e, rangeDays) => {
  const days = [7, 30, 90].includes(rangeDays) ? rangeDays : settings.rangeDays;
  return { ...buildSnapshot(collector, days), limits, scanning: collector.scanning };
});
const settingsView = () => ({ ...settings, canStartWithWindows: app.isPackaged, loginLabel: LOGIN_LABEL, platform: process.platform });
ipcMain.handle('settings:get', () => settingsView());
ipcMain.handle('settings:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return settings;
  if ('alwaysOnTop' in patch) setAlwaysOnTop(patch.alwaysOnTop);
  if ('openAtLogin' in patch) setOpenAtLogin(patch.openAtLogin);
  if ([7, 30, 90].includes(patch.rangeDays)) settings.rangeDays = patch.rangeDays;
  if (['cost', 'tokens'].includes(patch.measure)) settings.measure = patch.measure;
  saveSettings();
  return settingsView();
});
ipcMain.handle('refresh:now', () => refreshAll(true));

// ---------- lifecycle ----------
app.on('second-instance', showWindow);
app.on('activate', showWindow);            // macOS: clicking the Dock icon brings the window back
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => e.preventDefault());

app.whenReady().then(async () => {
  app.setAppUserModelId('local.ai-usage-monitor');
  loadSettings();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  createWindow();
  createTray();
  await refreshAll(false);
  setInterval(refreshLogs, LOG_POLL_MS);
  limitsTimer = setInterval(() => refreshLimits(false), LIMITS_POLL_MS);

  // Test hook: AIUM_SCREENSHOT=<file.png> saves a screenshot of the full page, then quits.
  if (process.env.AIUM_SCREENSHOT) {
    setTimeout(async () => {
      const h = await win.webContents.executeJavaScript('document.documentElement.scrollHeight');
      win.setContentSize(win.getContentSize()[0], Math.min(h, 4000));
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.AIUM_SCREENSHOT, img.toPNG());
        quitting = true; app.quit();
      }, 1500);
    }, 3000);
  }
});
