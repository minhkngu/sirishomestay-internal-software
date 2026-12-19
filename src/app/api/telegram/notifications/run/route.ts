import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/db/client'
import { can } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import {
  isScheduledEventType,
  renderSamplePreview,
  type TelegramNotificationEventType,
} from '@/lib/telegram/notifications'
import { buildScheduledTelegramDigest } from '@/modules/dashboard'
import {
  getAccessContext,
  listNotificationRules,
  markScheduledRuleResult,
  sendTelegramGroupMessage,
} from '@/modules/platform'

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

  const text = isScheduledEventType(rule.eventType)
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

  const res = await sendTelegramGroupMessage(db, rule.groupChatId, text, {
    messageThreadId: rule.groupThreadId,
    protectContent: !rule.groupAllowForward,
  })
  await markScheduledRuleResult(db, rule.id, res.ok, res.ok ? undefined : res.error)
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 502 })
  }
  return NextResponse.json({ ok: true })
}
