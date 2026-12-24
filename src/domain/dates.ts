import { ValidationError } from './errors'
const pad = (n: number) => String(n).padStart(2, '0')

/** yyyy-mm-dd nếu (y, m, d) là một ngày có thật, ngược lại null. */
function toIso(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Múi giờ hiển thị và tính ngày của cả hệ thống. */
export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh'

/** Ngày hôm nay (yyyy-mm-dd) theo múi giờ Việt Nam. */
export function todayVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Giờ hiện tại (0–23) theo múi giờ Việt Nam. */
/** Ngày (yyyy-mm-dd) của một thời điểm theo giờ Việt Nam; khác `toISOString().slice(0, 10)` (giờ UTC) với mốc 0h–7h sáng. */
export function dayVN(at: Date | string): string {
  return todayVN(typeof at === 'string' ? new Date(at) : at)
}

export function hourVN(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: VN_TIME_ZONE,
      hour: '2-digit',
      hour12: false,
    }).format(now),
  )
}

/** Giờ phút và ngày của một thời điểm theo múi giờ Việt Nam, dạng "14:30 06/12". */
export function formatTimeVN(at: Date | string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(typeof at === 'string' ? new Date(at) : at)
}

/** Hiểu ngày Excel, Date, d/m/yyyy, yyyy-mm-dd → yyyy-mm-dd. Chuỗi có "/" luôn là ngày/tháng/năm. */
export function parseFlexibleDate(input: string | number | Date | null | undefined): string | null {
  if (input === null || input === undefined) return null
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null
    return toIso(input.getUTCFullYear(), input.getUTCMonth() + 1, input.getUTCDate())
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 1) return null
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(input) * 86400000)
    return toIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
  }
  const s = input.trim()
  if (!s) return null
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (m) return toIso(+m[3], +m[2], +m[1])
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return toIso(+m[1], +m[2], +m[3])
  return null
}

/** Tên thứ theo `getUTCDay()`: 0 là Chủ Nhật. */
export const WEEKDAY_NAMES = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'] as const

/** yyyy-mm-dd → dd/mm/yyyy ("" nếu rỗng). */
export function formatDateVN(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** Cộng/trừ tháng, giữ nguyên ngày; tháng đích ngắn hơn thì lấy ngày cuối tháng. */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`
}

const toUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Số ngày từ `a` đến `b` (b − a; âm nếu b trước a). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000)
}

/** Số ngày của tháng 'YYYY-MM'. */
export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/**
 * Thời điểm tạo khi người dùng chọn ngày (ngày báo, ngày giao): đổi sang ngày đó, giữ giờ phút của `base` (giờ Việt Nam).
 * Không cho ngày ở tương lai hay ngày không có thật.
 */
export function backdated(day: string, base: Date, field: string, label: string): Date {
  const fail = (message: string) => new ValidationError(message, { [field]: message })
  if (Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day)
    throw fail(`${label} không hợp lệ`)
  if (day > todayVN()) throw fail(`${label} không được ở tương lai`)
  if (day === todayVN(base)) return base
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(base)
  return new Date(`${day}T${hhmm}:00+07:00`)
}
