import { payrollColumnOf, type PayrollColumns } from '../domain/payroll-columns'
import type { EmployeePayroll } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'
import { payrollLineLabel } from './payroll-line-label'
import { payrollLineDetails } from './payroll-line-details'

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
  const width = 1000
  context.font = '26px sans-serif'
  const wrap = (value: string, maxWidth: number) => {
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
  const groups = sections.map((section) => ({
    ...section,
    rows: employee.lines.filter((line) => (line.kind === 'holiday' ? 'holiday' : (payrollColumnOf(line.kind) ?? 'other')) === section.key).map((line) => {
      const parts = wrap(payrollLineLabel(line), 610)
      const details = payrollLineDetails(line, { concise: true }).flatMap((detail) => wrap(detail, 850))
      return { parts, amount: line.amount, details }
    }),
  })).filter((group) => group.rows.length > 0 || group.key === 'holiday')
  const warnings = employee.missing.flatMap((item) => wrap(item, 850))
  const height = 370 + (warnings.length ? 55 + warnings.length * 32 : 0) + (employee.leaveSummary ? 146 : 0) + groups.reduce((sum, group) => sum + 70 + (group.rows.length === 0 ? 54 : 0) + group.rows.reduce(
    (rowSum, row) => rowSum + Math.max(1, row.parts.length) * 36 + row.details.length * 31 + 18, 0,
  ), 0)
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
  context.fillText('SIRIS RESIDENCES', 48, 66)
  context.fillStyle = '#17211d'
  context.font = 'bold 40px sans-serif'
  context.fillText('Phiếu lương', 48, 126)
  context.fillStyle = '#66746e'
  context.font = '25px sans-serif'
  context.fillText(`Tháng ${month.slice(5)}/${month.slice(0, 4)}`, 48, 166)
  context.textAlign = 'right'
  context.fillStyle = '#17211d'
  context.font = '600 27px sans-serif'
  context.fillText(employee.fullName, 952, 164, 550)
  context.strokeStyle = '#dfe6e2'
  const rule = (y: number) => {
    context.beginPath()
    context.moveTo(48, y)
    context.lineTo(952, y)
    context.stroke()
  }
  let y = 205
  if (warnings.length) {
    rule(y)
    context.textAlign = 'left'
    context.fillStyle = '#8b3c3c'
    context.font = '600 23px sans-serif'
    context.fillText('Chưa đủ dữ liệu tính lương', 48, y + 36)
    context.font = '22px sans-serif'
    warnings.forEach((warning, index) => context.fillText(warning, 48, y + 68 + index * 32))
    y += 55 + warnings.length * 32
  }
  if (employee.leaveSummary) {
    const { allowance, actualDays, countedDays } = employee.leaveSummary
    rule(y)
    context.textAlign = 'left'
    context.fillStyle = '#52645c'
    context.font = '600 23px sans-serif'
    context.fillText('Ngày nghỉ', 48, y + 39)
    context.fillStyle = '#17211d'
    context.font = '25px sans-serif'
    const allowanceText = allowance === null ? 'Chưa thiết lập' : `${allowance} ngày`
    context.fillText(`Định mức: ${allowanceText}   ·   Nghỉ thực tế: ${actualDays} ngày`, 48, y + 74)
    if (countedDays !== actualDays) {
      context.fillStyle = '#66746e'
      context.font = '22px sans-serif'
      context.fillText(`Tính ${countedDays} ngày nghỉ do có ngày không báo trước`, 48, y + 105)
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
    context.fillText(group.label, 48, y)
    if (group.rows.length) {
      context.textAlign = 'right'
      context.fillText(signedMoney(group.rows.reduce((sum, row) => sum + row.amount, 0)), 952, y)
    }
    y += 42
    if (!group.rows.length) {
      context.textAlign = 'left'
      context.fillStyle = '#66746e'
      context.font = '23px sans-serif'
      context.fillText('Chưa ghi công ngày lễ', 48, y)
      y += 54
    }
    for (const row of group.rows) {
      context.textAlign = 'left'
      context.font = '26px sans-serif'
      context.fillStyle = '#17211d'
      row.parts.forEach((part, index) => context.fillText(part, 48, y + index * 36))
      context.textAlign = 'right'
      context.fillStyle = row.amount < 0 ? '#8b3c3c' : '#17211d'
      context.fillText(signedMoney(row.amount), 952, y)
      y += Math.max(1, row.parts.length) * 36
      if (row.details.length) {
        context.textAlign = 'left'
        context.font = '22px sans-serif'
        context.fillStyle = '#66746e'
        row.details.forEach((detail, index) => context.fillText(detail, 48, y + index * 31))
        y += row.details.length * 31
      }
      y += 18
    }
  }
  rule(y)
  context.textAlign = 'left'
  context.fillStyle = '#17211d'
  context.font = '600 27px sans-serif'
  context.fillText('Còn trả', 48, y + 54)
  context.textAlign = 'right'
  context.fillStyle = '#087450'
  context.font = 'bold 34px sans-serif'
  context.fillText(`${signedMoney(employee.payable)} ₫`, 952, y + 54)
  return canvas.toDataURL('image/png')
}
