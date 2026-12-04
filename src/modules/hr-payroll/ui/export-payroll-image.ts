import type { EmployeePayroll } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'

/** Xuất riêng dữ liệu lương của nhân viên đang xem, xử lý ngay trên trình duyệt. */
export function exportPayrollImage(employee: EmployeePayroll, month: string, finalized: boolean) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Không thể tạo ảnh bảng lương')
  const width = 1000
  context.font = '28px sans-serif'
  const rows = employee.lines.map((line) => {
    const words = line.description.split(/\s+/)
    const parts: string[] = []
    let current = ''
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (current && context.measureText(next).width > 590) {
        parts.push(current)
        current = word
      } else current = next
    }
    if (current) parts.push(current)
    return { parts, amount: line.amount }
  })
  canvas.width = width
  canvas.height = 290 + rows.reduce((sum, row) => sum + Math.max(1, row.parts.length) * 42 + 22, 0)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#153c2e'
  context.font = 'bold 38px sans-serif'
  context.fillText('PHIẾU LƯƠNG', 48, 65)
  context.font = '28px sans-serif'
  context.fillStyle = '#222222'
  context.fillText(employee.fullName, 48, 120, 900)
  context.fillStyle = '#666666'
  context.font = '24px sans-serif'
  context.fillText(`Tháng ${month.slice(5)}/${month.slice(0, 4)} · ${finalized ? 'Đã chốt' : 'Bản nháp'}`, 48, 158)
  let y = 210
  context.font = '28px sans-serif'
  for (const row of rows) {
    context.fillStyle = '#222222'
    row.parts.forEach((part, index) => context.fillText(part, 48, y + index * 42))
    context.textAlign = 'right'
    context.fillText(signedMoney(row.amount), 950, y)
    context.textAlign = 'left'
    y += Math.max(1, row.parts.length) * 42 + 22
  }
  context.fillStyle = '#153c2e'
  context.font = 'bold 30px sans-serif'
  context.fillText('Còn trả', 48, y + 22)
  context.textAlign = 'right'
  context.fillText(`${signedMoney(employee.payable)} ₫`, 950, y + 22)
  const link = document.createElement('a')
  link.download = `phieu-luong-${month}-${employee.employeeId}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
