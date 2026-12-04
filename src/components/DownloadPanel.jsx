import LiquidProgress from './LiquidProgress'

function fmtBytes (n) {
  if (!n) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`
}

export default function DownloadPanel ({
  progress,
  state,
  logs,
  onCancel
}) {
  const percent = progress?.percent ?? 0
  const phase = progress?.phase ?? state?.state ?? 'idle'

  return (
    <div className="download-panel">
      <div className="download-panel-head">
        <div>
          <span className="eyebrow">Download engine</span>
          <h3>{phaseLabel(phase)}</h3>
        </div>
        <LiquidProgress value={percent} width={170} height={42} />
      </div>

      <div className="download-stats">
        <div>
          <span>Transferred</span>
          <strong>
            {fmtBytes(progress?.downloadedBytes)} /{' '}
            {fmtBytes(progress?.totalBytes)}
          </strong>
        </div>
        <div>
          <span>Speed</span>
          <strong>{fmtBytes(progress?.speed)}/s</strong>
        </div>
        <div>
          <span>Current chunk</span>
          <strong className="truncate">
            {progress?.chunk ?? state?.chunk ?? '—'}
          </strong>
        </div>
      </div>

      {(state?.state === 'retrying' || logs.length > 0) && (
        <div className="download-log">
          {state?.state === 'retrying' && (
            <p className="retry-line">
              retry #{state.attempt} in {Math.round(state.delay / 1000)}s —{' '}
              {state.message}
            </p>
          )}
          {logs.slice(-4).map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      )}

      <div className="download-actions">
        <button className="danger ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function phaseLabel (phase) {
  return (
    {
      idle: 'Ready',
      downloading: 'Downloading chunks',
      verifying: 'Verifying integrity',
      repairing: 'Repairing broken files',
      retrying: 'Retrying chunk',
      extracting: 'Extracting',
      done: 'Complete',
      cancelled: 'Cancelled'
    }[phase] ?? phase
  )
}
