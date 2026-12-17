import { sql } from 'drizzle-orm'
import type { DB } from '@/db/client'

/** Khóa khoản tiền có trước khi đọc số đã dùng hoặc xóa khoản liên kết. */
export async function lockGuestCredit(tx: Pick<DB, 'execute'>, creditId: string): Promise<void> {
  await tx.execute(sql`select id from short_term_guest_credits where id = ${creditId} for update`)
}
