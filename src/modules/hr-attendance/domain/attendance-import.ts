import { parseFlexibleDate } from '@/domain/dates'
import { removeDiacritics } from '@/domain/text'

/** Một dòng chấm công đã đọc từ Excel, chưa đối chiếu với dữ liệu trong hệ thống. */
export type AttendanceImportRow = {
  /** Số dòng trong file Excel (để báo lỗi). */
  row: number
  employee: string
  day: string
  start: string
  end: string
  note: string | null
}
export type AttendanceImportIssue = { row: number; message: string }

/** Cột của file mẫu: tiêu đề, tên gợi ý (không dấu, chữ thường) và ví dụ. */
export const ATTENDANCE_IMPORT_COLUMNS = [
  {
    key: 'employee',
    title: 'Nhân viên',
    required: true,
    example: 'Nguyễn Văn A',
    aliases: ['nhan vien', 'ho ten', 'ten', 'ten nhan vien'],
  },
  { key: 'day', title: 'Ngày', required: true, example: '03/11/2026', aliases: ['ngay', 'ngay lam', 'ngay cham cong'] },
  {
    key: 'start',
    title: 'Giờ vào',
    required: true,
    example: '08:52',
    aliases: ['gio vao', 'vao', 'check in', 'checkin'],
  },
  { key: 'end', title: 'Giờ ra', required: true, example: '18:02', aliases: ['gio ra', 'ra', 'check out', 'checkout'] },
  { key: 'note', title: 'Ghi chú', required: false, example: '', aliases: ['ghi chu', 'note'] },
] as const

export const MAX_ATTENDANCE_IMPORT_ROWS = 2000

const norm = (value: string) => removeDiacritics(value).toLowerCase().replace(/\s+/g, ' ').trim()

/** Giờ từ ô Excel: "8:52", "08:52:00", "8h52", số phần ngày (0,37) hoặc ô giờ (Date). Trả về "HH:mm". */
export function parseTimeCell(value: unknown): string | null {
  const pad = (n: number) => String(n).padStart(2, '0')
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value >= 1) return null
    const minutes = Math.round(value * 1440)
    return minutes >= 1440 ? null : `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
  }
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2})\s*[:hH]\s*(\d{2})(?::\d{2})?$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  return hours > 23 || minutes > 59 ? null : `${pad(hours)}:${pad(minutes)}`
}

/** Ghép tiêu đề cột trong file với cột của mẫu (không phân biệt dấu, hoa thường). */
export function matchAttendanceHeaders(headers: string[]) {
  const found: Record<string, string> = {}
  for (const column of ATTENDANCE_IMPORT_COLUMNS) {
    const header = headers.find((h) => [norm(column.title), ...column.aliases].includes(norm(h)))
    if (header) found[column.key] = header
  }
  const missing = ATTENDANCE_IMPORT_COLUMNS.filter((c) => c.required && !found[c.key]).map((c) => c.title)
  return { found, missing }
}

/** Đọc các dòng Excel thành dòng chấm công; dòng chưa có giờ vào, giờ ra bị bỏ qua; dòng sai định dạng hoặc trùng nhân viên + ngày trong file bị loại kèm lý do. */
export function parseAttendanceRows(headers: string[], rows: Record<string, unknown>[]) {
  const { found, missing } = matchAttendanceHeaders(headers)
  const items: AttendanceImportRow[] = []
  const issues: AttendanceImportIssue[] = []
  if (missing.length) {
    issues.push({ row: 1, message: `Thiếu cột: ${missing.join(', ')}. Hãy dùng file mẫu.` })
    return { items, issues }
  }
  const seen = new Map<string, number>()
  rows.forEach((raw, index) => {
    const row = typeof raw.__row === 'number' ? raw.__row : index + 2
    const cell = (key: string) => (found[key] ? raw[found[key]] : undefined)
    const employee = String(cell('employee') ?? '').trim()
    // Dòng điền sẵn từ file mẫu mà chưa có giờ vào, giờ ra thì bỏ qua.
    const blank = (value: unknown) => value === undefined || value === null || String(value).trim() === ''
    if (blank(cell('start')) && blank(cell('end'))) return
    if (!employee) return void issues.push({ row, message: 'Nhập tên nhân viên' })
    const day = parseFlexibleDate(cell('day') as string | number | Date | null | undefined)
    if (!day) return void issues.push({ row, message: 'Ngày không hợp lệ (dd/mm/yyyy)' })
    const start = parseTimeCell(cell('start'))
    if (!start) return void issues.push({ row, message: 'Giờ vào không hợp lệ (ví dụ 08:52)' })
    const end = parseTimeCell(cell('end'))
    if (!end) return void issues.push({ row, message: 'Giờ ra không hợp lệ (ví dụ 18:02)' })
    if (start === end) return void issues.push({ row, message: 'Giờ vào và giờ ra không được trùng nhau' })
    const key = `${norm(employee)}|${day}`
    const first = seen.get(key)
    if (first) return void issues.push({ row, message: `Trùng nhân viên và ngày với dòng ${first}` })
    seen.set(key, row)
    const note = String(cell('note') ?? '').trim()
    items.push({ row, employee, day, start, end, note: note || null })
  })
  return { items, issues }
}
