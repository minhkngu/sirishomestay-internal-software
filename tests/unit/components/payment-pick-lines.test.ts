import { describe, expect, it } from 'vitest'
import { comparablePrice, oldPriceOf } from '@/modules/payments/domain/payment-request'
import { applyPicked, manualLineReady, mergePayee, sourceRow, type DraftLine } from '@/modules/payments/ui/pick-lines'

const payee = { name: 'Anh Năm', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }
const option = (id: string, amount: number) => ({
  id,
  facilityId: null,
  title: `Khoản ${id}`,
  amount,
  payee,
  date: '',
  state: '',
  where: '',
  details: [],
})

describe('áp lựa chọn từ ô chọn khoản', () => {
  const rows = [sourceRow('incident', option('a', 100)), sourceRow('incident', option('b', 0))]

  it('thêm khoản mới tích với số tiền điền sẵn', () => {
    const lines = applyPicked([], rows, [rows[0].key, rows[1].key])
    expect(lines.map((l) => l.amount)).toEqual(['100', ''])
  })

  it('giữ số đã sửa, bỏ khoản bỏ tích, không đụng khoản ngoài danh sách', () => {
    const [a] = applyPicked([], rows, [rows[0].key])
    const manual = { ...a, key: 'tay', type: 'manual_repair' as const, sourceId: null }
    const edited = [{ ...a, amount: '250' }, manual]
    expect(applyPicked(edited, rows, [rows[0].key]).map((l) => l.amount)).toEqual(['250', '100'])
    expect(applyPicked(edited, rows, [])).toEqual([manual])
  })
})

describe('giá cũ khi điều chỉnh', () => {
  const adjustment = { from: 500, reason: 'Thợ giảm công', byName: 'Bình', at: '2026-12-08T00:00:00.000Z' }

  it('so với giá khoản gốc, hoặc số đã gửi lần trước khi không có giá gốc', () => {
    expect(oldPriceOf(450, 500, null)).toBe(500)
    expect(oldPriceOf(500, 500, null)).toBeNull()
    expect(oldPriceOf(450, null, null)).toBeNull()
    expect(oldPriceOf(450, null, { amount: 500, adjustment: null })).toBe(500)
  })

  it('giữ giá cũ ban đầu qua các lần chỉnh; giữ nguyên số đã gửi thì không tính là chỉnh mới', () => {
    expect(oldPriceOf(450, 600, { amount: 450, adjustment })).toBe(500)
    expect(oldPriceOf(480, 600, { amount: 450, adjustment })).toBe(500)
    expect(oldPriceOf(500, 600, { amount: 450, adjustment })).toBeNull()
    expect(oldPriceOf(450, 600, { amount: 450, adjustment: null })).toBeNull()
  })

  it('đặt cọc mua hàng không so với số còn phải trả', () => {
    expect(comparablePrice('purchase', 'deposit', 500)).toBeNull()
    expect(comparablePrice('purchase', 'payment', 500)).toBe(500)
  })
})

describe('một phiếu một người nhận', () => {
  const empty = { name: '', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }

  it('lấy người nhận của khoản đầu tiên, cùng người thì điền thêm ô trống, người khác thì giữ nguyên', () => {
    expect(mergePayee(empty, payee)).toEqual(payee)
    const bank = { ...payee, name: ' anh  năm ', bankAccount: '123' }
    expect(mergePayee(payee, bank)).toEqual({ ...payee, bankAccount: '123' })
    expect(mergePayee(payee, { ...bank, name: 'Chị Hoa' })).toEqual(payee)
  })
})

describe('khoản nhập tay đủ điều kiện thu gọn', () => {
  const line = (patch: Partial<DraftLine>): DraftLine => ({
    key: 'k',
    type: 'manual_other',
    sourceId: null,
    facilityId: '',
    title: '',
    amount: '',
    purchaseKind: 'payment',
    refundKind: '',
    note: '',
    photos: [],
    savedPhotos: 0,
    sourcePrice: null,
    reason: '',
    ...patch,
  })

  it('cần nội dung và cơ sở', () => {
    expect(manualLineReady(line({}))).toBe(false)
    expect(manualLineReady(line({ title: '  ', facilityId: 'f1' }))).toBe(false)
    expect(manualLineReady(line({ title: 'Mua sơn', facilityId: '' }))).toBe(false)
    expect(manualLineReady(line({ title: 'Mua sơn', facilityId: 'f1' }))).toBe(true)
  })

  it('hoàn tiền khách cần thêm lý do và ít nhất một ảnh (mới hoặc đã lưu)', () => {
    const refund = line({ type: 'manual_refund', title: 'P301', facilityId: 'f1' })
    expect(manualLineReady(refund)).toBe(false)
    expect(manualLineReady({ ...refund, refundKind: 'overpaid' })).toBe(false)
    expect(manualLineReady({ ...refund, refundKind: 'overpaid', savedPhotos: 1 })).toBe(true)
    expect(manualLineReady({ ...refund, refundKind: 'overpaid', photos: [new File([], 'a.png')] })).toBe(true)
  })
})
