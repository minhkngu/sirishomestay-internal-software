import { createHash, timingSafeEqual } from 'node:crypto'
import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { handleSchedule } from '@vercel/schedules'
import { getServerEnv } from '@/lib/env'
import { db } from '@/db/client'
import { VN_TIME_ZONE, todayVN } from '@/domain/dates'
import { isRuleDueNow, isScheduledEventType } from '@/lib/telegram/notifications'
import { buildScheduledTelegramDigest } from '@/modules/dashboard'
import {
  claimScheduledRule,
  listActiveScheduledRules,
  markScheduledRuleResult,
  sendTelegramGroupMessage,
} from '@/modules/platform'

function nowTimeVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
}

function safeBearerEqual(header: string | null, expected: string): boolean {
  if (!header?.startsWith('Bearer ')) return false
  const token = header.slice('Bearer '.length).trim()
  if (!token) return false
  return timingSafeEqual(createHash('sha256').update(token).digest(), createHash('sha256').update(expected).digest())
}

const scheduleHandler = handleSchedule(async () => {
  const now = new Date()
  const today = todayVN(now)
  const time = nowTimeVN(now)
  const rules = await listActiveScheduledRules(db)

  for (const row of rules) {
    const { rule } = row
    if (!isScheduledEventType(rule.eventType)) continue
    if (
      !isRuleDueNow(rule.scheduleTime, rule.lastSentDate, today, time, {
        scheduleDate: rule.scheduleDate,
        scheduleDays: rule.scheduleDays,
      })
    )
      continue

    const claimed = await claimScheduledRule(db, rule.id, today)
    if (!claimed) continue

    try {
      const digest = await buildScheduledTelegramDigest(db, {
        eventType: rule.eventType,
        facilityIds: rule.facilityIds ?? [],
        today,
        skipIfEmpty: true,
        customTemplate: rule.messageTemplate,
        scheduleTime: rule.scheduleTime,
      })
      if (!digest) {
        await markScheduledRuleResult(db, rule.id, true, undefined, {
          disableOnSuccess: Boolean(rule.scheduleDate),
        })
        continue
      }
      const res = await sendTelegramGroupMessage(db, row.chatId, digest.text, { messageThreadId: row.threadId })
      await markScheduledRuleResult(db, rule.id, res.ok, res.ok ? undefined : res.error, {
        disableOnSuccess: Boolean(rule.scheduleDate),
      })
    } catch (e) {
      await markScheduledRuleResult(db, rule.id, false, e instanceof Error ? e.message : 'Lỗi tổng hợp')
    }
  }
})

export async function POST(req: Request) {
  const { cronSecret } = getServerEnv()
  if (!cronSecret) {
    return NextResponse.json({ ok: false, error: 'Chưa cấu hình CRON_SECRET' }, { status: 503 })
  }
  if (!safeBearerEqual(req.headers.get('authorization'), cronSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  return scheduleHandler(req)
}
