import { useEffect, useState } from 'react'

function fmt (bytes) {
  if (!bytes) return '0 B'
  const gb = bytes / 1024 ** 3
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`
}

export default function DriveSelector ({ value, onChange }) {
  const [drives, setDrives] = useState([])

  useEffect(() => {
    window.hoyo.getDrives().then(setDrives).catch(() => {})
  }, [])

  return (
    <div className="drive-selector">
      <label>Install location</label>
      <div className="drive-row">
        <select
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Choose a drive…</option>
          {drives.map((d) => (
            <option key={d.mount} value={d.mount}>
              {d.label} — {fmt(d.free)} free
            </option>
          ))}
        </select>
        <button
          className="ghost"
          onClick={async () => {
            const dir = await window.hoyo.pickFolder()
            if (dir) onChange(dir)
          }}
        >
          Browse…
        </button>
      </div>
    </div>
  )
}
