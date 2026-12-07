// So migration trong drizzle/meta/_journal.json với bảng drizzle.__drizzle_migrations của DB đang nối.
// Báo rõ migration nào chưa chạy thay vì để trang lỗi `relation ... does not exist`.
// Chạy: node --env-file=.env.local scripts/check-migrations.mjs  (hoặc `npm run db:check`)
import { readFileSync } from 'node:fs'
import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('db:check: thiếu DATABASE_URL')
  process.exit(1)
}
const journal = JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'))
const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 10 })
try {
  const rows = await sql`select created_at from drizzle.__drizzle_migrations`
  const applied = new Set(rows.map((r) => Number(r.created_at)))
  const missing = journal.entries.filter((e) => !applied.has(e.when))
  if (missing.length === 0) {
    console.log(`db:check: ok (${journal.entries.length} migration đều đã ghi nhận)`)
  } else {
    console.error('db:check: DB chưa chạy các migration sau, chạy `npm run db:migrate`:')
    for (const m of missing) console.error(`  - ${m.tag}`)
    console.error('Lưu ý: migration có `when` cũ hơn bản đã chạy gần nhất sẽ bị drizzle bỏ qua, cần áp dụng tay.')
    process.exitCode = 1
  }
} catch (e) {
  console.error(`db:check: không đọc được bảng migration (${e.message})`)
  process.exitCode = 1
} finally {
  await sql.end()
}
