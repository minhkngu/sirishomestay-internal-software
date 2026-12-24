import type { StatusTone } from '@/components/status-chip'
import type { ApprovalKind, ApprovalState } from '@/domain/approvals'
import { formatDateVN, formatTimeVN, todayVN } from '@/domain/dates'

export const STATE_TONES: Record<ApprovalState, StatusTone> = { waiting: 'warn', done: 'ok', rejected: 'danger' }

/** Giờ trong ngày 00:00 là mốc thay cho ngày không rõ giờ (khoản ứng cũ): chỉ hiện ngày. */
export const dateText = (iso: string) => {
  const at = new Date(iso)
  return formatTimeVN(at).startsWith('00:00 ') ? formatDateVN(todayVN(at)) : formatTimeVN(at)
}

export const KIND_TONES: Record<ApprovalKind, StatusTone> = { payment: 'blue', attendance: 'violet', advance: 'pink' }
