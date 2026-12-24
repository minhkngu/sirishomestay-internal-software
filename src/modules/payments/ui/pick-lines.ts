import { samePayee, type Adjustment, type LineType, type Payee, type RefundKind } from '../domain/payment-request'
import type { SourceOption } from '../server/requests/sources'

export type DraftLine = {
  key: string
  type: LineType
  sourceId: string | null
  facilityId: string
  title: string
  amount: string
  purchaseKind: 'deposit' | 'payment'
  /** Lý do hoàn tiền khách; rỗng là chưa chọn (chỉ khoản hoàn tiền khách dùng). */
  refundKind: RefundKind | ''
  /** Mã khoản để gắn ảnh. */
  lineId?: string
  /** Ghi chú riêng của khoản. */
  note: string
  /** Ảnh chọn trong form, tải lên sau khi lưu phiếu. */
  photos: File[]
  /** Số ảnh phiếu đang sửa đã có cho khoản này. */
  savedPhotos: number
  /** Giá ghi ở khoản gốc; null khi không có. */
  sourcePrice: number | null
  reason: string
  /** Ngày phát sinh của khoản gốc (yyyy-mm-dd); khoản nhập tay không có. */
  date?: string | null
  /** Khoản đã có trong phiếu đang sửa. */
  saved?: { index: number; amount: number; adjustment: Adjustment | null }
}

/** Tên các ô bắt buộc của khoản nhập tay còn thiếu; rỗng là đã đủ. */
export function manualLineMissing(line: DraftLine, commonAllowed = false): string[] {
  const missing: string[] = []
  if (line.type === 'manual_refund' && !line.refundKind) missing.push('lý do hoàn tiền')
  if (!line.title.trim()) missing.push(line.type === 'manual_refund' ? 'nội dung hoàn' : 'nội dung chi')
  // Khoản Khác được bỏ trống cơ sở (khoản chung) khi người lập được phép.
  if (!line.facilityId && !(commonAllowed && line.type === 'manual_other')) missing.push('cơ sở')
  if (line.type === 'manual_refund' && !line.photos.length && !line.savedPhotos) missing.push('hình ảnh')
  return missing
}

/**
 * Khoản nhập tay đã điền đủ các ô bắt buộc (nội dung, cơ sở; hoàn tiền khách thêm lý do và ảnh) thì mới thu gọn được,
 * để dòng tóm tắt không che mất ô còn thiếu.
 */
export const manualLineReady = (line: DraftLine, commonAllowed = false) =>
  manualLineMissing(line, commonAllowed).length === 0

export type SourceRow = { key: string; type: LineType; option: SourceOption }

export const sourceRow = (type: LineType, option: SourceOption): SourceRow => ({
  key: `${type}:${option.id}`,
  type,
  option,
})

const lineOf = ({ key, type, option }: SourceRow): DraftLine => ({
  key,
  lineId: crypto.randomUUID(),
  type,
  sourceId: option.id,
  facilityId: option.facilityId ?? '',
  title: option.title,
  amount: option.amount ? String(option.amount) : '',
  purchaseKind: 'payment',
  refundKind: '',
  note: '',
  photos: [],
  savedPhotos: 0,
  sourcePrice: option.amount || null,
  reason: '',
  date: option.date || null,
})

/**
 * Người nhận của phiếu sau khi thêm một khoản: chưa có thì lấy theo khoản đó, cùng người thì điền thêm ô còn trống.
 */
export function mergePayee(current: Payee, next: Payee): Payee {
  if (!next.name) return current
  if (!current.name.trim()) return { ...next }
  if (!samePayee(current.name, next.name)) return current
  return {
    name: current.name,
    phone: current.phone || next.phone,
    bankName: current.bankName || next.bankName,
    bankAccount: current.bankAccount || next.bankAccount,
    bankAccountName: current.bankAccountName || next.bankAccountName,
  }
}

/**
 * Áp lựa chọn trong ô chọn vào đợt: thêm khoản mới tích, bỏ khoản vừa bỏ tích.
 * Khoản đã có giữ nguyên số tiền đã sửa; khoản không nằm trong `rows` không bị đụng tới.
 */
export function applyPicked(lines: DraftLine[], rows: SourceRow[], picked: string[]): DraftLine[] {
  const offered = new Set(rows.map((r) => r.key))
  const kept = lines.filter((l) => !offered.has(l.key) || picked.includes(l.key))
  const present = new Set(kept.map((l) => l.key))
  return [...kept, ...rows.filter((r) => picked.includes(r.key) && !present.has(r.key)).map(lineOf)]
}
