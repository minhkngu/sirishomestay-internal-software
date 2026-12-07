import { createHmac, timingSafeEqual } from 'node:crypto'
import type { VerifyInitDataResult } from './types'

const DEFAULT_MAX_AGE_SEC = 86_400
const MAX_FUTURE_SKEW_SEC = 60
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i

/**
 * Xác thực chuỗi `initData` từ Telegram WebApp bằng HMAC-SHA256.
 * Kiểm tra chữ ký, thời gian `auth_date` và cấu trúc `user`.
 */
export function verifyTelegramInitData(
  rawInitData: string,
  botToken: string | undefined,
  options?: { nowSec?: number; maxAgeSec?: number },
): VerifyInitDataResult {
  if (!botToken) return { ok: false, reason: 'missing_token' }
  const trimmed = rawInitData.trim()
  if (!trimmed) return { ok: false, reason: 'malformed' }

  const params = new URLSearchParams(trimmed)
  const hash = params.get('hash')
  if (!hash || !SHA256_HEX_RE.test(hash)) return { ok: false, reason: 'invalid_signature' }

  const pairs: string[] = []
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') pairs.push(`${key}=${value}`)
  }
  pairs.sort((a, b) => a.localeCompare(b))
  const dataCheckString = pairs.join('\n')

  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const expectedHex = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')

  const actualBuf = Buffer.from(hash.toLowerCase(), 'hex')
  const expectedBuf = Buffer.from(expectedHex, 'hex')
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return { ok: false, reason: 'invalid_signature' }
  }

  const authDateRaw = params.get('auth_date')
  const authDate = authDateRaw ? Number(authDateRaw) : Number.NaN
  if (!Number.isFinite(authDate) || authDate <= 0) return { ok: false, reason: 'malformed' }

  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000)
  const maxAgeSec = options?.maxAgeSec ?? DEFAULT_MAX_AGE_SEC
  if (nowSec - authDate > maxAgeSec || authDate - nowSec > MAX_FUTURE_SKEW_SEC) {
    return { ok: false, reason: 'expired' }
  }

  const userRaw = params.get('user')
  if (!userRaw) return { ok: false, reason: 'malformed' }

  let parsedUser: unknown
  try {
    parsedUser = JSON.parse(userRaw)
  } catch {
    return { ok: false, reason: 'malformed' }
  }

  if (!parsedUser || typeof parsedUser !== 'object') return { ok: false, reason: 'malformed' }
  const u = parsedUser as Record<string, unknown>
  if ((typeof u.id !== 'number' && typeof u.id !== 'string') || String(u.id).trim() === '') {
    return { ok: false, reason: 'malformed' }
  }

  const startParam = params.get('start_param') || undefined
  return {
    ok: true,
    authDate,
    startParam,
    user: {
      id: String(u.id),
      username: typeof u.username === 'string' && u.username.trim() ? u.username.trim() : null,
      firstName: typeof u.first_name === 'string' ? u.first_name : '',
      lastName: typeof u.last_name === 'string' && u.last_name.trim() ? u.last_name.trim() : null,
    },
  }
}
