const { ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs-extra')
const { getGameList, getGamePackages } = require('./services/hoyoplay')
const { ChunkDownloader } = require('./services/downloader')
const { checkGameVersion } = require('./services/version')
const { listDrives } = require('./services/drives')
const {
  readConfig,
  setGameInstallDir,
  setNightModeEnabled,
  resolveDataDir
} = require('./config')
const {
  readState,
  writeState,
  clearState
} = require('./services/downloadState')
const {
  detectVoiceovers,
  setMainVoiceover,
  ensureVoiceRegistryForNewInstall
} = require('./services/voiceRegistry')
const {
  START_HOUR,
  END_HOUR,
  isInWindow,
  msUntilWindowStart,
  msUntilWindowEnd
} = require('./services/nightMode')

let activeDownloader = null
let activeGame = null
let pendingGame = null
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
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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

  // Persist the active / pending job. gamePkgs + audioPkgs are plain
  // JSON-serializable arrays, so the state file round-trips cleanly.
  async function saveJobState () {
    const job = activeGame || pendingGame
    if (!job) {
      await clearState()
      return
    }
    await writeState({
      job,
      status: activeGame ? 'active' : 'pending',
      savedAt: new Date().toISOString()
    })
  }

  async function doStart (payload) {
    if (activeDownloader) throw new Error('A download is already running')

    if (!Array.isArray(payload.gamePkgs) || !payload.gamePkgs.length) {
      throw new Error('Payload missing gamePkgs — fetch packages first')
    }

    activeGame = payload
    await saveJobState()
    broadcastNightModeState()

    const d = new ChunkDownloader()
    activeDownloader = d
    d.on('progress', (p) =>
      send('hoyo:download:progress', { ...p, gameId: payload.gameId })
    )
    d.on('state', (s) =>
      send('hoyo:download:state', { ...s, gameId: payload.gameId })
    )

    let succeeded = false
    try {
      await d.start({
        gamePkgs: payload.gamePkgs,
        audioPkgs: payload.audioPkgs || [],
        targetDir: payload.targetDir,
        selectedVoice: payload.voice || 'English'
      })

      await fs.outputJson(path.join(payload.targetDir, '.hoyo-install.json'), {
        gameId: payload.gameId,
        version: payload.version,
        voice: payload.voice || 'English',
        installedAt: new Date().toISOString()
      })

      await ensureVoiceRegistryForNewInstall(
        payload.gameId,
        payload.targetDir,
        payload.voice || 'English'
      )

      succeeded = true
      return { ok: true }
    } catch (e) {
      if (d.cancelled || /cancelled/i.test(e.message)) {
        return { ok: false, cancelled: true }
      }
      throw e
    } finally {
      if (activeDownloader === d) activeDownloader = null
      if (activeGame === payload) activeGame = null
      if (succeeded) await saveJobState()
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

      if (inWin && pendingGame && !activeDownloader) {
        const job = pendingGame
        pendingGame = null
        saveJobState().catch(() => {})
        broadcastNightModeState()
        doStart({ ...job, resume: true }).catch((e) =>
          send('hoyo:download:state', {
            gameId: job.gameId,
            state: 'error',
            message: e.message
          })
        )
      }

      if (!inWin && activeDownloader && activeGame) {
        const job = activeGame
        pendingGame = { ...job, resume: true }
        saveJobState().catch(() => {})
        broadcastNightModeState()
        activeDownloader.cancel()
      }

      broadcastNightModeState()
    }, 5000)
  }

  async function restoreFromDisk () {
    let saved
    try {
      saved = await readState()
    } catch {
      return
    }
    if (!saved?.job) return

    const job = { ...saved.job, resume: true }

    if (nightModeEnabled && !isInWindow()) {
      pendingGame = job
      await saveJobState()
      broadcastNightModeState()
      return
    }

    try {
      await doStart(job)
    } catch (e) {
      pendingGame = job
      await saveJobState()
      broadcastNightModeState()
      send('hoyo:download:state', {
        gameId: job.gameId,
        state: 'error',
        message: e.message
      })
    }
  }

  // ── Game/package queries ────────────────────────────────────────

  ipcMain.handle('hoyo:games', async () => getGameList())

  ipcMain.handle('hoyo:packages', async (_e, gameId) =>
    getGamePackages(gameId)
  )

  ipcMain.handle('hoyo:check-version', async (_e, { gameId, installDir }) =>
    checkGameVersion(gameId, installDir)
  )

  // Lightweight integrity check — verifies the install marker matches the
  // currently installed version. Volume-level MD5 checks happen inside the
  // downloader on every resume, so this is only about "is this install
  // complete and on the right version".
  ipcMain.handle('hoyo:verify', async (_e, { gameId, version, targetDir }) => {
    try {
      const meta = await fs.readJson(
        path.join(targetDir, '.hoyo-install.json')
      )
      const ok = meta.gameId === gameId && meta.version === version
      return {
        ok,
        reason: ok
          ? null
          : `Installed ${meta.version ?? '?'} (${meta.gameId ?? '?'}), expected ${version} (${gameId})`,
        missing: ok ? [] : ['.hoyo-install.json'],
        corrupted: [],
        brokenPaths: ok ? [] : ['.hoyo-install.json']
      }
    } catch {
      return {
        ok: false,
        reason: 'Install marker missing — game may be incomplete',
        missing: ['.hoyo-install.json'],
        corrupted: [],
        brokenPaths: ['.hoyo-install.json']
      }
    }
  })

  // ── Download control ────────────────────────────────────────────

  ipcMain.handle('hoyo:download:start', async (_e, payload) => {
    if (nightModeEnabled && !isInWindow()) {
      if (pendingGame) throw new Error('Another game is already queued')
      if (activeDownloader) throw new Error('A download is already running')
      pendingGame = payload
      await saveJobState()
      broadcastNightModeState()
      return { ok: true, queued: true, msUntilStart: msUntilWindowStart() }
    }
    return doStart(payload)
  })

  ipcMain.handle('hoyo:download:cancel', async () => {
    const job = activeGame
    if (activeDownloader) activeDownloader.cancel()

    if (nightModeEnabled && job && !isInWindow()) {
      pendingGame = { ...job, resume: true }
      await saveJobState()
    } else {
      pendingGame = null
      await clearState()
    }

    broadcastNightModeState()
    return { ok: true }
  })

  // ── Uninstall + voices ──────────────────────────────────────────

  ipcMain.handle('hoyo:uninstall', async (_e, { gameId, targetDir }) => {
    await fs.remove(targetDir)
    if (pendingGame?.gameId === gameId) pendingGame = null
    await saveJobState()
    broadcastNightModeState()
    return { ok: true }
  })

  ipcMain.handle('hoyo:voice:detect', async (_e, { gameId, installDir }) =>
    detectVoiceovers(gameId, installDir)
  )

  ipcMain.handle(
    'hoyo:voice:set-main',
    async (_e, { gameId, installDir, voice }) => {
      await setMainVoiceover(gameId, installDir, voice)
      return { ok: true }
    }
  )

  // ── Night mode ──────────────────────────────────────────────────

  ipcMain.handle('hoyo:night-mode:get', () => nightState())

  ipcMain.handle('hoyo:night-mode:set', async (_e, enabled) => {
    const wasEnabled = nightModeEnabled
    nightModeEnabled = Boolean(enabled)
    await setNightModeEnabled(nightModeEnabled)

    if (wasEnabled && !nightModeEnabled && pendingGame && !activeDownloader) {
      const job = pendingGame
      pendingGame = null
      await saveJobState()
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

  // ── Files, drives, config ───────────────────────────────────────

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

  ipcMain.handle('hoyo:data-dir', () => resolveDataDir())

  // ── Startup ─────────────────────────────────────────────────────

  readConfig()
    .then((cfg) => {
      nightModeEnabled = Boolean(cfg.nightModeEnabled)
      broadcastNightModeState()
      ensureTicker()
    })
    .catch(() => {
      ensureTicker()
    })

  setTimeout(() => {
    restoreFromDisk().catch((e) =>
      console.error('restoreFromDisk failed:', e)
    )
  }, 1200)
}

module.exports = { registerIpc }
