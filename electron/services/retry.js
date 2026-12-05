function sleep (ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function retryForever (fn, { signal, onRetry, baseDelay = 500, maxDelay = 30000 } = {}) {
  let attempt = 0
  while (!signal?.cancelled) {
    try {
      return await fn()
    } catch (err) {
      if (signal?.cancelled) break // exit cleanly on pause
      attempt++
      const delay = Math.min(maxDelay, baseDelay * 2 ** Math.min(attempt, 6))
      onRetry?.(err, attempt, delay)
      await sleep(delay)
    }
  }
  throw new Error('cancelled')
}

module.exports = { retryForever, sleep }
