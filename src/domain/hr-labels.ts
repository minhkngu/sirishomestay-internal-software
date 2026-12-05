export const ATTENDANCE_KIND_LABELS: Record<string, string> = {
  shift: 'Công theo ca',
  unpaid_leave: 'Nghỉ không lương',
  paid_leave: 'Nghỉ có lương',
  overtime: 'Tăng ca',
  holiday_work: 'Đi làm lễ',
  variance: 'Lệch giờ',
}
export const NOTICE_OPTIONS = [
  { value: 'yes', label: 'Có báo trước' },
  { value: 'no', label: 'Không báo trước' },
]
/** Nhãn của một bản ghi công: buồng phòng chỉ gọi là "Ngày nghỉ", không chia có lương hay không. */
export function attendanceLabel(record: { kind: string; noNotice?: boolean }, group: string): string {
  const leave = record.kind === 'unpaid_leave' || record.kind === 'paid_leave'
  const label = leave && group === 'housekeeping' ? 'Ngày nghỉ' : (ATTENDANCE_KIND_LABELS[record.kind] ?? record.kind)
  return record.noNotice ? `${label}, không báo trước` : label
}
export const VIOLATION_PENALTY_LABELS: Record<string, string> = {
  level: 'Theo mức',
  actual: 'Theo thực tế',
}
/** Hai bộ phận nhân sự, theo thứ tự hiển thị. */
export const EMPLOYEE_GROUPS = [
  { value: 'housekeeping', label: 'Buồng phòng' },
  { value: 'customer_service', label: 'Chăm sóc khách hàng' },
]
