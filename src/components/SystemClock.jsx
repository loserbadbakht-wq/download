import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'

export default function SystemClock () {
  const nightMode = useAppStore((s) => s.nightMode)
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'

  return (
    <div className="system-clock">
      <span className="clock-zone">{timeZone}</span>
      {nightMode?.enabled && (
        <span className="clock-window">
          {String(nightMode.startHour).padStart(2, '0')}:00 –{' '}
          {String(nightMode.endHour).padStart(2, '0')}:00
        </span>
      )}
    </div>
  )
    }
