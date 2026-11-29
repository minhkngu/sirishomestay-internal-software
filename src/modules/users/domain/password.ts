const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** Mật khẩu ngẫu nhiên 12 ký tự (bỏ ký tự dễ nhầm), chạy được ở trình duyệt và server. */
export function generatePassword(): string {
  const bytes = new Uint32Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}
