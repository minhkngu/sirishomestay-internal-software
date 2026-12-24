import { eq } from 'drizzle-orm'
import { MAX_MONEY } from '@/domain/money'
import { depositContracts, depositEntries, leases, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, type AccessContext, ForbiddenError } from '@/domain/access'
import { NotFoundError, ValidationError } from '@/domain/errors'
import type { DepositEntry } from '@/domain/types'
import { assertTenantReadyForContract, isTenantVisible } from '@/modules/tenants'

export type Lease = typeof leases.$inferSelect
export type DepositContract = typeof depositContracts.$inferSelect
export type { SignStatus } from '@/domain/statuses'

// ------------------------------------------------------------------ helpers

export async function loadRoom(db: Pick<DB, 'select'>, ctx: AccessContext, roomId: string) {
  const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId))
  if (!r) throw new NotFoundError()
  assertCan(ctx, 'contracts', r.facilityId)
  return r
}

export async function loadTenant(db: Pick<DB, 'select'>, ctx: AccessContext, tenantId: string) {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId))
  if (!t) throw new NotFoundError()
  // Quyền làm hợp đồng xét theo phòng (loadRoom); khách chỉ cần nằm trong phạm vi người dùng xem được,
  // không khoá theo cơ sở nhà của hồ sơ.
  assertCan(ctx, 'contracts')
  if (!(await isTenantVisible(db, ctx, tenantId))) throw new ForbiddenError()
  return t
}

/** Bên đứng tên hợp đồng: ngoài quyền xem hồ sơ còn phải đủ điều kiện ký (đọc lại trong giao dịch). */
export async function loadContractingTenant(db: Pick<DB, 'select'>, ctx: AccessContext, tenantId: string) {
  const t = await loadTenant(db, ctx, tenantId)
  await assertTenantReadyForContract(db, tenantId)
  return t
}

export const toDomainEntry = (e: typeof depositEntries.$inferSelect): DepositEntry => ({
  id: e.id,
  date: e.date,
  type: e.type as DepositEntry['type'],
  amount: e.amount,
  status: e.status as DepositEntry['status'],
  method: e.method,
  note: e.note,
})

export function checkMoney(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MONEY) throw new ValidationError('Số tiền không hợp lệ')
}
export function checkDate(value: string) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new ValidationError('Ngày không hợp lệ')
}
