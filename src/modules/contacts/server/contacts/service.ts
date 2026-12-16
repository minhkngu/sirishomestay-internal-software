import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import { contactLinks, contacts } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  facilityScope,
  NotFoundError,
  type AccessContext,
  assertCanView,
} from '@/domain/access'
import type { ContactLinkEntity } from '@/domain/contact-links'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { resolveContactEntities, type ContactEntityInfo } from './resolvers'
import { contactFilterSchema, contactInputSchema, setContactLinksSchema } from './schemas'

export type Contact = typeof contacts.$inferSelect
export type ContactChipData = {
  id: string
  name: string
  phone: string
  phone2?: string
  note?: string
  group: string
  bankName?: string
  bankAccount?: string
  bankAccountName?: string
}
export type ContactListItem = Contact & { lastLinkOn: string | null; linkCount: number }
export type ContactHistoryItem = {
  entityType: ContactLinkEntity
  entityId: string
  role: string
  createdAt: Date
  info: ContactEntityInfo | null
}

const escapeLike = (q: string) => q.replace(/[%_\\]/g, '\\$&')

/** Liên hệ không gắn cơ sở: mọi người có quyền Liên hệ thấy; có cơ sở: chỉ người thuộc cơ sở đó. */
function visibleTo(ctx: AccessContext): SQL | undefined {
  const scope = facilityScope(ctx)
  if (scope === 'all') return undefined
  return scope.length
    ? or(isNull(contacts.facilityId), inArray(contacts.facilityId, scope))
    : isNull(contacts.facilityId)
}

async function loadContact(db: DB, ctx: AccessContext, id: string, view = false): Promise<Contact> {
  const [row] = await db.select().from(contacts).where(eq(contacts.id, id))
  if (!row) throw new NotFoundError()
  if (row.facilityId) (view ? assertCanView : assertCan)(ctx, 'contacts', row.facilityId)
  return row
}

export async function createContact(db: DB, ctx: AccessContext, input: unknown): Promise<Contact> {
  assertCan(ctx, 'contacts')
  const data = parseInput(contactInputSchema, input)
  if (data.facilityId) assertCan(ctx, 'contacts', data.facilityId)
  const [row] = await db.insert(contacts).values(data).returning()
  await recordAudit(db, ctx, {
    action: 'create',
    entity: 'contact',
    entityId: row.id,
    facilityId: row.facilityId ?? undefined,
    summary: `Thêm liên hệ ${row.name}`,
    after: row,
  })
  return row
}

export async function updateContact(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<Contact> {
  assertCan(ctx, 'contacts')
  const data = parseInput(contactInputSchema, input)
  const before = await loadContact(db, ctx, id)
  if (data.facilityId) assertCan(ctx, 'contacts', data.facilityId)
  const [row] = await db
    .update(contacts)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(contacts.id, id))
    .returning()
  await recordAudit(db, ctx, {
    action: 'update',
    entity: 'contact',
    entityId: id,
    facilityId: row.facilityId ?? undefined,
    summary: `Sửa liên hệ ${row.name}`,
    before,
    after: row,
  })
  return row
}

export async function archiveContact(db: DB, ctx: AccessContext, id: string, archived: boolean): Promise<void> {
  assertCan(ctx, 'contacts')
  const before = await loadContact(db, ctx, id)
  await db.update(contacts).set({ isActive: !archived, updatedAt: new Date() }).where(eq(contacts.id, id))
  await recordAudit(db, ctx, {
    action: 'update',
    entity: 'contact',
    entityId: id,
    facilityId: before.facilityId ?? undefined,
    summary: `${archived ? 'Lưu trữ' : 'Bật lại'} liên hệ ${before.name}`,
  })
}

export async function deleteContact(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCanDelete(ctx, 'contacts')
  const before = await loadContact(db, ctx, id)
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(contactLinks)
    .where(eq(contactLinks.contactId, id))
  if (n > 0) throw new ValidationError('Liên hệ đã gắn với công việc, hãy lưu trữ thay vì xoá')
  await db.delete(contacts).where(eq(contacts.id, id))
  await recordAudit(db, ctx, {
    action: 'delete',
    entity: 'contact',
    entityId: id,
    facilityId: before.facilityId ?? undefined,
    summary: `Xoá liên hệ ${before.name}`,
    before,
  })
}

export async function getContact(db: DB, ctx: AccessContext, id: string): Promise<Contact> {
  assertCanView(ctx, 'contacts')
  return loadContact(db, ctx, id, true)
}

export async function listContacts(db: DB, ctx: AccessContext, filter: unknown = {}): Promise<ContactListItem[]> {
  assertCanView(ctx, 'contacts')
  const f = parseInput(contactFilterSchema, filter)
  const conds: (SQL | undefined)[] = [visibleTo(ctx)]
  if (!f.includeArchived) conds.push(eq(contacts.isActive, true))
  if (f.group) conds.push(eq(contacts.group, f.group))
  if (f.facilityId) conds.push(or(isNull(contacts.facilityId), eq(contacts.facilityId, f.facilityId)))
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`
    conds.push(or(ilike(contacts.name, like), ilike(contacts.phone, like), ilike(contacts.phone2, like)))
  }
  const rows = await db
    .select({
      contact: contacts,
      lastLinkAt: sql<Date | null>`max(${contactLinks.createdAt})`,
      linkCount: sql<number>`count(${contactLinks.id})::int`,
    })
    .from(contacts)
    .leftJoin(contactLinks, eq(contactLinks.contactId, contacts.id))
    .where(and(...conds))
    .groupBy(contacts.id)
    .orderBy(asc(contacts.name))
  return rows.map((r) => ({
    ...r.contact,
    lastLinkOn: r.lastLinkAt ? new Date(r.lastLinkAt).toISOString().slice(0, 10) : null,
    linkCount: r.linkCount,
  }))
}

/** Thay toàn bộ liên hệ của một thực thể. Gọi từ module sở hữu thực thể (đã kiểm quyền với thực thể đó). */
export async function setContactLinks(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(setContactLinksSchema, input)
  const ids = [...new Set(data.contactIds)]
  if (ids.length) {
    const found = await db.select({ id: contacts.id }).from(contacts).where(inArray(contacts.id, ids))
    if (found.length !== ids.length) throw new ValidationError('Liên hệ không tồn tại')
  }
  await db.transaction(async (tx) => {
    await tx
      .delete(contactLinks)
      .where(and(eq(contactLinks.entityType, data.entityType), eq(contactLinks.entityId, data.entityId)))
    if (ids.length)
      await tx.insert(contactLinks).values(
        ids.map((contactId) => ({
          contactId,
          entityType: data.entityType,
          entityId: data.entityId,
          role: data.role,
          createdBy: ctx.userId,
        })),
      )
  })
}

export async function listContactLinks(
  db: DB,
  entityType: ContactLinkEntity,
  entityIds: string[],
): Promise<Map<string, ContactChipData[]>> {
  const out = new Map<string, ContactChipData[]>()
  if (!entityIds.length) return out
  const rows = await db
    .select({
      entityId: contactLinks.entityId,
      id: contacts.id,
      name: contacts.name,
      phone: contacts.phone,
      phone2: contacts.phone2,
      note: contacts.note,
      group: contacts.group,
      bankName: contacts.bankName,
      bankAccount: contacts.bankAccount,
      bankAccountName: contacts.bankAccountName,
    })
    .from(contactLinks)
    .innerJoin(contacts, eq(contacts.id, contactLinks.contactId))
    .where(and(eq(contactLinks.entityType, entityType), inArray(contactLinks.entityId, entityIds)))
    .orderBy(asc(contacts.name))
  for (const { entityId, ...chip } of rows) {
    const list = out.get(entityId) ?? []
    list.push(chip)
    out.set(entityId, list)
  }
  return out
}

export async function listLinksOfContact(
  db: DB,
  ctx: AccessContext,
  contactId: string,
  limit = 20,
): Promise<ContactHistoryItem[]> {
  assertCanView(ctx, 'contacts')
  await loadContact(db, ctx, contactId, true)
  const rows = await db
    .select({
      entityType: contactLinks.entityType,
      entityId: contactLinks.entityId,
      role: contactLinks.role,
      createdAt: contactLinks.createdAt,
    })
    .from(contactLinks)
    .where(eq(contactLinks.contactId, contactId))
    .orderBy(desc(contactLinks.createdAt))
    .limit(limit * 5)
  const infos = new Map<ContactLinkEntity, Map<string, ContactEntityInfo>>()
  for (const type of new Set(rows.map((r) => r.entityType))) {
    infos.set(
      type,
      await resolveContactEntities(
        db,
        type,
        rows.filter((r) => r.entityType === type).map((r) => r.entityId),
        ctx,
      ),
    )
  }
  // Chỉ giữ thực thể người xem được: sự cố, món hàng, việc định kỳ ở cơ sở khác hoặc không có quyền Xem thì ẩn
  return rows
    .map((r) => ({ ...r, info: infos.get(r.entityType)?.get(r.entityId) ?? null }))
    .filter((r) => r.info !== null)
    .slice(0, limit)
}
