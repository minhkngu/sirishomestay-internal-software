import { and, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm'
import { customerReviewItems, tenants } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  canOnRecord,
  canView,
  canViewOnRecord,
  can,
  facilityKey,
  ForbiddenError,
  maskId,
  NotFoundError,
  type AccessContext,
} from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { normalizePhone } from '@/domain/phone'
import { removeDiacritics } from '@/domain/text'
import { recordAudit } from '@/modules/platform'
import { fieldErrorsOf } from '@/lib/zod-errors'
import { z } from 'zod'
import {
  classifyLegacyGuest,
  duplicateReasons,
  missingForContract,
  namesConsistent,
  nationalitiesConsistent,
  normalizeName,
} from '../../domain/customer-identity'
import { tenantSearchText } from '../../domain/search-text'
import { visibleCondition } from './visibility'
import { displayName } from '../../domain/tenant-name'

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
type Tenant = typeof tenants.$inferSelect

/** Nơi dùng bộ chọn: mỗi nơi cần quyền khác nhau nhưng cùng một hồ sơ. */
export type CustomerPurpose = 'deposit' | 'contract' | 'occupant' | 'stay'

export type CustomerPick = {
  id: string
  displayName: string
  kind: Tenant['kind']
  nationality: string | null
  /** Số hộ chiếu/CCCD/mã số thuế; che 4 số cuối nếu người xem không có quyền Khách hàng tại cơ sở nhà. */
  document: string | null
  status: Tenant['profileStatus']
}

export const PENDING_VERIFICATION_MESSAGE = 'Đã ghi nhận thông tin, chờ xác minh'

/**
 * Kết quả tìm/chọn/tạo khách. `linked`: đã có mã khách xác nhận. `pending`: cần người có thẩm quyền đối chiếu;
 * chỉ trả trạng thái và mã mục chờ, cố ý không có mã khách, tên hay lý do nội bộ của hồ sơ ứng viên.
 */
export type ResolveCustomerResult =
  | { status: 'linked'; tenantId: string; created: boolean; matchedBy: 'pick' | 'strong_id' | 'new' }
  | { status: 'pending'; message: string; reviewItemId: string | null }

/** Dòng nguồn (người ở trong lượt) để mục chờ truy ngược được. */
export type CustomerSource = { id: string; stayId: string }

const draftSchema = z.object({
  fullName: z.string({ error: 'Nhập họ tên' }).trim().min(1, 'Nhập họ tên'),
  nationality: z.string().trim().default(''),
  phone: z
    .string()
    .trim()
    .default('')
    .transform((v, ctx) => {
      if (!v) return null
      const n = normalizePhone(v)
      if (!n) {
        ctx.addIssue({ code: 'custom', message: 'Số điện thoại không hợp lệ' })
        return z.NEVER
      }
      return n
    }),
  email: z.string().trim().default(''),
  idType: z.enum(['passport', 'cccd']).default('passport'),
  idNumber: z.string().trim().default(''),
  isVisaFree: z.boolean().default(false),
  visaExpiry: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ'), z.literal(''), z.null()])
    .default(null)
    .transform((v) => v || null),
})
export type CustomerDraft = z.output<typeof draftSchema>

/**
 * Quyền theo mục đích: một nhóm quyền Khách hàng (`tenants`) cho cả hồ sơ lẫn lượt ở ngắn hạn.
 * Chọn khách cần quyền xem, tạo hồ sơ cần quyền Sửa; riêng chọn khách cho hợp đồng còn nhận quyền xem Hợp đồng.
 * Chưa có toà: chỉ người xem tất cả cơ sở.
 */
function assertPurposeAccess(ctx: AccessContext, purpose: CustomerPurpose, facilityId: string | null, write: boolean) {
  if (facilityId === null) {
    const ok = write
      ? canOnRecord(ctx, 'tenants', null, 'all_facilities')
      : canViewOnRecord(ctx, 'tenants', null, 'all_facilities') ||
        (purpose === 'contract' && canViewOnRecord(ctx, 'contracts', null, 'all_facilities'))
    if (!ok) throw new ForbiddenError()
    return
  }
  if (write) {
    assertCan(ctx, 'tenants', facilityId)
    return
  }
  if (canView(ctx, 'tenants', facilityId)) return
  if (purpose === 'contract') assertCanView(ctx, 'contracts', facilityId)
  else assertCanView(ctx, 'tenants', facilityId)
}

function toPick(t: Tenant, ctx: AccessContext): CustomerPick {
  const raw = t.kind === 'company' ? t.taxCode : t.kind === 'vietnamese' ? t.idNumber : t.passportNumber
  const full = can(ctx, 'tenants', facilityKey(t.homeFacilityId))
  return {
    id: t.id,
    displayName: displayName(t),
    kind: t.kind,
    nationality: t.nationality,
    document: raw ? (full ? raw : maskId(raw)) : null,
    status: t.profileStatus,
  }
}

/** Tìm khách để chọn: trường tối thiểu, lọc theo quyền và phạm vi của người xem. */
export async function searchCustomers(
  db: DB,
  ctx: AccessContext,
  opts: { q?: string; purpose: CustomerPurpose; facilityId?: string; limit?: number },
): Promise<CustomerPick[]> {
  assertPurposeAccess(ctx, opts.purpose, opts.facilityId ?? null, false)
  const visible = await visibleCondition(db, ctx)
  if (visible === false) return []
  const conds: (SQL | undefined)[] = [visible, sql`${tenants.archivedAt} is null`]
  const q = opts.q ? removeDiacritics(opts.q).toLowerCase().replace(/\s+/g, ' ').trim() : ''
  if (q) {
    const phone = normalizePhone(q)
    const esc = (s: string) => `%${s.replace(/[%_\\]/g, '\\$&')}%`
    conds.push(
      phone
        ? or(ilike(tenants.searchText, esc(q)), ilike(tenants.searchText, esc(phone)))
        : ilike(tenants.searchText, esc(q)),
    )
  }
  const rows = await db
    .select()
    .from(tenants)
    .where(and(...conds))
    .orderBy(desc(tenants.createdAt), tenants.id)
    .limit(opts.limit ?? 20)
  return rows.map((t) => toPick(t, ctx))
}

/** Hồ sơ đang trùng định danh mạnh với khoá đã phân loại (không giới hạn phạm vi: giấy tờ là duy nhất toàn hệ thống). */
async function findByStrongKey(tx: Pick<DB, 'select'>, key: string): Promise<Tenant[]> {
  const [type, value] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
  const cond =
    type === 'cccd'
      ? and(eq(tenants.kind, 'vietnamese'), eq(tenants.idNumber, value))
      : and(inArray(tenants.kind, ['foreign', 'unclassified']), eq(tenants.passportNumber, value))
  return tx.select().from(tenants).where(cond).orderBy(tenants.createdAt, tenants.id)
}

type NewProfile = Omit<typeof tenants.$inferInsert, 'id'>

function profileValues(
  draft: CustomerDraft,
  facilityId: string | null,
  purpose: CustomerPurpose,
  kind: Tenant['kind'],
  strongKey: string | null,
  forceUnclassified: boolean,
): NewProfile {
  const id = strongKey ? strongKey.slice(strongKey.indexOf(':') + 1) : null
  const isCccd = strongKey?.startsWith('cccd:')
  const effectiveKind = forceUnclassified ? 'unclassified' : kind
  const row: NewProfile = {
    kind: effectiveKind,
    profileStatus: 'needs_info',
    homeFacilityId: facilityId,
    phone: draft.phone,
    email: draft.email || null,
    fullName: draft.fullName,
    nationality: draft.nationality || null,
    passportNumber: id && !isCccd ? id : null,
    idNumber: id && isCccd ? id : null,
    visaExpiry: draft.isVisaFree ? null : draft.visaExpiry,
    isVisaFree: draft.isVisaFree,
    createdVia: purpose === 'stay' ? 'stay' : 'contract',
  }
  row.searchText = tenantSearchText(row)
  return row
}

const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } } | null
  return err?.code === '23505' || err?.cause?.code === '23505'
}

/** Gợi ý trùng với mọi hồ sơ (kể cả ngoài phạm vi) để người có thẩm quyền đối chiếu; không tiết lộ cho người nhập. */
async function queueDuplicateSuggestions(tx: Tx, created: Tenant) {
  const name = normalizeName(created.fullName)
  const conds: SQL[] = []
  if (name) conds.push(ilike(tenants.searchText, `%${name.replace(/[%_\\]/g, '\\$&')}%`))
  if (created.phone) conds.push(eq(tenants.phone, created.phone))
  if (conds.length === 0) return
  const candidates = await tx
    .select()
    .from(tenants)
    .where(and(ne(tenants.id, created.id), or(...conds)))
    .limit(10)
  for (const c of candidates) {
    if (
      duplicateReasons({ name: created.fullName, phone: created.phone }, { name: c.fullName, phone: c.phone })
        .length === 0
    )
      continue
    await tx
      .insert(customerReviewItems)
      .values({
        kind: 'possible_duplicate',
        tenantAId: c.id,
        tenantBId: created.id,
        evidence: {
          reasons: duplicateReasons(
            { name: created.fullName, phone: created.phone },
            { name: c.fullName, phone: c.phone },
          ),
        },
      })
      .onConflictDoNothing()
  }
}

async function insertProfile(tx: Tx, values: NewProfile): Promise<Tenant | null> {
  try {
    return await tx.transaction(async (sp) => (await sp.insert(tenants).values(values).returning())[0])
  } catch (e) {
    if (isUniqueViolation(e)) return null
    throw e
  }
}

type ReviewKind = typeof customerReviewItems.$inferInsert.kind

/** Đưa vào hàng chờ, chống lặp theo (lý do, nguồn) hoặc (lý do, cặp hồ sơ) khi còn mở. Trả mã mục chờ đang mở. */
async function queueReview(
  tx: Tx,
  input: {
    kind: ReviewKind
    tenantAId: string | null
    tenantBId?: string | null
    source?: CustomerSource
    evidence?: Record<string, unknown>
  },
): Promise<string | null> {
  const values = {
    kind: input.kind,
    tenantAId: input.tenantAId,
    tenantBId: input.tenantBId ?? null,
    sourceTable: input.source ? ('short_term_guests' as const) : null,
    sourceId: input.source?.id ?? null,
    stayId: input.source?.stayId ?? null,
    evidence: input.evidence ?? {},
  }
  if (values.tenantAId === null && values.sourceId === null) return null
  const [inserted] = await tx.insert(customerReviewItems).values(values).onConflictDoNothing().returning()
  if (inserted) return inserted.id
  const same = values.sourceId
    ? and(
        eq(customerReviewItems.kind, values.kind),
        eq(customerReviewItems.sourceId, values.sourceId),
        eq(customerReviewItems.status, 'open'),
      )
    : and(
        eq(customerReviewItems.kind, values.kind),
        eq(customerReviewItems.tenantAId, values.tenantAId!),
        values.tenantBId
          ? eq(customerReviewItems.tenantBId, values.tenantBId)
          : sql`${customerReviewItems.tenantBId} is null`,
        eq(customerReviewItems.status, 'open'),
      )
  const [existing] = await tx.select({ id: customerReviewItems.id }).from(customerReviewItems).where(same)
  return existing?.id ?? null
}

/** Đóng các mục chờ đang mở của một dòng nguồn (dòng đã nối được, hoặc đã bị gỡ khỏi lượt). Giữ lịch sử quyết định. */
export async function closeReviewsForSource(
  tx: Tx,
  sourceId: string,
  decision: 'linked' | 'rejected',
  note: string,
): Promise<number> {
  const rows = await tx
    .update(customerReviewItems)
    .set({ status: 'resolved', decision, decidedAt: new Date(), note })
    .where(and(eq(customerReviewItems.sourceId, sourceId), eq(customerReviewItems.status, 'open')))
    .returning()
  return rows.length
}

const pendingResult = (reviewItemId: string | null): ResolveCustomerResult => ({
  status: 'pending',
  message: PENDING_VERIFICATION_MESSAGE,
  reviewItemId,
})

/** Lỗi cho nghiệp vụ không thể đi tiếp khi chưa có mã khách xác nhận (cọc, hợp đồng, người ở cùng). */
export class CustomerPendingError extends ValidationError {
  constructor(readonly reviewItemId: string | null) {
    super(PENDING_VERIFICATION_MESSAGE)
  }
}

/** Dùng cho nghiệp vụ cần mã khách chắc chắn: trả mã, hoặc ném lỗi chờ xác minh. */
export function requireLinkedCustomer(result: ResolveCustomerResult): string {
  if (result.status === 'pending') throw new CustomerPendingError(result.reviewItemId)
  return result.tenantId
}

/**
 * Dùng chung cho check-in, nhập Excel và chuyển dữ liệu: tìm hồ sơ theo giấy tờ hoặc tạo hồ sơ cần bổ sung. Không kiểm quyền ghi.
 * Chỉ tự nối khi có đúng một ứng viên mạnh, họ tên và quốc tịch nhất quán và ứng viên nằm trong phạm vi người nhập
 * (hoặc `scopeFacilityIds` khi chuyển dữ liệu). Các trường hợp khác không nối, không tạo hồ sơ phụ, chỉ vào hàng chờ.
 */
export async function findOrCreateByIdentity(
  tx: Tx,
  ctx: AccessContext,
  input: {
    draft: CustomerDraft
    facilityId: string | null
    purpose: CustomerPurpose
    createdVia?: NonNullable<Tenant['createdVia']>
    source?: CustomerSource
    scopeFacilityIds?: string[]
  },
  attempt = 0,
): Promise<ResolveCustomerResult> {
  const { draft, facilityId, purpose, source } = input
  const { kind, strongKey } = classifyLegacyGuest({
    idType: draft.idType,
    idNumber: draft.idNumber,
    nationality: draft.nationality,
  })

  if (strongKey) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`customer:${strongKey}`}))`)
    const candidates = await findByStrongKey(tx, strongKey)
    if (candidates.length > 0) {
      const isPassport = strongKey.startsWith('passport:')
      const consistent = candidates.filter(
        (c) =>
          namesConsistent(draft.fullName, c.fullName) &&
          nationalitiesConsistent(draft.nationality, c.nationality) &&
          // Số hộ chiếu của hai nước có thể trùng: thiếu quốc tịch ở một bên thì chưa đủ căn cứ để nối.
          (!isPassport || (normalizeName(draft.nationality) !== '' && normalizeName(c.nationality ?? '') !== '')),
      )
      const only = candidates.length === 1 && consistent.length === 1 ? consistent[0] : null
      if (only) {
        const visible = await visibleCondition(tx, ctx, input.scopeFacilityIds)
        if (visible !== false) {
          const [inScope] = await tx
            .select({ id: tenants.id })
            .from(tenants)
            .where(and(eq(tenants.id, only.id), visible))
          if (inScope) return { status: 'linked', tenantId: only.id, created: false, matchedBy: 'strong_id' }
        }
        const id = await queueReview(tx, {
          kind: 'out_of_scope',
          tenantAId: only.id,
          source,
          evidence: { strongKey, facilityId },
        })
        return pendingResult(id)
      }
      const id = await queueReview(tx, {
        kind: 'id_conflict',
        tenantAId: candidates[0].id,
        source,
        evidence: { strongKey, candidates: candidates.length, reason: 'not_enough_evidence_or_different_person' },
      })
      return pendingResult(id)
    }
  }

  const values = profileValues(draft, facilityId, purpose, kind, strongKey, false)
  if (input.createdVia) values.createdVia = input.createdVia
  const created = await insertProfile(tx, values)
  if (!created) {
    // Hai quầy tạo cùng lúc: quyết định lại từ đầu với dữ liệu mới nhất (đủ quyền, quốc tịch, số ứng viên).
    if (attempt >= 1) throw new ValidationError('Giấy tờ này đang được xử lý ở nơi khác, thử lại sau')
    return findOrCreateByIdentity(tx, ctx, input, attempt + 1)
  }
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'tenant',
    summary: purpose === 'stay' ? 'Tạo hồ sơ khách tối thiểu từ lượt ở' : 'Tạo hồ sơ khách tối thiểu',
    entityId: created.id,
    facilityId: created.homeFacilityId ?? undefined,
    after: created,
  })
  await queueDuplicateSuggestions(tx, created)
  return { status: 'linked', tenantId: created.id, created: true, matchedBy: 'new' }
}

/**
 * Chọn một hồ sơ có sẵn (`pickId`) hoặc tìm/tạo theo thông tin nhập (`draft`), trong cùng giao dịch ghi lượt/hợp đồng.
 * Hồ sơ ngoài phạm vi người nhập: chọn thẳng mã thì báo không tìm thấy; khớp theo giấy tờ thì chỉ vào hàng chờ.
 */
export async function resolveCustomer(
  tx: Tx,
  ctx: AccessContext,
  input: {
    purpose: CustomerPurpose
    facilityId: string | null
    pickId?: string
    draft?: unknown
    source?: CustomerSource
  },
): Promise<ResolveCustomerResult> {
  if (input.pickId) {
    assertPurposeAccess(ctx, input.purpose, input.facilityId, false)
    const visible = await visibleCondition(tx, ctx)
    if (visible === false) throw new NotFoundError()
    const [row] = await tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(and(eq(tenants.id, input.pickId), sql`${tenants.archivedAt} is null`, visible))
    if (!row) throw new NotFoundError()
    return { status: 'linked', tenantId: row.id, created: false, matchedBy: 'pick' }
  }
  assertPurposeAccess(ctx, input.purpose, input.facilityId, true)
  const parsed = draftSchema.safeParse(input.draft)
  if (!parsed.success) throw new ValidationError('Thông tin khách chưa hợp lệ', fieldErrorsOf(parsed.error))
  return findOrCreateByIdentity(tx, ctx, {
    draft: parsed.data,
    facilityId: input.facilityId,
    purpose: input.purpose,
    source: input.source,
  })
}

const fillSchema = z.object({
  nationality: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().optional(),
  isVisaFree: z.boolean().optional(),
  visaExpiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
})

/**
 * Bổ sung vào các ô còn trống của hồ sơ; không bao giờ ghi đè ô đã có (sửa nhận diện cần quyền Khách hàng).
 * Trả về danh sách trường đã điền. Khi đủ để ký thì hồ sơ chuyển sang "đủ".
 */
export async function fillBlankCustomerFields(
  tx: Tx,
  ctx: AccessContext,
  tenantId: string,
  rawPatch: unknown,
  opts: { purpose: CustomerPurpose; facilityId?: string | null },
): Promise<string[]> {
  const patch = fillSchema.parse(rawPatch)
  const visible = await visibleCondition(tx, ctx)
  if (visible === false) throw new NotFoundError()
  // Khoá dòng và đọc lại lúc ghi: hai phiên cùng bổ sung một ô thì phiên sau thấy ô đã có.
  const [t] = await tx
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), sql`${tenants.archivedAt} is null`, visible))
    .for('update')
  if (!t) throw new NotFoundError()
  assertPurposeAccess(ctx, opts.purpose, opts.facilityId === undefined ? t.homeFacilityId : opts.facilityId, true)

  const set: Partial<typeof tenants.$inferInsert> = {}
  const filled: string[] = []
  if (patch.nationality && !t.nationality) {
    set.nationality = patch.nationality
    filled.push('nationality')
  }
  if (patch.phone && !t.phone) {
    const n = normalizePhone(patch.phone)
    if (!n) throw new ValidationError('Số điện thoại không hợp lệ', { phone: 'Số điện thoại không hợp lệ' })
    set.phone = n
    filled.push('phone')
  }
  if (patch.email && !t.email) {
    set.email = patch.email
    filled.push('email')
  }
  if (patch.isVisaFree === true && !t.isVisaFree && !t.visaExpiry) {
    set.isVisaFree = true
    filled.push('isVisaFree')
  }
  if (patch.visaExpiry && !t.visaExpiry && !t.isVisaFree) {
    set.visaExpiry = patch.visaExpiry
    filled.push('visaExpiry')
  }
  if (filled.length === 0) return []

  const next = { ...t, ...set }
  if (next.profileStatus === 'needs_info' && next.kind !== 'unclassified' && missingForContract(next).length === 0) {
    set.profileStatus = 'complete'
  }
  set.searchText = tenantSearchText(next)
  set.updatedAt = new Date()
  await tx.update(tenants).set(set).where(eq(tenants.id, tenantId))
  if (set.profileStatus === 'complete') await closeMissingInfoReviews(tx, tenantId)
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'tenant',
    summary: `Bổ sung thông tin còn trống (${filled.join(', ')})`,
    entityId: tenantId,
    facilityId: t.homeFacilityId ?? undefined,
    before: t,
    after: next,
  })
  return filled
}

/** Gợi ý các hồ sơ khác có thể là cùng một người (trùng tên hoặc điện thoại); chỉ trong phạm vi người xem. */
export async function findDuplicateSuggestions(
  db: DB,
  ctx: AccessContext,
  tenantId: string,
  opts: { purpose: CustomerPurpose; facilityId?: string | null },
): Promise<{ id: string; displayName: string; reasons: ('name' | 'phone')[] }[]> {
  assertPurposeAccess(ctx, opts.purpose, opts.facilityId ?? null, false)
  const visible = await visibleCondition(db, ctx)
  if (visible === false) throw new NotFoundError()
  const [t] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), visible))
  if (!t) throw new NotFoundError()
  const conds: SQL[] = []
  const name = normalizeName(t.fullName ?? t.companyName)
  if (name) conds.push(ilike(tenants.searchText, `%${name.replace(/[%_\\]/g, '\\$&')}%`))
  if (t.phone) conds.push(eq(tenants.phone, t.phone))
  if (conds.length === 0) return []
  const rows = await db
    .select()
    .from(tenants)
    .where(and(ne(tenants.id, tenantId), visible, or(...conds)))
    .limit(30)
  return rows
    .map((r) => ({
      id: r.id,
      displayName: displayName(r),
      reasons: duplicateReasons(
        { name: t.fullName ?? t.companyName, phone: t.phone },
        { name: r.fullName ?? r.companyName, phone: r.phone },
      ),
    }))
    .filter((r) => r.reasons.length > 0)
}

export const READINESS_MESSAGES: Record<string, string> = {
  kind: 'Chọn loại khách (trong nước, nước ngoài hay doanh nghiệp)',
  fullName: 'Nhập họ tên',
  phone: 'Nhập số điện thoại',
  passportNumber: 'Nhập số hộ chiếu',
  idNumber: 'Nhập số CCCD gồm 12 chữ số',
  companyName: 'Nhập tên pháp nhân',
  taxCode: 'Nhập mã số thuế',
}

/** Bên đứng tên thiếu thông tin để ký: mang mã khách và danh sách trường thiếu để lưu yêu cầu bổ sung ngoài giao dịch đã huỷ. */
export class ContractReadinessError extends ValidationError {
  constructor(
    fieldErrors: Record<string, string>,
    public tenantId: string,
    public missing: string[],
  ) {
    super('Hồ sơ khách chưa đủ để ký hợp đồng', fieldErrors)
    this.name = 'ContractReadinessError'
  }
}

/**
 * Lưu một mục "Thiếu thông tin" cho hồ sơ vừa làm hợp đồng bị chặn. Chạy NGOÀI giao dịch nghiệp vụ đã bị huỷ (gọi sau khi lỗi nổi lên),
 * chống tạo lặp bằng chỉ mục duy nhất của mục đang mở; chỉ ghi tên trường thiếu, không ghi giá trị nhập.
 */
export async function recordContractBlock(db: DB, ctx: AccessContext, err: ContractReadinessError): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(customerReviewItems)
      .values({
        kind: 'missing_info',
        tenantAId: err.tenantId,
        evidence: { source: 'contract_block', missing: err.missing },
      })
      .onConflictDoNothing()
      .returning()
    if (!row) return
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'customer_review',
      summary: 'Hợp đồng bị chặn vì hồ sơ khách thiếu thông tin',
      entityId: row.id,
      after: { kind: row.kind, tenantId: err.tenantId, missing: err.missing },
    })
  })
}

/**
 * Chạy một thao tác ký/tạo hợp đồng; nếu bị chặn vì hồ sơ thiếu thì lưu yêu cầu bổ sung độc lập rồi ném lại đúng lỗi gốc.
 * Lỗi khi lưu yêu cầu không được che lỗi gốc.
 */
export async function recordingContractBlocks<T>(db: DB, ctx: AccessContext, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ContractReadinessError) await recordContractBlock(db, ctx, e).catch(() => undefined)
    throw e
  }
}

/** Hồ sơ đã đủ thông tin: đóng các mục "Thiếu thông tin" đang mở của hồ sơ đó (đóng tự động, không có người quyết định). */
export async function closeMissingInfoReviews(tx: Tx, tenantId: string): Promise<number> {
  const rows = await tx
    .update(customerReviewItems)
    .set({ status: 'resolved', decision: 'completed', decidedAt: new Date(), note: 'Hồ sơ đã được bổ sung đủ' })
    .where(
      and(
        eq(customerReviewItems.tenantAId, tenantId),
        eq(customerReviewItems.kind, 'missing_info'),
        eq(customerReviewItems.status, 'open'),
      ),
    )
    .returning()
  return rows.length
}

/**
 * Kiểm bên đứng tên đủ điều kiện ký hợp đồng, đọc lại hồ sơ trong giao dịch của nghiệp vụ (không tin trạng thái "Đủ" trên màn hình).
 * Thiếu thì ném lỗi theo từng trường; hồ sơ đang là bên thứ hai của một mục xung đột giấy tờ chưa đối chiếu cũng chưa được dùng để ký.
 */
export async function assertTenantReadyForContract(db: Pick<DB, 'select'>, tenantId: string): Promise<void> {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId))
  if (!t) throw new NotFoundError()
  const missing = missingForContract(t)
  if (missing.length > 0) {
    throw new ContractReadinessError(
      {
        tenantId: 'Hồ sơ khách chưa đủ để ký hợp đồng',
        ...Object.fromEntries(missing.map((f) => [f, READINESS_MESSAGES[f] ?? 'Còn thiếu thông tin'])),
      },
      tenantId,
      missing,
    )
  }
  const [conflict] = await db
    .select({ id: customerReviewItems.id })
    .from(customerReviewItems)
    .where(
      and(
        eq(customerReviewItems.tenantBId, tenantId),
        eq(customerReviewItems.kind, 'id_conflict'),
        eq(customerReviewItems.status, 'open'),
      ),
    )
  if (conflict) {
    throw new ValidationError('Hồ sơ khách đang chờ đối chiếu giấy tờ', {
      tenantId: 'Hồ sơ khách đang chờ đối chiếu giấy tờ',
    })
  }
}
