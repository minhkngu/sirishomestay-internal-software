import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'

const manifestPath = process.argv[2]
if (!manifestPath) {
  console.error('Dùng: node scripts/verify-file-backup.mjs <manifest.json>')
  process.exit(1)
}
try {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  for (const name of ['main', 'thumbnail']) {
    const entry = manifest[name]
    if (
      !entry ||
      typeof entry.file !== 'string' ||
      !Number.isInteger(entry.bytes) ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )
      throw new Error(`Manifest thiếu hoặc sai thông tin ${name}`)
    const bytes = await readFile(resolve(dirname(manifestPath), entry.file))
    const hash = createHash('sha256').update(bytes).digest('hex')
    if (bytes.length !== entry.bytes || hash !== entry.sha256)
      throw new Error(`${name}: số byte hoặc SHA-256 không khớp`)
    console.log(`${name}: ${bytes.length} byte, SHA-256 khớp`)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
