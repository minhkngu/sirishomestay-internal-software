/** Trang Duyệt gộp các đơn có bước duyệt hoặc chờ chi của nhiều module; mỗi module tự dựng mục của mình. */
export const APPROVAL_KINDS = ['payment', 'attendance', 'advance'] as const
export type ApprovalKind = (typeof APPROVAL_KINDS)[number]
export const APPROVAL_KIND_LABELS: Record<ApprovalKind, string> = {
  payment: 'Đề nghị chi',
  attendance: 'Sửa chấm công',
  advance: 'Ứng lương',
}

/**
 * `waiting`: chưa có quyết định cuối (chờ duyệt, hoặc đã duyệt và chờ chi);
 * `done`: đã duyệt hoặc đã chi xong; `rejected`: bị từ chối.
 */
export type ApprovalState = 'waiting' | 'done' | 'rejected'

export type ApprovalItem = {
  /** `loại:id`, duy nhất trong trang. */
  key: string
  kind: ApprovalKind
  id: string
  /** Trang xử lý của đơn. */
  href: string
  /** Mã đơn (vd. YC-0004); rỗng khi loại đơn không có mã. */
  code: string
  /** Nội dung đơn, không kèm mã. */
  title: string
  /** Tên cơ sở liên quan, cách nhau dấu phẩy; rỗng khi không theo cơ sở. */
  places: string
  /** Thông tin thêm của đơn: người nhận, hình thức, lý do… */
  detail: string
  /** Số tiền (₫); null khi đơn không có tiền. */
  amount: number | null
  requesterName: string
  /** ISO, lúc gửi. */
  createdAt: string
  state: ApprovalState
  /** Nhãn chi tiết của trạng thái, vd. "Chờ duyệt", "Chờ chi", "Đã chi". */
  stateLabel: string
  /** Việc người xem làm được ngay với đơn đang chờ; null khi không có. */
  action: 'approve' | 'pay' | null
  decidedByName: string
  /** ISO, lúc quyết định gần nhất (duyệt, từ chối, chi); null khi chưa có. */
  decidedAt: string | null
  /** Lý do từ chối. */
  reason: string
  /** Số phiên bản của đề nghị chi để duyệt hoặc từ chối đúng bản đang xem; các loại khác không có. */
  revision: number | null
}

/** Đơn chờ xử lý: đơn người xem làm được ngay lên trước, rồi theo ngày gửi cũ nhất. */
export function waitingOf(items: ApprovalItem[]): ApprovalItem[] {
  return items
    .filter((i) => i.state === 'waiting')
    .sort((a, b) => Number(b.action !== null) - Number(a.action !== null) || a.createdAt.localeCompare(b.createdAt))
}

/** Lịch sử: đơn đã xong hoặc bị từ chối, theo lúc quyết định, mới nhất trước. */
export function historyOf(items: ApprovalItem[]): ApprovalItem[] {
  return items
    .filter((i) => i.state !== 'waiting' && i.decidedAt !== null)
    .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))
}
