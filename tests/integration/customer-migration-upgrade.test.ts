import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import journal from '../../drizzle/meta/_journal.json'
import { migrateUntil } from '../helpers/db'

/** DB đi từ phiên bản trước (chưa có hồ sơ dùng chung): lượt và dòng người ở cũ vẫn đọc được, giá trị lịch sử còn nguyên. */
it('nâng cấp DB cũ giữ nguyên dòng người ở ngắn hạn và không tự tạo liên kết', async () => {
  const db = new PGlite()
  try {
    const tags = journal.entries.map((e) => e.tag)
    const before = tags[tags.findIndex((t) => t.startsWith('0112')) - 1]
    await migrateUntil(db, before)
    const stayId = randomUUID()
    const guestId = randomUUID()
    await db.query('insert into short_term_stays (id, created_by) values ($1, $2)', [stayId, randomUUID()])
    await db.query(
      "insert into short_term_guests (id, stay_id, is_primary, full_name, nationality, id_type, id_number) values ($1, $2, true, 'Kim Min Jun', 'Korea', 'passport', 'AB123')",
      [guestId, stayId],
    )
    await migrateUntil(db, tags[tags.length - 1])
    const { rows } = await db.query<Record<string, unknown>>(
      'select full_name, id_number, is_primary, tenant_id, link_state, duplicate_of_guest_id from short_term_guests where id = $1',
      [guestId],
    )
    expect(rows).toEqual([
      {
        full_name: 'Kim Min Jun',
        id_number: 'AB123',
        is_primary: true,
        tenant_id: null,
        link_state: 'normal',
        duplicate_of_guest_id: null,
      },
    ])
  } finally {
    await db.close()
  }
})
