import { describe, expect, it } from 'vitest'
import { validTelegramTags } from '@/domain/telegram-template'

describe('thẻ trong mẫu tin Telegram', () => {
  it('nhận thẻ b, i, u đóng đủ và lồng đúng thứ tự', () => {
    expect(validTelegramTags('<b>đậm</b> và <i><u>nghiêng gạch</u></i>')).toBe(true)
    expect(validTelegramTags('không có thẻ {{nhan_vien}}')).toBe(true)
  })

  it('từ chối thẻ không đóng, đóng sai thứ tự, thẻ lạ và dấu < lẻ', () => {
    expect(validTelegramTags('<b>mở mà không đóng')).toBe(false)
    expect(validTelegramTags('<b><i>sai</b></i>')).toBe(false)
    expect(validTelegramTags('<a href="x">link</a>')).toBe(false)
    expect(validTelegramTags('3 < 5')).toBe(false)
  })
})
