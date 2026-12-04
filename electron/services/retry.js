function sleep (ms) {
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * Infinite retry loop. Only cancellation stops it.
 * Exponential backoff capped at 30s to avoid hammering a down CDN.
 */
async function retryForever (fn, { signal, onRetry, baseDelay = 500, maxDelay = 30000 } = {}) {
  let attempt = 0
  while (!signal?.cancelled) {
    try {
      return await fn()
    } catch (err) {
      attempt++
      const delay = Math.min(maxDelay, baseDelay * 2 ** Math.min(attempt, 6))
      onRetry?.(err, attempt, delay)
      await sleep(delay)
    }
  }
  throw new Error('cancelled')
}

module.exports = { retryForever, sleep }
