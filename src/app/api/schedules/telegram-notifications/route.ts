import '@/modules/registrations'
import { handleSchedule } from '@vercel/schedules'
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

/**
 * Vercel Schedules gọi hàm này qua trigger riêng `schedule/v1beta` (khai báo trong vercel.json): chỉ bộ lập lịch
 * gọi được, không có địa chỉ công khai và không gửi `Authorization: Bearer CRON_SECRET` như Cron Jobs cũ.
 * Vì vậy không kiểm CRON_SECRET ở đây; trước đây kiểm nên mọi lượt gọi đều bị từ chối (503 hoặc 401).
 */
export const POST = scheduleHandler
