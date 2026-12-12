import { can, type AccessContext } from '@/domain/access'
import { addDays, formatDateVN } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'

export type Severity = 'danger' | 'warning' | 'info'
export type ReminderKind =
  | 'overdue_invoices'
  | 'visa_expiring'
  | 'contracts_ending'
  | 'unsigned'
  | 'meters_missing'
  | 'invoices_not_created'
  | 'open_incidents'
  | 'pending_deposits'
  | 'photos_expiring'
  | 'housekeeping_tomorrow'
  | 'maintenance_due'
  | 'cash_advances_pending'
  | 'cash_box_pending'
  | 'short_term_checkout'
  | 'purchase_waiting'
  | 'payroll_not_finalized'
  | 'attendance_missing'
  | 'incident_new_messages'
  | 'task_overdue'
  | 'task_assigned'
  | 'task_done'
/** `facilityId`, `roomId` để lọc theo toà, phòng ở trang Nhắc việc (không có phòng thì để trống). */
export type ReminderItem = {
  label: string
  sub: string
  /** Bản rút gọn của `sub` để hiện trên màn hình; lọc vẫn theo `sub`. */
  brief?: string
  href: string
  severity: Severity
  facilityId?: string
  roomId?: string | null
}
export type Reminder = { kind: ReminderKind; title: string; count: number; href: string; items: ReminderItem[] }

/** Dữ liệu thô đã gom theo cơ sở; hàm thuần lọc theo quyền/cơ sở và dựng thẻ nhắc việc. */
export type Snapshot = {
  invoices: {
    id: string
    code: string
    facilityId: string
    dueDate: string | null
    total: number
    paid: number
    tenantName: string
    roomId?: string | null
  }[]
  visas: { tenantId: string; name: string; facilityId: string; visaExpiry: string }[]
  leases: {
    id: string
    code: string
    facilityId: string
    roomCode: string
    tenantName: string
    endDate: string
    signStatus: string
    followedUp: boolean
    roomId?: string
  }[]
  metersMissing: { roomId: string; roomCode: string; facilityId: string }[]
  facilities: { id: string; name: string; expectedInvoiceDay: number; leasesWithoutInvoice: number }[]
  incidents: {
    id: string
    title: string
    facilityId: string
    priority: string
    status: string
    roomId?: string | null
  }[]
  pendingDeposits: {
    entryId: string
    leaseId: string | null
    label: string
    facilityId: string
    amount: number
    roomId?: string | null
  }[]
  photos: { facilityId: string; deleteAfter: string; name: string }[]
  housekeepingTomorrowUnnotified?: number
  maintenance?: {
    jobId: string
    name: string
    facilityId: string
    roomCode: string | null
    roomId?: string | null
    nextDueOn: string
    status: 'overdue' | 'soon'
  }[]
  /** Khoản nhân viên ứng tiền quỹ chưa hoàn. */
  cashAdvances?: { id: string; label: string; amount: number; occurredOn: string; facilityId?: string | null }[]
  /** Thu tiền mặt còn tiền trong hộp chưa nộp quỹ hoặc còn tiền thối chưa trả khách. */
  cashPending?: {
    id: string
    label: string
    boxAmount: number
    changeDue: number
    facilityId?: string | null
    roomId?: string | null
  }[]
  /** Khách ngắn hạn đang ở mà ngày trả phòng đã tới hoặc đã qua. */
  shortTermCheckouts?: {
    stayId: string
    guestName: string
    roomCode: string | null
    roomId: string | null
    facilityId: string | null
    checkOutDate: string
  }[]
}
export type ReminderSettings = { visaWarningDays: number; contractWarningDays: number }
export const MAX_ITEMS = 200

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)
/** Ngày kết thúc hợp đồng là sáng khách dọn đi (ở hết ngày liền trước): đến ngày đó là khẩn, quá ngày đó là quá hạn. */
const departureNote = (endDate: string, today: string) => {
  const left = daysBetween(today, endDate)
  return left > 0
    ? `dọn đi sáng ${formatDateVN(endDate)}`
    : left === 0
      ? 'dọn đi sáng nay'
      : `quá hạn ${-left} ngày (dọn đi sáng ${formatDateVN(endDate)})`
}

export function buildReminders(s: Snapshot, ctx: AccessContext, today: string, settings: ReminderSettings): Reminder[] {
  const out: Reminder[] = []
  const add = (kind: ReminderKind, title: string, href: string, items: ReminderItem[]) => {
    if (items.length) out.push({ kind, title, count: items.length, href, items: items.slice(0, MAX_ITEMS) })
  }
  const facilityName = (id: string) => s.facilities.find((f) => f.id === id)?.name ?? ''
  const ok = (perm: Parameters<typeof can>[1], facilityId: string) => can(ctx, perm, facilityId)

  add(
    'overdue_invoices',
    'Hoá đơn quá hạn',
    '/invoices?view=overdue',
    s.invoices
      .filter((i) => ok('invoices', i.facilityId) && i.dueDate && i.dueDate < today && i.total > i.paid)
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
      .map((i) => ({
        label: `${i.code} · ${i.tenantName}`,
        sub: `Còn ${(i.total - i.paid).toLocaleString('vi-VN')} · hạn ${formatDateVN(i.dueDate)}`,
        href: `/invoices/${i.id}`,
        severity: 'danger' as const,
        facilityId: i.facilityId,
        roomId: i.roomId ?? null,
      })),
  )
  add(
    'visa_expiring',
    'Visa sắp hết hạn',
    '/tenants?kind=foreign',
    s.visas
      .filter((v) => ok('tenants', v.facilityId) && v.visaExpiry <= addDays(today, settings.visaWarningDays))
      .sort((a, b) => a.visaExpiry.localeCompare(b.visaExpiry))
      .map((v) => ({
        label: v.name,
        sub: `${facilityName(v.facilityId)} · ${formatDateVN(v.visaExpiry)}`,
        href: `/tenants/${v.tenantId}`,
        severity: daysBetween(today, v.visaExpiry) <= 0 ? ('danger' as const) : ('warning' as const),
        facilityId: v.facilityId,
        roomId: null,
      })),
  )
  add(
    'contracts_ending',
    'Hợp đồng sắp hết hạn',
    '/contracts?view=expiring',
    s.leases
      .filter(
        (l) =>
          ok('contracts', l.facilityId) && !l.followedUp && l.endDate <= addDays(today, settings.contractWarningDays),
      )
      .sort((a, b) => a.endDate.localeCompare(b.endDate))
      .map((l) => ({
        label: `${l.code} · phòng ${l.roomCode}`,
        sub: `${l.tenantName} · ${departureNote(l.endDate, today)}`,
        href: `/contracts/${l.id}`,
        severity: l.endDate <= today ? ('danger' as const) : ('warning' as const),
        facilityId: l.facilityId,
        roomId: l.roomId ?? null,
      })),
  )
  add(
    'unsigned',
    'Hợp đồng chưa ký',
    '/contracts?view=unsigned',
    s.leases
      .filter((l) => ok('contracts', l.facilityId) && l.signStatus !== 'signed')
      .map((l) => ({
        label: `${l.code} · phòng ${l.roomCode}`,
        sub: l.tenantName,
        href: `/contracts/${l.id}`,
        severity: 'info' as const,
        facilityId: l.facilityId,
        roomId: l.roomId ?? null,
      })),
  )
  add(
    'meters_missing',
    'Chưa ghi điện nước',
    '/meters',
    s.metersMissing
      .filter((m) => ok('meters', m.facilityId))
      .map((m) => ({
        label: `Phòng ${m.roomCode}`,
        sub: facilityName(m.facilityId),
        href: '/meters',
        severity: 'warning' as const,
        facilityId: m.facilityId,
        roomId: m.roomId,
      })),
  )
  add(
    'invoices_not_created',
    'Chưa tạo hoá đơn tháng',
    '/invoices/generate',
    s.facilities
      .filter(
        (f) => ok('invoices', f.id) && f.leasesWithoutInvoice > 0 && Number(today.slice(8)) >= f.expectedInvoiceDay,
      )
      .map((f) => ({
        label: f.name,
        sub: `${f.leasesWithoutInvoice} hợp đồng chưa có hoá đơn tháng ${today.slice(5, 7)}`,
        href: '/invoices/generate',
        severity: 'warning' as const,
        facilityId: f.id,
        roomId: null,
      })),
  )
  add(
    'open_incidents',
    'Sự cố đang mở',
    '/incidents',
    s.incidents
      .filter((i) => ok('incidents', i.facilityId) && (i.status === 'new' || i.status === 'in_progress'))
      .sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high'))
      .map((i) => ({
        label: i.title,
        sub: `${facilityName(i.facilityId)} · ${i.status === 'new' ? INCIDENT_STATUS_LABELS.new : INCIDENT_STATUS_LABELS.in_progress}`,
        href: `/incidents/${i.id}`,
        severity: i.priority === 'high' ? ('danger' as const) : ('info' as const),
        facilityId: i.facilityId,
        roomId: i.roomId ?? null,
      })),
  )
  add(
    'pending_deposits',
    'Cọc chờ thu',
    '/contracts?view=deposits',
    s.pendingDeposits
      .filter((d) => ok('invoices', d.facilityId))
      .map((d) => ({
        label: d.label,
        sub: `${d.amount.toLocaleString('vi-VN')} đ`,
        href: d.leaseId ? `/contracts/${d.leaseId}` : '/contracts?view=deposits',
        severity: 'info' as const,
        facilityId: d.facilityId,
        roomId: d.roomId ?? null,
      })),
  )
  add(
    'photos_expiring',
    'Ảnh sắp bị xoá',
    '/settings',
    ctx.isAdmin
      ? s.photos
          .filter((p) => p.deleteAfter >= today && p.deleteAfter <= addDays(today, 7))
          .map((p) => ({
            label: p.name || 'Ảnh',
            sub: `${facilityName(p.facilityId)} · xoá ${formatDateVN(p.deleteAfter)}`,
            href: '/settings',
            severity: 'warning' as const,
            facilityId: p.facilityId,
            roomId: null,
          }))
      : [],
  )
  add(
    'maintenance_due',
    'Bảo trì định kỳ đến hạn',
    '/maintenance',
    (s.maintenance ?? [])
      .filter((m) => ok('maintenance', m.facilityId))
      .sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn))
      .map((m) => {
        const place = facilityName(m.facilityId)
        const due =
          m.status === 'overdue'
            ? `quá hạn ${-daysBetween(today, m.nextDueOn)} ngày`
            : `hạn ${formatDateVN(m.nextDueOn)}`
        const rooms = m.roomCode?.split(', ').length ?? 0
        return {
          label: m.name,
          sub: `${m.roomCode ? `Phòng ${m.roomCode} · ` : 'Cả toà '}${place} · ${due}`,
          // Danh sách phòng dài đẩy mất hạn: trên màn Nhắc việc chỉ ghi số phòng.
          brief: rooms > 3 ? `${rooms} phòng · ${place} · ${due}` : undefined,
          href: `/maintenance?open=${m.jobId}`,
          severity: m.status === 'overdue' ? ('danger' as const) : ('warning' as const),
          facilityId: m.facilityId,
          roomId: m.roomId ?? null,
        }
      }),
  )
  if (can(ctx, 'short_term_cash')) {
    add(
      'cash_advances_pending',
      'Khoản ứng chờ hoàn',
      '/short-term-cash',
      (s.cashAdvances ?? [])
        .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
        .map((a) => ({
          label: a.label,
          sub: `${a.amount.toLocaleString('vi-VN')} đ · ứng ${formatDateVN(a.occurredOn)}`,
          href: '/short-term-cash',
          severity: daysBetween(a.occurredOn, today) > 14 ? ('danger' as const) : ('warning' as const),
          facilityId: a.facilityId ?? undefined,
          roomId: null,
        })),
    )
    add(
      'cash_box_pending',
      'Tiền hộp chưa nộp quỹ / chưa thối khách',
      '/short-term-cash',
      (s.cashPending ?? []).map((c) => ({
        label: c.label,
        sub: [
          c.boxAmount > 0 ? `Trong hộp ${c.boxAmount.toLocaleString('vi-VN')} đ` : '',
          c.changeDue > 0 ? `chưa thối khách ${c.changeDue.toLocaleString('vi-VN')} đ` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        href: '/short-term-cash',
        severity: c.changeDue > 0 ? ('danger' as const) : ('warning' as const),
        facilityId: c.facilityId ?? undefined,
        roomId: c.roomId ?? null,
      })),
    )
  }
  if (can(ctx, 'short_term_guests')) {
    add(
      'short_term_checkout',
      'Khách ngắn hạn tới ngày trả phòng',
      '/short-term-guests',
      (s.shortTermCheckouts ?? [])
        .filter((c) => !c.facilityId || ok('short_term_guests', c.facilityId))
        .sort((a, b) => a.checkOutDate.localeCompare(b.checkOutDate))
        .map((c) => ({
          label: `${c.guestName}${c.roomCode ? ` · phòng ${c.roomCode}` : ''}`,
          sub:
            c.checkOutDate < today
              ? `quá hạn ${-daysBetween(today, c.checkOutDate)} ngày (trả ${formatDateVN(c.checkOutDate)})`
              : `trả phòng hôm nay ${formatDateVN(c.checkOutDate)}`,
          href: `/short-term-guests/${c.stayId}`,
          severity: c.checkOutDate < today ? ('danger' as const) : ('warning' as const),
          facilityId: c.facilityId ?? undefined,
          roomId: c.roomId,
        })),
    )
  }
  if ((s.housekeepingTomorrowUnnotified ?? 0) > 0 && (can(ctx, 'housekeeping') || can(ctx, 'short_term_guests'))) {
    const cnt = s.housekeepingTomorrowUnnotified!
    out.push({
      kind: 'housekeeping_tomorrow',
      title: 'Lịch dọn ngày mai chưa báo khách',
      count: cnt,
      href: '/housekeeping?tab=tomorrow',
      items: [
        {
          label: `${cnt} phòng cần thông báo trước`,
          sub: 'Mở tab Lịch dọn ngày mai để gửi tin nhắn cho khách',
          href: '/housekeeping?tab=tomorrow',
          severity: 'warning',
        },
      ],
    })
  }
  return out
}
