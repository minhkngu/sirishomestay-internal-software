import { describe, expect, it } from 'vitest'
import type { AccessContext } from '@/domain/access'
import {
  canBeLump,
  canSeeRequest,
  isLump,
  lumpFacilityIdOf,
  lumpRoomIdOf,
  noticeLines,
  requestTotal,
  requestTotalBeforeAdjustment,
  type RequestData,
  type RequestLine,
  type RequestRule,
} from '@/modules/payments/domain/payment-request'

const payee = { name: 'Anh Năm', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }
const line = (over: Partial<RequestLine> = {}): RequestLine => ({
  type: 'incident',
  sourceId: null,
  facilityId: null,
  roomId: null,
  title: 'Sự cố 1',
  amount: 0,
  purchaseKind: null,
  payee,
  ...over,
})
const ctx = (over: Partial<AccessContext> = {}): AccessContext => ({
  userId: 'viewer',
  email: 'v@x.com',
  fullName: 'V',
  permissions: new Set(['payments']),
  facilityIds: new Set(['a']),
  facilityCount: 2,
  isAdmin: false,
  ...over,
})
const rule = (data: RequestData, over: Partial<RequestRule> = {}): RequestRule => ({
  status: 'pending',
  createdBy: 'creator',
  data,
  ...over,
})

describe('phiếu chỉ có tổng', () => {
  it('isLump đúng khi phiếu có tổng', () => {
    expect(isLump({ lines: [line()], lumpSum: 4_500_000 })).toBe(true)
    expect(isLump({ lines: [line({ amount: 1 })] })).toBe(false)
  })

  it.each([
    ['incident', true],
    ['maintenance', true],
    ['manual_repair', true],
    ['manual_other', true],
    ['purchase', false],
    ['advance', false],
    ['manual_advance', false],
    ['manual_refund', false],
  ] as const)('canBeLump(%s) = %s', (type, expected) => {
    expect(canBeLump(type)).toBe(expected)
  })

  it('cơ sở của dòng Thu chi: chung khi mọi khoản cùng một cơ sở, ngược lại để trống', () => {
    expect(lumpFacilityIdOf([line({ facilityId: 'a' }), line({ facilityId: 'a' })])).toBe('a')
    expect(lumpFacilityIdOf([line({ facilityId: 'a' }), line({ facilityId: 'b' })])).toBeNull()
    expect(lumpFacilityIdOf([line({ facilityId: 'a' }), line({ facilityId: null })])).toBeNull()
    expect(lumpFacilityIdOf([line()])).toBeNull()
  })

  it('phòng chỉ ghi khi mọi khoản cùng một phòng', () => {
    expect(lumpRoomIdOf([line({ roomId: 'r1' }), line({ roomId: 'r1' })])).toBe('r1')
    expect(lumpRoomIdOf([line({ roomId: 'r1' }), line({ roomId: 'r2' })])).toBeNull()
    expect(lumpRoomIdOf([line({ roomId: 'r1' }), line({ roomId: null })])).toBeNull()
  })

  it('tổng phiếu và tổng trước điều chỉnh lấy từ tổng, không cộng khoản bằng 0', () => {
    const adjustment = { from: 5_000_000, reason: 'Thợ giảm giá', byName: 'Lan', at: '2026-12-22T00:00:00Z' }
    const data: RequestData = { lines: [line(), line()], lumpSum: 4_500_000, lumpAdjustment: adjustment }
    expect(requestTotal(data)).toBe(4_500_000)
    expect(requestTotalBeforeAdjustment(data)).toBe(5_000_000)
    expect(requestTotalBeforeAdjustment({ lines: [line()], lumpSum: 4_500_000 })).toBe(4_500_000)
  })

  it('phiếu nhập từng khoản vẫn cộng các khoản', () => {
    const data: RequestData = { lines: [line({ amount: 100 }), line({ amount: 250 })] }
    expect(requestTotal(data)).toBe(350)
    expect(requestTotalBeforeAdjustment(data)).toBe(350)
  })

  it('tin Telegram của phiếu chỉ tổng không có dòng tiền từng khoản', () => {
    expect(noticeLines([line({ title: 'Sự cố 1' })], 5, true)).not.toContain('💰')
    expect(noticeLines([line({ title: 'Sự cố 1', amount: 10 })], 5)).toContain('💰')
  })
})

describe('quyền xem phiếu chung', () => {
  const lump = (over: Partial<RequestRule> = {}) => rule({ lines: [line()], lumpSum: 1_000_000 }, over)

  it('phiếu chỉ tổng không khoản nào có cơ sở: quản trị viên, người lập, người xem tất cả toà thấy', () => {
    expect(canSeeRequest(ctx({ isAdmin: true }), lump())).toBe(true)
    expect(canSeeRequest(ctx({ userId: 'creator' }), lump())).toBe(true)
    expect(canSeeRequest(ctx({ facilityIds: new Set(['a', 'b']) }), lump())).toBe(true)
  })

  it('phiếu chỉ tổng không khoản nào có cơ sở: người một cơ sở không thấy', () => {
    expect(canSeeRequest(ctx(), lump())).toBe(false)
  })

  it('phiếu cũ chỉ có khoản không cơ sở vẫn thấy được như trước', () => {
    const old = rule({ lines: [line({ type: 'advance', amount: 300_000 })] })
    expect(canSeeRequest(ctx(), old)).toBe(true)
  })

  it('phiếu chỉ tổng có cơ sở theo luật cơ sở hiện có', () => {
    const own = rule({ lines: [line({ facilityId: 'a' })], lumpSum: 1 })
    const other = rule({ lines: [line({ facilityId: 'b' })], lumpSum: 1 })
    expect(canSeeRequest(ctx(), own)).toBe(true)
    expect(canSeeRequest(ctx(), other)).toBe(false)
  })
})
