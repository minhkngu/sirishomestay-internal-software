// Liệt kê dữ liệu thử sót lại trong DB (theo mẫu tên của e2e và kiểm thử tay) để người phụ trách duyệt.
// Chỉ ĐỌC: không xoá gì. Xoá bằng giao diện (có xác nhận và nhật ký) hoặc dịch vụ tương ứng sau khi duyệt danh sách.
// Chạy: npm run db:cleanup-test
import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Thiếu DATABASE_URL')
const sql = postgres(url, { prepare: false, max: 1 })

// Mẫu tên do e2e và kiểm thử tay tạo ra: mã thời gian 1794…/1795…/1796…, tiền tố E2E/ZZ, "thử", "test".
const PATTERN = '(179[0-9]{9,}|^e2e|^zz |kiểm thử|khách thử|sự cố thử|tessss|^test$)'

const queries: { label: string; run: () => Promise<{ id: string; name: string }[]> }[] = [
  {
    label: 'Cơ sở',
    run: () => sql`select id::text, name from facilities where name ~* ${PATTERN} or code = '1' order by name`,
  },
  {
    label: 'Sự cố',
    run: () => sql`select id::text, title as name from incidents where title ~* ${PATTERN} order by title`,
  },
  {
    label: 'Khách thuê',
    run: () => sql`select id::text, full_name as name from tenants where full_name ~* ${PATTERN} order by full_name`,
  },
  {
    label: 'Tài sản',
    run: () => sql`select id::text, name from assets where name ~* ${PATTERN} order by name`,
  },
]

try {
  let total = 0
  for (const q of queries) {
    const rows = await q.run()
    total += rows.length
    console.log(`\n${q.label}: ${rows.length}`)
    for (const r of rows.slice(0, 50)) console.log(`  ${r.id}  ${r.name}`)
    if (rows.length > 50) console.log(`  … và ${rows.length - 50} dòng nữa`)
  }
  console.log(`\nTổng ${total} dòng khớp mẫu. Chưa xoá gì; duyệt danh sách rồi xoá qua giao diện.`)
} finally {
  await sql.end()
}
