import { formatDateVN, todayVN } from '@/domain/dates'
import type { PayrollDraft } from './payroll'

/** Đổi mã ca, mã công thành ngày và đổi yyyy-mm-dd thành dd/mm/yyyy trong câu để đọc. */
function readableText(text: string, evidence: PayrollDraft['evidence']): string {
  const days = new Map<string, string>([
    ...(evidence?.attendance ?? []).map((item): [string, string] => [item.id, item.day]),
    ...(evidence?.shifts ?? []).map((item): [string, string] => [item.id, todayVN(new Date(item.startsAt))]),
  ])
  let result = text
  for (const [id, day] of days) result = result.replaceAll(id, `ngày ${day}`)
  return result.replace(/\d{4}-\d{2}-\d{2}/g, (day) => formatDateVN(day))
}

/** Chỉ dữ liệu cần thiết cho màn hình bảng lương; không gửi bộ dữ liệu nguồn sang trình duyệt. */
export function toPayrollDisplay(draft: PayrollDraft) {
  const { evidence, ...payroll } = draft
  const readable = (text: string) => readableText(text, evidence)
  return {
    payroll: {
      ...payroll,
      missing: payroll.missing.map(readable),
      employees: payroll.employees.map((employee) => ({
        ...employee,
        missing: employee.missing.map(readable),
        lines: employee.lines.map((line) => {
          // Kỳ chốt cũ chưa lưu đơn giá trên dòng: đọc đúng phiên bản mức lương đã chụp khi chốt.
          const term =
            line.kind === 'overtime' && line.effectiveDate
              ? evidence?.terms.find(
                  (item) => item.employeeId === employee.employeeId && item.effectiveDate === line.effectiveDate,
                )
              : undefined
          const hourlyRate =
            line.hourlyRate ?? (term && term.monthlySalary === null ? term.hourlyRate : undefined) ?? undefined
          const attendance = evidence?.attendance.find(
            (item) => item.id === line.sourceId && item.employeeId === employee.employeeId && item.kind === 'shift',
          )
          const actual =
            attendance?.actualStart && attendance.actualEnd
              ? {
                  actualStart: new Date(attendance.actualStart).toISOString(),
                  actualEnd: new Date(attendance.actualEnd).toISOString(),
                  ...(attendance.plannedStart &&
                    attendance.plannedEnd && {
                      plannedStart: new Date(attendance.plannedStart).toISOString(),
                      plannedEnd: new Date(attendance.plannedEnd).toISOString(),
                    }),
                }
              : {}
          const adjustment = ['violation', 'allowance', 'bonus'].includes(line.kind)
            ? evidence?.adjustments.find((item) => item.id === line.sourceId && item.employeeId === employee.employeeId)
            : undefined
          return {
            ...line,
            ...actual,
            ...(adjustment && { day: adjustment.day }),
            ...(hourlyRate !== undefined && { hourlyRate }),
            description: readable(line.description),
          }
        }),
      })),
    },
    advances: (evidence?.advances ?? [])
      .filter((advance) => advance.startMonth <= draft.month && advance.paidOn.slice(0, 7) <= draft.month)
      .map(({ id, employeeId, paidOn, remaining }) => ({
        id,
        employeeId,
        paidOn,
        remaining,
      })),
    violations: (evidence?.adjustments ?? [])
      .filter((item) => item.kind === 'violation' && item.day.startsWith(draft.month))
      .map(({ id, ruleAmountSnapshot }) => ({ id, ruleAmountSnapshot })),
  }
}
