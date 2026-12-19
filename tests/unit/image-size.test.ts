import { describe, expect, it } from 'vitest'
import { fitWithin } from '@/lib/image-size'

describe('fitWithin', () => {
  it('thu nhỏ ảnh ngang về cạnh dài 1600', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
  })

  it('thu nhỏ ảnh dọc về cạnh dài 1600', () => {
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 })
  })

  it('giữ nguyên ảnh nhỏ hơn giới hạn, không phóng to', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
  })

  it('ảnh rất lớn vẫn ra kích thước hợp lệ', () => {
    expect(fitWithin(16000, 12000, 300)).toEqual({ width: 300, height: 225 })
  })

  it('kích thước lỗi không cho ra 0', () => {
    expect(fitWithin(0, 0, 1600)).toEqual({ width: 1, height: 1 })
  })
})
