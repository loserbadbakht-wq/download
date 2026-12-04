const fs = require('fs-extra')
const os = require('os')
const path = require('path')
const checkDiskSpace = require('check-disk-space').default

async function listDrives () {
  const candidates = new Set(['/', os.homedir()])

  for (const root of ['/media', '/mnt', '/run/media']) {
    try {
      const entries = await fs.readdir(root, { withFileTypes: true })
      for (const e of entries) {
        if (e.isDirectory()) {
          candidates.add(path.join(root, e.name))
          try {
            const subs = await fs.readdir(path.join(root, e.name), {
              withFileTypes: true
            })
            for (const s of subs) {
              if (s.isDirectory()) candidates.add(path.join(root, e.name, s.name))
            }
          } catch {}
        }
      }
    } catch {}
  }

  const drives = []
  for (const mount of candidates) {
    try {
      const space = await checkDiskSpace(mount)
      drives.push({
        mount,
        label: path.basename(mount) || mount,
        free: space.free,
        size: space.size
      })
    } catch {}
  }

  // Deduplicate by free space + basename heuristic.
  return drives.filter(
    (d, i, arr) =>
      arr.findIndex((x) => x.mount === d.mount) === i &&
      d.size > 0
  )
}

module.exports = { listDrives }
