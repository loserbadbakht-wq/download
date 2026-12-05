const EventEmitter = require('events')
const fs = require('fs-extra')
const path = require('path')
const crypto = require('crypto')
const axios = require('axios')
const { execFile } = require('child_process')
const { promisify } = require('util')
const { pipeline } = require('stream/promises')
const sevenBin = require('7zip-bin')
const { retryForever } = require('./retry')

const execFileAsync = promisify(execFile)

const VOICE_TO_LANG = {
  Chinese: 'zh-cn',
  English: 'en-us',
  Japanese: 'ja-jp',
  Korean: 'ko-kr'
}

class ChunkDownloader extends EventEmitter {
  constructor () {
    super()
    this.abortController = null
    this.cancelled = false
    this.totalBytes = 0
    this.completedBytes = 0
    this.activeBytes = new Map()
    this.startedAt = 0
    this.lastEmit = 0
  }

  cancel () {
    this.cancelled = true
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }
  }

  // ── Full install / update ────────────────────────────────────────
  async start ({ gamePkgs, audioPkgs, targetDir, selectedVoice }) {
    this.cancelled = false
    this.startedAt = Date.now()
    this.completedBytes = 0
    this.activeBytes.clear()

    await fs.ensureDir(targetDir)
    const tmpDir = path.join(targetDir, '.hoyo-tmp')
    await fs.ensureDir(tmpDir)

    const wantLang = VOICE_TO_LANG[selectedVoice]
    const audioToGet = wantLang
      ? (audioPkgs ?? []).filter((a) => a.language === wantLang)
      : []

    const allFiles = [...gamePkgs, ...audioToGet]
    this.totalBytes = allFiles.reduce((s, f) => s + f.size, 0)

    this.emit('state', { state: 'downloading', totalFiles: allFiles.length })

    for (const file of allFiles) {
      if (this.cancelled) break
      const filename = filenameFor(file.url)
      const dest = path.join(tmpDir, filename)

      await retryForever(
        () => this.downloadOne(file, dest),
        {
          signal: this,
          onRetry: (err, attempt, delay) => {
            this.emit('state', { state: 'retrying', chunk: filename, attempt, delay, message: err.message })
          }
        }
      )

      if (this.cancelled) break
      this.completedBytes += file.size
      this.activeBytes.delete(file.url)
      this.emitProgress(filename)
    }

    if (this.cancelled) {
      this.emit('state', { state: 'cancelled' })
      throw new Error('cancelled')
    }

    this.emit('state', { state: 'extracting' })
    await this.extractAll(gamePkgs, audioToGet, tmpDir, targetDir)
    await fs.remove(tmpDir)
    this.emit('state', { state: 'done' })
    this.emitProgress(null, true)
  }

  // ── Voice-pack only ──────────────────────────────────────────────
  async startAudioOnly ({ audioPkgs, targetDir, selectedVoice }) {
    this.cancelled = false
    this.startedAt = Date.now()
    this.completedBytes = 0
    this.activeBytes.clear()

    await fs.ensureDir(targetDir)
    const tmpDir = path.join(targetDir, '.hoyo-tmp')
    await fs.ensureDir(tmpDir)

    const wantLang = VOICE_TO_LANG[selectedVoice]
    if (!wantLang) throw new Error(`Unknown voice: ${selectedVoice}`)

    const audioToGet = (audioPkgs ?? []).filter((a) => a.language === wantLang)
    if (!audioToGet.length) {
      throw new Error(`No audio package found for ${selectedVoice} (${wantLang})`)
    }

    this.totalBytes = audioToGet.reduce((s, f) => s + f.size, 0)
    this.emit('state', {
      state: 'downloading',
      totalFiles: audioToGet.length,
      audioOnly: true,
      voice: selectedVoice
    })

    for (const file of audioToGet) {
      if (this.cancelled) break
      const filename = filenameFor(file.url)
      const dest = path.join(tmpDir, filename)

      await retryForever(
        () => this.downloadOne(file, dest),
        {
          signal: this,
          onRetry: (err, attempt, delay) => {
            this.emit('state', {
              state: 'retrying',
              chunk: filename,
              attempt,
              delay,
              message: err.message,
              audioOnly: true
            })
          }
        }
      )

      if (this.cancelled) break
      this.completedBytes += file.size
      this.activeBytes.delete(file.url)
      this.emitProgress(filename)
    }

    if (this.cancelled) {
      this.emit('state', { state: 'cancelled', audioOnly: true })
      throw new Error('cancelled')
    }

    this.emit('state', { state: 'extracting', audioOnly: true })
    const seven = sevenBin.path7za
    for (const audio of audioToGet) {
      const audioPath = path.join(tmpDir, filenameFor(audio.url))
      if (await fs.pathExists(audioPath)) {
        await execFileAsync(
          seven,
          ['x', audioPath, `-o${targetDir}`, '-y'],
          { maxBuffer: 16 * 1024 * 1024 }
        )
      }
    }

    await fs.remove(tmpDir)
    this.emit('state', { state: 'done', audioOnly: true })
    this.emitProgress(null, true)
  }

  // ── Shared ───────────────────────────────────────────────────────
  async downloadOne (file, dest) {
    if (this.cancelled) throw new Error('cancelled')

    if (await fs.pathExists(dest)) {
      if (file.md5) {
        const actual = await md5File(dest)
        if (actual.toLowerCase() === file.md5.toLowerCase()) {
          this.activeBytes.set(file.url, file.size)
          return
        }
      }
      await fs.remove(dest)
    }

    this.abortController = new AbortController()

    const response = await axios({
      url: file.url,
      method: 'GET',
      responseType: 'stream',
      timeout: 300000,
      maxRedirects: 5,
      signal: this.abortController.signal
    })

    let received = 0
    response.data.on('data', (buf) => {
      received += buf.length
      this.activeBytes.set(file.url, received)
      this.emitProgress(filenameFor(file.url))
    })

    await pipeline(response.data, fs.createWriteStream(dest))
    this.abortController = null

    if (file.size && received !== file.size) {
      throw new Error(`size mismatch: expected ${file.size}, got ${received}`)
    }

    if (file.md5) {
      const actual = await md5File(dest)
      if (actual.toLowerCase() !== file.md5.toLowerCase()) {
        await fs.remove(dest)
        throw new Error(`md5 mismatch (${actual})`)
      }
    }
  }

  async extractAll (gamePkgs, audioPkgs, tmpDir, targetDir) {
    const seven = sevenBin.path7za
    if (gamePkgs.length) {
      const primaryPath = path.join(tmpDir, filenameFor(gamePkgs[0].url))
      await execFileAsync(
        seven,
        ['x', primaryPath, `-o${targetDir}`, '-y'],
        { maxBuffer: 16 * 1024 * 1024 }
      )
    }
    for (const audio of audioPkgs) {
      const audioPath = path.join(tmpDir, filenameFor(audio.url))
      if (await fs.pathExists(audioPath)) {
        await execFileAsync(
          seven,
          ['x', audioPath, `-o${targetDir}`, '-y'],
          { maxBuffer: 16 * 1024 * 1024 }
        )
      }
    }
  }

  emitProgress (chunk, force = false) {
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
      chunk
    })
  }
}

function filenameFor (url) {
  return url.split('/').pop().split('?')[0]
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

module.exports = { ChunkDownloader, VOICE_TO_LANG }
