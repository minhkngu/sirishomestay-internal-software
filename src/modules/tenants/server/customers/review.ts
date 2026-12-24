import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm'
import { z } from 'zod'
import {
  addenda,
  customerLinkMap,
  customerMerges,
  customerReviewItems,
  depositContracts,
  files,
  housekeepingTasks,
  leaseOccupants,
  leases,
  shortTermGuestCredits,
  shortTermGuests,
  shortTermStays,
  tenants,
  tenantWalletEntries,
} from '@/db'
import type { DB } from '@/db/client'
import { canOnRecord, maskId, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { displayName } from '../../domain/tenant-name'
import { findOrCreateByIdentity, READINESS_MESSAGES, type CustomerDraft } from './service'

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
type Tenant = typeof tenants.$inferSelect
type Guest = typeof shortTermGuests.$inferSelect
type Item = typeof customerReviewItems.$inferSelect

const note = z.string().trim().min(1, 'Nhập lý do').max(1000)
const decisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('same_person'), keepGuestId: z.uuid(), note }),
  z.object({
    decision: z.literal('two_people'),
    note,
    idType: z.enum(['passport', 'cccd']).optional(),
    idNumber: z.string().trim().min(1).max(40).optional(),
  }),
  z.object({ decision: z.literal('kept_separate'), note }),
  z.object({ decision: z.literal('merged'), intoTenantId: z.uuid(), note }),
  z.object({ decision: z.literal('linked'), tenantId: z.uuid(), note }),
])
export type ReviewDecisionInput = z.input<typeof decisionSchema>

const mergeSchema = z.object({
  fromTenantId: z.uuid(),
  toTenantId: z.uuid(),
  note,
  itemId: z.uuid().optional(),
})

/** Mọi bản ghi liên quan đến một mục chờ, đọc trong giao dịch. */
type Context = {
  tenantA: Tenant | null
  tenantB: Tenant | null
  guest: Guest | null
  other: Guest | null
  stayFacilityId: string | null
  hasStay: boolean
}

async function loadContext(tx: Pick<DB, 'select'>, item: Item): Promise<Context> {
  const one = async (id: string | null) =>
    id ? ((await tx.select().from(tenants).where(eq(tenants.id, id)))[0] ?? null) : null
  const [tenantA, tenantB] = [await one(item.tenantAId), await one(item.tenantBId)]
  let guest: Guest | null = null
  let other: Guest | null = null
  let stayFacilityId: string | null = null
  let hasStay = false
  if (item.sourceId) {
    ;[guest = null] = await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, item.sourceId))
    const otherId = (item.evidence as { otherGuestId?: string }).otherGuestId
    if (otherId) [other = null] = await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, otherId))
    const stayId = guest?.stayId ?? item.stayId
    if (stayId) {
      const [stay] = await tx
        .select({ facilityId: shortTermStays.facilityId })
        .from(shortTermStays)
        .where(eq(shortTermStays.id, stayId))
      if (stay) {
        hasStay = true
        stayFacilityId = stay.facilityId
      }
    }
  }
  return { tenantA, tenantB, guest, other, stayFacilityId, hasStay }
}

/** Người xử lý phải sửa được hồ sơ ở mọi cơ sở liên quan (hồ sơ không gắn cơ sở cần quyền mọi cơ sở). */
function canHandle(ctx: AccessContext, c: Context): boolean {
  const places: (string | null)[] = []
  if (c.tenantA) places.push(c.tenantA.homeFacilityId)
  if (c.tenantB) places.push(c.tenantB.homeFacilityId)
  if (c.hasStay) places.push(c.stayFacilityId)
  if (places.length === 0) return false
  return places.every((f) => canOnRecord(ctx, 'tenants', f, 'all_facilities'))
}

export type ReviewSubject = {
  role: 'a' | 'b' | 'row' | 'other_row'
  name: string
  nationality: string | null
  idMasked: string
}
export type ReviewAction = {
  label: string
  /** Phần cố định của quyết định gửi lên máy chủ (lý do và giấy tờ sửa do người xử lý nhập). */
  action: { decision: Decision['decision']; keepGuestId?: string; intoTenantId?: string; tenantId?: string }
  needsId?: boolean
}
export type ReviewItemView = {
  id: string
  kind: Item['kind']
  status: Item['status']
  createdAt: Date
  decision: Item['decision']
  decidedAt: Date | null
  note: string
  subjects: ReviewSubject[]
  actions: ReviewAction[]
  /** Mục "Thiếu thông tin": hồ sơ cần bổ sung và các việc còn thiếu (câu thông báo, không có giá trị nhập). */
  fix?: { tenantId: string; missing: string[] }
}

const tenantSubject = (role: 'a' | 'b', t: Tenant): ReviewSubject => ({
  role,
  name: displayName(t),
  nationality: t.nationality,
  idMasked: maskId(t.passportNumber ?? t.idNumber ?? t.taxCode),
})
const guestSubject = (role: 'row' | 'other_row', g: Guest): ReviewSubject => ({
  role,
  name: g.fullName,
  nationality: g.nationality,
  idMasked: maskId(g.idNumber),
})

/** Các quyết định hợp lệ của một mục, tính từ dữ liệu máy chủ; máy chủ vẫn kiểm lại khi xác nhận. */
function actionsOf(item: Item, c: Context): ReviewAction[] {
  if (item.status !== 'open') return []
  // "Thiếu thông tin" không có quyết định tay: tự đóng khi hồ sơ được bổ sung đủ.
  if (item.kind === 'missing_info') return []
  const out: ReviewAction[] = []
  if (item.kind === 'duplicate_in_stay') {
    if ((item.evidence as { reason?: string }).reason === 'secondary_profile')
      return [{ label: 'Chấp nhận là hai người', action: { decision: 'two_people' } }]
    if (c.guest && c.other) {
      out.push({
        label: 'Cùng một người, giữ dòng đã nối',
        action: { decision: 'same_person', keepGuestId: c.other.id },
      })
      out.push({
        label: 'Cùng một người, giữ dòng đang chờ',
        action: { decision: 'same_person', keepGuestId: c.guest.id },
      })
      out.push({ label: 'Hai người khác nhau', action: { decision: 'two_people' }, needsId: true })
    }
    return out
  }
  if (item.sourceId) {
    const options = [
      c.tenantA,
      c.tenantB,
      item.kind === 'map_mismatch' && c.guest?.tenantId ? { id: c.guest.tenantId, label: 'hồ sơ đang nối' } : null,
    ]
    for (const t of options) {
      if (!t) continue
      const id = t.id
      const name = 'label' in t ? t.label : displayName(t as Tenant)
      if (!out.some((o) => o.action.tenantId === id))
        out.push({ label: `Nối vào ${name}`, action: { decision: 'linked', tenantId: id } })
    }
    return out
  }
  out.push({ label: 'Giữ riêng hai hồ sơ', action: { decision: 'kept_separate' } })
  for (const t of [c.tenantA, c.tenantB])
    if (t) out.push({ label: `Gộp, giữ ${displayName(t)}`, action: { decision: 'merged', intoTenantId: t.id } })
  return out
}

/** Hàng chờ đối chiếu: chỉ trả các mục người dùng được xử lý, kèm bằng chứng đã che số giấy tờ. */
export async function listReviewItems(
  db: DB,
  ctx: AccessContext,
  opts: { status?: 'open' | 'resolved'; limit?: number } = {},
): Promise<ReviewItemView[]> {
  const rows = await db
    .select()
    .from(customerReviewItems)
    .where(opts.status ? eq(customerReviewItems.status, opts.status) : undefined)
    .orderBy(desc(customerReviewItems.createdAt), customerReviewItems.id)
    .limit(Math.min(opts.limit ?? 200, 500))
  const out: ReviewItemView[] = []
  for (const item of rows) {
    const c = await loadContext(db, item)
    if (!canHandle(ctx, c)) continue
    const subjects: ReviewSubject[] = []
    if (c.tenantA) subjects.push(tenantSubject('a', c.tenantA))
    if (c.tenantB) subjects.push(tenantSubject('b', c.tenantB))
    if (c.guest) subjects.push(guestSubject('row', c.guest))
    if (c.other) subjects.push(guestSubject('other_row', c.other))
    out.push({
      id: item.id,
      kind: item.kind,
      status: item.status,
      createdAt: item.createdAt,
      decision: item.decision,
      decidedAt: item.decidedAt,
      note: item.note,
      subjects,
      actions: actionsOf(item, c),
      fix:
        item.kind === 'missing_info' && item.status === 'open' && item.tenantAId
          ? {
              tenantId: item.tenantAId,
              missing: ((item.evidence as { missing?: string[] }).missing ?? []).map(
                (f) => READINESS_MESSAGES[f] ?? 'Còn thiếu thông tin',
              ),
            }
          : undefined,
    })
  }
  return out
}

/** Số mục đang chờ mà người dùng được xử lý (đếm sau khi lọc quyền, không lộ số của cơ sở khác). */
export async function countOpenReviewItems(db: DB, ctx: AccessContext): Promise<number> {
  return (await listReviewItems(db, ctx, { status: 'open', limit: 500 })).length
}

const draftOf = (g: Guest): CustomerDraft => ({
  fullName: g.fullName,
  nationality: g.nationality,
  phone: g.phone,
  email: g.email,
  idType: g.idType,
  idNumber: g.idNumber,
  isVisaFree: g.isVisaFree,
  visaExpiry: g.visaExpiry,
})

async function setMap(tx: Tx, guestId: string, tenantId: string) {
  await tx
    .insert(customerLinkMap)
    .values({
      sourceTable: 'short_term_guests',
      sourceId: guestId,
      tenantId,
      method: 'manual',
      batchId: crypto.randomUUID(),
    })
    .onConflictDoUpdate({
      target: [customerLinkMap.sourceTable, customerLinkMap.sourceId],
      set: { tenantId, method: 'manual' },
    })
}

async function linkRow(tx: Tx, guest: Guest, tenantId: string) {
  const [clash] = await tx
    .select({ id: shortTermGuests.id })
    .from(shortTermGuests)
    .where(
      and(
        eq(shortTermGuests.stayId, guest.stayId),
        eq(shortTermGuests.tenantId, tenantId),
        ne(shortTermGuests.id, guest.id),
      ),
    )
  if (clash) {
    throw new ValidationError('Khách này đã có ở lượt, hãy xử lý mục trùng cùng lượt thay vì nối thêm một dòng nữa')
  }
  await tx.update(shortTermGuests).set({ tenantId, linkState: 'normal' }).where(eq(shortTermGuests.id, guest.id))
  await setMap(tx, guest.id, tenantId)
}

type Decision = z.output<typeof decisionSchema>

async function decideDuplicateInStay(tx: Tx, ctx: AccessContext, item: Item, c: Context, d: Decision) {
  const { guest, other, tenantA } = c
  if (!guest || !tenantA) throw new ValidationError('Mục này thiếu dữ liệu, chuyển xử lý kỹ thuật')
  const secondary = (item.evidence as { reason?: string }).reason === 'secondary_profile'
  if (secondary) {
    if (d.decision !== 'two_people')
      throw new ValidationError('Hồ sơ phụ cần gộp bằng chức năng gộp hồ sơ, hoặc xác nhận là hai người')
    return { before: { linkState: guest.linkState }, after: { acceptedSeparate: true } }
  }
  if (!other) throw new ValidationError('Mục này thiếu dòng còn lại trong lượt, chuyển xử lý kỹ thuật')
  if (d.decision === 'same_person') {
    const keep = d.keepGuestId === guest.id ? guest : d.keepGuestId === other.id ? other : null
    if (!keep) throw new ValidationError('Chọn một trong hai dòng của lượt làm dòng chính')
    const drop = keep.id === guest.id ? other : guest
    const before = {
      keep: { id: keep.id, state: keep.linkState, tenantId: keep.tenantId },
      drop: { id: drop.id, state: drop.linkState, tenantId: drop.tenantId, isPrimary: drop.isPrimary },
    }
    // Dòng bị loại giữ nguyên ảnh và giấy tờ của nó, chỉ không còn tính là một người riêng.
    await tx
      .update(shortTermGuests)
      .set({ linkState: 'duplicate_confirmed', duplicateOfGuestId: keep.id, tenantId: null, isPrimary: false })
      .where(eq(shortTermGuests.id, drop.id))
    await tx
      .delete(customerLinkMap)
      .where(and(eq(customerLinkMap.sourceTable, 'short_term_guests'), eq(customerLinkMap.sourceId, drop.id)))
    await tx
      .update(shortTermGuests)
      .set({ tenantId: tenantA.id, linkState: 'normal', isPrimary: keep.isPrimary || drop.isPrimary })
      .where(eq(shortTermGuests.id, keep.id))
    await setMap(tx, keep.id, tenantA.id)
    return { before, after: { keepGuestId: keep.id, duplicateGuestId: drop.id } }
  }
  if (d.decision === 'two_people') {
    if (!d.idNumber)
      throw new ValidationError('Nhập giấy tờ đúng của người này để tách thành hai người', {
        idNumber: 'Nhập số giấy tờ',
      })
    const idType = d.idType ?? guest.idType
    await tx.update(shortTermGuests).set({ idType, idNumber: d.idNumber }).where(eq(shortTermGuests.id, guest.id))
    const [fixed] = await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, guest.id))
    const [stay] = await tx.select().from(shortTermStays).where(eq(shortTermStays.id, guest.stayId))
    const linked = await findOrCreateByIdentity(tx, ctx, {
      draft: draftOf(fixed),
      facilityId: stay.facilityId,
      purpose: 'stay',
      createdVia: 'stay',
      source: { id: guest.id, stayId: guest.stayId },
    })
    if (linked.status === 'pending' || linked.tenantId === tenantA.id)
      throw new ValidationError('Giấy tờ sau khi sửa vẫn trùng hoặc cần đối chiếu, chưa tách được', {
        idNumber: 'Giấy tờ chưa xác định được một người riêng',
      })
    await linkRow(tx, fixed, linked.tenantId)
    return { before: { idNumber: guest.idNumber }, after: { tenantId: linked.tenantId, idNumber: d.idNumber } }
  }
  throw new ValidationError('Quyết định này không áp dụng cho trùng cùng lượt')
}

async function decideSourceLink(tx: Tx, item: Item, c: Context, d: Decision) {
  const { guest, tenantA, tenantB } = c
  if (!guest) throw new ValidationError('Dòng người ở của mục này không còn, chuyển xử lý kỹ thuật')
  if (d.decision !== 'linked') throw new ValidationError('Chỉ có thể xác nhận nối dòng này vào một hồ sơ trong mục')
  const allowed = new Set<string>(
    [tenantA?.id, tenantB?.id, item.kind === 'map_mismatch' ? guest.tenantId : null].filter((x): x is string => !!x),
  )
  if (!allowed.has(d.tenantId)) throw new ValidationError('Chỉ chọn được hồ sơ có trong mục này')
  await linkRow(tx, guest, d.tenantId)
  return { before: { tenantId: guest.tenantId, linkState: guest.linkState }, after: { tenantId: d.tenantId } }
}

/** Quyết định một mục chờ. Mở và xác nhận đều kiểm lại quyền trên máy chủ; người không đủ quyền thấy mục như không tồn tại. */
export async function decideReview(db: DB, ctx: AccessContext, itemId: string, raw: unknown): Promise<void> {
  const parsed = decisionSchema.safeParse(raw)
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? 'Quyết định chưa hợp lệ')
  const d = parsed.data
  await db.transaction(async (tx) => {
    const [item] = await tx.select().from(customerReviewItems).where(eq(customerReviewItems.id, itemId)).for('update')
    if (!item) throw new NotFoundError()
    const c = await loadContext(tx, item)
    if (!canHandle(ctx, c)) throw new NotFoundError()
    if (item.status !== 'open') throw new ValidationError('Mục này đã được xử lý')

    let trace: { before: unknown; after: unknown }
    if (item.kind === 'duplicate_in_stay') {
      trace = await decideDuplicateInStay(tx, ctx, item, c, d)
    } else if (item.sourceId) {
      trace = await decideSourceLink(tx, item, c, d)
    } else if (d.decision === 'kept_separate') {
      trace = { before: null, after: { keptSeparate: true } }
    } else if (d.decision === 'merged') {
      const other = c.tenantA?.id === d.intoTenantId ? c.tenantB : c.tenantB?.id === d.intoTenantId ? c.tenantA : null
      if (!other) throw new ValidationError('Chọn một trong hai hồ sơ của mục làm hồ sơ giữ lại')
      const merge = await mergeInTransaction(tx, ctx, {
        fromTenantId: other.id,
        toTenantId: d.intoTenantId,
        note: d.note,
      })
      trace = { before: null, after: { mergeId: merge.id } }
    } else {
      throw new ValidationError('Quyết định này không áp dụng cho loại mục này')
    }
    await tx
      .update(customerReviewItems)
      .set({
        status: 'resolved',
        decision: d.decision,
        decidedBy: ctx.userId,
        decidedAt: new Date(),
        note: d.note,
        evidence: { ...item.evidence, decisionTrace: trace },
      })
      .where(eq(customerReviewItems.id, item.id))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'customer_review',
      entityId: item.id,
      summary: `Quyết định mục đối chiếu: ${d.decision}`,
      before: { kind: item.kind, status: 'open' },
      after: { decision: d.decision, note: d.note, trace },
    })
  })
}

const REFERENCE_MESSAGE =
  'Hồ sơ cần gộp đã gắn với hợp đồng, cọc, phụ lục, người ở cùng, ví hoặc tệp giấy tờ, chuyển xử lý kỹ thuật'

/** Hồ sơ nguồn chỉ được gộp khi nó mới chỉ xuất hiện ở các lượt ngắn hạn (mục 6 của thiết kế). */
async function assertMergeable(tx: Tx, from: Tenant, to: Tenant) {
  const [lease, dep, occ, add, wallet, doc] = await Promise.all([
    tx.select({ id: leases.id }).from(leases).where(eq(leases.tenantId, from.id)).limit(1),
    tx
      .select({ id: depositContracts.id })
      .from(depositContracts)
      .where(eq(depositContracts.tenantId, from.id))
      .limit(1),
    tx.select({ id: leaseOccupants.leaseId }).from(leaseOccupants).where(eq(leaseOccupants.tenantId, from.id)).limit(1),
    tx
      .select({ id: addenda.id })
      .from(addenda)
      .where(or(eq(addenda.oldTenantId, from.id), eq(addenda.newTenantId, from.id)))
      .limit(1),
    tx
      .select({ id: tenantWalletEntries.id })
      .from(tenantWalletEntries)
      .where(eq(tenantWalletEntries.tenantId, from.id))
      .limit(1),
    tx
      .select({ id: files.id })
      .from(files)
      .where(and(eq(files.ownerType, 'tenant_document'), eq(files.ownerId, from.id)))
      .limit(1),
  ])
  if ([lease, dep, occ, add, wallet, doc].some((r) => r.length > 0)) throw new ValidationError(REFERENCE_MESSAGE)
  // Hai hồ sơ không được cùng có một loại giấy tờ mạnh khác nhau: đó là hai người.
  for (const k of ['passportNumber', 'idNumber', 'taxCode'] as const) {
    if (from[k] && to[k] && from[k] !== to[k])
      throw new ValidationError('Hai hồ sơ có số giấy tờ khác nhau, không phải một người')
  }
  if (from.kind !== 'unclassified' && to.kind !== 'unclassified' && from.kind !== to.kind)
    throw new ValidationError('Hai hồ sơ khác loại khách, chuyển xử lý kỹ thuật')
  // Va chạm trong lượt: một lượt không được có hai dòng cùng một người sau khi gộp.
  const fromStays = await tx
    .select({ stayId: shortTermGuests.stayId })
    .from(shortTermGuests)
    .where(eq(shortTermGuests.tenantId, from.id))
  if (fromStays.length) {
    const [clash] = await tx
      .select({ stayId: shortTermGuests.stayId })
      .from(shortTermGuests)
      .where(
        and(
          eq(shortTermGuests.tenantId, to.id),
          inArray(
            shortTermGuests.stayId,
            fromStays.map((s) => s.stayId),
          ),
        ),
      )
      .limit(1)
    if (clash) throw new ValidationError('Hai hồ sơ cùng có mặt trong một lượt ở, chuyển xử lý kỹ thuật')
  }
}

async function mergeInTransaction(tx: Tx, ctx: AccessContext, input: z.output<typeof mergeSchema>) {
  if (input.fromTenantId === input.toTenantId) throw new ValidationError('Chọn hai hồ sơ khác nhau')
  const found = await tx
    .select()
    .from(tenants)
    .where(inArray(tenants.id, [input.fromTenantId, input.toTenantId]))
    .orderBy(tenants.id)
    .for('update')
  const from = found.find((t) => t.id === input.fromTenantId)
  const to = found.find((t) => t.id === input.toTenantId)
  if (!from || !to) throw new NotFoundError()
  for (const t of [from, to]) {
    if (!canOnRecord(ctx, 'tenants', t.homeFacilityId, 'all_facilities')) throw new NotFoundError()
    if (t.archivedAt) throw new ValidationError('Hồ sơ đã lưu trữ')
  }
  await assertMergeable(tx, from, to)
  const moved = await tx
    .update(shortTermGuests)
    .set({ tenantId: to.id })
    .where(eq(shortTermGuests.tenantId, from.id))
    .returning()
  const movedIds = moved.map((m) => m.id)
  const movedTasks = await tx
    .update(housekeepingTasks)
    .set({ tenantId: to.id })
    .where(eq(housekeepingTasks.tenantId, from.id))
    .returning()
  const movedCredits = await tx
    .update(shortTermGuestCredits)
    .set({ tenantId: to.id })
    .where(eq(shortTermGuestCredits.tenantId, from.id))
    .returning()
  if (movedIds.length)
    await tx
      .update(customerLinkMap)
      .set({ tenantId: to.id })
      .where(and(eq(customerLinkMap.sourceTable, 'short_term_guests'), inArray(customerLinkMap.sourceId, movedIds)))
  // Chỉ điền chỗ trống của hồ sơ giữ lại, không ghi đè.
  const fill: Partial<typeof tenants.$inferInsert> = {}
  if (!to.nationality && from.nationality) fill.nationality = from.nationality
  if (!to.phone && from.phone) fill.phone = from.phone
  if (!to.email && from.email) fill.email = from.email
  if (!to.visaExpiry && !to.isVisaFree && from.visaExpiry) fill.visaExpiry = from.visaExpiry
  if (!to.passportNumber && from.passportNumber && to.kind === from.kind) fill.passportNumber = from.passportNumber
  if (!to.idNumber && from.idNumber && to.kind === from.kind) fill.idNumber = from.idNumber
  // Số giấy tờ mạnh là duy nhất theo loại: chuyển sang hồ sơ giữ lại phải gỡ khỏi hồ sơ nguồn trước.
  if (fill.passportNumber || fill.idNumber)
    await tx.update(tenants).set({ passportNumber: null, idNumber: null }).where(eq(tenants.id, from.id))
  if (Object.keys(fill).length)
    await tx
      .update(tenants)
      .set({ ...fill, updatedAt: new Date() })
      .where(eq(tenants.id, to.id))
  await tx.update(tenants).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(tenants.id, from.id))
  // Mục chờ khác xoay quanh hồ sơ nguồn đã hết hiệu lực.
  await tx
    .update(customerReviewItems)
    .set({ status: 'resolved', decision: 'merged', decidedAt: new Date(), note: 'Hồ sơ đã được gộp' })
    .where(
      and(
        eq(customerReviewItems.status, 'open'),
        isNull(customerReviewItems.sourceId),
        or(eq(customerReviewItems.tenantAId, from.id), eq(customerReviewItems.tenantBId, from.id)),
      ),
    )
  const [merge] = await tx
    .insert(customerMerges)
    .values({
      fromTenantId: from.id,
      toTenantId: to.id,
      moved: {
        shortTermGuestIds: movedIds,
        housekeepingTaskIds: movedTasks.map((t) => t.id),
        guestCreditIds: movedCredits.map((c) => c.id),
        filled: fill,
      },
      mergedBy: ctx.userId,
    })
    .returning()
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'customer_merge',
    entityId: merge.id,
    summary: `Gộp hồ sơ khách: ${input.note}`,
    before: { fromTenantId: from.id },
    after: { toTenantId: to.id, movedGuestRows: movedIds.length, filledFields: Object.keys(fill) },
  })
  return merge
}

/** Gộp hồ sơ nguồn vào hồ sơ giữ lại: chuyển các dòng lượt, bản đồ, lưu trữ nguồn, ghi lịch sử, trong một giao dịch. */
export async function mergeCustomers(db: DB, ctx: AccessContext, raw: unknown) {
  const parsed = mergeSchema.safeParse(raw)
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? 'Dữ liệu gộp chưa hợp lệ')
  return db.transaction((tx) => mergeInTransaction(tx, ctx, parsed.data))
}

export type RevertReport = { returned: number; leftInPlace: number }

/** Hoàn tác một lần gộp: chỉ trả lại các dòng do lần đó chuyển và còn nằm ở hồ sơ giữ lại. Phần đã đổi sau đó vào hàng chờ. */
export async function revertMerge(db: DB, ctx: AccessContext, mergeId: string): Promise<RevertReport> {
  return db.transaction(async (tx) => {
    const [merge] = await tx.select().from(customerMerges).where(eq(customerMerges.id, mergeId)).for('update')
    if (!merge) throw new NotFoundError()
    if (merge.revertedAt) throw new ValidationError('Lần gộp này đã được hoàn tác')
    const found = await tx
      .select()
      .from(tenants)
      .where(inArray(tenants.id, [merge.fromTenantId, merge.toTenantId]))
      .orderBy(tenants.id)
      .for('update')
    const from = found.find((t) => t.id === merge.fromTenantId)
    const to = found.find((t) => t.id === merge.toTenantId)
    if (!from || !to) throw new NotFoundError()
    for (const t of [from, to])
      if (!canOnRecord(ctx, 'tenants', t.homeFacilityId, 'all_facilities')) throw new NotFoundError()
    const ids = merge.moved.shortTermGuestIds
    const rows = ids.length ? await tx.select().from(shortTermGuests).where(inArray(shortTermGuests.id, ids)) : []
    const returnable = rows.filter((r) => r.tenantId === merge.toTenantId && r.linkState === 'normal')
    const stuck = ids.filter((id) => !returnable.some((r) => r.id === id))
    if (returnable.length) {
      const ret = returnable.map((r) => r.id)
      await tx.update(shortTermGuests).set({ tenantId: from.id }).where(inArray(shortTermGuests.id, ret))
      await tx
        .update(customerLinkMap)
        .set({ tenantId: from.id })
        .where(and(eq(customerLinkMap.sourceTable, 'short_term_guests'), inArray(customerLinkMap.sourceId, ret)))
    }
    const taskIds = merge.moved.housekeepingTaskIds ?? []
    if (taskIds.length)
      await tx
        .update(housekeepingTasks)
        .set({ tenantId: from.id })
        .where(and(inArray(housekeepingTasks.id, taskIds), eq(housekeepingTasks.tenantId, to.id)))
    const creditIds = merge.moved.guestCreditIds ?? []
    if (creditIds.length)
      await tx
        .update(shortTermGuestCredits)
        .set({ tenantId: from.id })
        .where(and(inArray(shortTermGuestCredits.id, creditIds), eq(shortTermGuestCredits.tenantId, to.id)))
    // Phần dòng đã đổi sau lần gộp (đổi người, bị gỡ, thành trùng) không tự trả: ghi vào hàng chờ cho người có thẩm quyền.
    for (const id of stuck) {
      const row = rows.find((r) => r.id === id)
      if (!row) continue
      await tx
        .insert(customerReviewItems)
        .values({
          kind: 'map_mismatch',
          tenantAId: from.id,
          sourceTable: 'short_term_guests',
          sourceId: id,
          stayId: row.stayId,
          evidence: { reason: 'revert_merge', mergeId },
        })
        .onConflictDoNothing()
    }
    await tx.update(tenants).set({ archivedAt: null, updatedAt: new Date() }).where(eq(tenants.id, from.id))
    await tx.update(customerMerges).set({ revertedAt: new Date() }).where(eq(customerMerges.id, mergeId))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'customer_merge',
      entityId: mergeId,
      summary: 'Hoàn tác gộp hồ sơ khách',
      before: { toTenantId: to.id },
      after: { fromTenantId: from.id, returned: returnable.length, leftInPlace: stuck.length },
    })
    return { returned: returnable.length, leftInPlace: stuck.length }
  })
}
