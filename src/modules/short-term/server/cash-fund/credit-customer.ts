import { and, asc, desc, eq, isNotNull } from 'drizzle-orm'
import { shortTermGuests, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { formatContact } from '@/domain/contact-channel'
import { ValidationError } from '@/domain/errors'
import { displayName, isTenantVisible } from '@/modules/tenants'

/** Khách đã chọn cho khoản tiền dư: kiểm phạm vi người ghi, trả tên và cách liên hệ lấy từ hồ sơ. */
export async function creditCustomer(db: Pick<DB, 'select'>, ctx: AccessContext, tenantId: string) {
  const missing = () => new ValidationError('Không tìm thấy khách đã chọn', { tenantId: 'Khách không hợp lệ' })
  if (!(await isTenantVisible(db, ctx, tenantId))) throw missing()
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId))
  if (!tenant) throw missing()
  return {
    name: displayName(tenant),
    contact: formatContact(tenant.contactChannel, tenant.contactHandle) || (tenant.phone ?? ''),
  }
}

/** Mã khách của khách chính trong một lượt ở cũ. */
export async function tenantOfStay(db: Pick<DB, 'select'>, stayId: string): Promise<string | null> {
  const [guest] = await db
    .select({ tenantId: shortTermGuests.tenantId })
    .from(shortTermGuests)
    .where(and(eq(shortTermGuests.stayId, stayId), isNotNull(shortTermGuests.tenantId)))
    .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt))
    .limit(1)
  return guest?.tenantId ?? null
}
