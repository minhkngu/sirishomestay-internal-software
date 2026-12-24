import { AsyncLocalStorage } from 'node:async_hooks'

/** Giao dịch hiện hành của chế độ xem thử; có giá trị nghĩa là mọi `db` đang đi vào giao dịch sẽ bị huỷ. */
type Store = { tx: object }

const storage = new AsyncLocalStorage<Store>()

/** Ném ở cuối giao dịch để buộc rollback; bị bắt lại ngay bên ngoài, không bao giờ lộ ra cho người gọi. */
class RollbackSignal extends Error {
  constructor() {
    super('Huỷ giao dịch xem thử')
  }
}

/** Đang chạy bên trong `runInRollback` (chế độ xem thử). */
export function inSandbox(): boolean {
  return storage.getStore() !== undefined
}

export function currentSandboxTx(): object | undefined {
  return storage.getStore()?.tx
}

/** Kết nối có `transaction` (Drizzle postgres-js hoặc PGlite). */
type Transactional = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transaction: (fn: (tx: any) => Promise<unknown>) => Promise<unknown>
}

/**
 * Chạy `fn` trong một giao dịch của `base` rồi luôn rollback. Trong `fn`, mọi truy cập qua `scopedDb`
 * đi vào giao dịch này. Trả kết quả của `fn`; `fn` ném lỗi thì ném tiếp (giao dịch cũng rollback).
 * Gọi lồng thì dùng lại giao dịch ngoài.
 */
export async function runInRollback<T>(base: Transactional, fn: () => Promise<T>): Promise<T> {
  if (storage.getStore()) return fn()
  let result!: T
  try {
    await base.transaction(async (tx) => {
      result = await storage.run({ tx }, fn)
      throw new RollbackSignal()
    })
  } catch (e) {
    if (!(e instanceof RollbackSignal)) throw e
  }
  return result
}

/** Proxy kết nối: đang có giao dịch xem thử thì đi vào giao dịch, không thì dùng `getBase()`. */
export function scopedDb<T extends object>(getBase: () => T): T {
  return new Proxy({} as T, {
    get(_t, prop, receiver) {
      return Reflect.get(storage.getStore()?.tx ?? getBase(), prop, receiver)
    },
  })
}
