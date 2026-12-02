import { addDays, VN_TIME_ZONE } from '@/domain/dates'

/** Ranh giới ngày Việt Nam, dùng để giao khoảng đầu đóng cuối mở. */
export function dayBounds(day: string): [Date, Date] {
  // Intl xác định độ lệch để không phụ thuộc múi giờ của máy chủ.
  const midnight = (value: string) => {
    const utc = new Date(`${value}T00:00:00Z`)
    const offset =
      new Intl.DateTimeFormat('en-US', { timeZone: VN_TIME_ZONE, timeZoneName: 'longOffset' })
        .formatToParts(utc)
        .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset)
    const minutes = match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === '+' ? 1 : -1) : 0
    return new Date(utc.getTime() - minutes * 60_000)
  }
  return [midnight(day), midnight(addDays(day, 1))]
}
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd
}

/** Giá trị datetime-local được hiểu theo múi giờ Việt Nam, không theo máy người dùng. */
export function localDateTimeToIso(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) throw new RangeError('Ngày giờ không hợp lệ')
  const [midnight] = dayBounds(match[1])
  return new Date(midnight.getTime() + (Number(match[2]) * 60 + Number(match[3])) * 60000).toISOString()
}

/** Ngược của `localDateTimeToIso`: giá trị cho ô datetime-local theo giờ Việt Nam. */
export function isoToLocalDateTime(value: Date | string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(value))
    .replace(' ', 'T')
}
