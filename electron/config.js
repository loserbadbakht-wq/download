const { app } = require('electron')
const path = require('path')
const fs = require('fs-extra')

let cachedDataDir = null

/**
 * Resolve where config + download state live.
 * - Portable exe → <exe folder>/hoyo-data   (survives moving the folder)
 * - Fallback → app.getPath('userData')       (AppData on Windows)
 *   Used if the portable folder is read-only, or in dev mode.
 */
function resolveDataDir () {
  if (cachedDataDir) return cachedDataDir

  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
  if (portableDir) {
    const candidate = path.join(portableDir, 'hoyo-data')
    try {
      fs.ensureDirSync(candidate)
      const probe = path.join(candidate, '.write-probe')
      fs.writeFileSync(probe, 'ok')
      fs.removeSync(probe)
      cachedDataDir = candidate
      return candidate
    } catch (e) {
      console.warn('Portable dir not writable, falling back:', e.message)
    }
  }

  cachedDataDir = app.getPath('userData')
  return cachedDataDir
}

function configPath () {
  return path.join(resolveDataDir(), 'config.json')
}

async function readConfig () {
  try {
    const raw = await fs.readJson(configPath())
    return {
      installs: {},
      lastVersions: {},
      nightModeEnabled: false,
      ...raw
    }
  } catch {
    return { installs: {}, lastVersions: {}, nightModeEnabled: false }
  }
}

async function writeConfig (cfg) {
  await fs.outputJson(configPath(), cfg, { spaces: 2 })
}

async function setGameInstallDir (gameId, dir) {
  const cfg = await readConfig()
  cfg.installs[gameId] = dir
  await writeConfig(cfg)
}

async function setNightModeEnabled (enabled) {
  const cfg = await readConfig()
  cfg.nightModeEnabled = Boolean(enabled)
  await writeConfig(cfg)
}

module.exports = {
  readConfig,
  writeConfig,
  setGameInstallDir,
  setNightModeEnabled,
  resolveDataDir
        }
