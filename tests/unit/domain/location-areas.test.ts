import { describe, expect, it } from 'vitest'
import { commonAreaOptions, parseLocationValue, roomOrAreaLabel } from '@/domain/location-areas'

describe('vị trí khu chung', () => {
  it('liệt kê vị trí đã khai rồi tới lựa chọn gõ tay', () => {
    expect(commonAreaOptions('f1', ['Tầng 1'])).toEqual([
      { value: 'commonArea:f1:Tầng 1', label: 'Tầng 1' },
      { value: 'common:f1', label: 'Khu chung khác…' },
    ])
    expect(commonAreaOptions('f1', [], 'Khu chung (Hạ tầng)')).toEqual([
      { value: 'common:f1', label: 'Khu chung (Hạ tầng)' },
    ])
  })

  it('tách giá trị ô chọn, giữ nguyên dấu hai chấm trong tên vị trí', () => {
    expect(parseLocationValue('commonArea:f1:Hầm xe: B1')).toEqual({ kind: 'common', id: 'f1', area: 'Hầm xe: B1' })
    expect(parseLocationValue('room:r1')).toEqual({ kind: 'room', id: 'r1', area: '' })
    expect(parseLocationValue('warehouse')).toEqual({ kind: 'warehouse', id: '', area: '' })
  })

  it('ưu tiên phòng, rồi tên vị trí, rồi "Khu chung"', () => {
    expect(roomOrAreaLabel('301', 'Tầng 3')).toBe('Phòng 301')
    expect(roomOrAreaLabel(null, 'Tầng 3')).toBe('Tầng 3')
    expect(roomOrAreaLabel(null, '')).toBe('Khu chung')
  })
})
