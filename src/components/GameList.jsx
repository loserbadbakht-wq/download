import GameCard from './GameCard'

export default function GameList ({ games, loading, onSelect }) {
  if (loading) {
    return (
      <div className="game-grid">
        {[0, 1, 2, 3].map((i) => (
          <div className="game-card skeleton" key={i} />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="page-heading">
        <h1>Your games</h1>
        <p>Pick a title to install, update, or repair.</p>
      </div>
      <div className="game-grid">
        {games.map((game) => (
          <GameCard key={game.id} game={game} onSelect={onSelect} />
        ))}
      </div>
    </>
  )
            }
