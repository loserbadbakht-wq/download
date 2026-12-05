import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import DriveSelector from './DriveSelector'
import DownloadPanel from './DownloadPanel'

function fmtBytes (n) {
  if (!n) return '—'
  const gb = n / 1024 ** 3
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
}
function pad (n) { return String(n).padStart(2, '0') }

const VOICE_OPTIONS = [
  { label: 'Chinese',  value: 'Chinese',  lang: 'zh-cn' },
  { label: 'English',  value: 'English',  lang: 'en-us' },
  { label: 'Japanese', value: 'Japanese', lang: 'ja-jp' },
  { label: 'Korean',   value: 'Korean',   lang: 'ko-kr' }
]

export default function GameDetail ({ game, onBack }) {
  const { config, versionInfo, setInstallDir, refreshVersion, nightMode } = useAppStore()
  const installDir = config.installs?.[game.id] ?? `${window.hoyo?.home ?? '~'}/Games/${game.short}`

  const [packages, setPackages] = useState(null)
  const [progress, setProgress] = useState(null)
  const [downloadState, setDownloadState] = useState({ state: 'idle' })
  const [logs, setLogs] = useState([])
  const [verifyResult, setVerifyResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [showRemoveModal, setShowRemoveModal] = useState(false)
  const [voiceovers, setVoiceovers] = useState({ installed: [], main: 'English', available: VOICE_OPTIONS })
  const [selectedVoice, setSelectedVoice] = useState('English')
  const [spaceInfo, setSpaceInfo] = useState(null)
  const cleanupRef = useRef(null)

  const info = versionInfo[game.id]
  const installed = Boolean(info?.installed)
  const latest = info?.latestVersion ?? packages?.version
  const updateAvailable = Boolean(info?.updateAvailable)
  const isQueued = nightMode?.queuedGame === game.id
  const isActive = nightMode?.activeGame === game.id
  const nightOnOutside = Boolean(nightMode?.enabled) && !nightMode?.inWindow
  const nightOnInside = Boolean(nightMode?.enabled) && Boolean(nightMode?.inWindow)
  const queuedSomewhereElse = Boolean(nightMode?.queuedGame) && nightMode?.queuedGame !== game.id
  const voiceMissing = installed && !voiceovers.installed.includes(selectedVoice)

  useEffect(() => {
    let alive = true
    window.hoyo.getPackages(game.id).then((p) => alive && setPackages(p)).catch((e) => alive && setLogs((l) => [...l, e.message]))
    const offProgress = window.hoyo.onDownloadProgress((p) => {
      if (p.gameId !== game.id) return
      setProgress(p)
      if (p.phase === 'verify') setDownloadState({ state: 'verifying' })
    })
    const offState = window.hoyo.onDownloadState((s) => {
      if (s.gameId !== game.id) return
      setDownloadState(s)
    })
    cleanupRef.current = () => { offProgress?.(); offState?.() }
    return () => { alive = false; cleanupRef.current?.() }
  }, [game.id])

  useEffect(() => {
    if (!installed) return
    window.hoyo.voiceDetect(game.id, installDir).then((v) => {
      setVoiceovers(v)
      setSelectedVoice(v.main)
    }).catch(() => {})
  }, [game.id, installDir, installed])

  useEffect(() => {
    window.hoyo.diskSpace?.({ targetDir: installDir }).then(setSpaceInfo).catch(() => {})
  }, [installDir])

  const startDownload = async ({ audioOnly = false } = {}) => {
    if (!packages) return

    if (!audioOnly && !packages.gamePkgs?.length) {
      setLogs((l) => [...l, 'No package data available yet'])
      return
    }
    if (audioOnly && !packages.audioPkgs?.length) {
      setLogs((l) => [...l, 'No audio packages available'])
      return
    }

    setBusy(true)
    setProgress(null)
    setVerifyResult(null)
    setLogs([])

    const downloadVoice = selectedVoice

    try {
      const payload = {
        gameId: game.id,
        targetDir: installDir,
        voice: downloadVoice,
        audioOnly,
        audioPkgs: packages.audioPkgs
      }
      if (!audioOnly) {
        payload.version = packages.version
        payload.gamePkgs = packages.gamePkgs
      }

      const res = await window.hoyo.startDownload(payload)

      if (res?.queued) {
        setLogs((l) => [
          ...l,
          audioOnly
            ? `Queued ${downloadVoice} voice pack — starts at ${pad(nightMode.startHour)}:00`
            : `Queued — will start at ${pad(nightMode.startHour)}:00`
        ])
        return
      }

      if (audioOnly) {
        // Registry was set to downloadVoice by doStart; sync UI to it.
        const v = await window.hoyo.voiceDetect(game.id, installDir)
        setVoiceovers(v)
        setSelectedVoice(v.main)
      } else {
        await setInstallDir(game.id, installDir)
        await refreshVersion(game.id, installDir)
      }
    } catch (e) {
      setDownloadState({ state: 'idle', message: e.message })
      setLogs((l) => [...l, e.message])
    } finally {
      setBusy(false)
    }
  }

  const runVerify = async () => {
    if (!packages) return
    setBusy(true); setDownloadState({ state: 'verifying' })
    try {
      const result = await window.hoyo.verify({ gameId: game.id, version: packages.version, targetDir: installDir })
      setVerifyResult(result)
      setDownloadState({ state: result.ok ? 'done' : 'idle', message: result.ok ? 'Install verified' : result.reason ?? 'Integrity check failed' })
    } catch (e) {
      setLogs((l) => [...l, e.message]); setDownloadState({ state: 'idle' })
    } finally { setBusy(false) }
  }

  const handleVoiceChange = async (voice) => {
    setSelectedVoice(voice)
    // Only write the registry if the voice is already on disk.
    // Uninstalled voices get downloaded via the Download voice pack button.
    if (installed && voiceovers.installed.includes(voice)) {
      await window.hoyo.voiceSetMain({ gameId: game.id, installDir, voice })
      setVoiceovers((prev) => ({ ...prev, main: voice }))
    }
  }

  const confirmRemove = async () => {
    setShowRemoveModal(false)
    await window.hoyo.uninstall({ gameId: game.id, targetDir: installDir })
    await refreshVersion(game.id, installDir)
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
        <button className="primary night-queued" disabled={busy || !packages || queuedSomewhereElse || isActive} onClick={() => startDownload()}>
          ☾ Queue for {pad(nightMode.startHour)}:00
        </button>
      )
    }

    if (!installed) {
      return (
        <button className="primary" disabled={busy || !packages} onClick={() => startDownload()}>
          {nightOnInside ? `Download now (until ${pad(nightMode.endHour)}:00)` : 'Download'}
        </button>
      )
    }

    if (updateAvailable) {
      if (nightOnOutside) {
        return (
          <button className="primary night-queued" disabled={busy || queuedSomewhereElse || isActive} onClick={() => startDownload()}>
            ☾ Queue update for {pad(nightMode.startHour)}:00
          </button>
        )
      }
      return (
        <button className="primary" disabled={busy} onClick={() => startDownload()}>
          {nightOnInside ? `Update to v${latest} (until ${pad(nightMode.endHour)}:00)` : `Update to v${latest}`}
        </button>
      )
    }

    // Installed, up-to-date, but the selected voice isn't on disk.
    if (voiceMissing) {
      const hasPkg = Boolean(packages?.audioPkgs?.length)
      if (nightOnOutside) {
        return (
          <button className="primary night-queued" disabled={busy || !hasPkg || queuedSomewhereElse} onClick={() => startDownload({ audioOnly: true })}>
            ☾ Queue {selectedVoice} voice pack for {pad(nightMode.startHour)}:00
          </button>
        )
      }
      return (
        <button className="primary" disabled={busy || !hasPkg} onClick={() => startDownload({ audioOnly: true })}>
          Download {selectedVoice} voice pack
        </button>
      )
    }

    return null
  }

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>← Library</button>

      <section className="detail-hero" style={{ '--accent': game.accent }}>
        <div className="detail-art" style={game.cover ? { backgroundImage: `url(${game.cover})` } : { background: `linear-gradient(135deg, ${game.accent}, #10192b)` }} />
        <div className="detail-copy">
          <span className="eyebrow">{game.biz}</span>
          <h1>{game.name}</h1>
          <p>{installed ? `Installed v${info?.installedVersion} · Latest v${latest}` : `Latest version v${latest ?? '—'}`}</p>

          {nightMode?.enabled && <NightBanner nightMode={nightMode} isQueued={isQueued} isActive={isActive} />}

          <div className="detail-actions">
            {renderPrimary()}
            {installed && (
              <>
                <button className="ghost" disabled={busy} onClick={runVerify}>Check integrity</button>
                <button className="ghost" onClick={() => window.hoyo.openPath(installDir)}>Open folder</button>
                <button className="danger remove-btn" onClick={() => setShowRemoveModal(true)}>Remove</button>
              </>
            )}
          </div>
        </div>
      </section>

      <div className="detail-grid">
        <div className="panel">
          <h3>Installation</h3>
          <DriveSelector value={installDir} onChange={(dir) => setInstallDir(game.id, dir)} />
          <p className="muted path-preview">{installDir}</p>

          {spaceInfo && (
            <p className={`space-hint ${spaceInfo.ok === false ? 'danger' : 'muted'}`}>
              Free: {fmtBytes(spaceInfo.free)}
              {packages && ` · Required: ${fmtBytes(packages.totalSize)}`}
            </p>
          )}

          {packages && (
            <dl className="meta-list">
              <div><dt>Download mode</dt><dd>{packages.downloadMode}</dd></div>
              <div><dt>Package size</dt><dd>{fmtBytes(packages.totalSize)}</dd></div>
              <div><dt>Volumes</dt><dd>{packages.gamePkgs?.length ?? 0}</dd></div>
              <div><dt>Audio packs</dt><dd>{packages.audioPkgs?.length ?? 0}</dd></div>
              <div><dt>Latest</dt><dd>v{packages.version}</dd></div>
            </dl>
          )}
        </div>

        <div className="panel">
          <div className="voiceover-panel">
            <h3>Voiceover</h3>
            <label>
              {installed ? 'Main voice' : 'Install voice'}
              <select value={selectedVoice} onChange={(e) => handleVoiceChange(e.target.value)}>
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}{installed && (voiceovers.installed.includes(v.value) ? ' ✓ installed' : ' — not installed')}
                  </option>
                ))}
              </select>
            </label>
            {installed && (
              <p className="muted voice-installed">
                Installed: {voiceovers.installed.length ? voiceovers.installed.join(', ') : 'none detected'}
              </p>
            )}
            {voiceMissing && !busy && (
              <p className="muted voice-installed">
                {selectedVoice} voice pack will be downloaded before it becomes active.
              </p>
            )}
          </div>

          {verifyResult && !verifyResult.ok && (
            <div className="verify-box">
              <strong>Integrity check failed</strong>
              <p>{verifyResult.reason ?? 'Files are missing or corrupted'}</p>
              <button className="primary" disabled={busy} onClick={() => startDownload()}>Re-download missing files</button>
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
        <div className="modal-overlay" onClick={() => setShowRemoveModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Remove {game.name}?</h3>
            <p>This permanently deletes <strong>{installDir}</strong> and all game files, including downloaded voice packs.</p>
            <div className="modal-actions">
              <button className="ghost" onClick={() => setShowRemoveModal(false)}>Cancel</button>
              <button className="danger" onClick={confirmRemove}>Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NightBanner ({ nightMode, isQueued, isActive }) {
  if (nightMode.inWindow) return <div className="night-banner active"><span className="dot" />Night window active — downloads will stop at {pad(nightMode.endHour)}:00</div>
  if (isQueued) return <div className="night-banner queued"><span className="dot" />Queued — auto-starts at {pad(nightMode.startHour)}:00</div>
  if (isActive) return <div className="night-banner paused"><span className="dot" />Paused until {pad(nightMode.startHour)}:00</div>
  return <div className="night-banner idle"><span className="dot" />Night mode on — download presses queue to {pad(nightMode.startHour)}:00</div>
    }
