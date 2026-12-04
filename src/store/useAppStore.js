import { create } from 'zustand'

export const useAppStore = create((set, get) => ({
  games: [],
  loading: false,
  selectedGame: null,
  versionInfo: {},
  config: { installs: {} },
  nightMode: {
    enabled: false,
    inWindow: false,
    startHour: 2,
    endHour: 7,
    queuedGame: null,
    activeGame: null,
    msUntilStart: 0,
    msUntilEnd: null,
    localTime: ''
  },

  loadGames: async () => {
    set({ loading: true })
    try {
      const [games, config] = await Promise.all([
        window.hoyo.getGames(),
        window.hoyo.getConfig()
      ])
      set({ games, config })

      const entries = Object.entries(config.installs ?? {})
      const versionInfo = {}
      await Promise.all(
        entries.map(async ([gameId, dir]) => {
          try {
            versionInfo[gameId] = await window.hoyo.checkVersion(gameId, dir)
          } catch (e) {
            versionInfo[gameId] = { error: e.message }
          }
        })
      )
      set({ versionInfo })
    } finally {
      set({ loading: false })
    }
  },

  selectGame: (game) => set({ selectedGame: game }),

  setInstallDir: async (gameId, dir) => {
    await window.hoyo.setInstallDir(gameId, dir)
    set((state) => ({
      config: {
        ...state.config,
        installs: { ...state.config.installs, [gameId]: dir }
      }
    }))
    try {
      const info = await window.hoyo.checkVersion(gameId, dir)
      set((state) => ({
        versionInfo: { ...state.versionInfo, [gameId]: info }
      }))
    } catch {}
  },

  refreshVersion: async (gameId, dir) => {
    const info = await window.hoyo.checkVersion(gameId, dir)
    set((state) => ({
      versionInfo: { ...state.versionInfo, [gameId]: info }
    }))
    return info
  },

  // ── Night mode ────────────────────────────────────────────────────
  initNightMode: async () => {
    const state = await window.hoyo.getNightMode()
    set({ nightMode: state })
    window.hoyo.onNightModeState((data) => set({ nightMode: data }))
  },

  setNightMode: async (enabled) => {
    const state = await window.hoyo.setNightMode(enabled)
    set({ nightMode: state })
  },

  toggleNightMode: async () => {
    const current = get().nightMode?.enabled
    await get().setNightMode(!current)
  }
}))
