import type { EmployeePayroll } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'
import { buildPayslip, type PayslipMode } from './payslip-model'

/** Vẽ phiếu lương dạng bảng ngay trên trình duyệt; chỉ gọi khi người dùng yêu cầu xuất ảnh. */
export function createPayrollImage(employee: EmployeePayroll, month: string, mode: PayslipMode = 'full') {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Không thể tạo ảnh bảng lương')
  const { sections, reimbursement, leave, warnings, gross, salaryPayable } = buildPayslip(employee, mode)
  // Bản tổng hợp chỉ có khoản mục và số tiền nên ảnh hẹp hơn, chi tiết nằm dưới tên khoản.
  const compact = mode === 'summary'
  const width = compact ? 900 : 1400
  const left = 40
  const right = width - left
  const pad = 14
  // Ba cột: khoản mục, chi tiết, số tiền.
  const amountWidth = 230
  const labelWidth = 400
  const x1 = left + labelWidth
  const x2 = right - amountWidth
  // Cột số giờ của các ca làm nằm giữa giờ vào–ra và số tiền.
  const x1c = x2 - 190
  const x1b = x1c - 170
  const font = '24px sans-serif'
  const small = '21px sans-serif'
  const lineHeight = 31
  const wrap = (value: string, maxWidth: number, textFont: string) => {
    context.font = textFont
    const parts: string[] = []
    let current = ''
    for (const word of value.split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word
      if (current && context.measureText(next).width > maxWidth) {
        parts.push(current)
        current = word
      } else current = next
    }
    if (current) parts.push(current)
    return parts.length ? parts : ['']
  }

  type Item =
    | { type: 'head'; height: number }
    | { type: 'section'; height: number; label: string[]; notes: string[]; amount: string }
    | {
        type: 'row'
        height: number
        label: string[]
        details: string[]
        range?: string
        duration?: string
        rate?: string
        amount: number
      }
    | { type: 'total'; height: number; label: string; amount: string }
  const items: Item[] = [{ type: 'head', height: 52 }]
  const pushSection = (section: (typeof sections)[number]) => {
    const label = wrap(section.label, x2 - left - pad * 2, '600 24px sans-serif')
    const notes = section.notes.flatMap((note) => wrap(note, x2 - left - pad * 2, small))
    items.push({
      type: 'section',
      height: (label.length + notes.length) * lineHeight + pad * 2,
      label,
      notes,
      amount: signedMoney(section.total),
    })
    for (const row of section.rows) {
      const label = wrap(
        [
          row.label,
          row.holiday && `Ngày lễ ${row.holiday}`,
          row.night && 'Ca đêm',
          row.late && `Đi trễ ${row.late} phút`,
          row.early && `Về sớm ${row.early} phút`,
        ]
          .filter(Boolean)
          .join(' · '),
        (compact ? x2 - left : labelWidth) - pad * 2,
        font,
      )
      const details = row.details ? wrap(row.details, x2 - (compact ? left : x1) - pad * 2, small) : []
      const range = row.range !== undefined ? wrap(row.range, x1b - x1 - pad * 2, small) : null
      items.push({
        type: 'row',
        height:
          (compact ? label.length + details.length : Math.max(label.length, range ? range.length : details.length)) *
            lineHeight +
          pad * 2,
        label,
        details: range ?? details,
        ...(range && { range: row.range, duration: row.duration ?? '', rate: row.rate ?? '' }),
        amount: row.amount,
      })
    }
  }
  sections.forEach(pushSection)
  if (!compact || gross !== salaryPayable)
    items.push({ type: 'section', height: 52, label: ['Tổng lương'], notes: [], amount: signedMoney(gross) })
  items.push({
    type: 'total',
    height: 68,
    label: reimbursement ? 'Lương còn trả' : 'Còn trả',
    amount: `${signedMoney(salaryPayable)} ₫`,
  })
  if (reimbursement) {
    pushSection(reimbursement)
    items.push({
      type: 'total',
      height: 68,
      label: 'Tổng thực chuyển (lương + hoàn chi hộ)',
      amount: `${signedMoney(employee.payable)} ₫`,
    })
  }

  const noteLines = [
    ...warnings.flatMap((item) => wrap(`Chưa đủ dữ liệu tính lương: ${item}`, right - left, small)),
    ...leave.flatMap((item) => wrap(item, right - left, small)),
  ]
  const headerHeight = 190
  const notesHeight = noteLines.length ? noteLines.length * lineHeight + 24 : 0
  const height = headerHeight + notesHeight + items.reduce((sum, item) => sum + item.height, 0) + 40
  // Vẽ ở mật độ gấp đôi cho chữ sắc nét; giới hạn chiều cao để trình duyệt xử lý được.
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
  context.font = '600 21px sans-serif'
  context.fillText('SIRIS RESIDENCES', left, 62)
  context.fillStyle = '#17211d'
  context.font = 'bold 38px sans-serif'
  context.fillText('Phiếu lương', left, 116)
  context.fillStyle = '#66746e'
  context.font = '24px sans-serif'
  context.fillText(`Tháng ${month.slice(5)}/${month.slice(0, 4)}`, left, 154)
  context.textAlign = 'right'
  context.fillStyle = '#17211d'
  context.font = '600 27px sans-serif'
  context.fillText(employee.fullName, right, 152, 550)

  let y = headerHeight
  if (noteLines.length) {
    context.textAlign = 'left'
    context.font = small
    context.fillStyle = '#66746e'
    noteLines.forEach((line, index) => context.fillText(line, left, y + 8 + (index + 1) * lineHeight - 8))
    y += notesHeight
  }

  const border = '#d5ddd9'
  const cellBox = (top: number, h: number, fill?: string) => {
    if (fill) {
      context.fillStyle = fill
      context.fillRect(left, top, right - left, h)
    }
    context.strokeStyle = border
    context.lineWidth = 1
    context.strokeRect(left + 0.5, top + 0.5, right - left, h)
  }
  const verticals = (top: number, h: number, columns: number[]) => {
    context.strokeStyle = border
    for (const x of columns) {
      context.beginPath()
      context.moveTo(x + 0.5, top)
      context.lineTo(x + 0.5, top + h)
      context.stroke()
    }
  }
  const text = (lines: string[], x: number, top: number, color: string, textFont: string) => {
    context.textAlign = 'left'
    context.fillStyle = color
    context.font = textFont
    lines.forEach((line, index) => context.fillText(line, x + pad, top + pad + 22 + index * lineHeight))
  }
  const money = (value: string, top: number, color: string, textFont: string) => {
    context.textAlign = 'right'
    context.fillStyle = color
    context.font = textFont
    context.fillText(value, right - pad, top + pad + 22)
  }

  for (const item of items) {
    if (item.type === 'head') {
      cellBox(y, item.height, '#edf2ef')
      verticals(y, item.height, compact ? [x2] : [x1, x1b, x1c, x2])
      const base = y + 33
      context.font = '600 22px sans-serif'
      context.fillStyle = '#52645c'
      context.textAlign = 'left'
      context.fillText('Khoản mục', left + pad, base)
      if (!compact) {
        context.fillText('Giờ vào – ra / chi tiết', x1 + pad, base)
        context.fillText('Số giờ', x1b + pad, base)
        context.fillText('Đơn giá (₫/giờ)', x1c + pad, base)
      }
      context.textAlign = 'right'
      context.fillText('Số tiền (₫)', right - pad, base)
    } else if (item.type === 'section') {
      cellBox(y, item.height, '#f4f7f5')
      verticals(y, item.height, [x2])
      text(item.label, left, y, '#17211d', '600 24px sans-serif')
      text(item.notes, left, y + item.label.length * lineHeight, '#66746e', small)
      money(item.amount, y, '#17211d', '600 24px sans-serif')
    } else if (item.type === 'row') {
      cellBox(y, item.height)
      verticals(y, item.height, compact ? [x2] : item.range !== undefined ? [x1, x1b, x1c, x2] : [x1, x2])
      text(item.label, left, y, '#17211d', font)
      if (compact) text(item.details, left, y + item.label.length * lineHeight, '#66746e', small)
      else text(item.details, x1, y, '#66746e', small)
      if (item.duration !== undefined) text([item.duration], x1b, y, '#66746e', small)
      if (item.rate !== undefined) text([item.rate], x1c, y, '#66746e', small)
      money(signedMoney(item.amount), y, item.amount < 0 ? '#8b3c3c' : '#17211d', font)
    } else {
      cellBox(y, item.height, '#e3f3ec')
      verticals(y, item.height, [x2])
      context.textAlign = 'left'
      context.fillStyle = '#17211d'
      context.font = '600 27px sans-serif'
      context.fillText(item.label, left + pad, y + 44)
      context.textAlign = 'right'
      context.fillStyle = '#087450'
      context.font = 'bold 32px sans-serif'
      context.fillText(item.amount, right - pad, y + 44)
    }
    y += item.height
  }
  return canvas.toDataURL('image/png')
}

/** Xuất ảnh khi người dùng bấm: dựng ảnh rồi tải về, không dựng sẵn lúc xem. */
export function downloadPayrollImage(
  employee: EmployeePayroll,
  month: string,
  fileName: string,
  mode: PayslipMode = 'full',
) {
  const link = document.createElement('a')
  link.href = createPayrollImage(employee, month, mode)
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
}
