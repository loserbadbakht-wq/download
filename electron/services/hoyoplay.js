const axios = require('axios')

// Global HoYoPlay launcher (verified against Starward / anime-game-core)
const LAUNCHER_ID = 'VYTpXlbWo8'
const API_BASE = 'https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api'

const GAMES = [
  {
    id: 'genshin',
    gameId: 'gopR6Cufr3',
    biz: 'hk4e_global',
    name: 'Genshin Impact',
    short: 'Genshin',
    accent: '#6fd6ff',
    cover: null
  },
  {
    id: 'starrail',
    gameId: '4ziysqXOQ8',
    biz: 'hkrpg_global',
    name: 'Honkai: Star Rail',
    short: 'Star Rail',
    accent: '#b49bff',
    cover: null
  },
  {
    id: 'zzz',
    gameId: 'U5hbdsT9W7',
    biz: 'nap_global',
    name: 'Zenless Zone Zero',
    short: 'ZZZ',
    accent: '#ffd166',
    cover: null
  },
  {
    id: 'honkai3',
    gameId: 'osvnlOc0S8',
    biz: 'bh3_global',
    name: 'Honkai Impact 3rd',
    short: 'HI3',
    accent: '#ff8fb1',
    cover: null
  }
]

async function getGameList () {
  try {
    const res = await axios.get(`${API_BASE}/getAllGameBasicInfo`, {
      params: { launcher_id: LAUNCHER_ID },
      timeout: 15000
    })
    const apiGames = res.data?.data?.game_info_list ?? []

    return GAMES.map((g) => {
      const remote = apiGames.find(
        (x) =>
          x.game?.biz === g.biz ||
          x.game?.id === g.gameId ||
          String(x.game?.id) === g.gameId
      )
      return {
        ...g,
        background: remote?.game?.background?.url ?? null,
        logo: remote?.game?.logo?.url ?? null,
        displayName: remote?.game?.display?.name ?? g.name
      }
    })
  } catch {
    return GAMES
  }
}

async function getGamePackages (gameId) {
  const game = GAMES.find((g) => g.id === gameId)
  if (!game) throw new Error(`Unknown game: ${gameId}`)

  // CRITICAL: the parameter MUST be 'game_ids[]' with literal brackets.
  // Sending 'game_ids' (without brackets) returns retcode -502 and null data.
  // Axios URL-encodes it to game_ids%5B%5D, which the server also accepts.
  const res = await axios.get(`${API_BASE}/getGamePackages`, {
    params: {
      'game_ids[]': game.gameId,
      launcher_id: LAUNCHER_ID,
      language: 'en-us'
    },
    timeout: 30000
  })

  if (res.data?.retcode !== 0) {
    throw new Error(
      `HoYoPlay API error ${res.data?.retcode}: ${res.data?.message ?? 'unknown'}`
    )
  }

  const pkg = res.data?.data?.game_packages?.[0]
  if (!pkg) {
    throw new Error(
      `No package returned for ${game.name} (${game.gameId}). ` +
        'Check the game ID and that game_ids[] is sent with brackets.'
    )
  }

  const major = pkg.main?.major
  if (!major) {
    throw new Error(`No main package for ${game.name}`)
  }

  const gamePkgs = (major.game_pkgs ?? []).map((p) => ({
    url: p.url,
    md5: (p.md5 ?? '').toLowerCase(),
    size: Number(p.size ?? 0),
    decompressedSize: Number(p.decompressed_size ?? 0)
  }))

  const audioPkgs = (major.audio_pkgs ?? []).map((p) => ({
    language: p.language,
    url: p.url,
    md5: (p.md5 ?? '').toLowerCase(),
    size: Number(p.size ?? 0),
    decompressedSize: Number(p.decompressed_size ?? 0)
  }))

  if (!gamePkgs.length) {
    throw new Error(`Package for ${game.name} has no game_pkgs`)
  }

  return {
    gameId,
    version: major.version ?? '0.0.0',
    gamePkgs,
    audioPkgs,
    totalSize: gamePkgs.reduce((s, p) => s + p.size, 0),
    downloadMode: 'zip'
  }
}

module.exports = { getGameList, getGamePackages, GAMES }
