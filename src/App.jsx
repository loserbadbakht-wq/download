import { useEffect } from 'react'
import GameList from './components/GameList'
import GameDetail from './components/GameDetail'
import NightModeToggle from './components/NightModeToggle'
import SystemClock from './components/SystemClock'
import { useAppStore } from './store/useAppStore'

export default function App () {
  const {
    games,
    loading,
    selectedGame,
    selectGame,
    loadGames,
    initNightMode
  } = useAppStore()

  useEffect(() => {
    loadGames()
    initNightMode()
  }, [loadGames, initNightMode])

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">◈</span>
          <span>HoyoPlay Downloader</span>
        </div>
        <div className="topbar-right">
          <NightModeToggle />
          <SystemClock />
        </div>
      </header>

      <main className="content">
        {selectedGame ? (
          <GameDetail game={selectedGame} onBack={() => selectGame(null)} />
        ) : (
          <GameList games={games} loading={loading} onSelect={selectGame} />
        )}
      </main>
    </div>
  )
}
