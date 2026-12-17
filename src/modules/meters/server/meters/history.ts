import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { leaseFeeMeters, leaseFeeSnapshots, leases, meterReadings, meters, rooms } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, type AccessContext } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { periodRange } from './period'

/** Lịch sử đồng hồ + chỉ số của một phòng (trang phòng). */
export async function roomMeterHistory(db: DB, ctx: AccessContext, roomId: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId))
  if (!room) throw new NotFoundError()
  assertCan(ctx, 'meters', room.facilityId)
  const ms = await db.select().from(meters).where(eq(meters.roomId, roomId)).orderBy(asc(meters.installedOn))
  const rs = ms.length
    ? await db
        .select()
        .from(meterReadings)
        .where(
          inArray(
            meterReadings.meterId,
            ms.map((m) => m.id),
          ),
        )
        .orderBy(asc(meterReadings.readOn))
    : []
  return { meters: ms, readings: rs }
}

export type MeterOverviewRow = {
  meterId: string
  roomId: string
  roomCode: string
  floor: string | null
  meterName: string
  meterCode: string | null
  feeName: string | null
  unit: string | null
  leaseCode: string | null
  /** Ngày bắt đầu hợp đồng đang chạy đang dùng đồng hồ; null khi không có hợp đồng đang chạy. */
  leaseStartDate: string | null
  /** Ngày bắt đầu của mọi hợp đồng từng gắn đồng hồ, để nhận ra dòng chốt đầu hợp đồng trong lịch sử. */
  leaseStartDates: string[]
  serial: string | null
  startReading: number
  installedOn: string
  removedOn: string | null
  finalReadingEstimated: boolean
  estimateNote: string | null
  /** Chỉ số mới nhất theo ngày ghi (chốt tháng hoặc bàn giao), null nếu chưa có. */
  lastReading: { value: number; readOn: string } | null
  readings: {
    id: string
    period: string
    kind: 'monthly' | 'handover' | 'termination'
    readOn: string
    value: number
    opening: number | null
  }[]
}

/** Danh sách đồng hồ của một cơ sở kèm dòng phí, hợp đồng đang hiệu lực và lịch sử chỉ số (mới nhất trước). */
export async function listMeterOverview(db: DB, ctx: AccessContext, facilityId: string): Promise<MeterOverviewRow[]> {
  assertCanView(ctx, 'meters', facilityId)
  const base = await db
    .select({ meter: meters, room: rooms })
    .from(meters)
    .innerJoin(rooms, eq(rooms.id, meters.roomId))
    .where(and(eq(rooms.facilityId, facilityId), eq(rooms.isActive, true)))
  if (base.length === 0) return []
  const ids = base.map((b) => b.meter.id)
  const [links, readings] = await Promise.all([
    db
      .select({
        meterId: leaseFeeMeters.meterId,
        name: leaseFeeSnapshots.name,
        unit: leaseFeeSnapshots.unit,
        leaseCode: leases.code,
        status: leases.status,
        startDate: leases.startDate,
      })
      .from(leaseFeeMeters)
      .innerJoin(leaseFeeSnapshots, eq(leaseFeeSnapshots.id, leaseFeeMeters.leaseFeeId))
      .innerJoin(leases, eq(leases.id, leaseFeeSnapshots.leaseId))
      .where(inArray(leaseFeeMeters.meterId, ids)),
    db
      .select()
      .from(meterReadings)
      .where(inArray(meterReadings.meterId, ids))
      .orderBy(desc(meterReadings.readOn), desc(meterReadings.createdAt)),
  ])
  const LEGACY: Record<string, { name: string; unit: string }> = {
    electric: { name: 'Điện', unit: 'kWh' },
    water: { name: 'Nước', unit: 'm³' },
  }
  const readingsByMeter = new Map<string, typeof readings>()
  for (const r of readings) {
    const list = readingsByMeter.get(r.meterId)
    if (list) list.push(r)
    else readingsByMeter.set(r.meterId, [r])
  }
  const linksByMeter = new Map<string, typeof links>()
  for (const l of links) {
    const list = linksByMeter.get(l.meterId)
    if (list) list.push(l)
    else linksByMeter.set(l.meterId, [l])
  }
  const rows = base.map(({ meter, room }) => {
    const mine = (linksByMeter.get(meter.id) ?? []).sort(
      (a, b) =>
        (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || b.startDate.localeCompare(a.startDate),
    )
    const link = mine[0]
    const legacy = LEGACY[meter.utility]
    return {
      meterId: meter.id,
      roomId: room.id,
      roomCode: room.code,
      floor: room.floor,
      meterName: meter.name || legacy?.name || 'Đồng hồ',
      meterCode: meter.code,
      feeName: link?.name ?? legacy?.name ?? null,
      unit: link?.unit ?? legacy?.unit ?? null,
      leaseCode: link?.status === 'active' ? link.leaseCode : null,
      leaseStartDate: link?.status === 'active' ? link.startDate : null,
      leaseStartDates: [...new Set(mine.map((l) => l.startDate))],
      serial: meter.serial,
      startReading: meter.startReading,
      installedOn: meter.installedOn,
      removedOn: meter.removedOn,
      finalReadingEstimated: meter.finalReadingEstimated,
      estimateNote: meter.estimateNote,
      lastReading: (readingsByMeter.get(meter.id) ?? [])[0]
        ? { value: readingsByMeter.get(meter.id)![0].value, readOn: readingsByMeter.get(meter.id)![0].readOn }
        : null,
      readings: (readingsByMeter.get(meter.id) ?? []).map((r) => ({
        id: r.id,
        period: r.period,
        kind: r.kind as 'monthly' | 'handover' | 'termination',
        readOn: r.readOn,
        value: r.value,
        opening: r.opening,
      })),
    }
  })
  return rows.sort(
    (a, b) =>
      (a.floor ?? '').localeCompare(b.floor ?? '') ||
      a.roomCode.localeCompare(b.roomCode) ||
      Number(a.removedOn !== null) - Number(b.removedOn !== null) ||
      (a.feeName ?? '').localeCompare(b.feeName ?? ''),
  )
}

export type ReadingHistoryRow = {
  id: string
  meterId: string
  roomId: string
  roomCode: string
  floor: string | null
  /** Tên loại đồng hồ (đã bỏ mã trong ngoặc) để lọc và hiển thị. */
  meterName: string
  meterCode: string | null
  unit: string | null
  /** `termination`: chốt khi thanh lý, tính như một lần chốt trong tháng. */
  kind: 'monthly' | 'handover' | 'termination'
  period: string
  readOn: string
  /** Số đầu của lần chốt: số chốt liền trước; dòng bàn giao đầu hợp đồng lấy bằng số cuối. */
  opening: number
  closing: number
  usage: number
}

const typeName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '').trim()

/** Lịch sử chốt chỉ số của một toà từ tháng `from` đến tháng `to`: mỗi dòng một lần chốt, kèm số đầu, số cuối, ngày chốt. Mới nhất trước. */
export async function listReadingHistory(
  db: DB,
  ctx: AccessContext,
  facilityId: string,
  from: string,
  to: string,
): Promise<ReadingHistoryRow[]> {
  assertCanView(ctx, 'meters', facilityId)
  periodRange(from)
  periodRange(to)
  const overview = await listMeterOverview(db, ctx, facilityId)
  const rows: ReadingHistoryRow[] = []
  for (const m of overview) {
    const asc = [...m.readings].sort((a, b) => (a.readOn < b.readOn ? -1 : a.readOn > b.readOn ? 1 : a.value - b.value))
    let prev = m.startReading
    for (const r of asc) {
      // Chỉ số ban đầu của hợp đồng hiện cùng danh sách (số đầu = số cuối), để thấy số đã sửa từ hoá đơn đầu
      if (r.period >= from && r.period <= to) {
        rows.push({
          id: r.id,
          meterId: m.meterId,
          roomId: m.roomId,
          roomCode: m.roomCode,
          floor: m.floor,
          meterName: typeName(m.meterName),
          meterCode: m.meterCode,
          unit: m.unit,
          kind: r.kind,
          period: r.period,
          readOn: r.readOn,
          opening: r.kind === 'handover' ? r.value : (r.opening ?? prev),
          closing: r.value,
          usage: r.kind === 'handover' ? 0 : Math.max(r.value - (r.opening ?? prev), 0),
        })
      }
      prev = r.value
    }
  }
  return rows.sort(
    (a, b) =>
      (a.readOn < b.readOn ? 1 : a.readOn > b.readOn ? -1 : 0) ||
      a.roomCode.localeCompare(b.roomCode, 'vi', { numeric: true }) ||
      a.meterName.localeCompare(b.meterName, 'vi'),
  )
}
