import { describe, expect, it } from 'vitest'
import { generatePassword } from '@/modules/users/domain/password'
import { passwordInput } from '@/modules/users/server/users/schemas'

describe('passwordInput', () => {
  it('7 ký tự thì báo tối thiểu 8', () => {
    const r = passwordInput.safeParse({ password: '1234567', confirm: '1234567' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toBe('Mật khẩu tối thiểu 8 ký tự')
  })
  it('hai ô khác nhau thì lỗi ở confirm', () => {
    const r = passwordInput.safeParse({ password: '12345678', confirm: '12345679' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0]).toMatchObject({ path: ['confirm'], message: 'Hai mật khẩu không khớp' })
  })
  it('8 ký tự và khớp thì qua', () => {
    expect(passwordInput.safeParse({ password: '12345678', confirm: '12345678' }).success).toBe(true)
  })
})

describe('generatePassword', () => {
  it('dài 12 ký tự và mỗi lần một khác', () => {
    const a = generatePassword()
    expect(a).toHaveLength(12)
    expect(generatePassword()).not.toBe(a)
  })
})
