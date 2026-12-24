import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGetServerEnv = vi.fn()
const mockFindUser = vi.fn()
const mockLoadCtx = vi.fn()
const mockRename = vi.fn()
const mockUpsertGroup = vi.fn()
const mockListLeases = vi.fn()
const mockGetLease = vi.fn()
const mockListLeaseOccupants = vi.fn()
const mockSearchTenants = vi.fn()
const mockListIncidents = vi.fn()
const mockListInvoices = vi.fn()
const mockGetInvoiceDetail = vi.fn()
const mockListRoomsWithStatus = vi.fn()
const mockGetRoomDetail = vi.fn()
const mockGetIncident = vi.fn()
const mockGetTenant = vi.fn()
const mockListFacilities = vi.fn()
const mockRoomCodesByIds = vi.fn()
const mockUserNamesByIds = vi.fn()
const mockFetch = vi.fn()

vi.mock('@/modules/registrations', () => ({}))
vi.mock('@/db/client', () => ({ db: {} }))
vi.mock('@/lib/env', () => ({ getServerEnv: () => mockGetServerEnv() }))
vi.mock('@/modules/platform', () => ({
  findUserByTelegramId: (...args: unknown[]) => mockFindUser(...args),
  loadAccessContext: (...args: unknown[]) => mockLoadCtx(...args),
  upsertTelegramGroupFromWebhook: (...args: unknown[]) => mockUpsertGroup(...args),
  migrateTelegramChat: vi.fn(),
  renameTelegramDestinations: (...args: unknown[]) => mockRename(...args),
}))
vi.mock('@/modules/facilities', () => ({
  listFacilities: (...args: unknown[]) => mockListFacilities(...args),
  roomCodesByIds: (...args: unknown[]) => mockRoomCodesByIds(...args),
}))
vi.mock('@/modules/users', () => ({
  userNamesByIds: (...args: unknown[]) => mockUserNamesByIds(...args),
}))
vi.mock('@/modules/leasing', () => ({
  INVOICE_STATUS_LABELS: { unpaid: 'Chưa thu', paid: 'Đã thu đủ' },
  listLeases: (...args: unknown[]) => mockListLeases(...args),
  getLease: (...args: unknown[]) => mockGetLease(...args),
  listLeaseOccupants: (...args: unknown[]) => mockListLeaseOccupants(...args),
  listIncidents: (...args: unknown[]) => mockListIncidents(...args),
  incidentAssigneeNames: vi.fn(async () => new Map()),
  listInvoices: (...args: unknown[]) => mockListInvoices(...args),
  getInvoiceDetail: (...args: unknown[]) => mockGetInvoiceDetail(...args),
  listRoomsWithStatus: (...args: unknown[]) => mockListRoomsWithStatus(...args),
  getRoomDetail: (...args: unknown[]) => mockGetRoomDetail(...args),
  getIncident: (...args: unknown[]) => mockGetIncident(...args),
}))
vi.mock('@/modules/hr-attendance', () => ({
  CORRECTION_CALLBACK_PREFIX: 'ac:',
  handleCorrectionCallback: vi.fn(),
  handleCorrectionReply: vi.fn(async () => null),
}))
vi.mock('@/modules/hr-payroll', () => ({
  ADVANCE_CALLBACK_PREFIX: 'ad:',
  handleAdvanceCallback: vi.fn(),
  handleAdvanceReply: vi.fn(async () => null),
}))
vi.mock('@/modules/payments', () => ({
  PAYMENT_CALLBACK_PREFIX: 'pr:',
  handlePaymentCallback: vi.fn(),
  handlePaymentReply: vi.fn(async () => null),
}))
vi.mock('@/modules/tenants', () => ({
  searchTenants: (...args: unknown[]) => mockSearchTenants(...args),
  getTenant: (...args: unknown[]) => mockGetTenant(...args),
  displayName: (t: { fullName?: string }) => t.fullName ?? 'Khách',
}))

describe('POST /api/telegram/webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', mockFetch)
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    mockGetServerEnv.mockReturnValue({
      telegramBotToken: 'bot-token',
      telegramBotUsername: 'siris_test_bot',
      telegramWebhookSecret: 'secret-123',
      storageDriver: 'memory',
    })
  })

  it('trả 503 (fail-closed) khi thiếu TELEGRAM_WEBHOOK_SECRET', async () => {
    mockGetServerEnv.mockReturnValue({
      telegramBotToken: 'bot-token',
      telegramBotUsername: 'siris_test_bot',
      telegramWebhookSecret: undefined,
      storageDriver: 'memory',
    })
    const { POST } = await import('@/app/api/telegram/webhook/route')
    const req = new Request('https://siris.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
    const res = await POST(req)
    expect(res.status).toBe(503)
  })

  it('trả 401 khi sai secret token', async () => {
    const { POST } = await import('@/app/api/telegram/webhook/route')
    const req = new Request('https://siris.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong' },
      body: JSON.stringify({}),
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('trả danh sách rỗng + nút liên kết khi user chưa liên kết', async () => {
    mockFindUser.mockResolvedValue(null)
    const { POST } = await import('@/app/api/telegram/webhook/route')
    const req = new Request('https://siris.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
      body: JSON.stringify({ inline_query: { id: 'iq-1', from: { id: 999 }, query: '302' } }),
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    const body = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(body.results).toEqual([])
    expect(body.is_personal).toBe(true)
    expect(body.button.text).toContain('liên kết')
  })

  it('trả kết quả lọc theo quyền của nhân viên với is_personal: true', async () => {
    mockFindUser.mockResolvedValue({ id: 'u-1', isActive: true })
    mockLoadCtx.mockResolvedValue({
      userId: 'u-1',
      email: 'a@siris.vn',
      fullName: 'An',
      permissions: new Set(['contracts', 'tenants', 'incidents']),
      facilityIds: new Set(['f-1']),
      isAdmin: false,
    })
    mockListLeases.mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        code: 'HD-302',
        roomCode: '302',
        tenantName: 'An',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        signStatus: 'signed',
        status: 'active',
        legacyCode: null,
      },
    ])
    mockSearchTenants.mockResolvedValue([
      {
        id: '22222222-2222-4222-8222-222222222222',
        kind: 'vietnamese',
        fullName: 'Nguyễn Văn An',
        phone: '0901234567',
        visaExpiry: null,
      },
    ])
    mockListIncidents.mockResolvedValue([
      {
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Hỏng khoá phòng 302',
        description: '',
        status: 'open',
        priority: 'high',
      },
    ])

    const { POST } = await import('@/app/api/telegram/webhook/route')
    const req = new Request('https://siris.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
      body: JSON.stringify({ inline_query: { id: 'iq-2', from: { id: 1001 }, query: '' } }),
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    const body = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(body.is_personal).toBe(true)
    expect(body.results).toHaveLength(3)
    expect(body.results.map((r: { id: string }) => r.id)).toEqual([
      'con_11111111-1111-4111-8111-111111111111',
      'ten_22222222-2222-4222-8222-222222222222',
      'inc_33333333-3333-4333-8333-333333333333',
    ])
  })

  it('/menu gửi bảng nút chọn Hợp đồng, Khách hàng, Sự cố', async () => {
    const { POST } = await import('@/app/api/telegram/webhook/route')
    const req = new Request('https://siris.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
      body: JSON.stringify({ message: { chat: { id: 555, type: 'private' }, text: '/menu' } }),
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    expect(mockFetch.mock.calls[0][0]).toContain('/sendMessage')
    const body = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(body.reply_markup.inline_keyboard[0][0].callback_data).toBe('f:c')
  })

  it('callback_query f:c -> hiện danh sách toà và r:c:<facId>:0 -> hiện danh sách phòng', async () => {
    mockFindUser.mockResolvedValue({ id: 'u-1', isActive: true })
    mockLoadCtx.mockResolvedValue({
      userId: 'u-1',
      email: 'a@siris.vn',
      fullName: 'An',
      permissions: new Set(['contracts', 'tenants']),
      facilityIds: new Set(['fac-1', 'fac-2']),
      isAdmin: false,
    })
    mockListFacilities.mockResolvedValue([
      { id: 'fac-1', name: 'Thảo Điền' },
      { id: 'fac-2', name: 'Bình Thạnh' },
    ])
    mockListLeases.mockResolvedValue([])

    const { POST } = await import('@/app/api/telegram/webhook/route')
    const res1 = await POST(
      new Request('https://siris.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-1',
            from: { id: 1001 },
            data: 'f:c',
            message: { message_id: 10, chat: { id: 555 } },
          },
        }),
      }),
    )
    expect(res1.status).toBe(200)
    const editBody1 = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(editBody1.reply_markup.inline_keyboard[0][0].callback_data).toBe('r:c:fac-1:0:a')

    vi.clearAllMocks()
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    mockListFacilities.mockResolvedValue([
      { id: 'fac-1', name: 'Thảo Điền' },
      { id: 'fac-2', name: 'Bình Thạnh' },
    ])
    mockListLeases.mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        facilityId: 'fac-1',
        tenantId: '22222222-2222-4222-8222-222222222222',
        roomCode: '302',
        code: 'HD-302',
        tenantName: 'An',
        occupantCount: 2,
        monthlyRent: 8000000,
        depositAmount: 8000000,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        signStatus: 'signed',
        status: 'active',
      },
    ])

    const res2 = await POST(
      new Request('https://siris.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-2',
            from: { id: 1001 },
            data: 'r:c:fac-1:0:a',
            message: { message_id: 10, chat: { id: 555 } },
          },
        }),
      }),
    )
    expect(res2.status).toBe(200)
    const editBody2 = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(editBody2.reply_markup.inline_keyboard[1][0]).toEqual({
      text: 'P.302',
      callback_data: 'v:c:11111111-1111-4111-8111-111111111111',
    })

    mockGetLease.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      facilityId: 'fac-1',
      tenantId: '22222222-2222-4222-8222-222222222222',
      roomCode: '302',
      code: 'HD-302',
      legacyCode: 'OLD-302',
      tenantName: 'An',
      occupantCount: 2,
      occupantIds: ['occ-1'],
      billingCycleMonths: 1,
      monthlyRent: 8000000,
      depositAmount: 8000000,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      signStatus: 'signed',
      status: 'active',
      note: 'Khách giữ xe máy',
      fees: [{ name: 'Điện', unit: 'kWh', unitPrice: 3800, quantity: 1, quantitySource: 'meter' }],
      terms: {
        billingCycleMonths: 1,
        roomId: 'room-1',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 8000000,
        depositAmount: 8000000,
        fees: [],
        occupantIds: ['occ-1'],
      },
    })
    mockListLeaseOccupants.mockResolvedValue([{ id: 'occ-1', name: 'Bình' }])

    const res3 = await POST(
      new Request('https://siris.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-3',
            from: { id: 1001 },
            data: 'v:c:11111111-1111-4111-8111-111111111111',
            message: { message_id: 10, chat: { id: 555 } },
          },
        }),
      }),
    )
    expect(res3.status).toBe(200)
    const editBody3 = JSON.parse((mockFetch.mock.calls[2][1] as { body: string }).body)
    expect(editBody3.text).toContain('HỢP ĐỒNG HD-302')
    expect(editBody3.text).toContain('8.000.000')
    expect(editBody3.text).toContain('Bình')
    expect(editBody3.text).toContain('Điện')
  })

  it('/connect trong group của admin có quyền settings lưu nhóm và trả lời đúng topic', async () => {
    mockFindUser.mockResolvedValue({ id: 'u-admin', isActive: true })
    mockLoadCtx.mockResolvedValue({
      userId: 'u-admin',
      email: 'admin@siris.vn',
      fullName: 'Admin',
      permissions: new Set(['settings']),
      facilityIds: new Set(),
      isAdmin: true,
    })
    mockUpsertGroup.mockResolvedValue({ id: 'grp-1', title: 'Đội Kỹ Thuật › Kỹ thuật', messageThreadId: 12 })

    const { POST } = await import('@/app/api/telegram/webhook/route')
    const res = await POST(
      new Request('https://siris.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
        body: JSON.stringify({
          message: {
            from: { id: 777 },
            chat: { id: -100123456, type: 'supergroup', title: 'Đội Kỹ Thuật' },
            message_thread_id: 12,
            is_topic_message: true,
            reply_to_message: { forum_topic_created: { name: 'Kỹ thuật' } },
            text: '/connect',
          },
        }),
      }),
    )
    expect(res.status).toBe(200)
    expect(mockUpsertGroup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chatId: '-100123456', messageThreadId: 12, title: 'Đội Kỹ Thuật › Kỹ thuật' }),
    )
    const body = JSON.parse((mockFetch.mock.calls[0][1] as { body: string }).body)
    expect(body.message_thread_id).toBe(12)
    expect(body.text).toContain('Đã kết nối Topic Kỹ thuật · Đội Kỹ Thuật')
  })

  it('đổi tên topic thì cập nhật tên đã lưu', async () => {
    const { POST } = await import('@/app/api/telegram/webhook/route')
    const res = await POST(
      new Request('https://siris.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-123' },
        body: JSON.stringify({
          message: {
            chat: { id: -100123456, type: 'supergroup', title: 'Vận hành' },
            message_thread_id: 12,
            is_topic_message: true,
            forum_topic_edited: { name: 'Bảo trì' },
          },
        }),
      }),
    )
    expect(res.status).toBe(200)
    expect(mockRename).toHaveBeenCalledWith(expect.anything(), '-100123456', {
      chatName: undefined,
      topic: { threadId: 12, name: 'Bảo trì' },
    })
  })
})
