import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import {
  appSettings,
  customerLinkMap,
  customerReviewItems,
  depositContracts,
  files,
  leaseOccupants,
  leases,
  shortTermCashTransactions,
  shortTermGuestCredits,
  shortTermGuests,
  shortTermStays,
  tenants,
  tenantWalletEntries,
} from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { normalizePhone } from '@/domain/phone'
import { recordAudit } from '@/modules/platform'
import { tenantSearchText } from '../../domain/search-text'
import { findOrCreateByIdentity, type CustomerDraft } from './service'

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
type GuestRow = typeof shortTermGuests.$inferSelect

export type BackfillReport = {
  batchId: string
  /** Hết dòng cần xử lý chưa (false khi dừng sớm vì `maxBatches`). */
  completed: boolean
  /** Số dòng đã xét ra quyết định trong lần chạy này. */
  processed: number
  linkedExisting: number
  createdProfiles: number
  /** Bổ sung bản đồ cho dòng đã có mã (nguồn `existing_link`). */
  mapAdded: number
  /** Dòng chuyển sang chờ đối chiếu (ngoài phạm vi, xung đột giấy tờ, trùng trong lượt). */
  pending: number
  /** Trong đó: hai dòng cùng một người trong một lượt. */
  duplicatesInStay: number
  /** Bản đồ lệch đích hoặc dòng mất liên kết. */
  mapMismatches: number
  /** Hồ sơ phụ do cách làm cũ được đưa vào đối chiếu. */
  secondaryProfilesFlagged: number
  /** Hồ sơ được chép kênh liên hệ từ lượt cũ của người chính. */
  contactsCopied: number
  errors: { guestId: string; message: string }[]
}

const cursorKey = (batchId: string) => `customerBackfill:${batchId}`

const emptyReport = (batchId: string): BackfillReport => ({
  batchId,
  completed: false,
  processed: 0,
  linkedExisting: 0,
  createdProfiles: 0,
  mapAdded: 0,
  pending: 0,
  duplicatesInStay: 0,
  mapMismatches: 0,
  secondaryProfilesFlagged: 0,
  contactsCopied: 0,
  errors: [],
})

class DryRunDone extends Error {}

function draftOf(g: GuestRow): CustomerDraft {
  return {
    fullName: g.fullName,
    nationality: g.nationality,
    // Số điện thoại cũ là chữ tự do: chỉ lấy khi chuẩn hoá được, bản gốc vẫn nằm ở dòng người ở.
    phone: g.phone ? normalizePhone(g.phone) : null,
    email: g.email,
    idType: g.idType,
    idNumber: g.idNumber,
    isVisaFree: g.isVisaFree,
    visaExpiry: g.visaExpiry,
  }
}

type Candidate = { guest: GuestRow; facilityId: string | null; mapTenantId: string | null }

/** Dòng cần xét: bình thường (không chờ, không trùng) và chưa có bản đồ khớp mã khách. Theo thứ tự thời gian để lô sau tiếp nối lô trước. */
async function nextCandidates(
  tx: Tx | DB,
  after: string | null,
  size: number,
  facilityIds?: string[],
): Promise<Candidate[]> {
  const rows = await tx
    .select({
      guest: shortTermGuests,
      facilityId: shortTermStays.facilityId,
      mapTenantId: customerLinkMap.tenantId,
    })
    .from(shortTermGuests)
    .innerJoin(shortTermStays, eq(shortTermStays.id, shortTermGuests.stayId))
    .leftJoin(
      customerLinkMap,
      and(eq(customerLinkMap.sourceTable, 'short_term_guests'), eq(customerLinkMap.sourceId, shortTermGuests.id)),
    )
    .where(
      and(
        eq(shortTermGuests.linkState, 'normal'),
        or(
          isNull(shortTermGuests.tenantId),
          isNull(customerLinkMap.tenantId),
          ne(customerLinkMap.tenantId, shortTermGuests.tenantId),
        ),
        after
          ? sql`(${shortTermStays.createdAt}, (not ${shortTermGuests.isPrimary}), ${shortTermGuests.createdAt}, ${shortTermGuests.id}) > (select s2.created_at, (not g2.is_primary), g2.created_at, g2.id from short_term_guests g2 join short_term_stays s2 on s2.id = g2.stay_id where g2.id = ${after})`
          : undefined,
        facilityIds ? inArray(shortTermStays.facilityId, facilityIds) : undefined,
      ),
    )
    // Theo thời gian tạo, người chính trước: người đến trước giữ hồ sơ, kết quả không phụ thuộc thứ tự ID ngẫu nhiên.
    .orderBy(
      asc(shortTermStays.createdAt),
      asc(sql`(not ${shortTermGuests.isPrimary})`),
      asc(shortTermGuests.createdAt),
      asc(shortTermGuests.id),
    )
    .limit(size)
  return rows
}

async function queueSourceReview(
  tx: Tx,
  kind: 'map_mismatch' | 'duplicate_in_stay',
  guest: GuestRow,
  tenantAId: string | null,
  evidence: Record<string, unknown>,
) {
  await tx
    .insert(customerReviewItems)
    .values({
      kind,
      tenantAId,
      sourceTable: 'short_term_guests',
      sourceId: guest.id,
      stayId: guest.stayId,
      evidence,
    })
    .onConflictDoNothing()
}

async function processOne(tx: Tx, ctx: AccessContext, batchId: string, c: Candidate, report: BackfillReport) {
  // Khoá và đọc lại dòng trong giao dịch trước khi quyết định.
  const [guest] = await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, c.guest.id)).for('update')
  if (!guest || guest.linkState !== 'normal') return
  const [map] = await tx
    .select()
    .from(customerLinkMap)
    .where(and(eq(customerLinkMap.sourceTable, 'short_term_guests'), eq(customerLinkMap.sourceId, guest.id)))

  if (guest.tenantId && map && map.tenantId === guest.tenantId) return // đã khớp
  report.processed++

  if (guest.tenantId && !map) {
    // Đã có mã khách (chọn tay hoặc ghi kép): giữ nguyên, chỉ bổ sung bản đồ.
    await tx.insert(customerLinkMap).values({
      sourceTable: 'short_term_guests',
      sourceId: guest.id,
      tenantId: guest.tenantId,
      method: 'existing_link',
      batchId,
    })
    report.mapAdded++
    return
  }
  if (map) {
    // Bản đồ khác đích, hoặc có bản đồ nhưng dòng đã mất liên kết: giữ bằng chứng, chuyển đối chiếu.
    await queueSourceReview(tx, 'map_mismatch', guest, map.tenantId, {
      rowTenantId: guest.tenantId,
      mapTenantId: map.tenantId,
      batchId: map.batchId,
    })
    report.mapMismatches++
    return
  }

  // Chưa có cả hai: quyết định theo quy tắc nhận diện, xét theo cơ sở của dòng nguồn.
  const result = await findOrCreateByIdentity(tx, ctx, {
    draft: draftOf(guest),
    facilityId: c.facilityId,
    purpose: 'stay',
    createdVia: 'backfill',
    source: { id: guest.id, stayId: guest.stayId },
    scopeFacilityIds: c.facilityId ? [c.facilityId] : [],
  })
  if (result.status === 'pending') {
    await tx.update(shortTermGuests).set({ linkState: 'pending' }).where(eq(shortTermGuests.id, guest.id))
    report.pending++
    return
  }
  const [same] = await tx
    .select({ id: shortTermGuests.id })
    .from(shortTermGuests)
    .where(
      and(
        eq(shortTermGuests.stayId, guest.stayId),
        eq(shortTermGuests.tenantId, result.tenantId),
        ne(shortTermGuests.id, guest.id),
      ),
    )
  if (same) {
    // Cùng một người hai lần trong một lượt: giữ nguyên hai dòng, dòng đến sau chờ đối chiếu, không tạo hồ sơ phụ.
    await tx.update(shortTermGuests).set({ linkState: 'pending' }).where(eq(shortTermGuests.id, guest.id))
    await queueSourceReview(tx, 'duplicate_in_stay', guest, result.tenantId, { otherGuestId: same.id })
    report.pending++
    report.duplicatesInStay++
    if (result.created) report.createdProfiles++ // hồ sơ vừa tạo cho dòng này vẫn là một hồ sơ mới
    return
  }
  await tx.update(shortTermGuests).set({ tenantId: result.tenantId }).where(eq(shortTermGuests.id, guest.id))
  await tx.insert(customerLinkMap).values({
    sourceTable: 'short_term_guests',
    sourceId: guest.id,
    tenantId: result.tenantId,
    method: result.matchedBy === 'strong_id' ? 'strong_id' : 'new_profile',
    batchId,
  })
  if (result.created) report.createdProfiles++
  else report.linkedExisting++
}

/** Hồ sơ phụ do cách làm cũ: dòng có số giấy tờ mà hồ sơ đang nối không có. Chỉ đưa vào đối chiếu. */
async function flagSecondaryProfiles(tx: Tx, report: BackfillReport) {
  const rows = await tx
    .select({ guest: shortTermGuests, tenantId: tenants.id })
    .from(shortTermGuests)
    .innerJoin(tenants, eq(tenants.id, shortTermGuests.tenantId))
    .where(
      and(
        eq(tenants.createdVia, 'backfill'),
        isNull(tenants.passportNumber),
        isNull(tenants.idNumber),
        isNull(tenants.taxCode),
        ne(shortTermGuests.idNumber, ''),
      ),
    )
  for (const r of rows) {
    const [open] = await tx
      .select({ id: customerReviewItems.id })
      .from(customerReviewItems)
      .where(
        and(
          eq(customerReviewItems.sourceId, r.guest.id),
          eq(customerReviewItems.kind, 'duplicate_in_stay'),
          eq(customerReviewItems.status, 'open'),
        ),
      )
    if (open) continue
    await queueSourceReview(tx, 'duplicate_in_stay', r.guest, r.tenantId, { reason: 'secondary_profile' })
    report.secondaryProfilesFlagged++
  }
}

/**
 * Kênh nhắn tin trước đây ghi theo lượt ở, là kênh của người chính. Chép sang hồ sơ đã nối khi hồ sơ còn trống;
 * hồ sơ có nhiều lượt thì lấy lượt mới nhất.
 */
async function copyContactChannels(tx: Tx, ctx: AccessContext, report: BackfillReport, facilityIds?: string[]) {
  const rows = await tx
    .select({
      tenant: tenants,
      channel: shortTermStays.contactChannel,
      handle: shortTermStays.contactHandle,
    })
    .from(shortTermGuests)
    .innerJoin(shortTermStays, eq(shortTermStays.id, shortTermGuests.stayId))
    .innerJoin(tenants, eq(tenants.id, shortTermGuests.tenantId))
    .where(
      and(
        eq(shortTermGuests.isPrimary, true),
        ne(shortTermStays.contactHandle, ''),
        eq(tenants.contactHandle, ''),
        facilityIds ? inArray(shortTermStays.facilityId, facilityIds) : undefined,
      ),
    )
    .orderBy(desc(shortTermStays.createdAt))
  const latest = new Map<string, (typeof rows)[number]>()
  for (const r of rows) if (!latest.has(r.tenant.id)) latest.set(r.tenant.id, r)
  for (const r of latest.values()) {
    await tx
      .update(tenants)
      .set({
        contactChannel: r.channel,
        contactHandle: r.handle,
        searchText: tenantSearchText({ ...r.tenant, contactHandle: r.handle }),
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, r.tenant.id))
  }
  report.contactsCopied = latest.size
  if (latest.size > 0) {
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'customer_backfill',
      summary: `Chép kênh liên hệ từ khách ngắn hạn cũ sang ${latest.size} hồ sơ khách`,
    })
  }
}

/**
 * Nối từng dòng người ở ngắn hạn cũ về một hồ sơ khách chung. Chạy lại an toàn: dòng đã nối khớp bản đồ, đang chờ hoặc là trùng đã xác nhận không bị xét lại.
 * Mỗi lô là một giao dịch, vị trí xử lý lưu theo mã đợt để tiếp tục sau khi ngắt. `dryRun` chạy trọn vẹn trong một giao dịch rồi huỷ,
 * nên báo cáo đúng như chạy thật nhưng không ghi gì (kể cả audit, hàng chờ).
 */
export async function backfillShortTermGuests(
  db: DB,
  ctx: AccessContext,
  opts: { batchSize?: number; dryRun?: boolean; batchId?: string; maxBatches?: number; facilityIds?: string[] },
): Promise<BackfillReport> {
  const size = opts.batchSize ?? 200
  if (!Number.isInteger(size) || size <= 0) throw new ValidationError('Kích thước lô phải là số nguyên dương')
  const batchId = opts.batchId ?? crypto.randomUUID()
  const report = emptyReport(batchId)

  const runBatches = async (runner: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>) => {
    // Dòng đã xử lý tự rời khỏi tập cần xét, nên tiếp tục sau khi ngắt chỉ cần chạy lại (cùng mã đợt); con trỏ chỉ để quét một lượt trong lần chạy này.
    let cursor: string | null = null
    let batches = 0
    for (;;) {
      if (opts.maxBatches !== undefined && batches >= opts.maxBatches) return
      const done = await runner(async (tx) => {
        if (cursor === null && report.processed === 0 && batches === 0) await flagSecondaryProfiles(tx, report)
        const rows = await nextCandidates(tx, cursor, size, opts.facilityIds)
        for (const c of rows) {
          try {
            await tx.transaction((sp) => processOne(sp, ctx, batchId, c, report))
          } catch (e) {
            report.errors.push({ guestId: c.guest.id, message: e instanceof Error ? e.message : String(e) })
          }
        }
        if (rows.length > 0) {
          cursor = rows[rows.length - 1].guest.id
          const value = { lastId: cursor, processed: report.processed, updatedAt: new Date().toISOString() }
          await tx
            .insert(appSettings)
            .values({ key: cursorKey(batchId), value })
            .onConflictDoUpdate({ target: appSettings.key, set: { value } })
          await recordAudit(tx, ctx, {
            action: 'update',
            entity: 'customer_backfill',
            summary: `Chuyển lô khách ngắn hạn về hồ sơ chung (${rows.length} dòng, đợt ${batchId.slice(0, 8)})`,
          })
        }
        const last = rows.length < size
        if (last) await copyContactChannels(tx, ctx, report, opts.facilityIds)
        return last
      })
      batches++
      if (done) {
        report.completed = true
        return
      }
    }
  }

  if (opts.dryRun) {
    try {
      await db.transaction(async (tx) => {
        await runBatches((fn) => fn(tx))
        throw new DryRunDone()
      })
    } catch (e) {
      if (!(e instanceof DryRunDone)) throw e
    }
    return report
  }
  await runBatches((fn) => db.transaction(fn))
  return report
}

/** Số liệu để so trước và sau khi chuyển: chỉ số hồ sơ khách được phép tăng, mọi con số khác phải giữ nguyên. */
export async function countsForReconciliation(db: DB) {
  const one = async (q: Promise<{ n: number | string | null }[]>) => Number((await q)[0]?.n ?? 0)
  const filesRows = await db
    .select({ owner: files.ownerType, n: sql<number>`count(*)::int` })
    .from(files)
    .groupBy(files.ownerType)
  return {
    tenants: await one(db.select({ n: sql<number>`count(*)::int` }).from(tenants)),
    leases: await one(db.select({ n: sql<number>`count(*)::int` }).from(leases)),
    depositContracts: await one(db.select({ n: sql<number>`count(*)::int` }).from(depositContracts)),
    leaseOccupants: await one(db.select({ n: sql<number>`count(*)::int` }).from(leaseOccupants)),
    walletEntries: await one(db.select({ n: sql<number>`count(*)::int` }).from(tenantWalletEntries)),
    walletSum: await one(
      db.select({ n: sql<number>`coalesce(sum(${tenantWalletEntries.amount}),0)::float8` }).from(tenantWalletEntries),
    ),
    stays: await one(db.select({ n: sql<number>`count(*)::int` }).from(shortTermStays)),
    guests: await one(db.select({ n: sql<number>`count(*)::int` }).from(shortTermGuests)),
    primaryGuests: await one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(shortTermGuests)
        .where(eq(shortTermGuests.isPrimary, true)),
    ),
    credits: await one(db.select({ n: sql<number>`count(*)::int` }).from(shortTermGuestCredits)),
    creditSum: await one(
      db
        .select({ n: sql<number>`coalesce(sum(${shortTermGuestCredits.originalAmount}),0)::float8` })
        .from(shortTermGuestCredits),
    ),
    cashTransactions: await one(db.select({ n: sql<number>`count(*)::int` }).from(shortTermCashTransactions)),
    cashSum: await one(
      db
        .select({ n: sql<number>`coalesce(sum(${shortTermCashTransactions.amount}),0)::float8` })
        .from(shortTermCashTransactions),
    ),
    filesByOwner: Object.fromEntries(filesRows.map((r) => [r.owner, r.n])) as Record<string, number>,
  }
}
