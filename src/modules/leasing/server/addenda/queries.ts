import { and, asc, eq, gte, inArray, isNull, ne } from 'drizzle-orm'
import { depositContracts, feeTypes, invoices, leases, meterReadings, meters, rooms } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, type AccessContext } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { todayVN } from '@/domain/dates'
import { listFeeTypePrices } from '@/modules/facilities'
import { listContractTenants } from '@/modules/tenants'
import { resolveFeePrice } from '../../domain/fee-price'
import { linkedMeterIdsForLease } from './linked-meters'
import {
  createOccupantChange,
  createExtension,
  createTransfer,
  createTermination,
  type AddendumKind,
  type AddendumResult,
} from './service'

class Rollback<T> extends Error {
  constructor(readonly value: T) {
    super('rollback')
  }
}
/** Chạy thử toàn bộ nghiệp vụ trong transaction rồi huỷ — dùng cho bước "Xem trước tiền". */
async function dryRun<T>(db: DB, fn: (tx: DB) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      throw new Rollback(await fn(tx as unknown as DB))
    })
  } catch (e) {
    if (e instanceof Rollback) return e.value as T
    throw e
  }
  throw new Error('unreachable')
}

const CREATORS = {
  occupants: createOccupantChange,
  extension: createExtension,
  transfer: createTransfer,
  termination: createTermination,
} as const
/** Bước "Xem trước tiền": chạy đúng nghiệp vụ tạo phụ lục rồi huỷ, không lưu gì. */
export async function previewAddendum(
  db: DB,
  ctx: AccessContext,
  kind: AddendumKind,
  leaseId: string,
  input: unknown,
): Promise<AddendumResult> {
  return dryRun(db, (tx) => CREATORS[kind](tx, ctx, leaseId, input))
}

export async function addendumFormData(db: DB, ctx: AccessContext, leaseId: string) {
  const [row] = await db
    .select({ l: leases, facilityId: rooms.facilityId })
    .from(leases)
    .innerJoin(rooms, eq(rooms.id, leases.roomId))
    .where(eq(leases.id, leaseId))
  if (!row) throw new NotFoundError()
  assertCan(ctx, 'contracts', row.facilityId)
  const roomRows = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.facilityId, row.facilityId), eq(rooms.isActive, true)))
    .orderBy(asc(rooms.code))
  const busy = new Set(
    (await db.select({ r: leases.roomId }).from(leases).where(eq(leases.status, 'active'))).map((x) => x.r),
  )
  const held = new Set(
    (
      await db
        .select({ r: depositContracts.roomId })
        .from(depositContracts)
        .where(and(eq(depositContracts.status, 'pending'), ne(depositContracts.tenantId, row.l.tenantId)))
    ).map((x) => x.r),
  )
  const free = roomRows.filter((r) => !busy.has(r.id) && !held.has(r.id))
  const ids = [row.l.roomId, ...free.map((r) => r.id)]
  const meterRows = await db
    .select()
    .from(meters)
    .where(and(inArray(meters.roomId, ids), isNull(meters.removedOn)))
  const readingRows = meterRows.length
    ? await db
        .select({
          meterId: meterReadings.meterId,
          value: meterReadings.value,
          readOn: meterReadings.readOn,
          opening: meterReadings.opening,
        })
        .from(meterReadings)
        .where(
          inArray(
            meterReadings.meterId,
            meterRows.map((m) => m.id),
          ),
        )
    : []
  const latestByMeter = new Map<string, { value: number; readOn: string | null }>()
  // 3 lần chốt gần nhất (mới nhất trước) để tham khảo; cùng ngày thì số lớn hơn là lần sau
  const recentByMeter = new Map<string, { value: number; readOn: string | null; opening: number | null }[]>()
  const byMeter = new Map<string, typeof readingRows>()
  for (const r of readingRows) byMeter.set(r.meterId, [...(byMeter.get(r.meterId) ?? []), r])
  for (const [meterId, rows] of byMeter) {
    const newestFirst = [...rows].sort((a, b) =>
      a.readOn < b.readOn ? 1 : a.readOn > b.readOn ? -1 : b.value - a.value,
    )
    latestByMeter.set(meterId, { value: newestFirst[0].value, readOn: newestFirst[0].readOn })
    recentByMeter.set(
      meterId,
      newestFirst.slice(0, 3).map((r, i) => ({
        value: r.value,
        readOn: r.readOn,
        // Số đầu đã lưu, hoặc số cuối của lần chốt liền trước nó
        opening: r.opening ?? newestFirst[i + 1]?.value ?? null,
      })),
    )
  }
  const ms = meterRows.map((m) => ({
    meterId: m.id,
    roomId: m.roomId,
    utility: m.utility as 'electric' | 'water',
    serial: m.serial,
    latestReading: latestByMeter.get(m.id) ?? { value: m.startReading, readOn: null },
    recent: recentByMeter.get(m.id) ?? [],
  }))
  const linkedMeterIds = await linkedMeterIdsForLease(db, leaseId)
  const terminationMeters = ms.filter((m) => m.roomId === row.l.roomId && linkedMeterIds.has(m.meterId))
  // Người trong phạm vi người dùng xem được, không khoá theo cơ sở nhà của hồ sơ
  const people = (await listContractTenants(db, ctx, null))
    .filter((t) => t.kind !== 'company')
    .map((t) => ({ id: t.id, name: t.fullName }))
    .sort((x, y) => (x.name ?? '').localeCompare(y.name ?? '', 'vi'))
  const fees = await db
    .select({ id: feeTypes.id, name: feeTypes.name, defaultPrice: feeTypes.defaultPrice })
    .from(feeTypes)
  const prices = await listFeeTypePrices(db, ctx)
  const resolvedFees = fees.map((fee) => ({
    ...fee,
    defaultPrice: resolveFeePrice(fee.defaultPrice, prices[fee.id], row.facilityId),
  }))
  // Kỳ cuối: hoá đơn phủ tới ngày kết thúc hợp đồng (bỏ hoá đơn thanh lý)
  const [finalInvoice] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.leaseId, leaseId), gte(invoices.periodEnd, row.l.endDate), ne(invoices.kind, 'termination')))
    .limit(1)
  return {
    currentRoomId: row.l.roomId,
    finalInvoiceExists: !!finalInvoice,
    startDate: row.l.startDate,
    endDate: row.l.endDate,
    monthlyRent: row.l.monthlyRent,
    depositAmount: row.l.depositAmount,
    freeRooms: free.map((r) => ({ id: r.id, code: r.code })),
    meters: ms,
    terminationMeters,
    people: people.map((p) => ({ id: p.id, name: p.name ?? '' })),
    fees: resolvedFees,
    today: todayVN(),
  }
}
