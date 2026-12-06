'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('monitor', {
  platform: process.platform,
  getSnapshot: (rangeDays) => ipcRenderer.invoke('snapshot:get', rangeDays),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  refresh: () => ipcRenderer.invoke('refresh:now'),
  onUpdate: (fn) => {
    const h = () => fn();
    ipcRenderer.on('data:updated', h);
    return () => ipcRenderer.removeListener('data:updated', h);
  },
});
