import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11'

const mockFindUser = vi.fn()
const mockSyncUsername = vi.fn()
const mockGenerateLink = vi.fn()
const mockVerifyOtp = vi.fn()
const mockGetServerEnv = vi.fn()

vi.mock('@/modules/registrations', () => ({}))
vi.mock('@/db/client', () => ({ db: {} }))
vi.mock('@/modules/platform', () => ({
  findUserByTelegramId: (...args: unknown[]) => mockFindUser(...args),
  syncTelegramUsername: (...args: unknown[]) => mockSyncUsername(...args),
  loadAccessContext: vi.fn(),
  linkTelegramAccount: vi.fn(),
}))
vi.mock('@/lib/supabase/auth-user', () => ({
  readUserId: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/lib/env', () => ({
  getServerEnv: () => mockGetServerEnv(),
}))
vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: () => ({
    auth: { admin: { generateLink: (...args: unknown[]) => mockGenerateLink(...args) } },
  }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args) },
  }),
}))

function signInitData(params: Record<string, string>): string {
  const entries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b))
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n')
  const secretKey = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
  const hash = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
  const search = new URLSearchParams(params)
  search.set('hash', hash)
  return search.toString()
}

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/auth/telegram', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/auth/telegram', () => {
  const nowSec = Math.floor(Date.now() / 1000)
  const validInitData = () =>
    signInitData({
      auth_date: String(nowSec - 10),
      start_param: 'inc_11111111-1111-4111-8111-111111111111',
      user: JSON.stringify({ id: 777888, username: 'nv_test', first_name: 'Test' }),
    })

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetServerEnv.mockReturnValue({
      telegramBotToken: BOT_TOKEN,
      supabaseServiceRoleKey: 'service-role-key',
      storageDriver: 'memory',
    })
  })

  it('trả 401 khi thiếu hoặc sai initData', async () => {
    const { POST } = await import('@/app/api/auth/telegram/route')
    const res = await POST(makeRequest({ initData: 'bad' }))
    expect(res.status).toBe(401)
  })

  it('trả 200 unlinked khi chưa có tài khoản Siris liên kết', async () => {
    mockFindUser.mockResolvedValue(null)
    const { POST } = await import('@/app/api/auth/telegram/route')
    const res = await POST(makeRequest({ initData: validInitData() }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      status: 'unlinked',
      telegramUser: { id: '777888', username: 'nv_test', firstName: 'Test' },
    })
  })

  it('trả 403 disabled khi tài khoản bị khoá và không cấp phiên', async () => {
    mockFindUser.mockResolvedValue({
      id: 'u-1',
      email: 'a@siris.vn',
      fullName: 'A',
      isActive: false,
      telegramUsername: 'nv_test',
    })
    const { POST } = await import('@/app/api/auth/telegram/route')
    const res = await POST(makeRequest({ initData: validInitData() }))
    expect(res.status).toBe(403)
    expect(mockGenerateLink).not.toHaveBeenCalled()
  })

  it('trả 500 khi thiếu SUPABASE_SERVICE_ROLE_KEY', async () => {
    mockGetServerEnv.mockReturnValue({
      telegramBotToken: BOT_TOKEN,
      supabaseServiceRoleKey: undefined,
      storageDriver: 'memory',
    })
    mockFindUser.mockResolvedValue({
      id: 'u-1',
      email: 'a@siris.vn',
      fullName: 'A',
      isActive: true,
      telegramUsername: 'nv_test',
    })
    const { POST } = await import('@/app/api/auth/telegram/route')
    const res = await POST(makeRequest({ initData: validInitData() }))
    expect(res.status).toBe(500)
  })

  it('trả 200 authenticated kèm redirectTo và cấp phiên Supabase khi hợp lệ', async () => {
    mockFindUser.mockResolvedValue({
      id: 'u-1',
      email: 'a@siris.vn',
      fullName: 'A',
      isActive: true,
      telegramUsername: 'old_name',
    })
    mockGenerateLink.mockResolvedValue({ data: { properties: { hashed_token: 'hash-tok' } }, error: null })
    mockVerifyOtp.mockResolvedValue({ data: { session: {} }, error: null })

    const { POST } = await import('@/app/api/auth/telegram/route')
    const res = await POST(makeRequest({ initData: validInitData() }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      status: 'authenticated',
      redirectTo: '/incidents/11111111-1111-4111-8111-111111111111',
    })
    expect(mockSyncUsername).toHaveBeenCalledWith({}, 'u-1', 'nv_test')
    expect(mockGenerateLink).toHaveBeenCalledWith({ type: 'magiclink', email: 'a@siris.vn' })
    expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'hash-tok', type: 'magiclink' })
  })
})
