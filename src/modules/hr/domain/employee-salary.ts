/** Mức lương đang áp dụng của một nhân viên, do trang truyền vào (module `hr` không đọc bảng mức lương). */
export type EmployeeSalary = {
  effectiveDate: string
  hourlyRate: string | null
  monthlySalary: string | null
  overtimeRate: string | null
  fixedAllowance: string | null
  allowanceNote: string
  /** Từng khoản phụ cấp; mức cũ chỉ có tổng và ghi chú nên để trống. */
  fixedAllowances: { name: string; amount: string }[]
  /** Chỉ có khi giá theo ca khác nhau; trang đổi mã ca sang tên trước khi truyền vào. */
  shiftRates?: { name: string; hourlyRate: string }[]
}

/** Mức mới nhất đã tới ngày áp dụng; chưa mức nào tới ngày thì lấy mức sắp áp dụng gần nhất. */
export function currentSalary<T extends { effectiveDate: string }>(terms: T[], today: string): T | undefined {
  const sorted = [...terms].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  return sorted.filter((term) => term.effectiveDate <= today).at(-1) ?? sorted[0]
}
