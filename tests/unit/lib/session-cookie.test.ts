import { describe, expect, it } from 'vitest'
import { sessionCookieOptions } from '@/lib/supabase/session-cookie'

describe('cookie đăng nhập theo lựa chọn ghi nhớ', () => {
  const options = { path: '/', maxAge: 3600, expires: new Date(0) }

  it('giữ nguyên khi ghi nhớ', () => {
    expect(sessionCookieOptions(options, false)).toEqual(options)
  })

  it('bỏ hạn dùng khi không ghi nhớ', () => {
    expect(sessionCookieOptions(options, true)).toEqual({ path: '/' })
  })

  it('không đụng tới lệnh xoá cookie', () => {
    expect(sessionCookieOptions({ path: '/', maxAge: 0 }, true)).toEqual({ path: '/', maxAge: 0 })
  })
})
