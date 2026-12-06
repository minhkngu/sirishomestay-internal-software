import { formatDateVN } from '@/domain/dates'
import { payrollColumnOf, type PayrollColumns } from '../domain/payroll-columns'
import type { EmployeePayroll } from '../domain/payroll'
import { payrollLineLabel } from './payroll-line-label'
import { payrollLineDetails, summarizeOvertime, summarizeShifts } from './payroll-line-details'

const sections: { key: keyof PayrollColumns | 'other'; label: string }[] = [
  { key: 'work', label: 'Lương công' },
  { key: 'allowance', label: 'Phụ cấp' },
  { key: 'overtime', label: 'Tăng ca' },
  { key: 'bonus', label: 'Thưởng' },
  { key: 'adjustment', label: 'Điều chỉnh' },
  { key: 'deduction', label: 'Các khoản trừ' },
  { key: 'insurance', label: 'BHXH' },
  { key: 'advance', label: 'Ứng lương' },
  { key: 'reimbursement', label: 'Hoàn tiền chi hộ (không tính vào lương)' },
  { key: 'other', label: 'Khoản khác' },
]

export type PayslipRow = {
  label: string
  details: string
  amount: number
  night?: boolean
  /** Ca làm: giờ vào–ra và số giờ nằm ở hai cột riêng. */
  range?: string
  duration?: string
  /** Đơn giá giờ của ca (đã định dạng). */
  rate?: string
  /** Số phút đi trễ, về sớm so với ca dự kiến (0 nếu đúng giờ). */
  late?: number
  early?: number
  /** Ca làm ngày lễ: hệ số, ví dụ "×2". */
  holiday?: string
}
export type PayslipSection = { key: string; label: string; total: number; notes: string[]; rows: PayslipRow[] }

/** Dữ liệu phiếu lương dạng bảng: dùng chung cho bảng trên màn hình và ảnh xuất ra. */
export type PayslipMode = 'full' | 'summary'

/** Bản đầy đủ liệt kê từng ca; bản tổng hợp chỉ ghi tổng mỗi mục (ngắn gọn để gửi nhân viên). */
export function buildPayslip(employee: EmployeePayroll, mode: PayslipMode = 'full') {
  const holidayNotes = [
    ...(employee.lines.some((line) => line.kind === 'holiday' && line.description.endsWith('(lịch chuẩn)'))
      ? ['Không ghi nghỉ thì tính đi làm theo lịch chuẩn, trả thêm theo hệ số.']
      : []),
    ...(employee.holidayLeaveDays ?? []).map((day) => `Nghỉ ngày lễ ${formatDateVN(day)}: không hưởng hệ số.`),
  ]
  const result: PayslipSection[] = sections.map((section) => {
    const lines = employee.lines.filter((line) => (payrollColumnOf(line.kind) ?? 'other') === section.key)
    // Tăng ca và ca làm nhiều dòng giống nhau nên gộp phần lặp lại lên đầu mục.
    // Ca làm ngày lễ nằm cùng các ca khác, chỉ gắn nhãn hệ số.
    const isShift = (line: (typeof lines)[number]) =>
      line.kind === 'shift' || (line.kind === 'holiday' && !!line.actualStart)
    const shifts = lines.filter(isShift)
    const summary =
      section.key === 'overtime' ? summarizeOvertime(lines) : shifts.length ? summarizeShifts(shifts) : null
    const others = section.key === 'overtime' ? [] : lines.filter((line) => !isShift(line))
    const rows: PayslipRow[] = [
      ...others.map((line) => ({
        label: payrollLineLabel(line),
        details: payrollLineDetails(line, { concise: true }).join(' · '),
        amount: line.amount,
      })),
      ...(summary?.rows ?? []).map((row) => {
        const shift = row as {
          title?: string
          shiftRange?: string
          shiftDuration?: string
          shiftRate?: string
          holiday?: string
          night?: boolean
          late?: number
          early?: number
        }
        const structured = Boolean(shift.title && shift.shiftRange)
        return {
          label: structured ? shift.title! : row.label,
          details: row.detail ?? '',
          amount: row.amount,
          night: shift.night,
          ...(structured && {
            range: shift.shiftRange,
            duration: shift.shiftDuration ?? '',
            rate: shift.shiftRate ?? '',
            holiday: shift.holiday ?? '',
            late: shift.late ?? 0,
            early: shift.early ?? 0,
          }),
        }
      }),
    ]
    if (mode === 'summary' && ['work', 'overtime'].includes(section.key)) rows.length = 0
    const lineTotal = lines.reduce((sum, line) => sum + line.amount, 0)
    const notes = summary?.note ? [summary.note] : section.key === 'work' ? holidayNotes : []
    return {
      key: section.key,
      label: summary?.duration ? `${section.label} · ${summary.duration}` : section.label,
      total: lineTotal,
      notes,
      rows,
    }
  })
  const leave = employee.leaveSummary
    ? [
        `Định mức: ${employee.leaveSummary.allowance === null ? 'Chưa thiết lập' : `${employee.leaveSummary.allowance} ngày`}   ·   Nghỉ thực tế: ${employee.leaveSummary.actualDays} ngày`,
        ...(employee.leaveSummary.countedDays !== employee.leaveSummary.actualDays
          ? [`Tính ${employee.leaveSummary.countedDays} ngày nghỉ do có ngày không báo trước`]
          : []),
      ]
    : []
  // Hoàn tiền chi hộ là tiền nhân viên ứng ra, không phải lương: tách khỏi các mục lương và tổng lương.
  const reimbursement = result.find((section) => section.key === 'reimbursement' && section.rows.length > 0) ?? null
  const salary = result.filter((section) => section.key !== 'reimbursement')
  return {
    sections: salary,
    reimbursement,
    leave,
    warnings: employee.missing,
    gross: employee.gross,
    salaryPayable: employee.payable - (reimbursement?.total ?? 0),
    payable: employee.payable,
  }
}
