/** Trang Duyệt gộp các đơn có bước duyệt của nhiều module; mỗi module tự dựng mục của mình. Chi tiền không ở đây. */
export const APPROVAL_KINDS = ['payment', 'attendance', 'advance'] as const
export type ApprovalKind = (typeof APPROVAL_KINDS)[number]
export const APPROVAL_KIND_LABELS: Record<ApprovalKind, string> = {
  payment: 'Đề nghị chi',
  attendance: 'Sửa chấm công',
  advance: 'Ứng lương',
}

/** `waiting`: chờ duyệt; `done`: đã duyệt (chi hay chưa xem ở mảng của đơn); `rejected`: bị từ chối. */
export type ApprovalState = 'waiting' | 'done' | 'rejected'

export type ApprovalItem = {
  /** Khoản ứng lương mở chi tiết: mức ứng tối đa tính đến hôm nay; null khi chưa tính được. */
  advanceLimit?: { max: number; earned: number; owed: number } | null
  /** `loại:id`, duy nhất trong trang. */
  key: string
  kind: ApprovalKind
  id: string
  /** Trang xem đơn; mở từ trang Duyệt thì hiện thành popup. */
  href: string
  /** Người xem là người gửi đơn. */
  mine: boolean
  /** Người gửi rút được ngay: đơn của mình và còn chờ duyệt. */
  canWithdraw: boolean
  /** Lý do người gửi nêu (yêu cầu ứng lương). */
  note?: string
  /** Bản ghi gốc để đối chiếu, là liên kết phụ trong popup (khoản ứng trong Bảng lương). */
  recordHref?: string
  /** Mã đơn (vd. YC-0004); rỗng khi loại đơn không có mã. */
  code: string
  /** Thẻ phân loại gắn cạnh mã đơn (phiếu nội bộ). */
  tag?: string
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
  /** Nhãn của trạng thái: "Chờ duyệt", "Đã duyệt", "Từ chối". */
  stateLabel: string
  /** Việc người xem làm được ngay: duyệt đơn đang chờ, hoặc sửa và gửi lại đơn bị từ chối (đơn mình gửi; quản trị viên: mọi đơn). */
  action: 'approve' | 'resubmit' | null
  decidedByName: string
  /** ISO, lúc duyệt hoặc từ chối; null khi chưa có. */
  decidedAt: string | null
  /** Lý do từ chối. */
  reason: string
  /** Số phiên bản của đề nghị chi để duyệt hoặc từ chối đúng bản đang xem; các loại khác không có. */
  revision: number | null
  /** Vì sao người có quyền duyệt không duyệt được đơn này; không có khi không bị khoá. */
  blockedReason?: string
}

export const OWN_REQUEST_REASON = 'Đơn do chính bạn gửi — cần người duyệt khác xử lý'

/** Người duyệt được loại đơn này nhưng đơn do chính họ gửi (quản trị viên tự duyệt được). */
export function ownRequestReason(
  viewer: { userId: string; isAdmin: boolean },
  createdBy: string,
  mayApprove: boolean,
): string | undefined {
  return mayApprove && !viewer.isAdmin && createdBy === viewer.userId ? OWN_REQUEST_REASON : undefined
}

const oldestFirst = (a: ApprovalItem, b: ApprovalItem) => a.createdAt.localeCompare(b.createdAt)
const latestDecidedFirst = (a: ApprovalItem, b: ApprovalItem) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? '')

/**
 * Các góc xem của trang Duyệt: `todo` đang chờ người xem duyệt; `rejected` đơn bị từ chối mà người xem sửa gửi lại được;
 * `sent` đơn mình gửi chưa xong; `watching` đơn người khác đang chờ mà người xem chỉ theo dõi; `history` đã xong hoặc
 * bị từ chối, mới nhất trước (gồm cả đơn đang ở `rejected`). Đơn mình gửi mà tự xử lý được thì có ở cả `todo` và `sent`.
 */
export function approvalViews(items: ApprovalItem[]) {
  const waiting = items.filter((i) => i.state === 'waiting').sort(oldestFirst)
  return {
    todo: waiting.filter((i) => i.action !== null),
    rejected: items.filter((i) => i.action === 'resubmit').sort(latestDecidedFirst),
    sent: waiting.filter((i) => i.mine),
    watching: waiting.filter((i) => i.action === null && !i.mine),
    history: items.filter((i) => i.state !== 'waiting' && i.decidedAt !== null).sort(latestDecidedFirst),
  }
}
