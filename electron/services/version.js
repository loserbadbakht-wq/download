const fs = require('fs-extra')
const path = require('path')
const { getGamePackages } = require('./hoyoplay')

async function checkGameVersion (gameId, installDir) {
  const remote = await getGamePackages(gameId)
  let installedVersion = null

  if (installDir) {
    try {
      const meta = await fs.readJson(path.join(installDir, '.hoyo-install.json'))
      installedVersion = meta.version
    } catch {
      installedVersion = null
    }
  }

  return {
    gameId,
    installedVersion,
    latestVersion: remote.version,
    updateAvailable: Boolean(
      installedVersion && installedVersion !== remote.version
    ),
    installed: Boolean(installedVersion),
    packages: remote
  }
}

module.exports = { checkGameVersion }
