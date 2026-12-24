/** Đường tới đúng ngày công của một bản ghi nghỉ, tăng ca: trang cá nhân không mang mã nhân viên. */
export function dayHref(personal: boolean, { employeeId, day }: { employeeId: string; day: string }): string {
  const month = day.slice(0, 7)
  return personal
    ? `/my-schedule?month=${month}&day=${day}`
    : `/hr/timesheet?month=${month}&employee=${employeeId}&day=${day}`
}
