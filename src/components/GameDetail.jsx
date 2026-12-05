import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import DriveSelector from './DriveSelector'
import DownloadPanel from './DownloadPanel'

function fmtBytes (n) {
  if (!n) return '—'
  const gb = n / 1024 ** 3
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
}

function pad (n) {
  return String(n).padStart(2, '0')
}

export default function GameDetail ({ game, onBack }) {
  const { config, versionInfo, setInstallDir, refreshVersion, nightMode } =
    useAppStore()

  const installDir =
    config.installs?.[game.id] ??
    `${window.hoyo?.home ?? '~'}/Games/${game.short}`

  const [packages, setPackages] = useState(null)
  const [progress, setProgress] = useState(null)
  const [downloadState, setDownloadState] = useState({ state: 'idle' })
  const [logs, setLogs] = useState([])
  const [verifyResult, setVerifyResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [showRemoveModal, setShowRemoveModal] = useState(false)
  const [voiceovers, setVoiceovers] = useState({
    installed: [],
    main: 'English',
    available: ['Chinese', 'English', 'Japanese', 'Korean']
  })
  const [newVoice, setNewVoice] = useState('English')
  const cleanupRef = useRef(null)

  const info = versionInfo[game.id]
  const installed = Boolean(info?.installed)
  const latest = info?.latestVersion ?? packages?.version
  const updateAvailable = Boolean(info?.updateAvailable)

  const isQueued = nightMode?.queuedGame === game.id
  const isActive = nightMode?.activeGame === game.id
  const nightOnOutside = Boolean(nightMode?.enabled) && !nightMode?.inWindow
  const nightOnInside =
    Boolean(nightMode?.enabled) && Boolean(nightMode?.inWindow)
  const queuedSomewhereElse =
    Boolean(nightMode?.queuedGame) && nightMode?.queuedGame !== game.id

  useEffect(() => {
    let alive = true
    window.hoyo
      .getPackages(game.id)
      .then((p) => alive && setPackages(p))
      .catch((e) => alive && setLogs((l) => [...l, e.message]))

    const offProgress = window.hoyo.onDownloadProgress((p) => {
      if (p.gameId !== game.id) return
      setProgress(p)
      if (p.phase === 'verify') setDownloadState({ state: 'verifying' })
    })
    const offState = window.hoyo.onDownloadState((s) => {
      if (s.gameId !== game.id) return
      setDownloadState(s)
    })

    cleanupRef.current = () => {
      offProgress?.()
      offState?.()
    }

    return () => {
      alive = false
      cleanupRef.current?.()
    }
  }, [game.id])

  useEffect(() => {
    if (!installed) return
    window.hoyo
      .voiceDetect(game.id, installDir)
      .then((v) => {
        setVoiceovers(v)
        setNewVoice(v.main)
      })
      .catch(() => {})
  }, [game.id, installDir, installed])

  const defaultDir = installDir

  const startDownload = async () => {
    if (!packages?.gamePkgs?.length) {
      setLogs((l) => [...l, 'No package data available yet'])
      return
    }

    setBusy(true)
    setProgress(null)
    setVerifyResult(null)
    setLogs([])

    try {
      const res = await window.hoyo.startDownload({
        gameId: game.id,
        version: packages.version,
        targetDir: defaultDir,
        gamePkgs: packages.gamePkgs,
        audioPkgs: packages.audioPkgs,
        voice: newVoice
      })

      if (res?.queued) {
        setLogs((l) => [
          ...l,
          `Queued — will start at ${pad(nightMode.startHour)}:00`
        ])
        return
      }

      await setInstallDir(game.id, defaultDir)
      await refreshVersion(game.id, defaultDir)
    } catch (e) {
      setDownloadState({ state: 'idle', message: e.message })
      setLogs((l) => [...l, e.message])
    } finally {
      setBusy(false)
    }
  }

  const runVerify = async () => {
    if (!packages) return
    setBusy(true)
    setDownloadState({ state: 'verifying' })
    try {
      const result = await window.hoyo.verify({
        gameId: game.id,
        version: packages.version,
        targetDir: defaultDir
      })
      setVerifyResult(result)
      setDownloadState({
        state: result.ok ? 'done' : 'idle',
        message: result.ok
          ? 'Install verified'
          : result.reason ?? 'Integrity check failed'
      })
    } catch (e) {
      setLogs((l) => [...l, e.message])
      setDownloadState({ state: 'idle' })
    } finally {
      setBusy(false)
    }
  }

  // Re-downloading re-runs the flow: volumes that already exist with a
  // matching MD5 are skipped inside the downloader, so this only fetches
  // whatever is actually missing or on the wrong version.
  const repair = async () => {
    await startDownload()
  }

  const handleVoiceChange = async (voice) => {
    setNewVoice(voice)
    if (installed) {
      await window.hoyo.voiceSetMain({
        gameId: game.id,
        installDir: defaultDir,
        voice
      })
      setVoiceovers((prev) => ({ ...prev, main: voice }))
    }
  }

  const confirmRemove = async () => {
    setShowRemoveModal(false)
    await window.hoyo.uninstall({ gameId: game.id, targetDir: defaultDir })
    await refreshVersion(game.id, defaultDir)
  }

  const renderPrimary = () => {
    if (isQueued) {
      return (
        <button className="primary queued" disabled>
          Queued · starts at {pad(nightMode.startHour)}:00
        </button>
      )
    }

    if (!installed && nightOnOutside) {
      return (
        <button
          className="primary night-queued"
          disabled={busy || !packages || queuedSomewhereElse || isActive}
          onClick={startDownload}
        >
          ☾ Queue for {pad(nightMode.startHour)}:00
        </button>
      )
    }

    if (!installed) {
      return (
        <button
          className="primary"
          disabled={busy || !packages}
          onClick={startDownload}
        >
          {nightOnInside
            ? `Download now (until ${pad(nightMode.endHour)}:00)`
            : 'Download'}
        </button>
      )
    }

    if (updateAvailable) {
      if (nightOnOutside) {
        return (
          <button
            className="primary night-queued"
            disabled={busy || queuedSomewhereElse || isActive}
            onClick={startDownload}
          >
            ☾ Queue update for {pad(nightMode.startHour)}:00
          </button>
        )
      }
      return (
        <button
          className="primary"
          disabled={busy}
          onClick={startDownload}
        >
          {nightOnInside
            ? `Update to v${latest} (until ${pad(nightMode.endHour)}:00)`
            : `Update to v${latest}`}
        </button>
      )
    }

    return null
  }

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        ← Library
      </button>

      <section className="detail-hero" style={{ '--accent': game.accent }}>
        <div
          className="detail-art"
          style={
            game.cover
              ? { backgroundImage: `url(${game.cover})` }
              : {
                  background: `linear-gradient(135deg, ${game.accent}, #10192b)`
                }
          }
        />
        <div className="detail-copy">
          <span className="eyebrow">{game.biz}</span>
          <h1>{game.name}</h1>
          <p>
            {installed
              ? `Installed v${info?.installedVersion} · Latest v${latest}`
              : `Latest version v${latest ?? '—'}`}
          </p>

          {nightMode?.enabled && (
            <NightBanner
              nightMode={nightMode}
              isQueued={isQueued}
              isActive={isActive}
            />
          )}

          <div className="detail-actions">
            {renderPrimary()}
            {installed && (
              <>
                <button className="ghost" disabled={busy} onClick={runVerify}>
                  Check integrity
                </button>
                <button
                  className="ghost"
                  onClick={() => window.hoyo.openPath(defaultDir)}
                >
                  Open folder
                </button>
                <button
                  className="danger remove-btn"
                  onClick={() => setShowRemoveModal(true)}
                >
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <div className="detail-grid">
        <div className="panel">
          <h3>Installation</h3>
          <DriveSelector
            value={defaultDir}
            onChange={(dir) => setInstallDir(game.id, dir)}
          />
          <p className="muted path-preview">{defaultDir}</p>

          {packages && (
            <dl className="meta-list">
              <div>
                <dt>Download mode</dt>
                <dd>{packages.downloadMode}</dd>
              </div>
              <div>
                <dt>Package size</dt>
                <dd>{fmtBytes(packages.totalSize)}</dd>
              </div>
              <div>
                <dt>Volumes</dt>
                <dd>{packages.gamePkgs?.length ?? 0}</dd>
              </div>
              <div>
                <dt>Audio packs</dt>
                <dd>{packages.audioPkgs?.length ?? 0}</dd>
              </div>
              <div>
                <dt>Latest</dt>
                <dd>v{packages.version}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="panel">
          <div className="voiceover-panel">
            <h3>Voiceover</h3>
            <label>
              {installed ? 'Main voice' : 'Install voice'}
              <select
                value={installed ? voiceovers.main : newVoice}
                onChange={(e) => handleVoiceChange(e.target.value)}
              >
                {voiceovers.available.map((voice) => (
                  <option key={voice} value={voice}>
                    {voice}
                    {installed &&
                      (voiceovers.installed.includes(voice)
                        ? ' ✓ installed'
                        : ' — not installed')}
                  </option>
                ))}
              </select>
            </label>
            {installed && (
              <p className="muted voice-installed">
                Installed:{' '}
                {voiceovers.installed.length
                  ? voiceovers.installed.join(', ')
                  : 'none detected'}
              </p>
            )}
          </div>

          {verifyResult && !verifyResult.ok && (
            <div className="verify-box">
              <strong>Integrity check failed</strong>
              <p>{verifyResult.reason ?? 'Files are missing or corrupted'}</p>
              <button className="primary" disabled={busy} onClick={repair}>
                Re-download missing files
              </button>
            </div>
          )}

          <DownloadPanel
            progress={progress}
            state={downloadState}
            logs={logs}
            onPause={() => window.hoyo.cancelDownload()}
          />
        </div>
      </div>

      {showRemoveModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowRemoveModal(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Remove {game.name}?</h3>
            <p>
              This permanently deletes <strong>{defaultDir}</strong> and all
              game files, including downloaded voice packs.
            </p>
            <div className="modal-actions">
              <button
                className="ghost"
                onClick={() => setShowRemoveModal(false)}
              >
                Cancel
              </button>
              <button className="danger" onClick={confirmRemove}>
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NightBanner ({ nightMode, isQueued, isActive }) {
  if (nightMode.inWindow) {
    return (
      <div className="night-banner active">
        <span className="dot" />
        Night window active — downloads will stop at{' '}
        {pad(nightMode.endHour)}:00
      </div>
    )
  }
  if (isQueued) {
    return (
      <div className="night-banner queued">
        <span className="dot" />
        Queued — auto-starts at {pad(nightMode.startHour)}:00
      </div>
    )
  }
  if (isActive) {
    return (
      <div className="night-banner paused">
        <span className="dot" />
        Paused until {pad(nightMode.startHour)}:00
      </div>
    )
  }
  return (
    <div className="night-banner idle">
      <span className="dot" />
      Night mode on — download presses queue to {pad(nightMode.startHour)}:00
    </div>
  )
    }
