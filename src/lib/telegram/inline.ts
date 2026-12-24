import { diffDays, formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_LABELS } from '@/domain/payment-labels'
import { formatPhoneDisplay } from '@/domain/phone'
import { ROOM_STATUS_LABELS, type RoomStatus } from '@/domain/room-status'
import type { IncidentStatus } from '@/domain/statuses'
import { TENANT_KIND_SHORT_LABELS, type TenantKind } from '@/domain/tenant-kind'

const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  new: 'Mới',
  in_progress: 'Đang xử lý',
  done: 'Hoàn tất',
  cancelled: 'Đã huỷ',
}

const INCIDENT_PRIORITY_LABEL: Record<string, string> = {
  low: 'Thấp',
  normal: 'Bình thường',
  high: 'Cao',
}

export type InlineScope = 'all' | 'contracts' | 'tenants' | 'incidents'

export type TelegramInlineArticle = {
  type: 'article'
  id: string
  title: string
  description: string
  input_message_content: {
    message_text: string
    parse_mode: 'HTML'
  }
  reply_markup?: {
    inline_keyboard: Array<Array<{ text: string; url: string }>>
  }
}

export function parseInlineQuery(raw: string): { scope: InlineScope; q: string } {
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  if (lower === 'hd' || lower.startsWith('hd ')) return { scope: 'contracts', q: trimmed.slice(2).trim() }
  if (lower === 'kh' || lower.startsWith('kh ')) return { scope: 'tenants', q: trimmed.slice(2).trim() }
  if (lower === 'sc' || lower.startsWith('sc ')) return { scope: 'incidents', q: trimmed.slice(2).trim() }
  return { scope: 'all', q: trimmed }
}

export function buildTelegramDeepLink(botUsername: string | null | undefined, startParam: string): string | null {
  const clean = botUsername?.replace(/^@/, '').trim()
  if (!clean) return null
  return `https://t.me/${clean}?startapp=${encodeURIComponent(startParam)}`
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function buttonMarkup(url: string | null, label: string) {
  return url ? { inline_keyboard: [[{ text: label, url }]] } : undefined
}

const SIGN_LABEL: Record<string, string> = {
  signed: 'Đã ký',
  pending: 'Chờ ký',
  draft: 'Nháp',
}

export function formatLeaseInlineResult(
  lease: {
    id: string
    code: string
    roomCode: string
    tenantName: string
    startDate: string
    endDate: string
    signStatus: string
  },
  botUsername: string | null,
): TelegramInlineArticle {
  const sign = SIGN_LABEL[lease.signStatus] ?? lease.signStatus
  const lines = [
    `📄 <b>Hợp đồng ${escapeHtml(lease.code)} · Phòng ${escapeHtml(lease.roomCode)}</b>`,
    `Khách thuê: ${escapeHtml(lease.tenantName)}`,
    `Thời hạn: ${escapeHtml(formatDateVN(lease.startDate))} – ${escapeHtml(formatDateVN(lease.endDate))} · ${escapeHtml(sign)}`,
  ]
  return {
    type: 'article',
    id: `con_${lease.id}`,
    title: `📄 HĐ ${lease.code} · Phòng ${lease.roomCode}`,
    description: `${lease.tenantName} · ${formatDateVN(lease.startDate)} – ${formatDateVN(lease.endDate)}`,
    input_message_content: { message_text: lines.join('\n'), parse_mode: 'HTML' },
    reply_markup: buttonMarkup(buildTelegramDeepLink(botUsername, `con_${lease.id}`), 'Mở hợp đồng trong Siris'),
  }
}

export function formatTenantInlineResult(
  tenant: {
    id: string
    kind: string
    displayName: string
    phone?: string | null
    visaExpiry?: string | null
  },
  botUsername: string | null,
): TelegramInlineArticle {
  const kindLabel = TENANT_KIND_SHORT_LABELS[tenant.kind as TenantKind] ?? tenant.kind
  const phoneText = tenant.phone ? formatPhoneDisplay(tenant.phone) : '—'
  const lines = [
    `👤 <b>${escapeHtml(tenant.displayName)}</b> (${escapeHtml(kindLabel)})`,
    `SĐT: ${escapeHtml(phoneText)}`,
  ]
  if (tenant.visaExpiry) {
    lines.push(`Hạn visa: ${escapeHtml(formatDateVN(tenant.visaExpiry))}`)
  }
  return {
    type: 'article',
    id: `ten_${tenant.id}`,
    title: `👤 ${tenant.displayName}`,
    description: `${kindLabel} · SĐT: ${phoneText}`,
    input_message_content: { message_text: lines.join('\n'), parse_mode: 'HTML' },
    reply_markup: buttonMarkup(buildTelegramDeepLink(botUsername, `ten_${tenant.id}`), 'Mở hồ sơ khách trong Siris'),
  }
}

export function formatIncidentInlineResult(
  incident: {
    id: string
    title: string
    status: string
    priority: string
    roomCode?: string | null
  },
  botUsername: string | null,
): TelegramInlineArticle {
  const statusLabel = INCIDENT_STATUS_LABEL[incident.status as IncidentStatus] ?? incident.status
  const priorityLabel = INCIDENT_PRIORITY_LABEL[incident.priority] ?? incident.priority
  const roomSuffix = incident.roomCode ? ` · Phòng ${incident.roomCode}` : ''
  const lines = [
    `⚠️ <b>${escapeHtml(incident.title)}${escapeHtml(roomSuffix)}</b>`,
    `Trạng thái: ${escapeHtml(statusLabel)} · Mức độ: ${escapeHtml(priorityLabel)}`,
  ]
  return {
    type: 'article',
    id: `inc_${incident.id}`,
    title: `⚠️ ${incident.title}${roomSuffix}`,
    description: `${statusLabel} · ${priorityLabel}`,
    input_message_content: { message_text: lines.join('\n'), parse_mode: 'HTML' },
    reply_markup: buttonMarkup(buildTelegramDeepLink(botUsername, `inc_${incident.id}`), 'Mở sự cố trong Siris'),
  }
}

function truncate(text: string, max: number): string {
  const clean = text.trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function daysRemainingLabel(targetDate: string): string {
  const days = diffDays(todayVN(), targetDate)
  if (days < 0) return `đã quá ${-days} ngày`
  if (days === 0) return 'hôm nay'
  return `còn ${days} ngày`
}

function formatIsoDate(value: string | Date): string {
  const iso = value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10)
  return formatDateVN(iso)
}

const INVOICE_KIND_LABEL: Record<string, string> = {
  monthly: 'Hàng tháng',
  first: 'Kỳ đầu',
  termination: 'Thanh lý',
  manual: 'Phát sinh',
  adhoc: 'Phát sinh',
}

export function formatLeaseDetailCard(lease: {
  code: string
  legacyCode?: string | null
  roomCode: string
  facilityName?: string | null
  tenantName: string
  occupantCount?: number
  occupantNames?: string[]
  startDate: string
  endDate: string
  billingCycleMonths?: number | null
  monthlyRent: number
  depositAmount?: number | null
  signStatus: string
  status: string
  fees?: Array<{
    name: string
    unit: string
    unitPrice: number
    quantity: number
    quantitySource?: string
  }>
  note?: string | null
}): string {
  const sign = SIGN_LABEL[lease.signStatus] ?? lease.signStatus
  const statusText = lease.status === 'active' ? 'Đang hiệu lực' : 'Đã kết thúc'
  const legacySuffix = lease.legacyCode?.trim() ? ` (${escapeHtml(lease.legacyCode.trim())})` : ''
  const occNames = (lease.occupantNames ?? []).map((n) => n.trim()).filter(Boolean)
  const occCount = occNames.length || lease.occupantCount || 0

  const lines: Array<string | null> = [
    `📄 <b>HỢP ĐỒNG ${escapeHtml(lease.code)} · P.${escapeHtml(lease.roomCode)}</b>${legacySuffix}`,
    lease.facilityName ? `🏢 Cơ sở: ${escapeHtml(lease.facilityName)}` : null,
    `👤 Khách thuê: <b>${escapeHtml(lease.tenantName)}</b>`,
    occNames.length > 0
      ? `👥 Người ở cùng (${occCount}): ${occNames.map(escapeHtml).join(', ')}`
      : occCount > 0
        ? `👥 Số người ở: ${occCount} người`
        : null,
    `📅 Thời hạn: ${escapeHtml(formatDateVN(lease.startDate))} → ${escapeHtml(formatDateVN(lease.endDate))} (${escapeHtml(daysRemainingLabel(lease.endDate))})`,
    lease.billingCycleMonths ? `🔁 Chu kỳ thanh toán: ${lease.billingCycleMonths} tháng/lần` : null,
    `💰 Giá thuê: <b>${escapeHtml(formatVND(lease.monthlyRent))}</b>/tháng${lease.depositAmount ? ` · Cọc: ${escapeHtml(formatVND(lease.depositAmount))}` : ''}`,
    `✍️ Trạng thái: ${escapeHtml(statusText)} · ${escapeHtml(sign)}`,
  ]

  const fees = lease.fees ?? []
  if (fees.length > 0) {
    lines.push('')
    lines.push('<b>📋 Biểu phí hợp đồng:</b>')
    const shown = fees.slice(0, 10)
    for (const f of shown) {
      const qtySuffix =
        f.quantity > 1 && f.quantitySource !== 'meter' && f.quantitySource !== 'period_input' ? ` × ${f.quantity}` : ''
      lines.push(`• ${escapeHtml(f.name)}: ${escapeHtml(formatVND(f.unitPrice))}/${escapeHtml(f.unit)}${qtySuffix}`)
    }
    if (fees.length > shown.length) {
      lines.push(`<i>… và +${fees.length - shown.length} phí khác</i>`)
    }
  }

  if (lease.note?.trim()) {
    lines.push(`📝 Ghi chú: ${escapeHtml(truncate(lease.note, 250))}`)
  }

  return lines.filter((l) => l !== null).join('\n')
}

export function formatTenantDetailCard(tenant: {
  kind: string
  displayName: string
  phone?: string | null
  email?: string | null
  dateOfBirth?: string | null
  nationality?: string | null
  visaType?: string | null
  visaExpiry?: string | null
  passportExpiry?: string | null
  companyName?: string | null
  representative?: string | null
  contactPerson?: string | null
  permanentAddress?: string | null
  note?: string | null
  activeRoom?: {
    roomCode: string
    facilityName?: string | null
    leaseCode?: string | null
    endDate?: string | null
    monthlyRent?: number | null
  } | null
}): string {
  const kindLabel = TENANT_KIND_SHORT_LABELS[tenant.kind as TenantKind] ?? tenant.kind
  const phoneText = tenant.phone ? formatPhoneDisplay(tenant.phone) : '—'

  const visaInfo = tenant.visaExpiry
    ? `${tenant.visaType ? `${tenant.visaType} · ` : ''}${formatDateVN(tenant.visaExpiry)} (${daysRemainingLabel(tenant.visaExpiry)})`
    : tenant.visaType || null

  const lines: Array<string | null> = [
    `👤 <b>${escapeHtml(tenant.displayName)}</b> (${escapeHtml(kindLabel)})`,
    tenant.activeRoom
      ? `🏠 Đang ở: <b>P.${escapeHtml(tenant.activeRoom.roomCode)}</b>${tenant.activeRoom.facilityName ? ` · ${escapeHtml(tenant.activeRoom.facilityName)}` : ''}`
      : '🏠 Hiện chưa gắn phòng đang thuê',
    tenant.activeRoom?.leaseCode
      ? `📄 HĐ ${escapeHtml(tenant.activeRoom.leaseCode)}${tenant.activeRoom.monthlyRent != null ? ` · ${escapeHtml(formatVND(tenant.activeRoom.monthlyRent))}/tháng` : ''}${tenant.activeRoom.endDate ? ` · Hết hạn ${escapeHtml(formatDateVN(tenant.activeRoom.endDate))} (${escapeHtml(daysRemainingLabel(tenant.activeRoom.endDate))})` : ''}`
      : null,
    `📞 SĐT: ${escapeHtml(phoneText)}`,
    tenant.email ? `✉️ Email: ${escapeHtml(tenant.email)}` : null,
    tenant.dateOfBirth ? `🎂 Ngày sinh: ${escapeHtml(formatDateVN(tenant.dateOfBirth))}` : null,
    tenant.nationality ? `🌐 Quốc tịch: ${escapeHtml(tenant.nationality)}` : null,
    tenant.kind === 'company' && tenant.representative ? `🏢 Đại diện: ${escapeHtml(tenant.representative)}` : null,
    tenant.kind === 'company' && tenant.contactPerson ? `🤝 Người liên hệ: ${escapeHtml(tenant.contactPerson)}` : null,
    visaInfo ? `🛂 Visa: ${escapeHtml(visaInfo)}` : null,
    tenant.passportExpiry
      ? `📘 Hạn hộ chiếu: ${escapeHtml(formatDateVN(tenant.passportExpiry))} (${escapeHtml(daysRemainingLabel(tenant.passportExpiry))})`
      : null,
    tenant.permanentAddress?.trim() ? `📍 Địa chỉ: ${escapeHtml(truncate(tenant.permanentAddress, 160))}` : null,
    tenant.note?.trim() ? `📝 Ghi chú: ${escapeHtml(truncate(tenant.note, 250))}` : null,
  ]

  return lines.filter((l) => l !== null).join('\n')
}

export function formatIncidentDetailCard(incident: {
  title: string
  description?: string | null
  status: string
  priority: string
  facilityName?: string | null
  roomCode?: string | null
  assigneeName?: string | null
  cost?: number | null
  chargeToTenant?: boolean | null
  createdAt?: string | Date | null
  updatedAt?: string | Date | null
}): string {
  const statusLabel = INCIDENT_STATUS_LABEL[incident.status as IncidentStatus] ?? incident.status
  const priorityLabel = INCIDENT_PRIORITY_LABEL[incident.priority] ?? incident.priority
  const location = [incident.facilityName, incident.roomCode ? `P.${incident.roomCode}` : null]
    .filter(Boolean)
    .join(' · ')
  const createdStr = incident.createdAt ? formatIsoDate(incident.createdAt) : null
  const updatedStr = incident.updatedAt ? formatIsoDate(incident.updatedAt) : null
  const dateLine = createdStr
    ? `🗓 Tạo lúc: ${escapeHtml(createdStr)}${updatedStr && updatedStr !== createdStr ? ` · Cập nhật: ${escapeHtml(updatedStr)}` : ''}`
    : null
  const costLine =
    incident.cost != null
      ? `💵 Chi phí: <b>${escapeHtml(formatVND(incident.cost))}</b>${incident.chargeToTenant ? ' (Tính phí khách thuê)' : ''}`
      : incident.chargeToTenant
        ? '💵 Tính phí khách thuê: Có'
        : null

  const lines: Array<string | null> = [
    `⚠️ <b>SỰ CỐ: ${escapeHtml(incident.title)}</b>`,
    location ? `🏢 Vị trí: ${escapeHtml(location)}` : null,
    `📌 Trạng thái: <b>${escapeHtml(statusLabel)}</b> · Mức độ: ${escapeHtml(priorityLabel)}`,
    `🛠 Người thực hiện: ${escapeHtml(incident.assigneeName || 'Chưa phân công')}`,
    dateLine,
    costLine,
    incident.description?.trim() ? `📝 Mô tả:\n${escapeHtml(truncate(incident.description, 600))}` : null,
  ]

  return lines.filter((l) => l !== null).join('\n')
}

export function formatInvoiceDetailCard(invoice: {
  code: string
  kind?: string | null
  roomCode: string
  facilityName?: string | null
  tenantName: string
  leaseCode?: string | null
  periodStart: string
  periodEnd: string
  issueDate?: string | null
  dueDate?: string | null
  total: number
  paid: number
  stateLabel: string
  note?: string | null
  lines?: Array<{
    description: string
    quantity: number
    unitPrice: number
    amount: number
  }>
  payments?: Array<{
    paidOn: string
    amount: number
    method: string
  }>
}): string {
  const remaining = Math.max(0, invoice.total - invoice.paid)
  const kindLabel = invoice.kind ? (INVOICE_KIND_LABEL[invoice.kind] ?? invoice.kind) : null
  const dueSuffix = invoice.dueDate
    ? ` · Hạn TT: ${formatDateVN(invoice.dueDate)}${remaining > 0 ? ` (${daysRemainingLabel(invoice.dueDate)})` : ''}`
    : ''

  const lines: Array<string | null> = [
    `🧾 <b>HOÁ ĐƠN ${escapeHtml(invoice.code)} · P.${escapeHtml(invoice.roomCode)}</b>${kindLabel ? ` (${escapeHtml(kindLabel)})` : ''}`,
    invoice.facilityName || invoice.leaseCode
      ? `${invoice.facilityName ? `🏢 ${escapeHtml(invoice.facilityName)}` : ''}${invoice.facilityName && invoice.leaseCode ? ' · ' : ''}${invoice.leaseCode ? `📄 HĐ ${escapeHtml(invoice.leaseCode)}` : ''}`
      : null,
    `👤 Khách thuê: <b>${escapeHtml(invoice.tenantName)}</b>`,
    `📅 Kỳ: ${escapeHtml(formatDateVN(invoice.periodStart))} – ${escapeHtml(formatDateVN(invoice.periodEnd))}${invoice.issueDate ? ` · Lập: ${escapeHtml(formatDateVN(invoice.issueDate))}` : ''}${escapeHtml(dueSuffix)}`,
  ]

  const detailLines = invoice.lines ?? []
  if (detailLines.length > 0) {
    lines.push('')
    lines.push('<b>📋 Chi tiết khoản thu:</b>')
    const shown = detailLines.slice(0, 12)
    for (const item of shown) {
      const qtyDetail =
        item.quantity !== 1 && item.unitPrice > 0
          ? ` <i>(${item.quantity} × ${escapeHtml(formatVND(item.unitPrice))})</i>`
          : ''
      lines.push(`• ${escapeHtml(item.description)}: <b>${escapeHtml(formatVND(item.amount))}</b>${qtyDetail}`)
    }
    if (detailLines.length > shown.length) {
      lines.push(`<i>… và +${detailLines.length - shown.length} khoản khác</i>`)
    }
  }

  lines.push('')
  lines.push(
    `💰 Tổng cộng: <b>${escapeHtml(formatVND(invoice.total))}</b> · Đã thu: ${escapeHtml(formatVND(invoice.paid))}`,
  )
  lines.push(remaining > 0 ? `🔴 Còn nợ: <b>${escapeHtml(formatVND(remaining))}</b>` : '✅ Đã thanh toán đủ')
  lines.push(`📌 Trạng thái: <b>${escapeHtml(invoice.stateLabel)}</b>`)

  const pays = invoice.payments ?? []
  if (pays.length > 0) {
    lines.push('')
    lines.push('<b>💳 Lịch sử thanh toán:</b>')
    const recent = pays.slice(-5)
    for (const p of recent) {
      const method = PAYMENT_METHOD_LABELS[p.method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.method
      lines.push(`• ${escapeHtml(formatDateVN(p.paidOn))}: ${escapeHtml(formatVND(p.amount))} (${escapeHtml(method)})`)
    }
    if (pays.length > recent.length) {
      lines.push(`<i>… và ${pays.length - recent.length} lần thanh toán trước đó</i>`)
    }
  }

  if (invoice.note?.trim()) {
    lines.push(`📝 Ghi chú: ${escapeHtml(truncate(invoice.note, 200))}`)
  }

  return lines.filter((l) => l !== null).join('\n')
}

export function formatRoomDetailCard(room: {
  code: string
  facilityName?: string | null
  status: RoomStatus
  floor?: string | null
  roomType?: string | null
  areaM2?: string | number | null
  capacity?: number | null
  beds?: number | null
  baseRent?: number | null
  monthlyRent?: number | null
  leaseCode?: string | null
  tenantName?: string | null
  occupants?: string[]
  leaseStartDate?: string | null
  leaseEndDate?: string | null
  depositBalance?: number | null
  amenities?: string[]
  note?: string | null
}): string {
  const statusLabel = ROOM_STATUS_LABELS[room.status] ?? room.status
  const specs = [
    room.floor ? `Tầng ${room.floor}` : null,
    room.roomType || null,
    room.areaM2 != null && String(room.areaM2).trim() !== '' ? `${room.areaM2} m²` : null,
    room.capacity != null ? `Tối đa ${room.capacity} người` : null,
    room.beds != null ? `${room.beds} giường` : null,
  ].filter((s): s is string => Boolean(s))

  const rentLine =
    room.monthlyRent != null
      ? `💰 Giá HĐ hiện tại: <b>${escapeHtml(formatVND(room.monthlyRent))}</b>/tháng`
      : room.baseRent != null
        ? `💰 Giá niêm yết: ${escapeHtml(formatVND(room.baseRent))}/tháng`
        : null

  const occList = (room.occupants ?? []).map((n) => n.trim()).filter(Boolean)

  const lines: Array<string | null> = [
    `🚪 <b>PHÒNG ${escapeHtml(room.code)}</b>${room.facilityName ? ` · ${escapeHtml(room.facilityName)}` : ''}`,
    `📌 Trạng thái: <b>${escapeHtml(statusLabel)}</b>`,
    specs.length > 0 ? `📐 Thông số: ${escapeHtml(specs.join(' · '))}` : null,
    rentLine,
    room.leaseCode ? `📄 Hợp đồng: <b>${escapeHtml(room.leaseCode)}</b>` : null,
    room.tenantName ? `👤 Khách hiện tại: <b>${escapeHtml(room.tenantName)}</b>` : null,
    occList.length > 0 ? `👥 Người ở cùng (${occList.length}): ${occList.map(escapeHtml).join(', ')}` : null,
    room.leaseEndDate
      ? `📅 Thời hạn HĐ: ${room.leaseStartDate ? `${escapeHtml(formatDateVN(room.leaseStartDate))} → ` : ''}${escapeHtml(formatDateVN(room.leaseEndDate))} (${escapeHtml(daysRemainingLabel(room.leaseEndDate))})`
      : null,
    room.depositBalance != null ? `🏦 Tiền cọc giữ: ${escapeHtml(formatVND(room.depositBalance))}` : null,
    room.amenities && room.amenities.length > 0 ? `🛋 Tiện ích: ${room.amenities.map(escapeHtml).join(', ')}` : null,
    room.note?.trim() ? `📝 Ghi chú: ${escapeHtml(truncate(room.note, 200))}` : null,
  ]

  return lines.filter((l) => l !== null).join('\n')
}
