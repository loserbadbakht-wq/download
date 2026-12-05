const { execFile } = require('child_process')
const fs = require('fs-extra')
const path = require('path')
const { promisify } = require('util')
const execFileAsync = promisify(execFile)

const IS_WINDOWS = process.platform === 'win32'

const VOICE_CONFIG = {
  genshin: {
    registryKey: 'HKCU\\Software\\miHoYo\\Genshin Impact',
    dataValueName: 'GENERAL_DATA_h2389025596',
    voiceField: 'deviceVoiceLanguageType',
    voicePackDir: ['GenshinImpact_Data', 'StreamingAssets', 'AudioAssets'],
    folders: {
      Chinese: 'Chinese',
      English: 'English(US)',
      Japanese: 'Japanese',
      Korean: 'Korean'
    },
    codes: { Chinese: 0, English: 1, Japanese: 2, Korean: 3 }
  },
  starrail: {
    registryKey: 'HKCU\\Software\\Cognosphere\\Star Rail',
    dataValueName: 'GENERAL_DATA_h2389025596',
    voiceField: 'deviceVoiceLanguageType',
    voicePackDir: ['StarRail_Data', 'Persistent', 'Audio', 'AudioPackage', 'Windows'],
    folders: {
      Chinese: 'Chinese(PRC)',
      English: 'English(US)',
      Japanese: 'Japanese',
      Korean: 'Korean'
    },
    codes: { Chinese: 0, English: 1, Japanese: 2, Korean: 3 }
  },
  zzz: {
    registryKey: 'HKCU\\Software\\miHoYo\\ZenlessZoneZero',
    dataValueName: 'GENERAL_DATA_h2389025596',
    voiceField: 'deviceVoiceLanguageType',
    voicePackDir: ['ZenlessZoneZero_Data', 'StreamingAssets', 'Audio', 'Windows', 'Full'],
    folders: {
      Chinese: 'Chinese',
      English: 'English(US)',
      Japanese: 'Japanese',
      Korean: 'Korean'
    },
    codes: { Chinese: 0, English: 1, Japanese: 2, Korean: 3 }
  }
}

async function readRegistryJson (gameId) {
  if (!IS_WINDOWS) return null
  const cfg = VOICE_CONFIG[gameId]
  if (!cfg) return null
  try {
    const { stdout } = await execFileAsync('reg', [
      'query', cfg.registryKey, '/v', cfg.dataValueName
    ])
    const match = stdout.match(/REG_SZ\s+([\s\S]*)/)
    if (!match) return null
    return JSON.parse(match[1].trim())
  } catch {
    return null
  }
}

async function writeRegistryJson (gameId, json) {
  if (!IS_WINDOWS) return
  const cfg = VOICE_CONFIG[gameId]
  if (!cfg) return
  await execFileAsync('reg', [
    'add', cfg.registryKey,
    '/v', cfg.dataValueName,
    '/t', 'REG_SZ',
    '/d', JSON.stringify(json),
    '/f'
  ])
}

async function detectVoiceovers (gameId, installDir) {
  const cfg = VOICE_CONFIG[gameId]
  const available = cfg ? Object.keys(cfg.codes) : ['Chinese', 'English', 'Japanese', 'Korean']

  if (!cfg || !installDir) {
    return { installed: [], main: 'English', available }
  }

  const installed = []
  for (const [name, folder] of Object.entries(cfg.folders)) {
    try {
      const dir = path.join(installDir, ...cfg.voicePackDir, folder)
      const stat = await fs.stat(dir)
      if (stat.isDirectory()) installed.push(name)
    } catch {}
  }

  let main = 'English'
  const json = await readRegistryJson(gameId)
  if (json && typeof json[cfg.voiceField] === 'number') {
    const code = json[cfg.voiceField]
    const found = Object.entries(cfg.codes).find(([, c]) => c === code)
    if (found) main = found[0]
  }

  return { installed, main, available }
}

async function setMainVoiceover (gameId, installDir, voice) {
  const cfg = VOICE_CONFIG[gameId]
  if (!cfg) return
  const code = cfg.codes[voice]
  if (code === undefined) return

  const existing = (await readRegistryJson(gameId)) || {}
  existing[cfg.voiceField] = code
  await writeRegistryJson(gameId, existing)
}

async function ensureVoiceRegistryForNewInstall (gameId, installDir, selectedVoice = 'English') {
  const cfg = VOICE_CONFIG[gameId]
  if (!cfg) return

  const existing = await readRegistryJson(gameId)
  if (existing && typeof existing[cfg.voiceField] === 'number') return

  const code = cfg.codes[selectedVoice] ?? cfg.codes.English
  await writeRegistryJson(gameId, { [cfg.voiceField]: code })
}

module.exports = {
  detectVoiceovers,
  setMainVoiceover,
  ensureVoiceRegistryForNewInstall
  }
