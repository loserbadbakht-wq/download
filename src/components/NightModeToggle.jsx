import { useAppStore } from '../store/useAppStore'

export default function NightModeToggle () {
  const nightMode = useAppStore((s) => s.nightMode)
  const toggleNightMode = useAppStore((s) => s.toggleNightMode)

  return (
    <button
      className={`night-toggle ${nightMode?.enabled ? 'on' : ''}`}
      onClick={toggleNightMode}
      title="Queue downloads to run between 02:00 and 07:00"
    >
      <span className="night-icon">☾</span>
      <span className="night-label">
        {String(nightMode.startHour).padStart(2, '0')}:00 –{' '}
        {String(nightMode.endHour).padStart(2, '0')}:00
      </span>
      <span className="night-check">
        {nightMode?.enabled ? '✓' : ''}
      </span>
    </button>
  )
      }
