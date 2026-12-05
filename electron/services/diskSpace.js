const checkDiskSpace = require('check-disk-space').default
const path = require('path')

/**
 * 检查目标目录所在驱动器是否有足够空间。
 * requiredBytes 为 null 时只返回剩余空间。
 */
async function checkFreeSpace (targetDir, requiredBytes = null) {
  try {
    const stats = await checkDiskSpace(path.parse(targetDir).root)
    const free = stats.free
    return {
      ok: requiredBytes == null ? true : free >= requiredBytes,
      free,
      required: requiredBytes,
      missing: requiredBytes == null ? 0 : Math.max(0, requiredBytes - free)
    }
  } catch (e) {
    // 无法读取磁盘信息时放行，避免误拦
    return { ok: true, free: null, required: requiredBytes, missing: 0, error: e.message }
  }
}

module.exports = { checkFreeSpace }
