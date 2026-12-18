/** Trạng thái khoản ứng lương: nhân sự chưa chi hoặc đã chi. */
export const ADVANCE_STATUSES = ['pending', 'paid'] as const
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number]

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  pending: 'Chờ chi',
  paid: 'Đã chi',
}
