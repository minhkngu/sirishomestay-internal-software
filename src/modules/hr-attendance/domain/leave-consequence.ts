import { formatVND } from '@/domain/money'

/** Tiền phạt chỉ nhận từ kết quả lương đã được kiểm quyền ở server. */
export function leaveConsequence(
  group: string,
  noNotice: boolean,
  penalty: number | null,
  canViewPayroll: boolean,
  kind = 'unpaid_leave',
) {
  if (group === 'housekeeping' && kind === 'paid_leave') return 'Nghỉ có lương · xem bảng lương'
  if (group === 'housekeeping') return `Trừ ${noNotice ? 2 : 1} ngày nghỉ`
  if (!noNotice) return '—'
  if (!canViewPayroll) return 'Cần quyền xem bảng lương'
  return penalty === null ? 'Chưa đủ dữ liệu tính phạt' : `Phạt ${formatVND(penalty)} ₫`
}
