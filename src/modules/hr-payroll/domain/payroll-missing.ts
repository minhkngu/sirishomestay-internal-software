const DATE = / (?:ngày )?(\d{2})\/(\d{2})\/(\d{4})/

export interface MissingGroup {
  label: string
  /** Số ngày bị thiếu; 0 nếu câu không gắn với ngày nào. */
  count: number
  /** Các ngày viết gọn, ví dụ "01–03, 07/12". */
  days: string
}

/** Viết gọn danh sách ngày yyyy-mm-dd đã sắp xếp: ngày liền nhau thành một khoảng, mỗi tháng ghi một lần. */
export function compactDays(days: string[]): string {
  const months = new Map<string, { from: string; to: string }[]>()
  for (const day of days) {
    const month = day.slice(0, 7)
    const ranges = months.get(month) ?? []
    months.set(month, ranges)
    const last = ranges.at(-1)
    if (last && Date.parse(day) - Date.parse(last.to) === 86_400_000) last.to = day
    else ranges.push({ from: day, to: day })
  }
  return [...months]
    .map(([month, ranges]) => {
      const list = ranges.map(({ from, to }) => (from === to ? from.slice(8) : `${from.slice(8)}–${to.slice(8)}`))
      return `${list.join(', ')}/${month.slice(5)}`
    })
    .join('; ')
}

/** Gom các câu thiếu dữ liệu chỉ khác nhau ở ngày (đã đổi sang dd/mm/yyyy) thành một dòng. */
export function groupMissing(reasons: string[]): MissingGroup[] {
  const groups = new Map<string, Set<string>>()
  for (const reason of reasons) {
    const date = DATE.exec(reason)
    const label = date ? reason.replace(DATE, '') : reason
    const days = groups.get(label) ?? new Set<string>()
    groups.set(label, days)
    if (date) days.add(`${date[3]}-${date[2]}-${date[1]}`)
  }
  return [...groups].map(([label, days]) => ({
    label,
    count: days.size,
    days: compactDays([...days].sort()),
  }))
}
