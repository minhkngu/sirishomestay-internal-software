import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import { z } from 'zod'
import { telegramGroups, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertGlobalSettings, canView, type AccessContext, type UsePermission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '../audit'
import { loadAccessContext } from '../session'
import { readAppSetting, writeAppSetting } from '../settings/service'
import { currentBotScope, sendTelegramGroupMessage } from '../telegram-notifications'

export const DEFAULT_TELEGRAM_SHARE_TEMPLATE = '📤 {link} — {ghi_chu} · {nguoi_gui}'

export type TelegramShareSettings = {
  enabled: boolean
  template: string
  allowedGroupIds: string[]
}

export const DEFAULT_TELEGRAM_SHARE_SETTINGS: TelegramShareSettings = {
  enabled: true,
  template: DEFAULT_TELEGRAM_SHARE_TEMPLATE,
  allowedGroupIds: [],
}

const shareSettingsInput = z.object({
  enabled: z.boolean(),
  template: z.string().trim().max(300).default(DEFAULT_TELEGRAM_SHARE_TEMPLATE),
  allowedGroupIds: z.array(z.uuid()).max(50).default([]),
})

export async function getTelegramShareSettings(db: Pick<DB, 'select'>): Promise<TelegramShareSettings> {
  const raw = (await readAppSetting(db, 'telegram_share_settings')) as Partial<TelegramShareSettings> | null
  if (!raw || typeof raw !== 'object') return DEFAULT_TELEGRAM_SHARE_SETTINGS
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    template:
      typeof raw.template === 'string' && raw.template.trim() ? raw.template.trim() : DEFAULT_TELEGRAM_SHARE_TEMPLATE,
    allowedGroupIds: Array.isArray(raw.allowedGroupIds)
      ? raw.allowedGroupIds.filter((x): x is string => typeof x === 'string')
      : [],
  }
}

export async function saveTelegramShareSettings(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<TelegramShareSettings> {
  assertGlobalSettings(ctx)
  const data = parseInput(shareSettingsInput, input)
  const next: TelegramShareSettings = {
    enabled: data.enabled,
    template: data.template || DEFAULT_TELEGRAM_SHARE_TEMPLATE,
    allowedGroupIds: [...new Set(data.allowedGroupIds)],
  }
  await writeAppSetting(
    db,
    ctx,
    'telegram_share_settings',
    next,
    `Cập nhật cài đặt chia sẻ Telegram (${next.enabled ? 'Bật' : 'Tắt'})`,
  )
  return next
}

const ROUTE_VIEW_PERMISSIONS: [string, UsePermission[]][] = [
  ['/hr/timesheet', ['hr_schedule', 'hr_attendance']],
  ['/hr/leaves', ['hr_attendance']],
  ['/hr/overtime', ['hr_attendance']],
  ['/hr/payroll', ['hr_payroll']],
  ['/hr/payments', ['hr_payroll']],
  ['/hr/advances', ['hr_payroll']],
  ['/hr/violations', ['hr_payroll']],
  ['/hr', ['hr']],
  ['/my-schedule', ['hr_schedule', 'hr_attendance']],
  ['/my-leaves', ['hr_attendance']],
  ['/my-overtime', ['hr_attendance']],
  ['/my-payroll', ['hr_payroll']],
  ['/my-advances', ['hr_payroll']],
  ['/my-violations', ['hr_payroll']],
  ['/finance-cash', ['payments_pay']],
  ['/payments', ['payments', 'payments_approve', 'payments_pay']],
  ['/cashbook', ['cashbook']],
  ['/short-term-cash', ['short_term_cash']],
  ['/tenants', ['tenants']],
  ['/contracts', ['contracts']],
  ['/meters', ['meters']],
  ['/invoices', ['invoices']],
  ['/incidents', ['incidents']],
  ['/maintenance', ['maintenance']],
  ['/assets', ['assets']],
  ['/catalog', ['catalog']],
  ['/purchasing', ['purchasing']],
  ['/contacts', ['contacts']],
  ['/short-term-guests', ['tenants']],
  ['/housekeeping', ['housekeeping', 'tenants']],
  ['/users', ['users']],
  ['/settings', ['settings']],
  ['/templates', ['templates']],
  ['/import', ['import']],
  ['/audit', ['audit']],
]

export function requiredViewPermissionsForPath(path?: string): UsePermission[] {
  if (!path) return []
  const clean = path.split(/[?#]/)[0]?.trim() ?? ''
  // Tab Mẫu trong trang Tài sản giữ quyền của Danh mục.
  if (clean === '/assets' && /[?&]tab=models\b/.test(path)) return ['catalog']
  for (const [prefix, perms] of ROUTE_VIEW_PERMISSIONS) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) return perms
  }
  return []
}

async function filterUsersWithViewAccess<T extends { id: string }>(db: DB, users: T[], path?: string): Promise<T[]> {
  const required = requiredViewPermissionsForPath(path)
  if (!required.length || !users.length) return users
  const contexts = await Promise.all(users.map((u) => loadAccessContext(db, u.id)))
  return users.filter((_, i) => {
    const recipientCtx = contexts[i]
    return !!recipientCtx && required.some((perm) => canView(recipientCtx, perm))
  })
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export type ShareGroupOption = {
  id: string
  title: string
  isTopic: boolean
}

export type ShareUserOption = {
  id: string
  fullName: string
  telegramUsername: string | null
}

export type ShareDestinations = {
  groups: ShareGroupOption[]
  users: ShareUserOption[]
}

/** Danh sách nhóm Telegram đã duyệt và người trong tổ chức có quyền xem tối thiểu mục đang chia sẻ. */
export async function listShareDestinations(db: DB, _ctx: AccessContext, path?: string): Promise<ShareDestinations> {
  const [shareSettings, groups, rawUsers] = await Promise.all([
    getTelegramShareSettings(db),
    db
      .select({
        id: telegramGroups.id,
        title: telegramGroups.title,
        messageThreadId: telegramGroups.messageThreadId,
      })
      .from(telegramGroups)
      .where(and(eq(telegramGroups.isActive, true), eq(telegramGroups.botUsername, currentBotScope())))
      .orderBy(asc(telegramGroups.title)),
    db
      .select({
        id: userProfiles.id,
        fullName: userProfiles.fullName,
        telegramUsername: userProfiles.telegramUsername,
      })
      .from(userProfiles)
      .where(and(eq(userProfiles.isActive, true), isNotNull(userProfiles.telegramUserId)))
      .orderBy(asc(userProfiles.fullName)),
  ])
  const allowedGroups =
    shareSettings.allowedGroupIds.length > 0
      ? groups.filter((g) => shareSettings.allowedGroupIds.includes(g.id))
      : groups
  const users = await filterUsersWithViewAccess(db, rawUsers, path)
  return {
    groups: allowedGroups.map((g) => ({ id: g.id, title: g.title, isTopic: g.messageThreadId != null })),
    users: users.map((u) => ({ id: u.id, fullName: u.fullName, telegramUsername: u.telegramUsername })),
  }
}

const relativePath = z
  .string()
  .trim()
  .max(300)
  .optional()
  .refine((v) => !v || (v.startsWith('/') && !v.startsWith('//')), 'Đường dẫn không hợp lệ')

export const shareRecordInput = z.object({
  groupIds: z.array(z.uuid()).max(10).default([]),
  userIds: z.array(z.uuid()).max(10).default([]),
  title: z.string().trim().min(1, 'Thiếu tiêu đề bản ghi').max(200),
  lines: z
    .array(z.object({ label: z.string().trim().max(80), value: z.string().trim().max(400) }))
    .max(20)
    .default([]),
  note: z.string().trim().max(500).default(''),
  href: relativePath,
  pathname: relativePath,
})

/** Chia sẻ nhanh một bản ghi từ giao diện web vào nhóm Telegram đã duyệt hoặc người trong tổ chức. */
export async function shareRecordToTelegram(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<{ sent: number; failed: number; errors: string[] }> {
  const data = parseInput(shareRecordInput, input)
  if (data.groupIds.length + data.userIds.length === 0) {
    throw new ValidationError('Chọn ít nhất một nhóm hoặc người nhận')
  }

  const shareSettings = await getTelegramShareSettings(db)
  if (!shareSettings.enabled) {
    throw new ValidationError('Tính năng chia sẻ qua Telegram đang tắt trong Cài đặt')
  }

  const requestedGroupIds =
    shareSettings.allowedGroupIds.length > 0
      ? data.groupIds.filter((id) => shareSettings.allowedGroupIds.includes(id))
      : data.groupIds

  const [groups, rawUsers] = await Promise.all([
    requestedGroupIds.length
      ? db
          .select()
          .from(telegramGroups)
          .where(
            and(
              inArray(telegramGroups.id, requestedGroupIds),
              eq(telegramGroups.isActive, true),
              eq(telegramGroups.botUsername, currentBotScope()),
            ),
          )
      : [],
    data.userIds.length
      ? db
          .select({
            id: userProfiles.id,
            fullName: userProfiles.fullName,
            telegramUserId: userProfiles.telegramUserId,
          })
          .from(userProfiles)
          .where(
            and(
              inArray(userProfiles.id, data.userIds),
              eq(userProfiles.isActive, true),
              isNotNull(userProfiles.telegramUserId),
            ),
          )
      : [],
  ])

  const users = await filterUsersWithViewAccess(db, rawUsers, data.href || data.pathname)

  if (groups.length === 0 && users.length === 0) {
    throw new ValidationError('Người nhận không có quyền xem mục này hoặc không hợp lệ')
  }

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim()
  const fullUrl = data.href && baseUrl ? `${baseUrl.replace(/\/$/, '')}${data.href}` : ''
  const linkPart = fullUrl
    ? `<a href="${escapeHtml(fullUrl)}"><b>${escapeHtml(data.title)}</b></a>`
    : data.href
      ? `<b>${escapeHtml(data.title)}</b> (${escapeHtml(data.href)})`
      : `<b>${escapeHtml(data.title)}</b>`
  const noteText = data.note ? escapeHtml(data.note) : ''
  const senderText = escapeHtml(ctx.fullName || ctx.email)
  const rawTemplate = shareSettings.template || DEFAULT_TELEGRAM_SHARE_TEMPLATE
  const rendered = escapeHtml(rawTemplate)
    .replace(/\{link\}/g, linkPart)
    .replace(/\{tieu_de\}/g, `<b>${escapeHtml(data.title)}</b>`)
    .replace(/\{ghi_chu\}/g, noteText)
    .replace(/\{nguoi_gui\}/g, senderText)
  const html = rendered
    .replace(/\s*—\s*(?=·|$)/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()

  const replyMarkup =
    data.href && baseUrl.startsWith('https://')
      ? { inline_keyboard: [[{ text: 'Mở trên Siris', url: `${baseUrl.replace(/\/$/, '')}${data.href}` }]] }
      : undefined

  let sent = 0
  let failed = 0
  const errors: string[] = []

  for (const group of groups) {
    const res = await sendTelegramGroupMessage(db, group.chatId, html, {
      messageThreadId: group.messageThreadId,
      replyMarkup,
      protectContent: !group.allowForward,
    })
    if (res.ok) sent += 1
    else {
      failed += 1
      errors.push(`${group.title}: ${res.error}`)
    }
  }

  for (const user of users) {
    if (!user.telegramUserId) continue
    const res = await sendTelegramGroupMessage(db, user.telegramUserId, html, {
      replyMarkup,
      protectContent: true,
    })
    if (res.ok) sent += 1
    else {
      failed += 1
      errors.push(`${user.fullName}: ${res.error}`)
    }
  }

  await recordAudit(db, ctx, {
    action: 'create',
    entity: 'telegram_share',
    summary: `Chia sẻ "${data.title}" qua Telegram tới ${sent} nơi nhận`,
  })

  if (sent === 0 && errors.length > 0) {
    throw new ValidationError(errors[0])
  }

  return { sent, failed, errors }
}
