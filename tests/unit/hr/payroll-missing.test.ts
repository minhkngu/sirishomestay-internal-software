import { describe, expect, it } from 'vitest'
import { groupMissing } from '@/modules/hr-payroll/domain/payroll-missing'

describe('gom dữ liệu lương còn thiếu', () => {
  it('gộp câu chỉ khác ngày và viết gọn khoảng ngày', () => {
    expect(
      groupMissing([
        'Ca ngày 03/12/2026 chưa có chấm công',
        'Ca ngày 01/12/2026 chưa có chấm công',
        'Ca ngày 02/12/2026 chưa có chấm công',
        'Ca ngày 07/12/2026 chưa có chấm công',
      ]),
    ).toEqual([{ label: 'Ca chưa có chấm công', count: 4, days: '01–03, 07/12' }])
  })

  it('tách theo loại thiếu, theo tháng và giữ câu không có ngày', () => {
    expect(
      groupMissing([
        'Thiếu mức lương ngày 30/11/2026',
        'Thiếu mức lương ngày 01/12/2026',
        'Thiếu giờ 05/12/2026',
        'Thiếu lịch chuẩn hoặc mẫu số công chuẩn bằng 0',
      ]),
    ).toEqual([
      { label: 'Thiếu mức lương', count: 2, days: '30/11; 01/12' },
      { label: 'Thiếu giờ', count: 1, days: '05/12' },
      { label: 'Thiếu lịch chuẩn hoặc mẫu số công chuẩn bằng 0', count: 0, days: '' },
    ])
  })
})
