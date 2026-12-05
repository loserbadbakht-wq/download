import { useAppStore } from '../store/useAppStore'

export default function GameCard ({ game, onSelect }) {
  const versionInfo = useAppStore((s) => s.versionInfo[game.id])
  const installed = versionInfo?.installed

  return (
    <button
      className="game-card"
      onClick={() => onSelect(game)}
      style={{ '--accent': game.accent }}
    >
      <div
        className="game-cover"
        style={
          game.cover
            ? { backgroundImage: `url(${game.cover})` }
            : { background: `linear-gradient(135deg, ${game.accent}, #10192b)` }
        }
      >
        <div className="cover-shade" />
        <div className="game-title">
          <h3>{game.name}</h3>
          <span>{game.short}</span>
        </div>
      </div>

      <div className="game-card-foot">
        <span className="game-action">{installed ? 'Manage →' : 'Install →'}</span>
      </div>
    </button>
  )
    }
