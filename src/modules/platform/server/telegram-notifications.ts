import { and, asc, eq, isNull, ne, or } from 'drizzle-orm'
import { appSettings, telegramGroups, telegramNotificationRules } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { getServerEnv } from '@/lib/env'
import {
  TELEGRAM_EVENT_META,
  isScheduledEventType,
  renderTelegramTemplate,
  type TelegramNotificationEventType,
  type TelegramRealtimeEventType,
} from '@/lib/telegram/notifications'
import { recordAudit } from './audit'

export type TelegramGroupRow = typeof telegramGroups.$inferSelect
export type TelegramNotificationRuleRow = typeof telegramNotificationRules.$inferSelect & {
  groupTitle: string
  groupChatId: string
  groupThreadId: number | null
}

function getBotConfig(): { botToken: string; botUsername: string | null } | null {
  const env = getServerEnv()
  if (!env.telegramBotToken) return null
  return {
    botToken: env.telegramBotToken,
    botUsername: env.telegramBotUsername?.replace(/^@/, '').trim() || null,
  }
}

export function getTelegramBotUsername(): string | null {
  return getBotConfig()?.botUsername ?? null
}

function currentBotScope(): string {
  return (getBotConfig()?.botUsername || 'sirispms_bot').toLowerCase()
}

export async function sendTelegramGroupMessage(
  chatId: string,
  text: string,
  opts?: { messageThreadId?: number | null; replyMarkup?: unknown; protectContent?: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = getBotConfig()
  if (!cfg) return { ok: false, error: 'Chưa cấu hình TELEGRAM_BOT_TOKEN' }
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        protect_content: opts?.protectContent ?? true,
        ...(opts?.messageThreadId ? { message_thread_id: opts.messageThreadId } : {}),
        ...(opts?.replyMarkup ? { reply_markup: opts.replyMarkup } : {}),
      }),
    })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description || `HTTP ${res.status}` }
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Lỗi kết nối Telegram' }
  }
}

export async function listTelegramGroups(db: Pick<DB, 'select'>, ctx: AccessContext): Promise<TelegramGroupRow[]> {
  assertCan(ctx, 'settings')
  return db
    .select()
    .from(telegramGroups)
    .where(eq(telegramGroups.botUsername, currentBotScope()))
    .orderBy(asc(telegramGroups.title))
}

export async function upsertTelegramGroupFromWebhook(
  db: DB,
  input: { chatId: string; messageThreadId: number | null; title: string; chatType: string },
): Promise<TelegramGroupRow> {
  const botScope = currentBotScope()
  const existing = await db
    .select()
    .from(telegramGroups)
    .where(
      and(
        eq(telegramGroups.botUsername, botScope),
        eq(telegramGroups.chatId, input.chatId),
        input.messageThreadId == null
          ? isNull(telegramGroups.messageThreadId)
          : eq(telegramGroups.messageThreadId, input.messageThreadId),
      ),
    )
  const now = new Date()
  if (existing[0]) {
    const [updated] = await db
      .update(telegramGroups)
      .set({ title: input.title, chatType: input.chatType, isActive: true, updatedAt: now })
      .where(eq(telegramGroups.id, existing[0].id))
      .returning()
    return updated
  }
  const [created] = await db
    .insert(telegramGroups)
    .values({
      botUsername: botScope,
      chatId: input.chatId,
      messageThreadId: input.messageThreadId,
      title: input.title,
      chatType: input.chatType,
      isActive: true,
    })
    .returning()
  return created
}

export async function upsertTelegramGroup(
  db: DB,
  ctx: AccessContext,
  input: { id?: string; chatId: string; messageThreadId?: number | null; title: string; chatType?: string },
): Promise<TelegramGroupRow> {
  assertCan(ctx, 'settings')
  const title = input.title.trim()
  const chatId = input.chatId.trim()
  if (!title) throw new ValidationError('Vui lòng nhập tên nhóm')
  if (!chatId || !/^-?\d+$/.test(chatId)) throw new ValidationError('Chat ID không hợp lệ (ví dụ: -1001234567890)')
  const threadId = input.messageThreadId && input.messageThreadId > 0 ? input.messageThreadId : null
  const botScope = currentBotScope()

  return db.transaction(async (tx) => {
    const now = new Date()
    if (input.id) {
      const [updated] = await tx
        .update(telegramGroups)
        .set({
          title,
          chatId,
          messageThreadId: threadId,
          chatType: input.chatType ?? 'supergroup',
          updatedAt: now,
        })
        .where(and(eq(telegramGroups.id, input.id), eq(telegramGroups.botUsername, botScope)))
        .returning()
      if (!updated) throw new ValidationError('Không tìm thấy nhóm')
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'telegram_group',
        entityId: updated.id,
        summary: `Cập nhật nhóm Telegram ${title}`,
      })
      return updated
    }

    const existing = await tx
      .select()
      .from(telegramGroups)
      .where(
        and(
          eq(telegramGroups.botUsername, botScope),
          eq(telegramGroups.chatId, chatId),
          threadId == null ? isNull(telegramGroups.messageThreadId) : eq(telegramGroups.messageThreadId, threadId),
        ),
      )
    if (existing[0]) {
      const [updated] = await tx
        .update(telegramGroups)
        .set({ title, isActive: true, updatedAt: now })
        .where(eq(telegramGroups.id, existing[0].id))
        .returning()
      return updated
    }

    const [created] = await tx
      .insert(telegramGroups)
      .values({
        botUsername: botScope,
        chatId,
        messageThreadId: threadId,
        title,
        chatType: input.chatType ?? 'supergroup',
        isActive: true,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'telegram_group',
      entityId: created.id,
      summary: `Thêm nhóm Telegram ${title}`,
    })
    return created
  })
}

export async function deleteTelegramGroup(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'settings')
  const botScope = currentBotScope()
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(telegramGroups)
      .where(and(eq(telegramGroups.id, id), eq(telegramGroups.botUsername, botScope)))
      .returning()
    if (!removed) throw new ValidationError('Không tìm thấy nhóm')
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'telegram_group',
      entityId: id,
      summary: `Xoá nhóm Telegram ${removed.title}`,
    })
  })
}

export async function sendTestGroupMessage(db: DB, ctx: AccessContext, groupId: string): Promise<void> {
  assertCan(ctx, 'settings')
  const [group] = await db
    .select()
    .from(telegramGroups)
    .where(and(eq(telegramGroups.id, groupId), eq(telegramGroups.botUsername, currentBotScope())))
  if (!group) throw new ValidationError('Không tìm thấy nhóm')
  const res = await sendTelegramGroupMessage(
    group.chatId,
    `✅ <b>Kết nối Siris thành công</b>\nNhóm: ${group.title}\nNgười thử: ${ctx.fullName || ctx.email}`,
    { messageThreadId: group.messageThreadId },
  )
  if (!res.ok) throw new ValidationError(`Không gửi được tin thử: ${res.error}`)
}

export async function listNotificationRules(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
): Promise<TelegramNotificationRuleRow[]> {
  assertCan(ctx, 'settings')
  const rows = await db
    .select({
      rule: telegramNotificationRules,
      groupTitle: telegramGroups.title,
      groupChatId: telegramGroups.chatId,
      groupThreadId: telegramGroups.messageThreadId,
    })
    .from(telegramNotificationRules)
    .innerJoin(telegramGroups, eq(telegramGroups.id, telegramNotificationRules.groupId))
    .where(eq(telegramGroups.botUsername, currentBotScope()))
    .orderBy(asc(telegramNotificationRules.createdAt))

  return rows.map((r) => ({
    ...r.rule,
    groupTitle: r.groupTitle,
    groupChatId: r.groupChatId,
    groupThreadId: r.groupThreadId,
  }))
}

export async function saveNotificationRule(
  db: DB,
  ctx: AccessContext,
  input: {
    id?: string
    name: string
    eventType: TelegramNotificationEventType
    groupId: string
    facilityIds?: string[]
    enabled?: boolean
    scheduleTime?: string | null
    messageTemplate?: string | null
  },
) {
  assertCan(ctx, 'settings')
  const meta = TELEGRAM_EVENT_META[input.eventType]
  if (!meta) throw new ValidationError('Loại thông báo không hợp lệ')
  const name = input.name.trim() || meta.label
  const scheduleTime = isScheduledEventType(input.eventType)
    ? input.scheduleTime?.trim() || meta.defaultScheduleTime || '08:00'
    : null
  if (scheduleTime && !/^\d{2}:\d{2}$/.test(scheduleTime)) {
    throw new ValidationError('Giờ gửi phải có dạng HH:MM (ví dụ 08:00)')
  }
  const [group] = await db
    .select({ id: telegramGroups.id })
    .from(telegramGroups)
    .where(and(eq(telegramGroups.id, input.groupId), eq(telegramGroups.botUsername, currentBotScope())))
  if (!group) throw new ValidationError('Nhóm Telegram không thuộc bot hiện tại')

  return db.transaction(async (tx) => {
    const now = new Date()
    const messageTemplate = input.messageTemplate !== undefined ? input.messageTemplate?.trim() || null : undefined
    const values = {
      name,
      eventType: input.eventType,
      groupId: input.groupId,
      facilityIds: input.facilityIds ?? [],
      enabled: input.enabled ?? true,
      scheduleTime,
      ...(messageTemplate !== undefined ? { messageTemplate } : {}),
      updatedAt: now,
    }
    const syncHousekeepingReminderHour = async () => {
      if (input.eventType !== 'housekeeping_tomorrow' || !scheduleTime) return
      const reminderHour = Number(scheduleTime.split(':')[0])
      if (!Number.isInteger(reminderHour) || reminderHour < 0 || reminderHour > 23) return
      await tx
        .insert(appSettings)
        .values({ key: 'housekeepingReminderHour', value: reminderHour })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: reminderHour },
        })
    }
    if (input.id) {
      const [updated] = await tx
        .update(telegramNotificationRules)
        .set(values)
        .where(eq(telegramNotificationRules.id, input.id))
        .returning()
      if (!updated) throw new ValidationError('Không tìm thấy quy tắc')
      await syncHousekeepingReminderHour()
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'telegram_notification_rule',
        entityId: updated.id,
        summary: `Cập nhật quy tắc thông báo ${name}`,
      })
      return updated
    }
    const [created] = await tx.insert(telegramNotificationRules).values(values).returning()
    await syncHousekeepingReminderHour()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'telegram_notification_rule',
      entityId: created.id,
      summary: `Tạo quy tắc thông báo ${name}`,
    })
    return created
  })
}

export async function toggleNotificationRule(db: DB, ctx: AccessContext, id: string, enabled: boolean) {
  assertCan(ctx, 'settings')
  const [updated] = await db
    .update(telegramNotificationRules)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(telegramNotificationRules.id, id))
    .returning()
  if (!updated) throw new ValidationError('Không tìm thấy quy tắc')
  return updated
}

export async function deleteNotificationRule(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'settings')
  const [removed] = await db.delete(telegramNotificationRules).where(eq(telegramNotificationRules.id, id)).returning()
  if (!removed) throw new ValidationError('Không tìm thấy quy tắc')
}

export async function dispatchTelegramEvent(
  db: DB,
  payload: {
    eventType: TelegramRealtimeEventType
    facilityId?: string | null
    text: string
    variables?: Record<string, string | null | undefined>
    replyMarkup?: unknown
    protectContent?: boolean
  },
): Promise<{ matched: number; sent: number; errors: string[] }> {
  let matched = 0
  let sent = 0
  const errors: string[] = []
  try {
    const rows = await db
      .select({
        rule: telegramNotificationRules,
        chatId: telegramGroups.chatId,
        threadId: telegramGroups.messageThreadId,
      })
      .from(telegramNotificationRules)
      .innerJoin(telegramGroups, eq(telegramGroups.id, telegramNotificationRules.groupId))
      .where(
        and(
          eq(telegramNotificationRules.eventType, payload.eventType),
          eq(telegramNotificationRules.enabled, true),
          eq(telegramGroups.isActive, true),
          eq(telegramGroups.botUsername, currentBotScope()),
        ),
      )

    for (const row of rows) {
      const facs = row.rule.facilityIds ?? []
      if (payload.facilityId && facs.length > 0 && !facs.includes(payload.facilityId)) continue
      matched += 1
      const finalText =
        row.rule.messageTemplate?.trim() && payload.variables
          ? renderTelegramTemplate(row.rule.messageTemplate, payload.variables)
          : payload.text
      const res = await sendTelegramGroupMessage(row.chatId, finalText, {
        messageThreadId: row.threadId,
        replyMarkup: payload.replyMarkup,
        protectContent: payload.protectContent ?? true,
      })
      if (res.ok) sent += 1
      else errors.push(res.error)
      await db
        .update(telegramNotificationRules)
        .set({
          lastSentAt: res.ok ? new Date() : row.rule.lastSentAt,
          lastError: res.ok ? null : res.error,
          updatedAt: new Date(),
        })
        .where(eq(telegramNotificationRules.id, row.rule.id))
    }
  } catch (e) {
    console.error('dispatchTelegramEvent failed:', e)
    errors.push(e instanceof Error ? e.message : 'Lỗi gửi thông báo Telegram')
  }
  return { matched, sent, errors }
}

export async function listEnabledEventTypes(db: Pick<DB, 'select'>): Promise<string[]> {
  const rows = await db
    .select({ eventType: telegramNotificationRules.eventType })
    .from(telegramNotificationRules)
    .innerJoin(telegramGroups, eq(telegramGroups.id, telegramNotificationRules.groupId))
    .where(
      and(
        eq(telegramNotificationRules.enabled, true),
        eq(telegramGroups.isActive, true),
        eq(telegramGroups.botUsername, currentBotScope()),
      ),
    )
  return [...new Set(rows.map((r) => r.eventType))]
}

export async function listActiveScheduledRules(db: Pick<DB, 'select'>) {
  return db
    .select({
      rule: telegramNotificationRules,
      chatId: telegramGroups.chatId,
      threadId: telegramGroups.messageThreadId,
    })
    .from(telegramNotificationRules)
    .innerJoin(telegramGroups, eq(telegramGroups.id, telegramNotificationRules.groupId))
    .where(
      and(
        eq(telegramNotificationRules.enabled, true),
        eq(telegramGroups.isActive, true),
        eq(telegramGroups.botUsername, currentBotScope()),
      ),
    )
}

export async function claimScheduledRule(db: DB, ruleId: string, todayVN: string): Promise<boolean> {
  const claimed = await db
    .update(telegramNotificationRules)
    .set({ lastSentDate: todayVN, updatedAt: new Date() })
    .where(
      and(
        eq(telegramNotificationRules.id, ruleId),
        or(isNull(telegramNotificationRules.lastSentDate), ne(telegramNotificationRules.lastSentDate, todayVN)),
      ),
    )
    .returning()
  return claimed.length > 0
}

export async function markScheduledRuleResult(db: DB, ruleId: string, ok: boolean, error?: string): Promise<void> {
  await db
    .update(telegramNotificationRules)
    .set({
      ...(ok ? { lastSentAt: new Date(), lastError: null } : { lastError: error ?? 'Gửi thất bại' }),
      updatedAt: new Date(),
    })
    .where(eq(telegramNotificationRules.id, ruleId))
}
