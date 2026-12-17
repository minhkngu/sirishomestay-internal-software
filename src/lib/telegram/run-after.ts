import { after } from 'next/server'

/** Chạy tác vụ nền sau khi Server Action trả kết quả; an toàn cả khi chạy test ngoài request scope. */
export function runAfterSafe(fn: () => Promise<void>): void {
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
