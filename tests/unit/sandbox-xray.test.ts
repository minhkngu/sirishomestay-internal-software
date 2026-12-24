import { describe, expect, it } from 'vitest'
import { can, type AccessContext, type AccessTraceEntry } from '@/domain/access'
import { createXrayStore, withXray, XRAY_MAX_SESSIONS, XRAY_TTL_MS } from '@/modules/platform/server/sandbox/xray'

const entry = (over: Partial<AccessTraceEntry> = {}): AccessTraceEntry => ({
  permission: 'rooms',
  kind: 'do',
  facilityId: 'f1',
  allowed: true,
  reason: 'granted',
  sources: ['Cấp riêng'],
  ...over,
})

describe('kho Soi quyền', () => {
  it('gom các lần kiểm trùng, đếm số lần và giữ lần đánh giá gần nhất', () => {
    const store = createXrayStore()
    store.record('a:b', 'run-1', entry(), 1000)
    store.record('a:b', 'run-2', entry(), 2000)
    expect(store.list('a:b', 2000)).toEqual([{ ...entry(), count: 2, runId: 'run-2', at: 2000 }])
  })

  it('dòng bị chặn đứng đầu; khác cơ sở hay khác thao tác là dòng riêng', () => {
    const store = createXrayStore()
    store.record('a:b', 'r', entry(), 3000)
    store.record('a:b', 'r', entry({ facilityId: 'f2', allowed: false, reason: 'out_of_scope' }), 1000)
    store.record('a:b', 'r', entry({ kind: 'view' }), 2000)
    expect(store.list('a:b', 3000).map((e) => [e.allowed, e.facilityId, e.kind])).toEqual([
      [false, 'f2', 'do'],
      [true, 'f1', 'do'],
      [true, 'f1', 'view'],
    ])
  })

  it('mỗi cặp người thật và người được xem thử là một phiên riêng', () => {
    const store = createXrayStore()
    store.record('admin1:vy', 'r', entry(), 1)
    store.record('admin2:vy', 'r', entry({ permission: 'invoices' }), 1)
    expect(store.list('admin1:vy', 1).map((e) => e.permission)).toEqual(['rooms'])
  })

  it('hết hạn sau 10 phút không có lần kiểm mới', () => {
    const store = createXrayStore()
    store.record('a:b', 'r', entry(), 0)
    expect(store.list('a:b', XRAY_TTL_MS)).toHaveLength(1)
    expect(store.list('a:b', XRAY_TTL_MS + 1)).toEqual([])
  })

  it('quá 20 phiên thì bỏ phiên lâu không dùng nhất', () => {
    const store = createXrayStore()
    for (let i = 0; i < XRAY_MAX_SESSIONS; i++) store.record(`k${i}`, 'r', entry(), i)
    store.record('k0', 'r', entry(), 100)
    store.record('moi', 'r', entry(), 101)
    expect(store.list('k1', 101)).toEqual([])
    expect(store.list('k0', 101)).toHaveLength(1)
    expect(store.list('moi', 101)).toHaveLength(1)
  })
})

describe('gắn Soi quyền vào ngữ cảnh', () => {
  const base: AccessContext = {
    userId: 'vy',
    email: 'v@x.com',
    fullName: 'Vy',
    permissions: new Set(['rooms']),
    facilityIds: new Set(),
    isAdmin: false,
  }

  it('chỉ ghi khi đang xem thử', () => {
    const store = createXrayStore()
    expect(withXray(base, store, 'r')).toBe(base)
    const sandboxed = withXray({ ...base, sandbox: { realUserId: 'admin', realName: 'A' } }, store, 'r')
    can(sandboxed, 'rooms')
    expect(store.list('admin:vy').map((e) => e.permission)).toEqual(['rooms'])
  })
})
