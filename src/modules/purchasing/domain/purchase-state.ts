import type { AssetGroup } from '@/domain/asset-labels'
import type { PurchaseEventType, PurchaseState } from '@/domain/purchase'

export type { PurchaseEventType, PurchaseState }
/** Trạng thái hiển thị: đã xếp = đã nhận và toàn bộ món đã xếp vị trí (hoặc đã cộng kho vật tư). */
export type PurchaseStatus = 'ordered' | 'received' | 'allocated'

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  ordered: 'Đã đặt',
  received: 'Đã nhận chưa xếp',
  allocated: 'Đã xếp',
}

export const PURCHASE_EVENT_LABELS: Record<PurchaseEventType, string> = {
  created: 'Tạo lô mua',
  deposit: 'Đặt cọc',
  payment: 'Thanh toán',
  received: 'Hàng đã về',
  allocated: 'Phân bổ',
}

export type PurchaseSummary = {
  deposit: number
  paid: number
  spent: number
  remaining: number
  overBudget: boolean
}

export function summarizePurchase(
  expectedPrice: number,
  payments: { purchaseKind: 'deposit' | 'payment'; amount: number }[],
): PurchaseSummary {
  const deposit = payments.filter((p) => p.purchaseKind === 'deposit').reduce((n, p) => n + p.amount, 0)
  const paid = payments.filter((p) => p.purchaseKind === 'payment').reduce((n, p) => n + p.amount, 0)
  const spent = deposit + paid
  return {
    deposit,
    paid,
    spent,
    remaining: Math.max(0, expectedPrice - spent),
    overBudget: spent > expectedPrice,
  }
}

export function purchaseStatus(
  state: PurchaseState,
  trackingGroup: AssetGroup,
  totalAssets: number,
  allocatedCount: number,
): PurchaseStatus {
  if (state === 'ordered') return 'ordered'
  if (trackingGroup === 'stock') return 'allocated'
  if (totalAssets > 0 && allocatedCount >= totalAssets) return 'allocated'
  return 'received'
}
