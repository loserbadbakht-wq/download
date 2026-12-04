import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import DriveSelector from './DriveSelector'
import DownloadPanel from './DownloadPanel'

function fmtBytes (n) {
  if (!n) return '—'
  const gb = n / 1024 ** 3
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
}

export default function GameDetail ({ game, onBack }) {
  const { config, versionInfo, setInstallDir, refreshVersion } = useAppStore()
  const installDir =
    config.installs?.[game.id] ?? `${window.hoyo?.home ?? '~'}/Games/${game.short}`

  const [packages, setPackages] = useState(null)
  const [progress, setProgress] = useState(null)
  const [downloadState, setDownloadState] = useState({ state: 'idle' })
  const [logs, setLogs] = useState([])
  const [verifyResult, setVerifyResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const cleanupRef = useRef(null)

  const info = versionInfo[game.id]

  const installed = Boolean(info?.installed)
  const latest = info?.latestVersion ?? packages?.version
  const updateAvailable = Boolean(info?.updateAvailable)

  useEffect(() => {
    let alive = true
    window.hoyo
      .getPackages(game.id)
      .then((p) => alive && setPackages(p))
      .catch((e) => alive && setLogs((l) => [...l, e.message]))

    const offProgress = window.hoyo.onDownloadProgress((p) => {
      if (p.gameId !== game.id) return
      setProgress(p)
      if (p.phase === 'verify') {
        setDownloadState({ state: 'verifying' })
      }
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

  const defaultDir = useMemo(() => installDir, [installDir])

  const startDownload = async ({ repairPaths = null } = {}) => {
    if (!packages) return
    setBusy(true)
    setProgress(null)
    setVerifyResult(null)
    setLogs([])

    try {
      await window.hoyo.startDownload({
        gameId: game.id,
        version: packages.version,
        manifestUrl: packages.manifestUrl,
        chunkBaseUrl: packages.chunkBaseUrl,
        targetDir: defaultDir,
        repairPaths
      })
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
    setBusy(true)
    setDownloadState({ state: 'verifying' })
    try {
      const manifest = await window.hoyo.getManifestForGame?.(
        game.id,
        packages.version
      )
      // If no dedicated endpoint, the manifest is downloaded by main process
      // during startDownload; for verification we can ask main to resolve it.
      // Here we reuse the manifest URL via a dedicated IPC (see note below).
      const manifestObj = await window.hoyo.loadManifest(packages.manifestUrl)
      const result = await window.hoyo.verify({
        manifest: manifestObj,
        targetDir: defaultDir
      })
      setVerifyResult(result)
      setDownloadState({
        state: result.ok ? 'done' : 'idle',
        message: result.ok
          ? 'All files verified'
          : `${result.brokenPaths.length} broken file(s) found`
      })
    } catch (e) {
      setLogs((l) => [...l, e.message])
    } finally {
      setBusy(false)
    }
  }

  const repair = async () => {
    if (!verifyResult?.brokenPaths?.length) return
    await startDownload({ repairPaths: verifyResult.brokenPaths })
  }

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        ← Library
      </button>

      <section
        className="detail-hero"
        style={{ '--accent': game.accent }}
      >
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

          <div className="detail-actions">
            {!installed && (
              <button
                className="primary"
                disabled={busy || !packages}
                onClick={() => startDownload()}
              >
                Download
              </button>
            )}
            {installed && updateAvailable && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => startDownload()}
              >
                Update to v{latest}
              </button>
            )}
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
                <dt>Latest</dt>
                <dd>v{packages.version}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="panel">
          {verifyResult && !verifyResult.ok && (
            <div className="verify-box">
              <strong>Integrity check failed</strong>
              <p>
                {verifyResult.missing.length} missing ·{' '}
                {verifyResult.corrupted.length} corrupted
              </p>
              <button className="primary" disabled={busy} onClick={repair}>
                Repair broken files
              </button>
            </div>
          )}

          <DownloadPanel
            progress={progress}
            state={downloadState}
            logs={logs}
            onCancel={() => window.hoyo.cancelDownload()}
          />
        </div>
      </div>
    </div>
  )
                                                                       }
