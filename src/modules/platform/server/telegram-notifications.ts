import { and, asc, eq, isNull, ne, or } from 'drizzle-orm'
import { appSettings, telegramGroups, telegramNotificationRules } from '@/db'
import type { DB } from '@/db/client'
import { assertGlobalSettings, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { getServerEnv } from '@/lib/env'
import {
  TELEGRAM_EVENT_META,
  isScheduledEventType,
  renderTelegramTemplate,
  type TelegramNotificationEventType,
  type TelegramRealtimeEventType,
} from '@/lib/telegram/notifications'
import { splitDestinationTitle, topicTitle } from '@/lib/telegram/destination'
import { recordAudit } from './audit'

export type TelegramGroupRow = typeof telegramGroups.$inferSelect
export type TelegramNotificationRuleRow = typeof telegramNotificationRules.$inferSelect & {
  groupTitle: string
  groupChatId: string
  groupThreadId: number | null
  groupAllowForward: boolean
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

export function currentBotScope(): string {
  return (getBotConfig()?.botUsername || 'sirispms_bot').toLowerCase()
}

type SendOptions = { messageThreadId?: number | null; replyMarkup?: unknown; protectContent?: boolean }

async function callSendMessage(
  chatId: string,
  text: string,
  opts?: SendOptions,
): Promise<{ ok: true; chatId: string; messageId?: number } | { ok: false; error: string; migrateToChatId?: string }> {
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
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      description?: string
      parameters?: { migrate_to_chat_id?: number }
      result?: { message_id?: number }
    }
    if (!res.ok || !data.ok) {
      const migrated = data.parameters?.migrate_to_chat_id
      return {
        ok: false,
        error: data.description || `HTTP ${res.status}`,
        ...(migrated ? { migrateToChatId: String(migrated) } : {}),
      }
    }
    return { ok: true, chatId, messageId: data.result?.message_id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Lỗi kết nối Telegram' }
  }
}

/**
 * Nhóm thường được nâng cấp thành siêu nhóm thì đổi Chat ID, ID cũ không gửi được nữa.
 * Nếu siêu nhóm đã được kết nối sẵn: chuyển quy tắc sang đó và bỏ dòng cũ; chưa thì đổi ID của dòng cũ.
 */
export async function migrateTelegramChat(db: DB, oldChatId: string, newChatId: string): Promise<void> {
  const botScope = currentBotScope()
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(telegramGroups)
      .where(
        and(
          eq(telegramGroups.botUsername, botScope),
          or(eq(telegramGroups.chatId, oldChatId), eq(telegramGroups.chatId, newChatId)),
        ),
      )
    for (const old of rows.filter((row) => row.chatId === oldChatId)) {
      const target = rows.find((row) => row.chatId === newChatId && row.messageThreadId === old.messageThreadId)
      if (target) {
        await tx
          .update(telegramNotificationRules)
          .set({ groupId: target.id, lastError: null, updatedAt: new Date() })
          .where(eq(telegramNotificationRules.groupId, old.id))
        await tx.delete(telegramGroups).where(eq(telegramGroups.id, old.id))
      } else {
        await tx
          .update(telegramGroups)
          .set({ chatId: newChatId, chatType: 'supergroup', updatedAt: new Date() })
          .where(eq(telegramGroups.id, old.id))
      }
    }
  })
}

/** Gửi tin vào nhóm; nhóm vừa được nâng cấp thì cập nhật Chat ID đã lưu rồi gửi lại một lần. */
export async function sendTelegramGroupMessage(
  db: DB,
  chatId: string,
  text: string,
  opts?: SendOptions,
): Promise<{ ok: true; chatId: string; messageId?: number } | { ok: false; error: string }> {
  const first = await callSendMessage(chatId, text, opts)
  if (first.ok || !first.migrateToChatId) return first
  await migrateTelegramChat(db, chatId, first.migrateToChatId)
  return callSendMessage(first.migrateToChatId, text, opts)
}

/** Sửa nội dung tin đã gửi và bỏ nút bấm. Lỗi (tin quá cũ, đã xoá) chỉ ghi log. */
export type TelegramPhoto = { data: ArrayBuffer; contentType: string; name: string }

/** Gửi 1–10 ảnh (một ảnh hoặc một album). Telegram không nhận dạng ảnh nào thì gửi từng ảnh thành tệp. */
export async function sendTelegramPhotos(
  chatId: string,
  photos: TelegramPhoto[],
  opts?: { messageThreadId?: number | null; caption?: string; protectContent?: boolean },
): Promise<boolean> {
  const cfg = getBotConfig()
  if (!cfg || !photos.length) return false
  const blob = (p: TelegramPhoto) => new Blob([p.data], { type: p.contentType })
  const post = async (method: string, fill: (form: FormData) => void) => {
    const form = new FormData()
    form.set('chat_id', chatId)
    form.set('protect_content', String(opts?.protectContent ?? true))
    if (opts?.messageThreadId) form.set('message_thread_id', String(opts.messageThreadId))
    fill(form)
    const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/${method}`, { method: 'POST', body: form })
    if (!res.ok) console.error(`${method} failed:`, res.status, await res.text())
    return res.ok
  }
  const captionOf = (index: number) => (index === 0 && opts?.caption ? opts.caption : undefined)
  try {
    const sent =
      photos.length === 1
        ? await post('sendPhoto', (form) => {
            form.set('photo', blob(photos[0]), photos[0].name)
            if (opts?.caption) form.set('caption', opts.caption)
          })
        : await post('sendMediaGroup', (form) => {
            form.set(
              'media',
              JSON.stringify(photos.map((_, i) => ({ type: 'photo', media: `attach://p${i}`, caption: captionOf(i) }))),
            )
            photos.forEach((p, i) => form.set(`p${i}`, blob(p), p.name))
          })
    if (sent) return true
    let any = false
    for (const [i, photo] of photos.entries())
      any =
        (await post('sendDocument', (form) => {
          form.set('document', blob(photo), photo.name)
          const caption = captionOf(i)
          if (caption) form.set('caption', caption)
        })) || any
    return any
  } catch (e) {
    console.error('sendTelegramPhotos failed:', e)
    return false
  }
}

export async function editTelegramMessage(chatId: string, messageId: number, text: string): Promise<void> {
  const cfg = getBotConfig()
  if (!cfg) return
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' }),
    })
    if (!res.ok) console.error('editTelegramMessage failed:', res.status, await res.text())
  } catch (e) {
    console.error('editTelegramMessage failed:', e)
  }
}

/** Telegram báo đổi tên nhóm hoặc topic: cập nhật tên đã lưu của các nơi nhận trong nhóm đó. */
export async function renameTelegramDestinations(
  db: DB,
  chatId: string,
  change: { chatName?: string; topic?: { threadId: number; name: string } },
): Promise<void> {
  const rows = await db
    .select()
    .from(telegramGroups)
    .where(and(eq(telegramGroups.botUsername, currentBotScope()), eq(telegramGroups.chatId, chatId)))
  for (const row of rows) {
    const { chat, topic } = splitDestinationTitle(row)
    const topicName = change.topic?.threadId === row.messageThreadId ? change.topic.name : topic
    const title = topicTitle(change.chatName ?? chat, topicName)
    if (title === row.title) continue
    await db.update(telegramGroups).set({ title, updatedAt: new Date() }).where(eq(telegramGroups.id, row.id))
  }
}

export async function listTelegramGroups(db: Pick<DB, 'select'>, ctx: AccessContext): Promise<TelegramGroupRow[]> {
  assertGlobalSettings(ctx)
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
      .set({
        // Tên topic lấy lúc /connect là tên khi mới tạo; đã lưu tên rồi thì giữ.
        title: input.messageThreadId && splitDestinationTitle(existing[0]).topic ? existing[0].title : input.title,
        chatType: input.chatType,
        isActive: true,
        updatedAt: now,
      })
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
  input: {
    id?: string
    chatId: string
    messageThreadId?: number | null
    title: string
    chatType?: string
    allowForward?: boolean
  },
): Promise<TelegramGroupRow> {
  assertGlobalSettings(ctx)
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
          ...(input.allowForward === undefined ? {} : { allowForward: input.allowForward }),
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
        .set({
          title,
          isActive: true,
          ...(input.allowForward === undefined ? {} : { allowForward: input.allowForward }),
          updatedAt: now,
        })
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
        allowForward: input.allowForward ?? false,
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
  assertGlobalSettings(ctx)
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
  assertGlobalSettings(ctx)
  const [group] = await db
    .select()
    .from(telegramGroups)
    .where(and(eq(telegramGroups.id, groupId), eq(telegramGroups.botUsername, currentBotScope())))
  if (!group) throw new ValidationError('Không tìm thấy nhóm')
  const res = await sendTelegramGroupMessage(
    db,
    group.chatId,
    `✅ <b>Kết nối Siris thành công</b>\nNhóm: ${group.title}\nNgười thử: ${ctx.fullName || ctx.email}`,
    { messageThreadId: group.messageThreadId, protectContent: !group.allowForward },
  )
  if (!res.ok) throw new ValidationError(`Không gửi được tin thử: ${res.error}`)
}

export async function listNotificationRules(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
): Promise<TelegramNotificationRuleRow[]> {
  assertGlobalSettings(ctx)
  const rows = await db
    .select({
      rule: telegramNotificationRules,
      groupTitle: telegramGroups.title,
      groupChatId: telegramGroups.chatId,
      groupThreadId: telegramGroups.messageThreadId,
      groupAllowForward: telegramGroups.allowForward,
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
    groupAllowForward: r.groupAllowForward,
  }))
}

function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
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
    scheduleDate?: string | null
    scheduleDays?: number[] | null
    messageTemplate?: string | null
  },
) {
  assertGlobalSettings(ctx)
  const meta = TELEGRAM_EVENT_META[input.eventType]
  if (!meta) throw new ValidationError('Loại thông báo không hợp lệ')
  const name = input.name.trim() || meta.label
  const scheduled = isScheduledEventType(input.eventType)
  const scheduleTime = scheduled ? input.scheduleTime?.trim() || meta.defaultScheduleTime || '08:00' : null
  if (scheduleTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduleTime)) {
    throw new ValidationError('Giờ gửi phải có dạng HH:MM (ví dụ 08:00)')
  }
  const rawDate = scheduled && input.eventType === 'custom_scheduled' ? input.scheduleDate?.trim() || null : null
  if (rawDate && !isValidIsoDate(rawDate)) {
    throw new ValidationError('Ngày gửi không hợp lệ')
  }
  let scheduleDays: number[] | null = null
  if (scheduled && input.eventType === 'custom_scheduled' && !rawDate && input.scheduleDays?.length) {
    const clean = [...new Set(input.scheduleDays)]
    if (clean.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw new ValidationError('Thứ trong tuần không hợp lệ')
    }
    clean.sort((a, b) => a - b)
    if (clean.length > 0 && clean.length < 7) scheduleDays = clean
  }
  const [group] = await db
    .select({ id: telegramGroups.id })
    .from(telegramGroups)
    .where(and(eq(telegramGroups.id, input.groupId), eq(telegramGroups.botUsername, currentBotScope())))
  if (!group) throw new ValidationError('Nhóm Telegram không thuộc bot hiện tại')

  return db.transaction(async (tx) => {
    const now = new Date()
    const messageTemplate = input.messageTemplate !== undefined ? input.messageTemplate?.trim() || null : undefined
    if (input.eventType === 'custom_scheduled' && messageTemplate === null) {
      throw new ValidationError('Nhập nội dung thông báo cần gửi')
    }
    if (!input.id && input.eventType === 'custom_scheduled' && !messageTemplate) {
      throw new ValidationError('Nhập nội dung thông báo cần gửi')
    }
    const values = {
      name,
      eventType: input.eventType,
      groupId: input.groupId,
      facilityIds: input.eventType === 'custom_scheduled' ? [] : (input.facilityIds ?? []),
      enabled: input.enabled ?? true,
      scheduleTime,
      scheduleDate: rawDate,
      scheduleDays,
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
      const [before] = await tx
        .select()
        .from(telegramNotificationRules)
        .where(eq(telegramNotificationRules.id, input.id))
      if (!before) throw new ValidationError('Không tìm thấy quy tắc')
      if (input.eventType === 'custom_scheduled' && messageTemplate === undefined && !before.messageTemplate?.trim()) {
        throw new ValidationError('Nhập nội dung thông báo cần gửi')
      }
      const [updated] = await tx
        .update(telegramNotificationRules)
        .set({
          ...values,
          ...(rawDate && rawDate !== before.scheduleDate ? { lastSentDate: null } : {}),
        })
        .where(eq(telegramNotificationRules.id, input.id))
        .returning()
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
  assertGlobalSettings(ctx)
  const [updated] = await db
    .update(telegramNotificationRules)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(telegramNotificationRules.id, id))
    .returning()
  if (!updated) throw new ValidationError('Không tìm thấy quy tắc')
  return updated
}

export async function deleteNotificationRule(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertGlobalSettings(ctx)
  const [removed] = await db.delete(telegramNotificationRules).where(eq(telegramNotificationRules.id, id)).returning()
  if (!removed) throw new ValidationError('Không tìm thấy quy tắc')
}

/** Nơi nhận đang bật của bot hiện tại, để module khác gửi thẳng vào đó. */
export async function findTelegramGroup(db: Pick<DB, 'select'>, id: string): Promise<TelegramGroupRow | null> {
  const [row] = await db
    .select()
    .from(telegramGroups)
    .where(
      and(
        eq(telegramGroups.id, id),
        eq(telegramGroups.isActive, true),
        eq(telegramGroups.botUsername, currentBotScope()),
      ),
    )
  return row ?? null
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
    /** Ảnh gửi ngay trước tin, ở cùng nhóm và topic. */
    photos?: TelegramPhoto[]
    photoCaption?: string
  },
): Promise<{ matched: number; sent: number; errors: string[]; messages: { chatId: string; messageId: number }[] }> {
  let matched = 0
  let sent = 0
  const errors: string[] = []
  const messages: { chatId: string; messageId: number }[] = []
  try {
    const rows = await db
      .select({
        rule: telegramNotificationRules,
        chatId: telegramGroups.chatId,
        threadId: telegramGroups.messageThreadId,
        allowForward: telegramGroups.allowForward,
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
      // Nhóm cho phép chuyển tiếp thì bỏ chặn, trừ khi nơi gọi đòi chặn hẳn.
      const protect = (payload.protectContent ?? true) && !row.allowForward
      if (payload.photos?.length)
        await sendTelegramPhotos(row.chatId, payload.photos, {
          messageThreadId: row.threadId,
          caption: payload.photoCaption,
          protectContent: protect,
        })
      const res = await sendTelegramGroupMessage(db, row.chatId, finalText, {
        messageThreadId: row.threadId,
        replyMarkup: payload.replyMarkup,
        protectContent: protect,
      })
      if (res.ok) {
        sent += 1
        if (res.messageId) messages.push({ chatId: res.chatId, messageId: res.messageId })
      } else errors.push(res.error)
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
  return { matched, sent, errors, messages }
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
      allowForward: telegramGroups.allowForward,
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

export async function markScheduledRuleResult(
  db: DB,
  ruleId: string,
  ok: boolean,
  error?: string,
  opts?: { disableOnSuccess?: boolean },
): Promise<void> {
  await db
    .update(telegramNotificationRules)
    .set({
      ...(ok
        ? { lastSentAt: new Date(), lastError: null, ...(opts?.disableOnSuccess ? { enabled: false } : {}) }
        : { lastError: error ?? 'Gửi thất bại' }),
      updatedAt: new Date(),
    })
    .where(eq(telegramNotificationRules.id, ruleId))
}
