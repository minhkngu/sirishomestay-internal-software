import { describe, expect, it } from 'vitest'
import { buildMonthlyInvoice } from '@/modules/leasing/domain/invoice-builder'
import { meterPriceAt } from '@/modules/leasing/domain/meter-price'
import type { Addendum, ContractFee, Lease, Meter, MeterReading, TermsRef } from '@/domain/types'

const fee = (unitPrice: number) =>
  ({
    feeTypeId: 'ft-dien',
    leaseFeeId: 'e1',
    name: 'Điện',
    unit: 'kWh',
    quantitySource: 'meter',
    billing: 'per_occurrence',
    quantityFrom: 'manual',
    quantity: 1,
    unitPrice,
  }) as ContractFee

const terms = (unitPrice: number, endDate: string): TermsRef => ({
  endDate,
  monthlyRent: 9_000_000,
  depositAmount: 9_000_000,
  fees: [{ feeTypeId: 'ft-dien', name: 'Điện', unit: 'kWh', unitPrice, quantitySource: 'meter' }],
})

/** Gia hạn từ 2026-12-01: giá điện 3500 → 4000. */
const extension = (effectiveDate: string, before: number, after: number): Addendum =>
  ({
    id: `a-${effectiveDate}`,
    leaseId: 'L1',
    type: 'extension',
    effectiveDate,
    reference: { before: terms(before, '2026-11-30'), after: terms(after, '2027-11-30') },
  }) as Addendum

describe('meterPriceAt', () => {
  const ext = extension('2026-12-01', 3500, 4000)
  it('tháng dùng trước ngày gia hạn lấy giá cũ, từ ngày gia hạn lấy giá hiện tại', () => {
    expect(meterPriceAt(fee(4000), [ext], '2026-11-01')).toBe(3500)
    expect(meterPriceAt(fee(4000), [ext], '2026-12-01')).toBe(4000)
  })
  it('không có phụ lục gia hạn thì dùng giá hiện tại', () => {
    expect(meterPriceAt(fee(4000), [], '2026-11-01')).toBe(4000)
  })
  it('gia hạn nhiều lần: lấy phụ lục sớm nhất sau tháng dùng', () => {
    const list = [extension('2027-12-01', 4000, 4500), ext]
    expect(meterPriceAt(fee(4500), list, '2026-11-01')).toBe(3500)
    expect(meterPriceAt(fee(4500), list, '2027-06-01')).toBe(4000)
    expect(meterPriceAt(fee(4500), list, '2027-12-01')).toBe(4500)
  })
  it('tháng dùng vắt qua ngày gia hạn giữa tháng: cả tháng theo giá cũ', () => {
    expect(meterPriceAt(fee(4000), [extension('2026-12-16', 3500, 4000)], '2026-12-01')).toBe(3500)
  })
})

describe('hoá đơn sau gia hạn tăng giá điện', () => {
  const lease: Lease = {
    id: 'L1',
    code: 'HĐ-1',
    roomId: 'R1',
    startDate: '2026-01-01',
    endDate: '2027-11-30',
    monthlyRent: 9_000_000,
    billingCycleMonths: 1,
    depositAmount: 9_000_000,
    fees: [fee(4000)],
    occupantIds: ['t1'],
  }
  const meterE: Meter = { id: 'me', roomId: 'R1', utility: 'electric', installedOn: '2026-01-01', startReading: 0 }
  const reading = (period: string, readOn: string, value: number): MeterReading => ({
    meterId: 'me',
    period,
    readOn,
    value,
    kind: 'monthly',
  })
  const readings: MeterReading[] = [
    { meterId: 'me', period: '2026-01', readOn: '2026-01-01', value: 0, kind: 'handover' },
    reading('2026-11', '2026-11-30', 1000),
    reading('2026-12', '2026-12-31', 1100),
    reading('2027-01', '2027-01-31', 1200),
  ]
  const base = {
    lease,
    facilityId: 'TD',
    proration: 'days_30' as const,
    meters: [meterE],
    feeMeterLinks: [{ leaseFeeId: 'e1', meterId: 'me' }],
    oneOffs: [],
    pending: [],
    addenda: [extension('2026-12-01', 3500, 4000)],
    readings,
  }
  const electric = (period: string) =>
    buildMonthlyInvoice({ ...base, period }).lines.find((l) => l.meta?.leaseFeeId === 'e1')!

  it('hoá đơn tháng 12 tính điện tháng 11 (hạn cũ) theo giá cũ', () => {
    expect(electric('2026-12')).toMatchObject({ unitPrice: 3500 })
  })
  it('hoá đơn tháng 1 tính điện tháng 12 (kỳ gia hạn) theo giá mới', () => {
    expect(electric('2027-01')).toMatchObject({ unitPrice: 4000 })
  })
})
