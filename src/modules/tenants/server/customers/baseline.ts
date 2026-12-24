import { eq, inArray, sql } from 'drizzle-orm'
import { customerLinkMap, customerReviewItems, shortTermGuests, shortTermStays, tenants } from '@/db'
import type { DB } from '@/db/client'
import { readAppSetting } from '@/modules/platform'
import { classifyLegacyGuest, normalizeName } from '../../domain/customer-identity'
import { SHARED_CUSTOMERS_KEY } from '../../domain/shared-customers'
import { countsForReconciliation } from './backfill'

const SAMPLE = 20

/**
 * Số liệu nền trước khi chuyển dữ liệu khách ngắn hạn (P01). Chỉ đọc.
 * Báo cáo chỉ chứa số tổng hợp và ID kỹ thuật của ngoại lệ (không tên, không số giấy tờ) để truy ngược.
 */
export async function measureCustomerBaseline(db: DB) {
  const flagValue = await readAppSetting(db, SHARED_CUSTOMERS_KEY)
  const flag =
    flagValue === 'all'
      ? { state: 'all' as const, facilityIds: [] as string[] }
      : Array.isArray(flagValue)
        ? { state: 'list' as const, facilityIds: flagValue.filter((x): x is string => typeof x === 'string') }
        : { state: 'missing' as const, facilityIds: [] as string[] }

  const stays = await db.select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId }).from(shortTermStays)
  const guests = await db.select().from(shortTermGuests)
  const maps = await db.select().from(customerLinkMap).where(eq(customerLinkMap.sourceTable, 'short_term_guests'))
  const mapBySource = new Map(maps.map((m) => [m.sourceId, m]))
  const facilityOfStay = new Map(stays.map((s) => [s.id, s.facilityId ?? 'none']))

  const byFacility: Record<string, { stays: number; guests: number; unlinked: number }> = {}
  const bucket = (k: string) => (byFacility[k] ??= { stays: 0, guests: 0, unlinked: 0 })
  for (const s of stays) bucket(s.facilityId ?? 'none').stays++

  const primaryCount = new Map<string, number>(stays.map((s) => [s.id, 0]))
  const exceptions = {
    staysWithoutPrimary: [] as string[],
    staysWithMultiplePrimary: [] as string[],
    linkedWithoutMap: [] as string[],
    mapWithoutLink: [] as string[],
    mapMismatch: [] as string[],
    secondaryProfilesFromR5: [] as string[],
    duplicateIdGroupsDifferentNationality: [] as string[][],
  }
  const push = <T>(arr: T[], v: T) => {
    if (arr.length < SAMPLE) arr.push(v)
  }

  const linkedTenantIds = [...new Set(guests.map((g) => g.tenantId).filter((x): x is string => !!x))]
  const linkedTenants = new Map(
    (linkedTenantIds.length ? await db.select().from(tenants).where(inArray(tenants.id, linkedTenantIds)) : []).map(
      (t) => [t.id, t],
    ),
  )

  let guestsWithoutId = 0
  let guestsLinked = 0
  let linkedWithoutMap = 0
  let mapWithoutLink = 0
  let mapMismatch = 0
  let secondary = 0
  const groups = new Map<string, { ids: string[]; stays: Set<string>; nationalities: Set<string> }>()

  for (const g of guests) {
    const fk = facilityOfStay.get(g.stayId) ?? 'none'
    const b = bucket(fk)
    b.guests++
    if (g.isPrimary) primaryCount.set(g.stayId, (primaryCount.get(g.stayId) ?? 0) + 1)
    const map = mapBySource.get(g.id)
    if (g.tenantId) {
      guestsLinked++
      if (!map) {
        linkedWithoutMap++
        push(exceptions.linkedWithoutMap, g.id)
      } else if (map.tenantId !== g.tenantId) {
        mapMismatch++
        push(exceptions.mapMismatch, g.id)
      }
      const t = linkedTenants.get(g.tenantId)
      if (t && !t.passportNumber && !t.idNumber && !t.taxCode && g.idNumber.trim() !== '') {
        secondary++
        push(exceptions.secondaryProfilesFromR5, g.id)
      }
    } else {
      b.unlinked++
      if (map) {
        mapWithoutLink++
        push(exceptions.mapWithoutLink, g.id)
      }
    }
    const { strongKey } = classifyLegacyGuest({ idType: g.idType, idNumber: g.idNumber, nationality: g.nationality })
    if (!strongKey) {
      guestsWithoutId++
      continue
    }
    const grp = groups.get(strongKey) ?? { ids: [], stays: new Set(), nationalities: new Set() }
    grp.ids.push(g.id)
    grp.stays.add(g.stayId)
    grp.nationalities.add(normalizeName(g.nationality))
    groups.set(strongKey, grp)
  }

  let staysWithoutPrimary = 0
  let staysWithMultiplePrimary = 0
  for (const [stayId, n] of primaryCount) {
    if (n === 0) {
      staysWithoutPrimary++
      push(exceptions.staysWithoutPrimary, stayId)
    } else if (n > 1) {
      staysWithMultiplePrimary++
      push(exceptions.staysWithMultiplePrimary, stayId)
    }
  }

  let duplicateIdGroups = 0
  let different = 0
  for (const grp of groups.values()) {
    if (grp.ids.length < 2) continue
    duplicateIdGroups++
    const named = [...grp.nationalities].filter(Boolean)
    if (named.length > 1) {
      different++
      push(exceptions.duplicateIdGroupsDifferentNationality, grp.ids.slice(0, 5))
    }
  }

  const [{ n: openReviews }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(customerReviewItems)
    .where(eq(customerReviewItems.status, 'open'))

  return {
    flag,
    totals: {
      tenants: (await db.select({ n: sql<number>`count(*)::int` }).from(tenants))[0].n,
      stays: stays.length,
      staysWithoutFacility: stays.filter((s) => s.facilityId === null).length,
      staysWithoutPrimary,
      staysWithMultiplePrimary,
      guests: guests.length,
      guestsWithoutId,
      guestsLinked,
      guestsUnlinked: guests.length - guestsLinked,
      guestsPending: guests.filter((g) => g.linkState === 'pending').length,
      guestsDuplicateConfirmed: guests.filter((g) => g.linkState === 'duplicate_confirmed').length,
      duplicateIdGroups,
      duplicateIdGroupsDifferentNationality: different,
      mapRows: maps.length,
      linkedWithoutMap,
      mapWithoutLink,
      mapMismatch,
      secondaryProfilesFromR5: secondary,
      openReviews,
    },
    byFacility,
    exceptions,
    reconciliation: await countsForReconciliation(db),
  }
}
