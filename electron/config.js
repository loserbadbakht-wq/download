const { app } = require('electron')
const path = require('path')
const fs = require('fs-extra')

function configPath () {
  return path.join(app.getPath('userData'), 'config.json')
}

async function readConfig () {
  try {
    return await fs.readJson(configPath())
  } catch {
    return { installs: {}, lastVersions: {} }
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

module.exports = { readConfig, writeConfig, setGameInstallDir }
