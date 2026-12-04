const fs = require('fs-extra')
const path = require('path')
const crypto = require('crypto')

function md5File (file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5')
    const stream = fs.createReadStream(file)
    stream.on('data', (d) => hash.update(d))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function verifyManifest (manifest, targetDir, onProgress) {
  const files = manifest.files.filter((f) => !f.isFolder)
  const missing = []
  const corrupted = []
  let checked = 0

  for (const file of files) {
    if (typeof onProgress === 'function') {
      onProgress({
        percent: files.length ? (checked / files.length) * 100 : 0,
        checked,
        total: files.length,
        file: file.path
      })
    }

    const full = path.join(targetDir, file.path)

    let stat
    try {
      stat = await fs.stat(full)
    } catch {
      missing.push(file.path)
      checked++
      continue
    }

    if (file.size && stat.size !== file.size) {
      corrupted.push(file.path)
      checked++
      continue
    }

    if (file.md5) {
      const actual = await md5File(full)
      if (actual.toLowerCase() !== file.md5.toLowerCase()) {
        corrupted.push(file.path)
      }
    }

    checked++
  }

  return {
    ok: missing.length === 0 && corrupted.length === 0,
    missing,
    corrupted,
    brokenPaths: [...missing, ...corrupted],
    totalFiles: files.length
  }
}

module.exports = { verifyManifest }
