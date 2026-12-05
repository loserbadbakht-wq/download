const axios = require('axios')

// Correct Global launcher ID
const LAUNCHER_ID = 'VYTpXlbWo8'
// Correct Global API base URL
const API_BASE = 'https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api'

const GAMES = [
  {
    id: 'genshin',
    gameId: '1Z8W5NHUQb',
    biz: 'hk4e_global',
    name: 'Genshin Impact',
    short: 'Genshin',
    accent: '#6fd6ff',
  },
  {
    id: 'starrail',
    gameId: '4ziysqXOQ8',
    biz: 'hkrpg_global',
    name: 'Honkai: Star Rail',
    short: 'Star Rail',
    accent: '#b49bff',
  },
  {
    id: 'zzz',
    gameId: 'U5hbdsT9',
    biz: 'nap_global',
    name: 'Zenless Zone Zero',
    short: 'ZZZ',
    accent: '#ffd166',
  },
  {
    id: 'honkai3',
    gameId: '5TJVt0X9',
    biz: 'bh3_global',
    name: 'Honkai Impact 3rd',
    short: 'HI3',
    accent: '#ff8fb1',
  },
]

async function getGameList () {
  try {
    const res = await axios.get(`${API_BASE}/getAllGameBasicInfo`, {
      params: { launcher_id: LAUNCHER_ID },
      timeout: 15000,
    })
    const apiGames = res.data?.data?.game_info_list ?? []

    return GAMES.map((g) => {
      // Find the matching game in the API response
      const remote = apiGames.find(
        (x) =>
          x.game?.biz === g.biz ||
          x.game?.id === g.gameId ||
          String(x.game?.id) === g.gameId
      )

      // Correctly extract image URLs from the API response
      // The API returns objects with a `url` property for background and logo
      const backgroundUrl = remote?.game?.background?.url ?? null
      const logoUrl = remote?.game?.logo?.url ?? null

      return {
        ...g,
        // Use the API-provided URLs, or null if not available
        cover: backgroundUrl || logoUrl,
        background: backgroundUrl,
        logo: logoUrl,
        displayName: remote?.game?.display?.name ?? g.name,
      }
    })
  } catch (error) {
    console.error('Failed to fetch game list:', error.message)
    // Return the base game data without images if the API call fails
    return GAMES.map(g => ({ ...g, cover: null, background: null, logo: null }))
  }
}

async function getGamePackages (gameId) {
  const game = GAMES.find((g) => g.id === gameId)
  if (!game) throw new Error(`Unknown game: ${gameId}`)

  const res = await axios.get(`${API_BASE}/getGamePackages`, {
    // The `game_ids` parameter should be the game's internal ID from the API
    params: { game_ids: game.gameId, launcher_id: LAUNCHER_ID },
    timeout: 20000,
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
  }
}

module.exports = { getGameList, getGamePackages }
