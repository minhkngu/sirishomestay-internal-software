/**
 * Người ứng tiền là một tài khoản, hoặc một hồ sơ nhân viên chưa có tài khoản.
 * Ô chọn mang cả hai trong một giá trị: id tài khoản, hoặc `employee:<id hồ sơ>`.
 */
const EMPLOYEE_PREFIX = 'employee:'

export const staffRef = (userId: string | null | undefined, employeeId: string | null | undefined) =>
  userId ?? (employeeId ? `${EMPLOYEE_PREFIX}${employeeId}` : '')

export function splitStaffRef(value: string): { userId: string | null; employeeId: string | null } {
  return value.startsWith(EMPLOYEE_PREFIX)
    ? { userId: null, employeeId: value.slice(EMPLOYEE_PREFIX.length) }
    : { userId: value || null, employeeId: null }
}
