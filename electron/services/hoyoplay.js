const axios = require('axios')

// Global HoYoPlay launcher — verified against Starward's GameEdition[reference:2]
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
    gameId: 'U5hbdsT9',
    biz: 'nap_global',
    name: 'Zenless Zone Zero',
    short: 'ZZZ',
    accent: '#ffd166',
    cover: null
  },
  {
    id: 'honkai3',
    gameId: '5TJVt0X9',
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

  const res = await axios.get(`${API_BASE}/getGamePackages`, {
    params: { game_ids: game.gameId, launcher_id: LAUNCHER_ID },
    timeout: 20000
  })

  const pkg = res.data?.data?.game_packages?.[0]
  if (!pkg) throw new Error('No package returned by HoYoPlay API')

  const main = pkg.main ?? {}
  const major = main.major ?? main
  const version = major.version ?? pkg.version ?? '0.0.0'
  const manifestUrl =
    major.manifest?.url ??
    major.game_files?.[0]?.manifest?.url ??
    major.manifest_url

  if (!manifestUrl) {
    throw new Error('Package has no manifest URL (API shape changed?)')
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

function deriveChunkBase (manifestUrl) {
  try {
    const u = new URL(manifestUrl)
    return `${u.origin}${u.pathname.replace(/\/[^/]+$/, '/')}`
  } catch {
    return ''
  }
}

module.exports = { getGameList, getGamePackages, GAMES }
