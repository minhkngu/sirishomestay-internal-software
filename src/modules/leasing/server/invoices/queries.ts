import { and, asc, desc, eq, inArray, like, sql, lt } from 'drizzle-orm'
import {
  invoices,
  invoiceLines,
  invoiceFeeQuantities,
  payments,
  leases,
  rooms,
  tenants,
  leaseFeeSnapshots,
  leaseFeeMeters,
  leaseOccupants,
  meters,
  meterReadings,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, canView, type AccessContext } from '@/domain/access'
import { NotFoundError } from '@/domain/errors'
import { todayVN } from '@/domain/dates'
import { settlementState } from '../../domain/invoice-builder'

type InvoiceRow = typeof invoices.$inferSelect
/** Mặc định kiểm quyền Sửa (dùng cho mọi thao tác ghi); chỉ hàm đọc mới truyền `view` để chấp nhận quyền Xem. */
export async function getInvoice(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  id: string,
  view = false,
): Promise<InvoiceRow> {
  const [row] = await db.select().from(invoices).where(eq(invoices.id, id))
  if (!row) throw new NotFoundError()
  ;(view ? assertCanView : assertCan)(ctx, 'invoices', row.facilityId)
  return row
}
export function invoiceStatus(
  total: number,
  paid: number,
  status: string,
  dueDate: string | null,
  today: string,
): string {
  if (status === 'draft') return 'draft'
  const state = settlementState(total, paid)
  if ((state === 'unpaid' || state === 'partial') && dueDate && dueDate < today) return 'overdue'
  return state
}
/** 3 tháng liền trước tháng hoá đơn, cũ nhất trước. */
export const recentPeriods = (invoiceMonth: string) => {
  const p1 = prevMonthOf(invoiceMonth),
    p2 = prevMonthOf(p1)
  return [prevMonthOf(p2), p2, p1]
}
const prevMonthOf = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
const nextMonthOf = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
export async function listInvoices(
  db: DB,
  ctx: AccessContext,
  input: {
    facilityId?: string
    facilityIds?: string[]
    status?: 'draft' | 'unpaid' | 'overdue' | 'open'
    period?: string
    overdue?: boolean
  } = {},
) {
  const requested = input.facilityIds?.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
  )
  const scope = ctx.isAdmin ? null : [...ctx.facilityIds]
  const facilityIds = input.facilityId
    ? [input.facilityId]
    : requested?.length
      ? requested.filter((id) => !scope || scope.includes(id))
      : scope
  if (input.facilityId) assertCanView(ctx, 'invoices', input.facilityId)
  // Một truy vấn: tổng dòng và tổng đã thu tính bằng truy vấn con, không cộng dồn thêm lượt đi về DB
  const rows = await db
    .select({
      inv: invoices,
      roomCode: rooms.code,
      tenantName: sql<string>`coalesce(${tenants.fullName}, ${tenants.companyName}, '')`,
      total: sql<number>`coalesce((select sum(${invoiceLines.amount}) from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices.id}), 0)::float8`,
      rentTotal: sql<number>`coalesce((select sum(${invoiceLines.amount}) from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices.id} and ${invoiceLines.type} = 'rent'), 0)::float8`,
      serviceTotal: sql<number>`coalesce((select sum(${invoiceLines.amount}) from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices.id} and ${invoiceLines.type} <> 'rent'), 0)::float8`,
      paid: sql<number>`coalesce((select sum(${payments.amount}) from ${payments} where ${payments.invoiceId} = ${invoices.id}), 0)::float8`,
    })
    .from(invoices)
    .innerJoin(leases, eq(leases.id, invoices.leaseId))
    .innerJoin(rooms, eq(rooms.id, leases.roomId))
    .innerJoin(tenants, eq(tenants.id, leases.tenantId))
    .where(
      and(
        facilityIds
          ? inArray(invoices.facilityId, facilityIds.length ? facilityIds : ['00000000-0000-0000-0000-000000000000'])
          : undefined,
        input.period ? like(invoices.periodStart, `${input.period}%`) : undefined,
      ),
    )
    .orderBy(desc(invoices.createdAt), asc(invoices.code))
  const allowed = rows.filter((r) => canView(ctx, 'invoices', r.inv.facilityId))
  const today = todayVN()
  const out = allowed.map((r) => ({
    ...r.inv,
    roomCode: r.roomCode,
    tenantName: r.tenantName,
    total: r.total,
    rentTotal: r.rentTotal,
    serviceTotal: r.serviceTotal,
    paid: r.paid,
    state: invoiceStatus(r.total, r.paid, r.inv.status, r.inv.dueDate, today),
  }))
  return out.filter(
    (x) =>
      (!input.status ||
        (input.status === 'draft'
          ? x.state === 'draft'
          : input.status === 'overdue'
            ? x.state === 'overdue'
            : input.status === 'open'
              ? ['unpaid', 'partial', 'overdue'].includes(x.state)
              : ['unpaid', 'partial'].includes(x.state))) &&
      (!input.overdue || x.state === 'overdue'),
  )
}
export async function buildMeterPanels(db: DB, leaseId: string, periodStart: string, monthly_: boolean) {
  const meterFees = monthly_
    ? await db
        .select({
          leaseFeeId: leaseFeeSnapshots.id,
          name: leaseFeeSnapshots.name,
          unit: leaseFeeSnapshots.unit,
          meterId: leaseFeeMeters.meterId,
        })
        .from(leaseFeeSnapshots)
        .innerJoin(leaseFeeMeters, eq(leaseFeeMeters.leaseFeeId, leaseFeeSnapshots.id))
        .where(and(eq(leaseFeeSnapshots.leaseId, leaseId), eq(leaseFeeSnapshots.quantitySource, 'meter')))
    : []
  // Chỉ các tháng từ lúc hợp đồng bắt đầu trở đi (trước đó chưa có đồng hồ để chốt)
  const [leaseRow] = await db.select({ startDate: leases.startDate }).from(leases).where(eq(leases.id, leaseId))
  const recent = recentPeriods(periodStart.slice(0, 7))
  const periods = recent.filter((p) => !leaseRow || p >= leaseRow.startDate.slice(0, 7))
  const meterRows = meterFees.length
    ? await db
        .select({ id: meters.id, startReading: meters.startReading, installedOn: meters.installedOn })
        .from(meters)
        .where(
          inArray(
            meters.id,
            meterFees.map((f) => f.meterId),
          ),
        )
    : []
  const meterStart = new Map(meterRows.map((m) => [m.id, m.startReading]))
  // Chỉ số ban đầu ghi ở hợp đồng: lần chốt sớm nhất từ ngày bắt đầu hợp đồng; chưa điền thì không có
  const handovers = meterFees.length
    ? await db
        .select({ meterId: meterReadings.meterId, readOn: meterReadings.readOn, value: meterReadings.value })
        .from(meterReadings)
        .where(
          and(
            inArray(
              meterReadings.meterId,
              meterFees.map((f) => f.meterId),
            ),
            eq(meterReadings.kind, 'handover'),
          ),
        )
        .orderBy(asc(meterReadings.readOn))
    : []
  const initialOf = (meterId: string) => {
    const h = handovers.find((x) => x.meterId === meterId && (!leaseRow || x.readOn >= leaseRow.startDate))
    return h ? { value: h.value, readOn: h.readOn } : null
  }
  const monthly =
    meterFees.length && periods.length
      ? await db
          .select()
          .from(meterReadings)
          .where(
            and(
              inArray(
                meterReadings.meterId,
                meterFees.map((f) => f.meterId),
              ),
              eq(meterReadings.kind, 'monthly'),
              inArray(meterReadings.period, periods),
            ),
          )
      : []
  // Số đầu kỳ của mỗi tháng = chỉ số gần nhất của đồng hồ trước ngày 1 của tháng đó (số chốt tháng trước, hoặc số ban đầu / bàn giao)
  const earlier = meterFees.length
    ? await db
        .select({
          meterId: meterReadings.meterId,
          readOn: meterReadings.readOn,
          value: meterReadings.value,
          kind: meterReadings.kind,
        })
        .from(meterReadings)
        .where(
          and(
            inArray(
              meterReadings.meterId,
              meterFees.map((f) => f.meterId),
            ),
            sql`${meterReadings.readOn} < ${`${recent[recent.length - 1]}-01`}`,
          ),
        )
    : []
  // Số đầu kỳ: chỉ số gần nhất trước ngày 1 của tháng; chưa có thì là chỉ số bàn giao sớm nhất đến hết tháng đó (hợp đồng bắt đầu giữa tháng)
  const openingRow = (meterId: string, period: string): { value: number; readOn: string; kind: string } | undefined =>
    earlier
      .filter((x) => x.meterId === meterId && x.readOn < `${period}-01`)
      .sort((a, b) => (a.readOn < b.readOn ? 1 : -1))[0] ??
    handovers
      .filter(
        (x) => x.meterId === meterId && x.readOn <= `${period}-31` && (!leaseRow || x.readOn >= leaseRow.startDate),
      )
      .map((x) => ({ value: x.value, readOn: x.readOn, kind: 'handover' }))[0]
  /** Nguồn số đầu kỳ: chốt tháng trước, chỉ số bàn giao, hay chỉ số ban đầu của đồng hồ (chưa có lần chốt nào). */
  const openingSource = (meterId: string, period: string): 'monthly' | 'handover' | 'start' => {
    const r = openingRow(meterId, period)
    return !r ? 'start' : r.kind === 'handover' ? 'handover' : 'monthly'
  }
  const openingOf = (meterId: string, period: string) =>
    openingRow(meterId, period)?.value ?? meterStart.get(meterId) ?? null
  // Mọi lần chốt của đồng hồ trong các tháng của bảng (3 tháng liền trước tháng hoá đơn), gồm cả chỉ số ban đầu của hợp đồng
  const historyRows = meterFees.length
    ? await db
        .select({
          id: meterReadings.id,
          meterId: meterReadings.meterId,
          readOn: meterReadings.readOn,
          value: meterReadings.value,
          kind: meterReadings.kind,
        })
        .from(meterReadings)
        .where(
          and(
            inArray(
              meterReadings.meterId,
              meterFees.map((f) => f.meterId),
            ),
            sql`${meterReadings.readOn} >= ${`${recent[0]}-01`}`,
            sql`${meterReadings.readOn} < ${`${nextMonthOf(recent[recent.length - 1])}-01`}`,
          ),
        )
        .orderBy(asc(meterReadings.readOn), asc(meterReadings.createdAt))
    : []
  const meterPanels = meterFees.map((f) => ({
    leaseFeeId: f.leaseFeeId,
    name: f.name,
    unit: f.unit,
    initial: initialOf(f.meterId),
    history: historyRows
      .filter((x) => x.meterId === f.meterId && (x.kind === 'monthly' || !leaseRow || x.readOn >= leaseRow.startDate))
      .map(({ id, readOn, value, kind }) => ({ id, readOn, value, kind: kind as 'monthly' | 'handover' })),
    rows: periods.map((period) => {
      const r = monthly.find((x) => x.meterId === f.meterId && x.period === period)
      return {
        period,
        readOn: r?.readOn ?? null,
        value: r?.value ?? null,
        opening: r?.opening ?? openingOf(f.meterId, period),
        /** Số đầu đã lưu riêng cho lần ghi này (tự điền lúc ghi hoặc sửa); false thì đang lấy theo lần ghi liền trước. */ openingStored:
          r?.opening != null,
        openingSource: openingSource(f.meterId, period),
      }
    }),
  }))
  return meterPanels
}
/** Số người ở của hợp đồng, tối thiểu 1 (cùng cách hoá đơn tính phí theo số người ở). */
export async function occupantsCountOf(db: DB, leaseId: string): Promise<number> {
  const rows = await db
    .select({ tenantId: leaseOccupants.tenantId })
    .from(leaseOccupants)
    .where(eq(leaseOccupants.leaseId, leaseId))
  return Math.max(1, rows.length)
}
export async function getInvoiceDetail(db: DB, ctx: AccessContext, id: string) {
  const inv = await getInvoice(db, ctx, id, true)
  const [lines, pays, [row], periodFees, quantities, leaseFees] = await Promise.all([
    db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id)).orderBy(asc(invoiceLines.createdAt)),
    db.select().from(payments).where(eq(payments.invoiceId, id)).orderBy(asc(payments.paidOn), asc(payments.createdAt)),
    db
      .select({
        leaseCode: leases.code,
        tenantId: leases.tenantId,
        roomCode: rooms.code,
        tenantName: sql<string>`coalesce(${tenants.fullName}, ${tenants.companyName}, '')`,
      })
      .from(leases)
      .innerJoin(rooms, eq(rooms.id, leases.roomId))
      .innerJoin(tenants, eq(tenants.id, leases.tenantId))
      .where(eq(leases.id, inv.leaseId)),
    db
      .select()
      .from(leaseFeeSnapshots)
      .where(and(eq(leaseFeeSnapshots.leaseId, inv.leaseId), eq(leaseFeeSnapshots.quantitySource, 'period_input'))),
    db.select().from(invoiceFeeQuantities).where(eq(invoiceFeeQuantities.invoiceId, id)),
    db
      .select({ feeTypeId: leaseFeeSnapshots.feeTypeId })
      .from(leaseFeeSnapshots)
      .where(eq(leaseFeeSnapshots.leaseId, inv.leaseId)),
  ])
  // Chỉ số đã chốt của đồng hồ gắn với từng phí tính theo đồng hồ, 3 tháng liền trước tháng hoá đơn (thiếu thì để trống)
  const meterPanels = await buildMeterPanels(db, inv.leaseId, inv.periodStart, inv.kind === 'monthly')
  const occupantsCount = await occupantsCountOf(db, inv.leaseId)
  const total = lines.reduce((n, l) => n + l.amount, 0),
    paid = pays.reduce((n, p) => n + p.amount, 0)
  return {
    invoice: inv,
    occupantsCount,
    meterPanels,
    leaseFeeTypeIds: leaseFees.flatMap((f) => (f.feeTypeId ? [f.feeTypeId] : [])),
    lines,
    payments: pays,
    periodFees: periodFees.map((f) => ({
      id: f.id,
      name: f.name,
      unit: f.unit,
      unitPrice: f.unitPrice,
      quantity: quantities.find((q) => q.leaseFeeId === f.id)?.quantity ?? null,
    })),
    total,
    paid,
    state: invoiceStatus(total, paid, inv.status, inv.dueDate, todayVN()),
    ...row,
  }
}

export async function facilityOfLease(db: Pick<DB, 'select'>, ctx: AccessContext, leaseId: string): Promise<string> {
  const [row] = await db
    .select({ facilityId: rooms.facilityId })
    .from(leases)
    .innerJoin(rooms, eq(rooms.id, leases.roomId))
    .where(eq(leases.id, leaseId))
  if (!row) throw new NotFoundError()
  assertCan(ctx, 'invoices', row.facilityId)
  return row.facilityId
}
/** Hợp đồng đang hiệu lực của toà, để chọn phòng khi tạo hoá đơn lẻ. */

/** Nợ cũ in trên hoá đơn: phần còn thiếu của các hoá đơn đã duyệt, cùng hợp đồng, kỳ trước hoá đơn này. */
export async function outstandingBefore(db: DB, inv: { leaseId: string; periodStart: string }): Promise<number> {
  // Truy vấn một bảng thì drizzle bỏ tên bảng ở cột, nên ghi rõ bảng ngoài cho truy vấn con
  const rows = await db
    .select({
      total: sql<number>`coalesce((select sum(${invoiceLines.amount}) from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices}."id"), 0)::float8`,
      paid: sql<number>`coalesce((select sum(${payments.amount}) from ${payments} where ${payments.invoiceId} = ${invoices}."id"), 0)::float8`,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.leaseId, inv.leaseId),
        eq(invoices.status, 'approved'),
        lt(invoices.periodStart, inv.periodStart),
      ),
    )
  return rows.reduce((sum, r) => sum + Math.max(r.total - r.paid, 0), 0)
}
