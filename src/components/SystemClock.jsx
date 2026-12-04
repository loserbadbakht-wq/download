import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'

export default function SystemClock () {
  const nightMode = useAppStore((s) => s.nightMode)
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const time = now.toLocaleTimeString('en-GB', { hour12: false })
  const date = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })

  // Recompute the window status client-side every second for snappy updates.
  const h = now.getHours()
  const inWindow = h >= nightMode.startHour && h < nightMode.endHour

  return (
    <div className="system-clock">
      <div className="clock-main">
        <span className="clock-label">System time</span>
        <span className="clock-value">{time}</span>
        <span className="clock-date">{date}</span>
      </div>
      {nightMode.enabled && (
        <span className={`clock-status ${inWindow ? 'in' : 'out'}`}>
          {inWindow
            ? `● Night window active · until ${pad(nightMode.endHour)}:00`
            : `○ Waiting · window ${pad(nightMode.startHour)}:00–${pad(nightMode.endHour)}:00`}
        </span>
      )}
    </div>
  )
}

function pad (n) {
  return String(n).padStart(2, '0')
    }
