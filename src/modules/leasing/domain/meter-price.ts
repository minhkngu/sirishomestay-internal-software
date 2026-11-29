import type { Addendum, ISODate } from '@/domain/types'

type PricedFee = { feeTypeId?: string | null; name: string; unitPrice: number }

/**
 * Đơn giá của phí tính theo đồng hồ cho một tháng dùng (trả sau, tính ở hoá đơn tháng sau).
 * Gia hạn ghi đè giá trong hợp đồng, nên tháng dùng bắt đầu trước ngày hiệu lực của phụ lục gia hạn
 * thì lấy giá ở `reference.before` của phụ lục gia hạn sớm nhất sau tháng đó (có nhiều lần gia hạn vẫn ra đúng giá lúc đó).
 * Tháng dùng vắt qua ngày gia hạn tính cả tháng theo giá cũ. Không có phụ lục phù hợp thì dùng giá hiện tại.
 */
export function meterPriceAt(fee: PricedFee, addenda: Addendum[], usageMonthStart: ISODate): number {
  const key = fee.feeTypeId ?? fee.name
  const next = addenda
    .filter((a) => a.type === 'extension' && a.reference && a.effectiveDate > usageMonthStart)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  for (const a of next) {
    const old = a.reference!.before.fees.find((f) => (f.feeTypeId ?? f.name) === key)
    if (old) return old.unitPrice
  }
  return fee.unitPrice
}
