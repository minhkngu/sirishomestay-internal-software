import { inArray, ne } from 'drizzle-orm'
import { paymentRequestSources, shortTermCashTransactions } from '@/db'
import type { DB } from '@/db/client'
import { can, canView, seesAllFacilities, type AccessContext } from '@/domain/access'
import { formatDateVN, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { listContactLinks, listContacts, type ContactChipData } from '@/modules/contacts'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import { getMyEmployee, listEmployeeBankInfo, type EmployeeBankInfo } from '@/modules/hr'
import { listIncidentPlaces, listIncidents } from '@/modules/leasing'
import { listPayableLogs } from '@/modules/maintenance'
import { getPurchaseOwed, listPurchases, PURCHASE_STATUS_LABELS } from '@/modules/purchasing'
import { listPaidIncidentIds, listUnreimbursedAdvances, type UnreimbursedAdvance } from '@/modules/short-term'
import { displayName, searchTenants } from '@/modules/tenants'
import { canHandleInternal, type Payee, type RequestLine } from '../../domain/payment-request'
import { advanceDetails, logDetails, purchaseDetails, type SourceDetail } from './source-details'

/** Khoản gốc đã nằm trong một phiếu (trừ phiếu đang sửa). */
async function takenKeys(db: DB, exceptRequestId?: string): Promise<Set<string>> {
  const rows = await db
    .select({ key: paymentRequestSources.sourceKey })
    .from(paymentRequestSources)
    .where(exceptRequestId ? ne(paymentRequestSources.requestId, exceptRequestId) : undefined)
  return new Set(rows.map((r) => r.key))
}

export const emptyPayee: Payee = { name: '', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }

/** Thông tin nhận tiền của chính nhân viên đang đăng nhập; null khi tài khoản chưa gắn hồ sơ. */
export async function myPayeeOf(db: DB, ctx: AccessContext): Promise<Payee | null> {
  const me = await getMyEmployee(db, ctx)
  if (!me) return null
  const [bank] = await listEmployeeBankInfo(db, { employeeIds: [me.id], userIds: [] })
  return {
    ...emptyPayee,
    name: me.fullName,
    bankName: bank?.bankName ?? '',
    bankAccount: bank?.bankAccount ?? '',
    bankAccountName: bank?.bankAccountName ?? '',
  }
}

/** Tìm hồ sơ nhân viên của người đã ứng và dựng thông tin nhận tiền. */
export function advancerPayee(advance: UnreimbursedAdvance, employees: EmployeeBankInfo[]): Payee {
  const employee = employees.find(
    (e) =>
      e.id === advance.advancedByEmployeeId ||
      (!!advance.advancedByUserId && e.userProfileId === advance.advancedByUserId),
  )
  return {
    ...emptyPayee,
    name: advance.advancerName,
    bankName: employee?.bankName ?? '',
    bankAccount: employee?.bankAccount ?? '',
    bankAccountName: employee?.bankAccountName ?? '',
  }
}

export const bankInfoFor = (db: DB, advances: UnreimbursedAdvance[]) =>
  listEmployeeBankInfo(db, {
    employeeIds: advances.map((a) => a.advancedByEmployeeId).filter((id): id is string => !!id),
    userIds: advances.map((a) => a.advancedByUserId).filter((id): id is string => !!id),
  })

export type SourceOption = {
  id: string
  facilityId: string | null
  title: string
  amount: number
  payee: Payee
  /** Ngày để lọc trong ô chọn (yyyy-mm-dd), rỗng khi khoản gốc không có. */
  date: string
  /** Trạng thái của khoản gốc, rỗng khi không có. */
  state: string
  /** Vị trí ngắn gọn để nhận ra khoản: "Phòng 301, 302", tên khu chung, "Cả toà"; rỗng khi khoản không gắn vị trí. */
  where: string
  /** Thông tin hiện khi rê chuột vào khoản; rỗng với sự cố vì ô xem nhanh tự tải. */
  details: SourceDetail[]
}

/** Chỉ để hiện nút lập phiếu: không đọc cả dữ liệu của form. */
export async function canCreateRequest(db: DB, ctx: AccessContext): Promise<boolean> {
  return can(ctx, 'payments') || !!(await getMyEmployee(db, ctx))
}

/** Dữ liệu cho form lập phiếu: chỉ những khoản gốc người dùng được thấy, kèm thông tin để tự điền. */
export async function getRequestFormData(db: DB, ctx: AccessContext, exceptRequestId?: string) {
  const manages = can(ctx, 'payments')
  // Database ở xa: mọi thứ không phụ thuộc nhau đều đọc cùng lúc.
  const mePromise = myPayeeOf(db, ctx)
  const [me, taken, facilities, incidents, logs, purchases, allAdvances, contacts, tenants] = await Promise.all([
    mePromise,
    takenKeys(db, exceptRequestId),
    listFacilities(db, ctx),
    manages && canView(ctx, 'incidents') ? listIncidents(db, ctx, {}) : [],
    manages && canView(ctx, 'maintenance') ? listPayableLogs(db, ctx) : [],
    manages && canView(ctx, 'purchasing') ? listPurchases(db, ctx, {}) : [],
    manages
      ? listUnreimbursedAdvances(db, ctx)
      : mePromise.then((mine) => (mine ? listUnreimbursedAdvances(db, ctx) : [])),
    manages && canView(ctx, 'contacts') ? listContacts(db, ctx) : [],
    // Khách để chọn làm người nhận khi hoàn tiền; không xem được danh sách khách thì nhập tay.
    manages && canView(ctx, 'tenants') ? searchTenants(db, ctx, { limit: null }) : [],
  ])
  const advances = allAdvances.filter((a) => (manages || a.mine) && !taken.has(`cash:${a.id}`))
  const [incidentContacts, jobContacts, logContacts, roomCodes, employees, paidIncidents, incidentPlaces] =
    await Promise.all([
      listContactLinks(
        db,
        'incident',
        incidents.map((i) => i.id),
      ),
      listContactLinks(db, 'maintenance_job', [...new Set(logs.map((l) => l.jobId))]),
      listContactLinks(
        db,
        'maintenance_log',
        logs.map((l) => l.id),
      ),
      roomCodesByIds(db, ctx, [
        ...new Set([...logs.flatMap((l) => l.roomIds), ...advances.flatMap((a) => (a.roomId ? [a.roomId] : []))]),
      ]),
      bankInfoFor(db, advances),
      listPaidIncidentIds(
        db,
        incidents.map((i) => i.id),
      ),
      listIncidentPlaces(
        db,
        incidents.map((i) => i.id),
      ),
    ])

  const contactPayee = (linked: ContactChipData[] | undefined): Payee => {
    const first = linked?.[0]
    if (!first) return emptyPayee
    const full = contacts.find((c) => c.id === first.id)
    return {
      name: first.name,
      phone: first.phone,
      bankName: full?.bankName ?? '',
      bankAccount: full?.bankAccount ?? '',
      bankAccountName: full?.bankAccountName ?? '',
    }
  }
  /** Số tài khoản nhân viên chỉ gửi xuống form cho chính họ và người chi; còn lại máy chủ tự điền khi lưu. */
  const visibleBank = (advance: UnreimbursedAdvance): Payee => {
    const payee = advancerPayee(advance, employees)
    if (advance.mine || can(ctx, 'payments_pay')) return payee
    return { ...emptyPayee, name: payee.name }
  }

  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? ''
  const codes = (ids: string[]) =>
    ids
      .flatMap((id) => roomCodes.get(id) ?? [])
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .join(', ')

  return {
    manages,
    /** Lập được khoản Khác không thuộc cơ sở nào (chung). */
    canCommon: manages && seesAllFacilities(ctx),
    /** Đánh dấu được phiếu nội bộ (quyền Tài chính nội bộ). */
    canInternal: manages && canHandleInternal(ctx),
    canPickContact: manages && canView(ctx, 'contacts'),
    canCreate: manages || !!me,
    userName: ctx.fullName,
    myPayee: me,
    facilities: facilities.map((f) => ({ id: f.id, name: f.name })),
    customers: tenants.map((t) => ({
      id: t.id,
      name: displayName(t),
      phone: t.phone ?? '',
      facilityId: t.homeFacilityId,
    })),
    contacts: contacts.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      group: c.group,
      bankName: c.bankName,
      bankAccount: c.bankAccount,
      bankAccountName: c.bankAccountName,
    })),
    incidents: incidents
      .filter((i) => i.status !== 'cancelled' && !paidIncidents.has(i.id) && !taken.has(`incident:${i.id}`))
      .map((i): SourceOption => ({
        id: i.id,
        facilityId: i.facilityId,
        title: `Sự cố: ${i.title}`,
        amount: i.cost ?? 0,
        payee: contactPayee(incidentContacts.get(i.id)),
        date: todayVN(i.createdAt),
        state: INCIDENT_STATUS_LABELS[i.status],
        where: (incidentPlaces.get(i.id) ?? []).map((p) => p.label).join(', '),
        details: [],
      })),
    logs: logs
      .filter((l) => !taken.has(`maintenance_log:${l.id}`))
      .map((l): SourceOption => ({
        id: l.id,
        facilityId: l.facilityId,
        title: `Bảo trì: ${l.jobName} (${formatDateVN(l.doneOn)})`,
        amount: l.cost,
        payee: contactPayee(jobContacts.get(l.jobId)),
        date: l.doneOn,
        state: '',
        where: l.roomIds.length ? `Phòng ${codes(l.roomIds)}` : 'Cả toà',
        details: logDetails(l, {
          facility: facilityName(l.facilityId),
          rooms: codes(l.roomIds),
          workers: logContacts.get(l.id) ?? [],
          contacts: jobContacts.get(l.jobId) ?? [],
        }),
      })),
    purchases: purchases
      .filter((p) => !taken.has(`purchase:${p.id}`) && (p.summary.remaining > 0 || p.expectedPrice === 0))
      .map((p): SourceOption => ({
        id: p.id,
        facilityId: p.facilityId,
        title: `${p.code} · ${p.name}`,
        amount: p.summary.remaining,
        payee: contactPayee(p.contacts),
        date: p.receivedOn ?? '',
        state: PURCHASE_STATUS_LABELS[p.status],
        where: '',
        details: purchaseDetails(p, facilityName(p.facilityId)),
      })),
    advances: advances.map((a): SourceOption => ({
      id: a.id,
      facilityId: a.facilityId,
      title: `${a.note || 'Khoản ứng'} (${formatDateVN(a.occurredOn)})`,
      amount: a.amount,
      payee: visibleBank(a),
      date: a.occurredOn,
      state: '',
      where: a.roomId ? `Phòng ${codes([a.roomId])}` : '',
      details: advanceDetails(a, { facility: facilityName(a.facilityId), room: codes(a.roomId ? [a.roomId] : []) }),
    })),
  }
}
export type RequestFormData = Awaited<ReturnType<typeof getRequestFormData>>

export const INCIDENT_PAID = 'Sự cố đã được trả ở Quỹ tiền mặt hoặc có nhân viên ứng'

/** Khoản ứng trong phiếu phải còn nguyên (chưa hoàn, đúng số). */
async function assertAdvancesUnchanged(db: DB, cashIds: string[], amount: number) {
  const rows = await db.select().from(shortTermCashTransactions).where(inArray(shortTermCashTransactions.id, cashIds))
  const open = rows.filter((r) => r.kind === 'staff_advance' && !r.reimbursedAt && !r.payrollDisbursementId)
  if (open.length !== cashIds.length || open.reduce((sum, r) => sum + r.amount, 0) !== amount)
    throw new ValidationError('Khoản ứng đã được hoàn hoặc bị sửa. Hãy từ chối để lập lại phiếu')
}

/** Khi duyệt và khi chi: khoản trong phiếu chưa được trả bằng đường khác. Không lọc theo người xem. */
export async function assertStillOwed(db: DB, line: RequestLine) {
  if (line.type === 'advance') return assertAdvancesUnchanged(db, [line.sourceId!], line.amount)
  if (line.type === 'incident' && (await listPaidIncidentIds(db, [line.sourceId!])).size)
    throw new ValidationError(`${INCIDENT_PAID}. Hãy từ chối phiếu`)
  if (line.type !== 'purchase') return
  const owed = await getPurchaseOwed(db, line.sourceId!)
  if (!owed || owed.expectedPrice === 0) return
  // Đã điều chỉnh giá (có lý do) thì được chi hơn số còn thiếu, nhưng lô trả đủ rồi thì không chi nữa.
  if (owed.remaining === 0 || (!line.adjustment && line.amount > owed.remaining))
    throw new ValidationError('Lô hàng đã được trả bớt sau khi lập phiếu. Hãy từ chối để lập lại phiếu')
}
