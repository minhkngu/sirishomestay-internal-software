import { describe, expect, it } from 'vitest'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'

const UUID = '11111111-1111-4111-8111-111111111111'

describe('resolveTelegramStartParam', () => {
  it('ánh xạ đúng các prefix hợp lệ', () => {
    expect(resolveTelegramStartParam(`inc_${UUID}`)).toBe(`/incidents/${UUID}`)
    expect(resolveTelegramStartParam(`inv_${UUID}`)).toBe(`/invoices/${UUID}`)
    expect(resolveTelegramStartParam(`con_${UUID}`)).toBe(`/contracts/${UUID}`)
    expect(resolveTelegramStartParam(`room_${UUID}`)).toBe(`/rooms/${UUID}`)
    expect(resolveTelegramStartParam(`ten_${UUID}`)).toBe(`/tenants/${UUID}`)
    expect(resolveTelegramStartParam(`pay_${UUID}`)).toBe(`/payments/${UUID}`)
    expect(resolveTelegramStartParam(`ac_${UUID}`)).toBe(`/hr/corrections/${UUID}`)
    expect(resolveTelegramStartParam(`ad_${UUID}`)).toBe(`/approvals?focus=${UUID}`)
    expect(resolveTelegramStartParam('ad_khong-phai-uuid')).toBe('/')
    expect(resolveTelegramStartParam('meters')).toBe('/meters')
    expect(resolveTelegramStartParam('home')).toBe('/')
    expect(resolveTelegramStartParam('tasks')).toBe('/tasks')
  })

  it('chặn open redirect, path traversal và tham số sai định dạng về /', () => {
    expect(resolveTelegramStartParam('//evil.com')).toBe('/')
    expect(resolveTelegramStartParam('../users')).toBe('/')
    expect(resolveTelegramStartParam('inc_123')).toBe('/')
    expect(resolveTelegramStartParam('inc_not-a-uuid')).toBe('/')
    expect(resolveTelegramStartParam('')).toBe('/')
    expect(resolveTelegramStartParam(null)).toBe('/')
    expect(resolveTelegramStartParam(undefined)).toBe('/')
  })
})
