import type { AssetStatus } from './statuses'

/**
 * Tình trạng tài sản nhập tay (lưu nguyên chữ trong cột `condition`, nên đổi chữ là đổi dữ liệu):
 * dùng ở form tài sản và biên bản bàn giao.
 */
export const ASSET_CONDITION = { good: 'Tốt', scratched: 'Trầy xước', damaged: 'Hư', missing: 'Mất' } as const
/** `missing` chỉ dùng khi bàn giao (nút "Mất"), không nằm trong danh sách chọn bên dưới. */
export const ASSET_CONDITIONS = [ASSET_CONDITION.good, ASSET_CONDITION.scratched, ASSET_CONDITION.damaged] as const

/** Trạng thái tài sản trong DB (đang dùng, hỏng, đã thanh lý). */
export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  in_use: 'Đang dùng',
  broken: 'Hỏng',
  disposed: 'Đã thanh lý',
}

/** Các giá trị lọc / chọn "Trạng thái" thống nhất ở danh sách & form sửa tài sản. */
export const ASSET_STATE_OPTIONS = [
  ASSET_CONDITION.good,
  ASSET_CONDITION.scratched,
  ASSET_STATUS_LABELS.broken,
  ASSET_STATUS_LABELS.disposed,
] as const

export type AssetUnifiedState = (typeof ASSET_STATE_OPTIONS)[number]

/** Quy đổi (condition, status) trong DB sang 1 trường Trạng thái thống nhất trên UI. */
export function getAssetUnifiedState(condition: string, status: AssetStatus): AssetUnifiedState {
  if (status === 'disposed') return ASSET_STATUS_LABELS.disposed
  if (status === 'broken' || condition === ASSET_CONDITION.damaged) return ASSET_STATUS_LABELS.broken
  if (condition === ASSET_CONDITION.scratched) return ASSET_CONDITION.scratched
  return ASSET_CONDITION.good
}

/** Quy đổi trạng thái thống nhất sang cặp (condition, status) lưu DB. */
export function toAssetConditionStatus(state: AssetUnifiedState): { condition?: string; status: AssetStatus } {
  if (state === ASSET_STATUS_LABELS.disposed) return { status: 'disposed' }
  if (state === ASSET_STATUS_LABELS.broken) return { condition: ASSET_CONDITION.damaged, status: 'broken' }
  if (state === ASSET_CONDITION.scratched) return { condition: ASSET_CONDITION.scratched, status: 'in_use' }
  return { condition: ASSET_CONDITION.good, status: 'in_use' }
}

/** Kiểu quản lý: tài sản theo dõi từng chiếc có mã riêng, hoặc vật tư theo số lượng. */
export type AssetGroup = 'asset' | 'stock'

export const ASSET_GROUP_LABELS: Record<AssetGroup, string> = {
  asset: 'Tài sản (từng chiếc)',
  stock: 'Vật tư (số lượng)',
}
