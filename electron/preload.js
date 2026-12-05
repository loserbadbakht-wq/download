const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hoyo', {
  getGames: () => ipcRenderer.invoke('hoyo:games'),
  getPackages: (gameId) => ipcRenderer.invoke('hoyo:packages', gameId),
  checkVersion: (gameId, installDir) =>
    ipcRenderer.invoke('hoyo:check-version', { gameId, installDir }),
  verify: (payload) => ipcRenderer.invoke('hoyo:verify', payload),
  startDownload: (payload) => ipcRenderer.invoke('hoyo:download:start', payload),
  cancelDownload: () => ipcRenderer.invoke('hoyo:download:cancel'),
  uninstall: (payload) => ipcRenderer.invoke('hoyo:uninstall', payload),
  pickFolder: () => ipcRenderer.invoke('hoyo:pick-folder'),
  getDrives: () => ipcRenderer.invoke('hoyo:drives'),
  openPath: (p) => ipcRenderer.invoke('hoyo:open-path', p),
  getConfig: () => ipcRenderer.invoke('hoyo:config:get'),
  setInstallDir: (gameId, dir) =>
    ipcRenderer.invoke('hoyo:config:set-install', { gameId, dir }),
  loadManifest: (url) => ipcRenderer.invoke('hoyo:manifest', url),

  voiceDetect: (gameId, installDir) =>
    ipcRenderer.invoke('hoyo:voice:detect', { gameId, installDir }),
  voiceSetMain: (payload) => ipcRenderer.invoke('hoyo:voice:set-main', payload),

  getNightMode: () => ipcRenderer.invoke('hoyo:night-mode:get'),
  setNightMode: (enabled) =>
    ipcRenderer.invoke('hoyo:night-mode:set', enabled),
  onNightModeState: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('hoyo:night-mode:state', handler)
    return () => ipcRenderer.removeListener('hoyo:night-mode:state', handler)
  },

  onDownloadProgress: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('hoyo:download:progress', handler)
    return () => ipcRenderer.removeListener('hoyo:download:progress', handler)
  },
  onDownloadState: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('hoyo:download:state', handler)
    return () => ipcRenderer.removeListener('hoyo:download:state', handler)
  }
})
