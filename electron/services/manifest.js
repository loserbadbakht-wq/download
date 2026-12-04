const axios = require('axios')
const { decompress } = require('fzstd')
const protobuf = require('protobufjs')

/**
 * HoYoPlay manifests are zstd-compressed protobuf.
 * Field IDs below match the common Sophia/Sophon manifest layout.
 * If miHoYo changes the schema, update these IDs or add a JSON fallback.
 */
const root = protobuf.Root.fromJSON({
  nested: {
    Chunk: {
      fields: {
        url_suffix: { type: 'string', id: 1 },
        md5: { type: 'string', id: 2 },
        offset: { type: 'uint64', id: 3 },
        compressed_size: { type: 'uint64', id: 4 },
        original_size: { type: 'uint64', id: 5 }
      }
    },
    GameFile: {
      fields: {
        path: { type: 'string', id: 1 },
        chunks: { rule: 'repeated', type: 'Chunk', id: 2 },
        is_folder: { type: 'bool', id: 3 },
        size: { type: 'uint64', id: 4 },
        md5: { type: 'string', id: 5 }
      }
    },
    Manifest: {
      fields: {
        files: { rule: 'repeated', type: 'GameFile', id: 1 }
      }
    }
  }
})

const Manifest = root.lookupType('Manifest')

async function loadManifest (url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: 512 * 1024 * 1024
  })

  const buf = Buffer.from(res.data)

  // JSON fallback (handy for testing / private mirrors).
  if (buf[0] === 0x7b) {
    return normalizeManifest(JSON.parse(buf.toString('utf8')))
  }

  let raw
  try {
    raw = Buffer.from(decompress(new Uint8Array(buf)))
  } catch (e) {
    throw new Error(`Manifest zstd decompression failed: ${e.message}`)
  }

  let decoded
  try {
    decoded = Manifest.decode(raw)
  } catch {
    // Some manifests are zstd-compressed JSON.
    return normalizeManifest(JSON.parse(raw.toString('utf8')))
  }

  return normalizeManifest(Manifest.toObject(decoded, {
    longs: Number,
    defaults: true
  }))
}

function normalizeManifest (obj) {
  const files = (obj.files ?? obj.game_files ?? []).map((f) => ({
    path: (f.path ?? f.file_path ?? '').replace(/\\/g, '/'),
    isFolder: Boolean(f.is_folder ?? f.isFolder),
    size: Number(f.size ?? 0),
    md5: f.md5 ?? f.hash ?? '',
    chunks: (f.chunks ?? []).map((c) => ({
      urlSuffix: c.url_suffix ?? c.urlSuffix ?? c.url ?? '',
      md5: c.md5 ?? '',
      offset: Number(c.offset ?? 0),
      compressedSize: Number(c.compressed_size ?? c.compressedSize ?? c.size ?? 0),
      originalSize: Number(c.original_size ?? c.originalSize ?? 0)
    }))
  }))

  return {
    files,
    chunkBaseUrl: obj.chunkBaseUrl ?? obj.chunk_base_url ?? ''
  }
}

function flattenChunks (manifest, baseUrl) {
  const chunks = []
  for (const file of manifest.files) {
    if (file.isFolder || !file.chunks?.length) continue
    for (const c of file.chunks) {
      chunks.push({
        ...c,
        filePath: file.path,
        fileSize: file.size,
        fileMd5: file.md5,
        url: c.urlSuffix.startsWith('http')
          ? c.urlSuffix
          : `${baseUrl.replace(/\/?$/, '/')}${c.urlSuffix.replace(/^\//, '')}`
      })
    }
  }
  return chunks
}

module.exports = { loadManifest, flattenChunks }
