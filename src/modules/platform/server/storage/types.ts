export interface StorageAdapter {
  createUploadUrl(key: string, contentType: string, maxBytes: number): Promise<string>
  createDownloadUrl(key: string, expiresSec: number, downloadName?: string): Promise<string>
  /** Xóa là idempotent: khóa không tồn tại được xem là đã dọn; lỗi quyền/mạng phải được ném ra. */
  /** Xóa khóa không tồn tại là thành công; lỗi mạng hoặc quyền phải được báo lại. */
  delete(key: string): Promise<void>
  /** Đọc/ghi phía server (đọc mẫu Word, lưu bản xuất). */
  read(key: string): Promise<ArrayBuffer>
  write(key: string, data: ArrayBuffer | Uint8Array, contentType: string): Promise<void>
}
