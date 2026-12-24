import { AsyncLocalStorage } from 'node:async_hooks'

/** Mã thao tác: một lần người dùng xác nhận. Nhật ký và các lần gửi tin trong lần đó mang chung mã này. */
const storage = new AsyncLocalStorage<string>()

export const currentOperationId = (): string | null => storage.getStore() ?? null

/** Chạy `fn` dưới một mã thao tác; đang trong một thao tác thì giữ mã của nó. */
export function runOperation<T>(fn: () => Promise<T>): Promise<T> {
  return storage.run(storage.getStore() ?? crypto.randomUUID(), fn)
}
