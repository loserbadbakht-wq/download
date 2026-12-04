const { ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs-extra')
const { getGameList, getGamePackages } = require('./services/hoyoplay')
const { loadManifest } = require('./services/manifest')
const { ChunkDownloader } = require('./services/downloader')
const { verifyManifest } = require('./services/integrity')
const { checkGameVersion } = require('./services/version')
const { listDrives } = require('./services/drives')
const { readConfig, setGameInstallDir } = require('./config')

let activeDownloader = null

function registerIpc (getWin) {
  const send = (channel, data) => {
    const win = getWin()
    if (win && !win.isDestroyed()) win.webContents.send(channel, data)
  }

  ipcMain.handle('hoyo:games', async () => getGameList())

  ipcMain.handle('hoyo:packages', async (_e, gameId) =>
    getGamePackages(gameId)
  )

  ipcMain.handle('hoyo:check-version', async (_e, { gameId, installDir }) =>
    checkGameVersion(gameId, installDir)
  )

  ipcMain.handle('hoyo:verify', async (_e, { manifest, targetDir }) => {
    const result = await verifyManifest(manifest, targetDir, (p) =>
      send('hoyo:download:progress', { ...p, phase: 'verify' })
    )
    return result
  })

  ipcMain.handle('hoyo:download:start', async (_e, payload) => {
    if (activeDownloader) throw new Error('A download is already running')

    const { gameId, version, manifestUrl, targetDir, repairPaths } = payload
    const manifest = await loadManifest(manifestUrl)
    const baseUrl = manifest.chunkBaseUrl || payload.chunkBaseUrl

    activeDownloader = new ChunkDownloader()
    activeDownloader.on('progress', (p) =>
      send('hoyo:download:progress', { ...p, gameId })
    )
    activeDownloader.on('state', (s) =>
      send('hoyo:download:state', { ...s, gameId })
    )

    try {
      await activeDownloader.start({
        manifest,
        targetDir,
        baseUrl,
        concurrency: 4,
        repairPaths
      })
      await fs.outputJson(path.join(targetDir, '.hoyo-install.json'), {
        gameId,
        version,
        installedAt: new Date().toISOString()
      })
      return { ok: true }
    } finally {
      activeDownloader = null
    }
  })

  ipcMain.handle('hoyo:download:cancel', async () => {
    if (activeDownloader) activeDownloader.cancel()
    return { ok: true }
  })

  ipcMain.handle('hoyo:pick-folder', async () => {
    const win = getWin()
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('hoyo:drives', async () => listDrives())

  ipcMain.handle('hoyo:open-path', async (_e, p) => {
    await shell.openPath(p)
  })

  ipcMain.handle('hoyo:config:get', async () => readConfig())

  ipcMain.handle('hoyo:config:set-install', async (_e, { gameId, dir }) => {
    await setGameInstallDir(gameId, dir)
    return { ok: true }
  })
}

module.exports = { registerIpc }
