import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyTelegramInitData } from '@/lib/telegram/init-data'

const BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11'

function signInitData(params: Record<string, string>, botToken = BOT_TOKEN): string {
  const entries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b))
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n')
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const hash = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
  const search = new URLSearchParams(params)
  search.set('hash', hash)
  return search.toString()
}

describe('verifyTelegramInitData', () => {
  const nowSec = 1_700_000_000
  const validUser = JSON.stringify({ id: 987654321, username: 'nhanvien_a', first_name: 'An', last_name: 'Nguyen' })

  it('trả về ok: true với thông tin user và startParam khi chữ ký hợp lệ', () => {
    const raw = signInitData({
      auth_date: String(nowSec - 60),
      query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
      start_param: 'inc_11111111-1111-4111-8111-111111111111',
      user: validUser,
    })
    const res = verifyTelegramInitData(raw, BOT_TOKEN, { nowSec })
    expect(res).toEqual({
      ok: true,
      authDate: nowSec - 60,
      startParam: 'inc_11111111-1111-4111-8111-111111111111',
      user: {
        id: '987654321',
        username: 'nhanvien_a',
        firstName: 'An',
        lastName: 'Nguyen',
      },
    })
  })

  it('trả về missing_token khi thiếu botToken', () => {
    const raw = signInitData({ auth_date: String(nowSec), user: validUser })
    expect(verifyTelegramInitData(raw, undefined, { nowSec })).toEqual({ ok: false, reason: 'missing_token' })
    expect(verifyTelegramInitData(raw, '', { nowSec })).toEqual({ ok: false, reason: 'missing_token' })
  })

  it('trả về invalid_signature khi sai hash, thiếu hash hoặc hash sai độ dài hex', () => {
    const valid = signInitData({ auth_date: String(nowSec), user: validUser })
    expect(verifyTelegramInitData(valid, 'wrong:token', { nowSec })).toEqual({
      ok: false,
      reason: 'invalid_signature',
    })

    const noHash = new URLSearchParams({ auth_date: String(nowSec), user: validUser }).toString()
    expect(verifyTelegramInitData(noHash, BOT_TOKEN, { nowSec })).toEqual({
      ok: false,
      reason: 'invalid_signature',
    })

    const oddHash = new URLSearchParams({ auth_date: String(nowSec), user: validUser, hash: 'abc' }).toString()
    expect(verifyTelegramInitData(oddHash, BOT_TOKEN, { nowSec })).toEqual({
      ok: false,
      reason: 'invalid_signature',
    })
  })

  it('trả về expired khi auth_date quá 24 giờ hoặc vượt tương lai quá 60 giây', () => {
    const tooOld = signInitData({ auth_date: String(nowSec - 86401), user: validUser })
    expect(verifyTelegramInitData(tooOld, BOT_TOKEN, { nowSec })).toEqual({ ok: false, reason: 'expired' })

    const tooFuture = signInitData({ auth_date: String(nowSec + 61), user: validUser })
    expect(verifyTelegramInitData(tooFuture, BOT_TOKEN, { nowSec })).toEqual({ ok: false, reason: 'expired' })
  })

  it('trả về malformed khi thiếu user.id hoặc JSON user không hợp lệ', () => {
    const badJson = signInitData({ auth_date: String(nowSec), user: '{not-json' })
    expect(verifyTelegramInitData(badJson, BOT_TOKEN, { nowSec })).toEqual({ ok: false, reason: 'malformed' })

    const noId = signInitData({ auth_date: String(nowSec), user: JSON.stringify({ first_name: 'An' }) })
    expect(verifyTelegramInitData(noId, BOT_TOKEN, { nowSec })).toEqual({ ok: false, reason: 'malformed' })
  })
})
