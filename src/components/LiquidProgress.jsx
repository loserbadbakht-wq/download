import { useId } from 'react'

function wavePath (width, height, amplitude, phase, cycles = 2) {
  const points = []
  const step = 4
  for (let x = 0; x <= width; x += step) {
    const y =
      height / 2 +
      Math.sin((x / width) * Math.PI * 2 * cycles + phase) * amplitude
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`)
  }
  return `M0,${height} L${points.join(' L')} L${width},${height} Z`
}

export default function LiquidProgress ({
  value = 0,
  width = 156,
  height = 40,
  label
}) {
  const uid = useId().replace(/:/g, '')
  const clamped = Math.max(0, Math.min(100, value))
  const fillHeight = (clamped / 100) * height
  const surfaceY = height - fillHeight
  const waveHeight = Math.max(6, height * 0.35)

  return (
    <div
      className="liquid-progress"
      style={{ width, height }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        preserveAspectRatio="none"
      >
        <defs>
          <clipPath id={`oval-${uid}`}>
            <rect x="0" y="0" width={width} height={height} rx={height / 2} />
          </clipPath>

          <linearGradient id={`liquid-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4cc9ff" />
            <stop offset="45%" stopColor="#1e90ff" />
            <stop offset="100%" stopColor="#0b5ed7" />
          </linearGradient>

          <linearGradient id={`gloss-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <filter id={`glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g clipPath={`url(#oval-${uid})`}>
          <rect width={width} height={height} fill="#071321" />

          <g transform={`translate(0 ${surfaceY})`}>
            <path
              className="liquid-wave wave-a"
              d={wavePath(width * 2, waveHeight, waveHeight * 0.32, 0)}
              fill={`url(#liquid-${uid})`}
              opacity="0.95"
              filter={`url(#glow-${uid})`}
            />
            <path
              className="liquid-wave wave-b"
              d={wavePath(width * 2, waveHeight, waveHeight * 0.26, Math.PI / 2)}
              fill={`url(#liquid-${uid})`}
              opacity="0.7"
            />
          </g>

          <ellipse
            cx={width * 0.32}
            cy={height * 0.3}
            rx={width * 0.24}
            ry={height * 0.12}
            fill={`url(#gloss-${uid})`}
            opacity="0.8"
          />

          <rect
            x="1"
            y="1"
            width={width - 2}
            height={height - 2}
            rx={(height - 2) / 2}
            fill="none"
            stroke="rgba(120, 210, 255, 0.35)"
            strokeWidth="1.2"
          />
        </g>
      </svg>

      <span className="liquid-progress-label">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  )
                }
