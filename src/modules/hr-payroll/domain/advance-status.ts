/** Trạng thái khoản ứng lương nhân sự ghi trực tiếp: chưa chi hoặc đã chi. Cũng là các trạng thái được tính vào lương. */
export const ADVANCE_STATUSES = ['pending', 'paid'] as const
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number]

/** Trạng thái của yêu cầu do nhân viên gửi, chưa hoặc không thành khoản ứng thật. */
export const ADVANCE_REQUEST_STATUSES = ['requested', 'rejected', 'cancelled'] as const
export type AdvanceRequestStatus = (typeof ADVANCE_REQUEST_STATUSES)[number]
export type AllAdvanceStatus = AdvanceStatus | AdvanceRequestStatus

/** Lương chỉ trừ khoản đã chi; khoản chờ chi chưa đụng tới lương. */
export const DEDUCTED_ADVANCE_STATUS = 'paid'

/** Khoản ứng thật (không phải yêu cầu): được sửa, xoá, đổi trạng thái chi. */
export const COUNTED_ADVANCE_STATUSES = ADVANCE_STATUSES

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  pending: 'Chờ chi',
  paid: 'Đã chi',
}

const ALL_LABELS: Record<AllAdvanceStatus, string> = {
  ...ADVANCE_STATUS_LABELS,
  requested: 'Chờ duyệt',
  rejected: 'Bị từ chối',
  cancelled: 'Đã rút',
}

export const advanceStatusLabel = (status: string): string => ALL_LABELS[status as AllAdvanceStatus] ?? status
