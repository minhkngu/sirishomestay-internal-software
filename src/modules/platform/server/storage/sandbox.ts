import { inSandbox } from '@/db/sandbox-tx'
import type { StorageAdapter } from './types'

/** Địa chỉ nhận và bỏ đi các tệp "tải lên" khi đang xem thử (xem `src/app/api/sandbox/sink/route.ts`). */
export const SANDBOX_UPLOAD_SINK = '/api/sandbox/sink'

/**
 * Bọc adapter thật. Kiểm `inSandbox()` ở **mỗi lần gọi** (không phải lúc tạo adapter), nên adapter lấy từ `getStorage()`
 * trước khi vào giao dịch xem thử vẫn an toàn: ghi, xoá thành rỗng, tải lên đi vào chỗ bỏ đi; đọc vẫn đọc thật.
 */
export class SandboxAwareStorage implements StorageAdapter {
  constructor(private readonly real: StorageAdapter) {}

  async createUploadUrl(key: string, contentType: string, maxBytes: number): Promise<string> {
    if (inSandbox()) return `${SANDBOX_UPLOAD_SINK}?key=${encodeURIComponent(key)}`
    return this.real.createUploadUrl(key, contentType, maxBytes)
  }
  createDownloadUrl(key: string, expiresSec: number, downloadName?: string): Promise<string> {
    return this.real.createDownloadUrl(key, expiresSec, downloadName)
  }
  async delete(key: string): Promise<void> {
    if (inSandbox()) return
    return this.real.delete(key)
  }
  read(key: string): Promise<ArrayBuffer> {
    return this.real.read(key)
  }
  async write(key: string, data: ArrayBuffer | Uint8Array, contentType: string): Promise<void> {
    if (inSandbox()) return
    return this.real.write(key, data, contentType)
  }
}
