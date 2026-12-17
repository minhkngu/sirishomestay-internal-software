import { describe, expect, it } from 'vitest'
import { parseAttendanceRows, parseTimeCell } from '@/modules/hr-attendance/domain/attendance-import'

const headers = ['Nhân viên', 'Ngày', 'Giờ vào', 'Giờ ra', 'Ghi chú']

describe('đọc giờ từ ô Excel', () => {
  it('hiểu chuỗi, số phần ngày và ô giờ', () => {
    expect(parseTimeCell('8:52')).toBe('08:52')
    expect(parseTimeCell('08:52:30')).toBe('08:52')
    expect(parseTimeCell('18h02')).toBe('18:02')
    expect(parseTimeCell(0.375)).toBe('09:00')
    expect(parseTimeCell(new Date(Date.UTC(1899, 11, 30, 17, 57)))).toBe('17:57')
    expect(parseTimeCell('25:00')).toBeNull()
    expect(parseTimeCell('abc')).toBeNull()
    expect(parseTimeCell(1)).toBeNull()
  })
})

describe('đọc dòng chấm công', () => {
  it('đọc dòng hợp lệ, nhận cột không dấu', () => {
    const { items, issues } = parseAttendanceRows(
      ['nhan vien', 'ngay', 'gio vao', 'gio ra'],
      [{ __row: 2, 'nhan vien': ' Bảo ', ngay: '03/11/2026', 'gio vao': '8:52', 'gio ra': '18:02' }],
    )
    expect(issues).toEqual([])
    expect(items).toEqual([{ row: 2, employee: 'Bảo', day: '2026-11-03', start: '08:52', end: '18:02', note: null }])
  })
  it('báo lỗi từng dòng và dòng trùng nhân viên + ngày', () => {
    const { items, issues } = parseAttendanceRows(headers, [
      { __row: 2, 'Nhân viên': 'Bảo', Ngày: '03/11/2026', 'Giờ vào': '08:00', 'Giờ ra': '17:00' },
      { __row: 3, 'Nhân viên': 'bảo', Ngày: '03/11/2026', 'Giờ vào': '08:00', 'Giờ ra': '17:00' },
      { __row: 4, 'Nhân viên': 'Hân', Ngày: 'x', 'Giờ vào': '08:00', 'Giờ ra': '17:00' },
      { __row: 5, 'Nhân viên': 'Hân', Ngày: '04/11/2026', 'Giờ vào': '08:00', 'Giờ ra': '08:00' },
    ])
    expect(items).toHaveLength(1)
    expect(issues.map((i) => i.row)).toEqual([3, 4, 5])
  })
  it('thiếu cột bắt buộc thì không đọc dòng nào', () => {
    const { items, issues } = parseAttendanceRows(['Nhân viên', 'Ngày'], [{ __row: 2, 'Nhân viên': 'Bảo' }])
    expect(items).toEqual([])
    expect(issues[0].message).toContain('Giờ vào')
  })
  it('bỏ qua dòng điền sẵn chưa có giờ vào, giờ ra', () => {
    const { items, issues } = parseAttendanceRows(headers, [
      { __row: 2, 'Nhân viên': 'Bảo', Ngày: '01/12/2026', 'Giờ vào': '', 'Giờ ra': '' },
      { __row: 3, 'Nhân viên': 'Bảo', Ngày: '02/12/2026', 'Giờ vào': '09:00', 'Giờ ra': '18:00' },
      { __row: 4, 'Nhân viên': 'Bảo', Ngày: '03/12/2026', 'Giờ vào': '09:00', 'Giờ ra': '' },
    ])
    expect(items.map((i) => i.row)).toEqual([3])
    expect(issues.map((i) => i.row)).toEqual([4])
  })
})
