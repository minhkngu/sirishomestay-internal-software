export type TelegramUserInfo = {
  id: string
  username: string | null
  firstName: string
  lastName: string | null
}

export type VerifyInitDataErrorReason = 'missing_token' | 'malformed' | 'invalid_signature' | 'expired'

export type VerifyInitDataResult =
  | { ok: true; user: TelegramUserInfo; authDate: number; startParam?: string }
  | { ok: false; reason: VerifyInitDataErrorReason }
