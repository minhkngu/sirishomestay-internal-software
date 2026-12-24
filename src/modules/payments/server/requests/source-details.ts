import { formatDateVN, todayVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import type { getIncidentPeek } from '@/modules/leasing'
import type { PayableLog } from '@/modules/maintenance'
import { PURCHASE_STATUS_LABELS, type PurchaseItem } from '@/modules/purchasing'
import type { UnreimbursedAdvance } from '@/modules/short-term'

/** Dòng "nhãn: giá trị" hiện khi rê chuột vào khoản; dòng trống bị bỏ. */
export type SourceDetail = [label: string, value: string]

type Person = { name: string; phone: string }

const money = (amount: number) => `${formatVND(amount)} ₫`
const people = (list: Person[]) => list.map((p) => (p.phone ? `${p.name} (${p.phone})` : p.name)).join(', ')
const filled = (rows: SourceDetail[]) => rows.filter(([, value]) => value)

export function logDetails(
  log: PayableLog,
  at: { facility: string; rooms: string; workers: Person[]; contacts: Person[] },
): SourceDetail[] {
  return filled([
    ['Toà', at.facility],
    ['Phòng', at.rooms || 'Cả toà'],
    ['Ngày làm', formatDateVN(log.doneOn)],
    ['Người làm', [log.doneByName, people(at.workers)].filter(Boolean).join(', ')],
    ['Phụ trách', people(at.contacts)],
    ['Chi phí', money(log.cost)],
    ['Ghi chú', log.note],
    ['Về việc này', log.jobNote],
  ])
}

export function purchaseDetails(p: PurchaseItem, facility: string): SourceDetail[] {
  const { deposit, paid, remaining } = p.summary
  return filled([
    ['Toà', facility],
    ['Trạng thái', PURCHASE_STATUS_LABELS[p.status]],
    ['Danh mục', p.categoryName],
    ['Hãng, mẫu', [p.brand, p.model].filter(Boolean).join(' ')],
    ['Số lượng', `${p.quantity} ${p.unit}`.trim()],
    ['Nhà cung cấp', people(p.contacts)],
    ['Giá dự kiến', p.expectedPrice ? money(p.expectedPrice) : ''],
    ['Đã đặt cọc', deposit ? money(deposit) : ''],
    ['Đã thanh toán', paid ? money(paid) : ''],
    ['Còn phải trả', p.expectedPrice ? money(remaining) : ''],
    ['Ngày nhận', p.receivedOn ? formatDateVN(p.receivedOn) : ''],
  ])
}

export function incidentDetails(i: Awaited<ReturnType<typeof getIncidentPeek>>): SourceDetail[] {
  return filled([
    ['Trạng thái', INCIDENT_STATUS_LABELS[i.status as IncidentStatus]],
    ['Mức độ', INCIDENT_PRIORITY_LABELS[i.priority as keyof typeof INCIDENT_PRIORITY_LABELS]],
    ['Toà', i.facilityName ?? ''],
    ['Vị trí', roomOrAreaLabel(i.roomCode, i.locationArea)],
    ['Tài sản', i.assetLabel ?? ''],
    ['Người thực hiện', [i.assigneeName, people(i.contacts)].filter(Boolean).join(', ') || 'Chưa giao'],
    ['Ngày báo', formatDateVN(todayVN(new Date(i.createdAt)))],
    ['Chi phí', i.cost != null ? money(i.cost) : ''],
    ['Đã trả', i.payments.map((p) => `${formatDateVN(p.occurredOn)} · ${money(p.amount)} · ${p.paidBy}`).join('\n')],
    ['Mô tả', i.description],
    ['Sự cố cũ', i.links.map((l) => l.title).join('\n')],
    ['Ảnh', i.photos.length ? `${i.photos.length} ảnh` : ''],
  ])
}

export function advanceDetails(a: UnreimbursedAdvance, at: { facility: string; room: string }): SourceDetail[] {
  return filled([
    ['Người ứng', a.advancerName],
    ['Ngày ứng', formatDateVN(a.occurredOn)],
    ['Số tiền', money(a.amount)],
    ['Toà', at.facility],
    ['Phòng', at.room],
    ['Khoản mục', a.categoryName ?? ''],
    ['Nội dung', a.note],
    ['Người ghi', a.recordedByName ?? ''],
  ])
}
