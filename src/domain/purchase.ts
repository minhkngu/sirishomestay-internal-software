/** Kiểu dùng chung cho mua hàng (schema db chỉ import type từ src/domain). */
export type PurchaseState = 'ordered' | 'received'
export type PurchaseEventType = 'created' | 'deposit' | 'payment' | 'received' | 'allocated'
