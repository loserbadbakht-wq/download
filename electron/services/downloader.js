const EventEmitter = require('events')
const fs = require('fs-extra')
const path = require('path')
const crypto = require('crypto')
const axios = require('axios')
const yauzl = require('yauzl')
const { pipeline } = require('stream/promises')
const { flattenChunks } = require('./manifest')
const { retryForever } = require('./retry')

class ChunkDownloader extends EventEmitter {
  constructor () {
    super()
    this.cancelled = false
    this.totalBytes = 0
    this.completedBytes = 0
    this.activeBytes = new Map()
    this.startedAt = 0
    this.lastEmit = 0
  }

  cancel () {
    this.cancelled = true
  }

  async start ({ manifest, targetDir, baseUrl, concurrency = 4, repairPaths = null }) {
    this.cancelled = false
    this.startedAt = Date.now()
    this.completedBytes = 0
    this.activeBytes.clear()

    await fs.ensureDir(targetDir)
    const chunkDir = path.join(targetDir, '.hoyo-chunks')
    await fs.emptyDir(chunkDir)

    let chunks = flattenChunks(manifest, baseUrl)
    if (repairPaths?.length) {
      const set = new Set(repairPaths.map((p) => p.replace(/\\/g, '/')))
      chunks = chunks.filter((c) => set.has(c.filePath))
    }

    this.totalBytes = chunks.reduce((s, c) => s + c.compressedSize, 0)
    this.emit('state', { state: 'downloading', totalChunks: chunks.length })

    let cursor = 0
    const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, async () => {
      while (!this.cancelled) {
        const i = cursor++
        if (i >= chunks.length) break
        const chunk = chunks[i]
        await retryForever(
          () => this.downloadOne(chunk, chunkDir, targetDir),
          {
            signal: this,
            onRetry: (err, attempt, delay) => {
              this.emit('state', {
                state: 'retrying',
                chunk: chunk.filePath,
                attempt,
                delay,
                message: err.message
              })
            }
          }
        )

        this.completedBytes += chunk.compressedSize
        this.activeBytes.delete(chunk.url)
        this.emitProgress(chunk, chunks.length)
      }
    })

    await Promise.all(workers)
    await fs.remove(chunkDir)

    if (this.cancelled) {
      this.emit('state', { state: 'cancelled' })
      throw new Error('cancelled')
    }

    this.emit('state', { state: 'done' })
    this.emitProgress(null, chunks.length, true)
  }

  async downloadOne (chunk, chunkDir, targetDir) {
    const ext = chunk.urlSuffix.split('.').pop()?.split('?')[0] || 'chunk'
    const safeName = crypto.createHash('md5').update(chunk.url).digest('hex')
    const archivePath = path.join(chunkDir, `${safeName}.${ext}`)
    const partialPath = `${archivePath}.part`

    await fs.remove(partialPath)

    const response = await axios({
      url: chunk.url,
      method: 'GET',
      responseType: 'stream',
      timeout: 120000,
      maxRedirects: 5,
      headers: { 'Accept-Encoding': 'identity' }
    })

    let received = 0
    response.data.on('data', (buf) => {
      received += buf.length
      this.activeBytes.set(chunk.url, received)
      this.emitProgress(chunk)
    })

    await pipeline(response.data, fs.createWriteStream(partialPath))

    if (chunk.compressedSize && received !== chunk.compressedSize) {
      throw new Error(
        `size mismatch: expected ${chunk.compressedSize}, got ${received}`
      )
    }

    // Verify chunk archive integrity before extracting.
    if (chunk.md5) {
      const actual = await md5File(partialPath)
      if (actual.toLowerCase() !== chunk.md5.toLowerCase()) {
        await fs.remove(partialPath)
        throw new Error(`chunk md5 mismatch (${actual})`)
      }
    }

    await fs.move(partialPath, archivePath, { overwrite: true })

    // Extract into the game directory, then delete the archive immediately.
    if (isZipLike(ext)) {
      await extractZipSafe(archivePath, targetDir)
    } else {
      // Non-zip chunks are raw assets: place at the declared file path.
      const out = path.join(targetDir, chunk.filePath)
      await fs.ensureDir(path.dirname(out))
      await fs.move(archivePath, out, { overwrite: true })
    }

    await fs.remove(archivePath)
  }

  emitProgress (chunk, totalChunks, force = false) {
    const now = Date.now()
    if (!force && now - this.lastEmit < 200) return
    this.lastEmit = now

    const active = [...this.activeBytes.values()].reduce((s, n) => s + n, 0)
    const downloaded = Math.min(this.totalBytes, this.completedBytes + active)
    const elapsed = Math.max(0.001, (now - this.startedAt) / 1000)

    this.emit('progress', {
      phase: 'download',
      percent: this.totalBytes ? (downloaded / this.totalBytes) * 100 : 0,
      downloadedBytes: downloaded,
      totalBytes: this.totalBytes,
      speed: downloaded / elapsed,
      chunk: chunk?.filePath ?? null,
      totalChunks
    })
  }
}

function isZipLike (ext) {
  return ['zip', 'apk', 'jar'].includes(ext.toLowerCase())
}

function md5File (file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5')
    const stream = fs.createReadStream(file)
    stream.on('data', (d) => hash.update(d))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

function extractZipSafe (zipPath, targetDir) {
  const rootDir = path.resolve(targetDir)

  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: true }, (err, zip) => {
      if (err) return reject(err)

      zip.on('error', reject)
      zip.on('end', resolve)

      zip.on('entry', (entry) => {
        const dest = path.resolve(rootDir, entry.fileName)
        if (dest !== rootDir && !dest.startsWith(rootDir + path.sep)) {
          return reject(new Error(`zip slip blocked: ${entry.fileName}`))
        }

        if (/\/$/.test(entry.fileName)) {
          fs.ensureDir(dest)
            .then(() => zip.readEntry())
            .catch(reject)
          return
        }

        fs.ensureDir(path.dirname(dest))
          .then(() => {
            zip.openReadStream(entry, (err2, rs) => {
              if (err2) return reject(err2)
              pipeline(rs, fs.createWriteStream(dest))
                .then(() => zip.readEntry())
                .catch(reject)
            })
          })
          .catch(reject)
      })

      zip.readEntry()
    })
  })
}

module.exports = { ChunkDownloader }
