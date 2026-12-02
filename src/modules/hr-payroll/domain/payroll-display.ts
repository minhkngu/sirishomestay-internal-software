import type { PayrollDraft } from './payroll'

/** Chỉ dữ liệu cần thiết cho màn hình bảng lương; không gửi bộ dữ liệu nguồn sang trình duyệt. */
export function toPayrollDisplay(draft: PayrollDraft) {
  const { evidence, ...payroll } = draft
  return {
    payroll,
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
