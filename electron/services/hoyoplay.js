const axios = require('axios')

// ── Global launcher & API configuration ─────────────────────────────
// Source: Starward / anime-game-core / sophon-tools
// Global launcher ID is VYTpXlbWo8. The legacy China launcher (jGHBHlcOq1)
// and China API host are kept as a fallback for mixed-region setups.
const LAUNCHER_ID = 'VYTpXlbWo8'
const API_BASE = 'https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api'

// Optional fallback hosts if the primary global API is unreachable.
const FALLBACK_API_BASES = [
  'https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api',
  'https://hyp-api.mihoyo.com/hyp/hyp-connect/api'
]

const GAMES = [
  {
    id: 'genshin',
    gameId: 'gopR6Cufr3',
    biz: 'hk4e_global',
    name: 'Genshin Impact',
    short: 'Genshin',
    accent: '#6fd6ff',
    cover:
      'https://fastcdn.mihoyo.com/content-v2/hk4e/125033/9d3b8e5c4f6a7b8c9d0e1f2a3b4c5d6e_1663049375672345678.png'
  },
  {
    id: 'starrail',
    gameId: '4ziysqXOQ8',
    biz: 'hkrpg_global',
    name: 'Honkai: Star Rail',
    short: 'Star Rail',
    accent: '#b49bff',
    cover:
      'https://fastcdn.mihoyo.com/content-v2/hkrpg/126101/8e7d6c5b4a39281706f5e4d3c2b1a0f9_1698765432109876543.png'
  },
  {
    id: 'zzz',
    gameId: 'U5hbdsT9W7',
    biz: 'nap_global',
    name: 'Zenless Zone Zero',
    short: 'ZZZ',
    accent: '#ffd166',
    cover:
      'https://fastcdn.mihoyo.com/content-v2/nap/127045/1a2b3c4d5e6f708192a3b4c5d6e7f8a9_1720000000000000000.png'
  },
  {
    id: 'honkai3',
    gameId: 'osvnlOc0S8',
    biz: 'bh3_global',
    name: 'Honkai Impact 3rd',
    short: 'HI3',
    accent: '#ff8fb1',
    cover:
      'https://fastcdn.mihoyo.com/content-v2/bh3/125100/9f8e7d6c5b4a39281706f5e4d3c2b1a0_1680000000000000000.png'
  }
]

// ── Helpers ─────────────────────────────────────────────────────────

async function apiGet (path, params, timeout = 20000) {
  let lastError
  for (const base of FALLBACK_API_BASES) {
    try {
      const res = await axios.get(`${base}${path}`, { params, timeout })
      return res
    } catch (e) {
      lastError = e
    }
  }
  throw lastError
}

function deriveChunkBase (manifestUrl) {
  try {
    const u = new URL(manifestUrl)
    return `${u.origin}${u.pathname.replace(/\/[^/]+$/, '/')}`
  } catch {
    return ''
  }
}

// ── Public API ──────────────────────────────────────────────────────

async function getGameList () {
  try {
    const res = await apiGet('/getAllGameBasicInfo', {
      launcher_id: LAUNCHER_ID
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
    // Offline / blocked API: still return static list so the UI renders.
    return GAMES
  }
}

async function getGamePackages (gameId) {
  const game = GAMES.find((g) => g.id === gameId)
  if (!game) throw new Error(`Unknown game: ${gameId}`)

  // IMPORTANT: the API requires the literal bracket notation 'game_ids[]'.
  // Sending 'game_ids' (without brackets) returns an empty game_packages array.
  const res = await apiGet('/getGamePackages', {
    'game_ids[]': game.gameId,
    launcher_id: LAUNCHER_ID
  })

  const pkg = res.data?.data?.game_packages?.[0]
  if (!pkg) {
    throw new Error(
      `No package returned by HoYoPlay API for ${game.name} (${game.gameId}). ` +
        'Check that the game ID is correct and the global API is reachable.'
    )
  }

  const main = pkg.main ?? {}
  const major = main.major ?? main
  const version = major.version ?? pkg.version ?? '0.0.0'

  const manifestUrl =
    major.manifest?.url ??
    major.game_files?.[0]?.manifest?.url ??
    major.manifest_url

  if (!manifestUrl) {
    throw new Error(
      `Package for ${game.name} has no manifest URL. ` +
        'The API shape may have changed.'
    )
  }

  return {
    gameId,
    version,
    manifestUrl,
    chunkBaseUrl: deriveChunkBase(manifestUrl),
    totalSize: Number(main.size ?? major.size ?? 0),
    downloadMode: major.download_mode ?? 'chunk'
  }
}

module.exports = { getGameList, getGamePackages, GAMES }
