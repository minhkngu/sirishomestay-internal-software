import { payrollColumnOf, type PayrollColumns } from '../domain/payroll-columns'
import type { EmployeePayroll } from '../domain/payroll'
import { formatDateVN } from '@/domain/dates'
import { signedMoney } from './payroll-row-detail'
import { payrollLineLabel } from './payroll-line-label'
import { payrollLineDetails, summarizeOvertime, summarizeShifts } from './payroll-line-details'

const sections: { key: keyof PayrollColumns | 'other' | 'holiday'; label: string }[] = [
  { key: 'work', label: 'Lương công' },
  { key: 'holiday', label: 'Ngày lễ' },
  { key: 'allowance', label: 'Phụ cấp' },
  { key: 'overtime', label: 'Tăng ca' },
  { key: 'bonus', label: 'Thưởng' },
  { key: 'adjustment', label: 'Điều chỉnh' },
  { key: 'deduction', label: 'Các khoản trừ' },
  { key: 'insurance', label: 'BHXH' },
  { key: 'advance', label: 'Ứng lương' },
  { key: 'reimbursement', label: 'Hoàn chi hộ khách' },
  { key: 'other', label: 'Khoản khác' },
]

/** Xuất phiếu lương cá nhân ngay trên trình duyệt. */
export function createPayrollImage(employee: EmployeePayroll, month: string) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Không thể tạo ảnh bảng lương')
  // Phiếu nằm ngang: mục nhiều dòng chia hai cột để ảnh ngắn lại.
  const width = 1600
  const left = 48
  const right = width - left
  const gap = 80
  const columnWidth = (right - left - gap) / 2
  const wrap = (value: string, maxWidth: number, font = '26px sans-serif') => {
    context.font = font
    const parts: string[] = []
    let current = ''
    for (const word of value.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word
      if (current && context.measureText(next).width > maxWidth) {
        parts.push(current)
        current = word
      } else current = next
    }
    if (current) parts.push(current)
    return parts
  }
  const holidayNotes = [
    ...(employee.lines.some((line) => line.kind === 'holiday' && line.description.endsWith('(lịch chuẩn)'))
      ? ['Không ghi nghỉ thì tính đi làm theo lịch chuẩn, trả thêm theo hệ số.']
      : []),
    ...(employee.holidayLeaveDays ?? []).map((day) => `Nghỉ ngày lễ ${formatDateVN(day)}: không hưởng hệ số.`),
  ]
  const small = '22px sans-serif'
  const toRow = (label: string, amount: number, details: string[], rowWidth: number) => ({
    parts: wrap(label, rowWidth - 180),
    amount,
    details: details.length ? wrap(details.join(' · '), rowWidth, small) : [],
  })
  const rowHeight = (row: ReturnType<typeof toRow>) => Math.max(1, row.parts.length) * 34 + row.details.length * 29 + 14
  const groups = sections
    .map((section) => {
      const lines = employee.lines.filter(
        (line) => (line.kind === 'holiday' ? 'holiday' : (payrollColumnOf(line.kind) ?? 'other')) === section.key,
      )
      // Tăng ca và ca làm nhiều dòng giống nhau nên gộp phần lặp lại lên đầu mục.
      const shifts = lines.filter((line) => line.kind === 'shift')
      const summary =
        section.key === 'overtime' ? summarizeOvertime(lines) : shifts.length ? summarizeShifts(shifts) : null
      const others = section.key === 'overtime' ? [] : lines.filter((line) => line.kind !== 'shift')
      const source = [
        ...others.map((line) => ({
          label: payrollLineLabel(line),
          amount: line.amount,
          details: payrollLineDetails(line, { concise: true }),
        })),
        ...(summary?.rows ?? []).map((row) => ({
          label: row.label,
          amount: row.amount,
          details: row.detail ? [row.detail] : [],
        })),
      ]
      const twoColumns = source.length >= 4
      const rows = source.map((row) =>
        toRow(row.label, row.amount, row.details, twoColumns ? columnWidth : right - left),
      )
      // Đọc hết cột trái rồi sang cột phải, giữ nguyên thứ tự các khoản.
      const half = Math.ceil(rows.length / 2)
      const columns = twoColumns ? [rows.slice(0, half), rows.slice(half)] : [rows]
      const notes = summary?.note
        ? [summary.note]
        : section.key === 'holiday'
          ? holidayNotes.flatMap((note) => wrap(note, right - left, small))
          : []
      return {
        key: section.key,
        label: summary?.duration ? `${section.label} · ${summary.duration}` : section.label,
        notes,
        rows,
        columns,
        rowsHeight: Math.max(...columns.map((column) => column.reduce((sum, row) => sum + rowHeight(row), 0))),
      }
    })
    .filter((group) => group.rows.length > 0 || group.notes.length > 0)
  const warnings = employee.missing.flatMap((item) => wrap(item, right - left, small))
  const height =
    370 +
    (warnings.length ? 55 + warnings.length * 32 : 0) +
    (employee.leaveSummary ? 146 : 0) +
    groups.reduce(
      (sum, group) => sum + 70 + (group.notes.length ? group.notes.length * 31 + 18 : 0) + group.rowsHeight,
      0,
    )
  // Vẽ ở mật độ gấp đôi để chữ trong PNG vẫn sắc nét khi phóng to.
  // Giới hạn chiều cao để các trình duyệt xử lý được phiếu có nhiều dòng.
  const scale = Math.min(2, 16384 / height)
  canvas.width = Math.floor(width * scale)
  canvas.height = Math.floor(height * scale)
  context.scale(scale, scale)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#087450'
  context.fillRect(0, 0, width, 10)
  context.textAlign = 'left'
  context.fillStyle = '#66746e'
  context.font = '600 22px sans-serif'
  context.fillText('SIRIS RESIDENCES', left, 66)
  context.fillStyle = '#17211d'
  context.font = 'bold 40px sans-serif'
  context.fillText('Phiếu lương', left, 126)
  context.fillStyle = '#66746e'
  context.font = '25px sans-serif'
  context.fillText(`Tháng ${month.slice(5)}/${month.slice(0, 4)}`, left, 166)
  context.textAlign = 'right'
  context.fillStyle = '#17211d'
  context.font = '600 27px sans-serif'
  context.fillText(employee.fullName, right, 164, 550)
  context.strokeStyle = '#dfe6e2'
  const rule = (y: number) => {
    context.beginPath()
    context.moveTo(left, y)
    context.lineTo(right, y)
    context.stroke()
  }
  let y = 205
  if (warnings.length) {
    rule(y)
    context.textAlign = 'left'
    context.fillStyle = '#8b3c3c'
    context.font = '600 23px sans-serif'
    context.fillText('Chưa đủ dữ liệu tính lương', left, y + 36)
    context.font = '22px sans-serif'
    warnings.forEach((warning, index) => context.fillText(warning, left, y + 68 + index * 32))
    y += 55 + warnings.length * 32
  }
  if (employee.leaveSummary) {
    const { allowance, actualDays, countedDays } = employee.leaveSummary
    rule(y)
    context.textAlign = 'left'
    context.fillStyle = '#52645c'
    context.font = '600 23px sans-serif'
    context.fillText('Ngày nghỉ', left, y + 39)
    context.fillStyle = '#17211d'
    context.font = '25px sans-serif'
    const allowanceText = allowance === null ? 'Chưa thiết lập' : `${allowance} ngày`
    context.fillText(`Định mức: ${allowanceText}   ·   Nghỉ thực tế: ${actualDays} ngày`, left, y + 74)
    if (countedDays !== actualDays) {
      context.fillStyle = '#66746e'
      context.font = '22px sans-serif'
      context.fillText(`Tính ${countedDays} ngày nghỉ do có ngày không báo trước`, left, y + 105)
      y += 31
    }
    y += 115
  }
  for (const group of groups) {
    rule(y)
    y += 39
    context.textAlign = 'left'
    context.fillStyle = '#52645c'
    context.font = '600 23px sans-serif'
    context.fillText(group.label, left, y)
    if (group.rows.length) {
      context.textAlign = 'right'
      context.fillText(signedMoney(group.rows.reduce((sum, row) => sum + row.amount, 0)), right, y)
    }
    y += 42
    if (group.notes.length) {
      context.textAlign = 'left'
      context.fillStyle = '#66746e'
      context.font = '22px sans-serif'
      group.notes.forEach((note, index) => context.fillText(note, left, y + index * 31))
      y += group.notes.length * 31 + 18
    }
    group.columns.forEach((column, columnIndex) => {
      const x = left + columnIndex * (columnWidth + gap)
      const end = group.columns.length > 1 ? x + columnWidth : right
      let rowY = y
      for (const row of column) {
        context.textAlign = 'left'
        context.font = '26px sans-serif'
        context.fillStyle = '#17211d'
        row.parts.forEach((part, index) => context.fillText(part, x, rowY + index * 34))
        context.textAlign = 'right'
        context.fillStyle = row.amount < 0 ? '#8b3c3c' : '#17211d'
        context.fillText(signedMoney(row.amount), end, rowY)
        const detailY = rowY + Math.max(1, row.parts.length) * 34
        context.textAlign = 'left'
        context.font = small
        context.fillStyle = '#66746e'
        row.details.forEach((detail, index) => context.fillText(detail, x, detailY + index * 29))
        rowY += rowHeight(row)
      }
    })
    y += group.rowsHeight
  }
  rule(y)
  context.textAlign = 'left'
  context.fillStyle = '#17211d'
  context.font = '600 27px sans-serif'
  context.fillText('Còn trả', left, y + 54)
  context.textAlign = 'right'
  context.fillStyle = '#087450'
  context.font = 'bold 34px sans-serif'
  context.fillText(`${signedMoney(employee.payable)} ₫`, right, y + 54)
  return canvas.toDataURL('image/png')
}
