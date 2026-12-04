const START_HOUR = 2
const END_HOUR = 7

function isInWindow (now = new Date()) {
  const h = now.getHours()
  return h >= START_HOUR && h < END_HOUR
}

function msUntilWindowStart (now = new Date()) {
  const target = new Date(now)
  target.setMinutes(0, 0, 0)
  target.setHours(START_HOUR)
  if (target <= now) target.setDate(target.getDate() + 1)
  return target - now
}

function msUntilWindowEnd (now = new Date()) {
  const target = new Date(now)
  target.setMinutes(0, 0, 0)
  target.setHours(END_HOUR)
  if (target <= now) target.setDate(target.getDate() + 1)
  return target - now
}

module.exports = {
  START_HOUR,
  END_HOUR,
  isInWindow,
  msUntilWindowStart,
  msUntilWindowEnd
    }
