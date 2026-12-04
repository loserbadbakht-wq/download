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
const {
  START_HOUR,
  END_HOUR,
  isInWindow,
  msUntilWindowStart,
  msUntilWindowEnd
} = require('./services/nightMode')

let activeDownloader = null
let activeGame = null   // the job currently downloading
let pendingGame = null  // the job waiting for the next 2 AM window
let nightModeEnabled = false
let tickHandle = null

function registerIpc (getWin) {
  const send = (channel, data) => {
    const win = getWin()
    if (win && !win.isDestroyed()) win.webContents.send(channel, data)
  }

  function nightState () {
    const now = new Date()
    const inWin = isInWindow(now)
    return {
      enabled: nightModeEnabled,
      now: now.toISOString(),
      localTime: now.toLocaleTimeString('en-GB', { hour12: false }),
      localDate: now.toLocaleDateString('en-GB'),
      startHour: START_HOUR,
      endHour: END_HOUR,
      inWindow: inWin,
      msUntilStart: inWin ? 0 : msUntilWindowStart(now),
      msUntilEnd: inWin ? msUntilWindowEnd(now) : null,
      queuedGame: pendingGame?.gameId ?? null,
      queuedVersion: pendingGame?.version ?? null,
      activeGame: activeGame?.gameId ?? null,
      activeVersion: activeGame?.version ?? null
    }
  }

  function broadcastNightModeState () {
    send('hoyo:night-mode:state', nightState())
  }

  async function doStart (payload) {
    if (activeDownloader) throw new Error('A download is already running')

    activeGame = payload
    broadcastNightModeState()

    const d = new ChunkDownloader()
    activeDownloader = d
    d.on('progress', (p) =>
      send('hoyo:download:progress', { ...p, gameId: payload.gameId })
    )
    d.on('state', (s) =>
      send('hoyo:download:state', { ...s, gameId: payload.gameId })
    )

    try {
      const manifest = await loadManifest(payload.manifestUrl)
      const baseUrl = payload.chunkBaseUrl || manifest.chunkBaseUrl

      let repairPaths = payload.repairPaths || null

      // Auto-resume path: verify what's on disk first, then only fetch missing.
      if (payload.resume && !repairPaths) {
        send('hoyo:download:state', {
          gameId: payload.gameId,
          state: 'verifying',
          message: 'Resuming — checking existing files'
        })

        const v = await verifyManifest(manifest, payload.targetDir, (p) => {
          send('hoyo:download:progress', {
            ...p,
            gameId: payload.gameId,
            phase: 'verify'
          })
        })

        if (v.ok) {
          send('hoyo:download:state', {
            gameId: payload.gameId,
            state: 'done',
            message: 'All files already present'
          })
          return { ok: true, alreadyComplete: true }
        }

        repairPaths = v.brokenPaths
      }

      await d.start({
        manifest,
        targetDir: payload.targetDir,
        baseUrl,
        concurrency: 4,
        repairPaths
      })

      await fs.outputJson(path.join(payload.targetDir, '.hoyo-install.json'), {
        gameId: payload.gameId,
        version: payload.version,
        installedAt: new Date().toISOString()
      })

      return { ok: true }
    } catch (e) {
      if (d.cancelled || /cancelled/i.test(e.message)) {
        return { ok: false, cancelled: true }
      }
      throw e
    } finally {
      if (activeDownloader === d) activeDownloader = null
      if (activeGame === payload) activeGame = null
      broadcastNightModeState()
    }
  }

  function ensureTicker () {
    if (tickHandle) return
    tickHandle = setInterval(() => {
      if (!nightModeEnabled) {
        broadcastNightModeState()
        return
      }

      const now = new Date()
      const inWin = isInWindow(now)

      // Open the window: start anything queued
      if (inWin && pendingGame && !activeDownloader) {
        const job = pendingGame
        pendingGame = null
        broadcastNightModeState()
        doStart({ ...job, resume: true }).catch((e) =>
          send('hoyo:download:state', {
            gameId: job.gameId,
            state: 'error',
            message: e.message
          })
        )
      }

      // Close the window: pause the active download and queue it for tomorrow
      if (!inWin && activeDownloader && activeGame) {
        const job = activeGame
        pendingGame = { ...job, resume: true }
        broadcastNightModeState()
        activeDownloader.cancel()
      }

      broadcastNightModeState()
    }, 5000)
  }

  // ── Manifest fetch (used by “Check integrity”, no download started) ──

  ipcMain.handle('hoyo:manifest', async (_e, url) => loadManifest(url))

  // ── Existing handlers ─────────────────────────────────────────────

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

  // ── Download entry points (night-mode aware) ──────────────────────

  ipcMain.handle('hoyo:download:start', async (_e, payload) => {
    // Night mode + outside window → queue it for the next 02:00
    if (nightModeEnabled && !isInWindow()) {
      if (pendingGame) throw new Error('Another game is already queued')
      if (activeDownloader) throw new Error('A download is already running')
      pendingGame = payload
      broadcastNightModeState()
      return {
        ok: true,
        queued: true,
        msUntilStart: msUntilWindowStart()
      }
    }
    // Otherwise run immediately (still subject to the 07:00 pause).
    return doStart(payload)
  })

  ipcMain.handle('hoyo:download:cancel', async () => {
    pendingGame = null
    if (activeDownloader) activeDownloader.cancel()
    broadcastNightModeState()
    return { ok: true }
  })

  // ── Night mode toggle + state ─────────────────────────────────────

  ipcMain.handle('hoyo:night-mode:get', () => nightState())

  ipcMain.handle('hoyo:night-mode:set', (_e, enabled) => {
    nightModeEnabled = Boolean(enabled)

    // If the user turns the mode off while a game is queued, start it now.
    if (!nightModeEnabled && pendingGame && !activeDownloader) {
      const job = pendingGame
      pendingGame = null
      broadcastNightModeState()
      doStart({ ...job, resume: true }).catch((e) =>
        send('hoyo:download:state', {
          gameId: job.gameId,
          state: 'error',
          message: e.message
        })
      )
    } else {
      broadcastNightModeState()
    }

    return nightState()
  })

  // ── Misc ──────────────────────────────────────────────────────────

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

  ensureTicker()
}

module.exports = { registerIpc }
