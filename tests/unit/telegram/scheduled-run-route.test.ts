import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGetServerEnv = vi.fn()
const mockRun = vi.fn()

vi.mock('@/modules/registrations', () => ({}))
vi.mock('@/lib/env', () => ({ getServerEnv: () => mockGetServerEnv() }))
vi.mock('@/app/api/_lib/run-scheduled-telegram-rules', async () => {
  const actual = await vi.importActual<typeof import('@/app/api/_lib/run-scheduled-telegram-rules')>(
    '@/app/api/_lib/run-scheduled-telegram-rules',
  )
  return { ...actual, runScheduledTelegramRules: (...args: unknown[]) => mockRun(...args) }
})
vi.mock('@/db/client', () => ({ db: {} }))
vi.mock('@/modules/platform', () => ({}))
vi.mock('@/modules/dashboard', () => ({}))

import { POST } from '@/app/api/telegram/scheduled-run/route'
import { bearerMatches } from '@/app/api/_lib/run-scheduled-telegram-rules'

function call(authorization?: string) {
  return POST(
    new Request('https://app.test/api/telegram/scheduled-run', {
      method: 'POST',
      headers: authorization ? { authorization } : {},
    }),
  )
}

describe('POST /api/telegram/scheduled-run', () => {
  beforeEach(() => {
    mockGetServerEnv.mockReset()
    mockRun.mockReset()
    mockRun.mockResolvedValue(undefined)
  })

  it('503 khi chưa cấu hình CRON_SECRET, không gửi tin', async () => {
    mockGetServerEnv.mockReturnValue({ cronSecret: undefined })
    const res = await call('Bearer abc')
    expect(res.status).toBe(503)
    expect(mockRun).not.toHaveBeenCalled()
  })

  it('401 khi thiếu hoặc sai mã, không gửi tin', async () => {
    mockGetServerEnv.mockReturnValue({ cronSecret: 'secret-secret-1234' })
    expect((await call()).status).toBe(401)
    expect((await call('Bearer sai-ma')).status).toBe(401)
    expect(mockRun).not.toHaveBeenCalled()
  })

  it('200 và chạy các tin hẹn giờ khi đúng mã', async () => {
    mockGetServerEnv.mockReturnValue({ cronSecret: 'secret-secret-1234' })
    const res = await call('Bearer secret-secret-1234')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(mockRun).toHaveBeenCalledTimes(1)
  })
})

describe('bearerMatches', () => {
  it('chỉ nhận đúng định dạng Bearer và đúng mã', () => {
    expect(bearerMatches('Bearer abc', 'abc')).toBe(true)
    expect(bearerMatches('Bearer abd', 'abc')).toBe(false)
    expect(bearerMatches('abc', 'abc')).toBe(false)
    expect(bearerMatches('Bearer ', 'abc')).toBe(false)
    expect(bearerMatches(null, 'abc')).toBe(false)
  })
})
