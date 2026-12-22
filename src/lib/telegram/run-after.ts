import { after } from 'next/server'
import { inSandboxRuntime } from '../action-runner'

/** Chạy tác vụ nền sau khi Server Action trả kết quả; an toàn cả khi chạy test ngoài request scope. */
export function runAfterSafe(fn: () => Promise<void>): void {
  if (inSandboxRuntime()) return // xem thử: không gửi thông báo
  const safe = async () => {
    try {
      await fn()
    } catch (e) {
      console.error('runAfterSafe failed:', e)
    }
  }
  try {
    after(safe)
  } catch {
    void safe()
  }
}
