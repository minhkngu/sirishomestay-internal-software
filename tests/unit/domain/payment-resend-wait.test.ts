import { describe, expect, it } from 'vitest'
import { resendAvailableAt } from '@/modules/payments/domain/payment-request'

const now = new Date('2026-12-08T12:00:00Z')
const ago = (action: string, hours: number) => ({ action, createdAt: new Date(now.getTime() - hours * 3_600_000) })

describe('giờ chờ gửi duyệt lại', () => {
  it('vừa gửi hoặc vừa sửa thì phải chờ', () => {
    expect(resendAvailableAt([ago('created', 1)], true, 12, now)).not.toBeNull()
    expect(resendAvailableAt([ago('created', 20), ago('updated', 1)], true, 12, now)).not.toBeNull()
  })

  it('sửa để gửi lại sau khi bị từ chối thì không phải chờ', () => {
    const events = [ago('created', 3), ago('returned', 2), ago('updated', 1)]
    expect(resendAvailableAt(events, true, 12, now)).toBeNull()
  })

  it('đã bấm gửi lại sau đó thì chờ như thường', () => {
    const events = [ago('returned', 3), ago('updated', 2), ago('resent', 1)]
    expect(resendAvailableAt(events, true, 12, now)).toEqual(new Date(now.getTime() + 11 * 3_600_000))
  })
})
