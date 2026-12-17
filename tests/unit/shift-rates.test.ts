import { describe, expect, it } from 'vitest'
import { shiftRateList } from '@/modules/hr-attendance/domain/shift-rates'

const templates = [
  { id: 'ngay', name: '09:00~18:00' },
  { id: 'dem', name: '18:00~03:00' },
]

describe('shiftRateList', () => {
  it('trả đơn giá theo thứ tự ca mẫu, bỏ ca không có giá', () => {
    expect(shiftRateList({ dem: '35000', ngay: '44000' }, templates)).toEqual([
      { name: '09:00~18:00', hourlyRate: '44000' },
      { name: '18:00~03:00', hourlyRate: '35000' },
    ])
    expect(shiftRateList({ dem: '35000' }, templates)).toEqual([{ name: '18:00~03:00', hourlyRate: '35000' }])
  })

  it('mọi ca bằng giá mặc định thì không cần hiện theo ca', () => {
    expect(shiftRateList({ ngay: '36000' }, templates, '36000.00')).toEqual([])
  })

  it('có ca khác giá mặc định thì hiện cả mặc định', () => {
    expect(shiftRateList({ dem: '45000' }, templates, '36000.00')).toEqual([
      { name: 'Mặc định', hourlyRate: '36000.00' },
      { name: '18:00~03:00', hourlyRate: '45000' },
    ])
  })

  it('mức không theo ca thì trả danh sách rỗng', () => {
    expect(shiftRateList(null, templates)).toEqual([])
  })
})
