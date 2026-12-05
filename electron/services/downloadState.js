const path = require('path')
const fs = require('fs-extra')
const { resolveDataDir } = require('../config')

function statePath () {
  return path.join(resolveDataDir(), 'download-state.json')
}

async function readState () {
  try {
    return await fs.readJson(statePath())
  } catch {
    return null
  }
}

async function writeState (state) {
  await fs.outputJson(statePath(), state, { spaces: 2 })
}

async function clearState () {
  await fs.remove(statePath())
}

module.exports = { readState, writeState, clearState, statePath }
