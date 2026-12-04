import { useAppStore } from '../store/useAppStore'

export default function GameCard ({ game, onSelect }) {
  const versionInfo = useAppStore((s) => s.versionInfo[game.id])
  const installDir = useAppStore((s) => s.config.installs?.[game.id])

  const installed = versionInfo?.installed
  const update = versionInfo?.updateAvailable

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
        <div className="cover-badges">
          {installed ? (
            <span className="badge installed">Installed</span>
          ) : (
            <span className="badge">Not installed</span>
          )}
          {update && <span className="badge update">Update</span>}
        </div>
        <div className="game-title">
          <h3>{game.name}</h3>
          <span>{game.short}</span>
        </div>
      </div>

      <div className="game-card-foot">
        <span className="game-version">
          {installed ? `v${versionInfo?.installedVersion ?? '?'}` : '—'}
        </span>
        <span className="game-action">{installed ? 'Manage →' : 'Install →'}</span>
      </div>
    </button>
  )
    }
