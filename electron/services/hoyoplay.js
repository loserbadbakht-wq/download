const axios = require('axios')

const LAUNCHER_ID = 'jGHBHXoz7C'
const API_BASE = 'https://hyp-api.mihoyo.com/hyp/hyp-connect/api'

// Static game identities; versions/packages are resolved live.
const GAMES = [
  {
    id: 'genshin',
    gameId: '1Z8W5NHUQb',
    biz: 'hk4e_cn',
    name: 'Genshin Impact',
    short: 'Genshin',
    accent: '#6fd6ff',
    cover:
      'https://upload-os-bbs.mihoyo.com/upload/2020/09/28/73124353/3b4a3c3f2c0a9b0b3f1b3c2e4d5a6f7.jpg'
  },
  {
    id: 'starrail',
    gameId: '4ziysqXOQ8',
    biz: 'hkrpg_cn',
    name: 'Honkai: Star Rail',
    short: 'Star Rail',
    accent: '#b49bff',
    cover:
      'https://upload-os-bbs.mihoyo.com/upload/2023/04/25/73124353/8f7e6d5c4b3a291807162534a5b6c7.jpg'
  },
  {
    id: 'zzz',
    gameId: 'U5hbdsT9',
    biz: 'nap_cn',
    name: 'Zenless Zone Zero',
    short: 'ZZZ',
    accent: '#ffd166',
    cover:
      'https://upload-os-bbs.mihoyo.com/upload/2024/06/28/73124353/1a2b3c4d5e6f708192a3b4c5d6e7f8.jpg'
  },
  {
    id: 'honkai3',
    gameId: '5TJVt0X9',
    biz: 'bh3_cn',
    name: 'Honkai Impact 3rd',
    short: 'HI3',
    accent: '#ff8fb1',
    cover:
      'https://upload-os-bbs.mihoyo.com/upload/2021/11/04/73124353/9f8e7d6c5b4a39281706f5e4d3c2b1.jpg'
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
    // Offline / blocked API: still render a usable modern launcher.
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

module.exports = { getGameList, getGamePackages }
