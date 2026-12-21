import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/db/client'
import { can } from '@/domain/access'
import { VN_TIME_ZONE, todayVN } from '@/domain/dates'
import {
  TELEGRAM_CUSTOM_BUTTON_EVENT,
  formatCustomScheduledMessage,
  isScheduledEventType,
  renderSamplePreview,
  type TelegramNotificationEventType,
} from '@/lib/telegram/notifications'
import { buildScheduledTelegramDigest } from '@/modules/dashboard'
import { getAccessContext, listNotificationRules, markScheduledRuleResult, sendToRuleTargets } from '@/modules/platform'

const bodySchema = z.object({ ruleId: z.string().uuid() })

export async function POST(req: Request) {
  const ctx = await getAccessContext().catch(() => null)
  if (!ctx || !can(ctx, 'settings')) {
    return NextResponse.json({ error: 'Không có quyền thực hiện' }, { status: 403 })
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Thiếu mã quy tắc' }, { status: 400 })
  }

  const rules = await listNotificationRules(db, ctx)
  const rule = rules.find((r) => r.id === parsed.data.ruleId)
  if (!rule) {
    return NextResponse.json({ error: 'Không tìm thấy quy tắc' }, { status: 404 })
  }

  const nowTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
  // Nút gửi tay do người dùng tạo: gửi đúng nội dung đã soạn, biến ngày giờ lấy lúc bấm.
  const customText =
    rule.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT
      ? formatCustomScheduledMessage({
          date: todayVN(),
          scheduleTime: nowTime,
          messageTemplate: rule.messageTemplate,
        })?.text
      : undefined
  if (rule.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT && !customText) {
    return NextResponse.json({ error: 'Nút chưa có nội dung để gửi' }, { status: 400 })
  }

  const text = customText
    ? customText
    : isScheduledEventType(rule.eventType)
      ? ((
          await buildScheduledTelegramDigest(db, {
            eventType: rule.eventType,
            facilityIds: rule.facilityIds ?? [],
            today: todayVN(),
            skipIfEmpty: false,
            customTemplate: rule.messageTemplate,
            scheduleTime: rule.scheduleTime,
          })
        )?.text ?? 'Không có dữ liệu hôm nay.')
      : renderSamplePreview(rule.eventType as TelegramNotificationEventType, rule.messageTemplate)

  const res = await sendToRuleTargets(
    db,
    {
      chatId: rule.groupChatId,
      threadId: rule.groupThreadId,
      allowForward: rule.groupAllowForward,
      userIds: rule.userIds ?? [],
    },
    { text },
  )
  if (res.attempted === 0) {
    return NextResponse.json({ error: 'Quy tắc chưa có nơi nhận dùng được' }, { status: 400 })
  }
  const ok = res.sent > 0
  await markScheduledRuleResult(db, rule.id, ok, ok ? undefined : res.errors[0])
  if (!ok) {
    return NextResponse.json({ error: res.errors[0] ?? 'Gửi thất bại' }, { status: 502 })
  }
  return NextResponse.json({ ok: true, sent: res.sent, failed: res.attempted - res.sent })
}
