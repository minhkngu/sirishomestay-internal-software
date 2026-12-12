/** Có cookie này nghĩa là người dùng bỏ chọn "Ghi nhớ đăng nhập": đóng trình duyệt là hết phiên. */
export const SESSION_ONLY_COOKIE = 'siris-khong-ghi-nho'

/** Bỏ hạn dùng để cookie đăng nhập chỉ sống đến khi đóng trình duyệt. */
export function sessionCookieOptions<T extends { maxAge?: number; expires?: Date | number }>(
  options: T,
  sessionOnly: boolean,
): T {
  // maxAge 0 là lệnh xoá cookie, phải giữ nguyên.
  if (!sessionOnly || options.maxAge === 0) return options
  const result = { ...options }
  delete result.maxAge
  delete result.expires
  return result
}
