import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { facilities, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertGlobalSettings, ForbiddenError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { destinationLabel } from '@/lib/telegram/destination'
import { listNotificationRules, listTelegramGroups, readAppSetting, writeAppSetting } from '@/modules/platform'
import { setUserPermission } from '@/modules/users'
import { APPROVAL_DEFAULTS, approvalSettingsSchema, type ApprovalSettings } from '../../domain/approval-settings'

const KEY = 'paymentApproval'
const EVENT = 'payment_request'

/** Chưa lưu lần nào, hoặc dữ liệu cũ không còn hợp lệ, thì dùng mặc định. */
export async function getApprovalSettings(db: Pick<DB, 'select'>): Promise<ApprovalSettings> {
  const parsed = approvalSettingsSchema.safeParse(await readAppSetting(db, KEY))
  return parsed.success ? parsed.data : APPROVAL_DEFAULTS
}

const paymentRules = async (db: DB, ctx: AccessContext) =>
  (await listNotificationRules(db, ctx)).filter((r) => r.eventType === EVENT)

/** Dữ liệu cho mục Cài đặt, Duyệt chi. */
export async function getApprovalSettingsPage(db: DB, ctx: AccessContext) {
  assertCan(ctx, 'settings')
  const [settings, users, permissions, assigned, groups, rules] = await Promise.all([
    getApprovalSettings(db),
    db.select().from(userProfiles).where(eq(userProfiles.isActive, true)).orderBy(asc(userProfiles.fullName)),
    db.select().from(userPermissions),
    db
      .select({ userId: userFacilities.userId, name: facilities.name })
      .from(userFacilities)
      .innerJoin(facilities, eq(facilities.id, userFacilities.facilityId)),
    listTelegramGroups(db, ctx),
    paymentRules(db, ctx),
  ])
  const has = (userId: string, permission: string) =>
    permissions.some((p) => p.userId === userId && p.permission === permission)
  return {
    settings,
    canManagePeople: ctx.isAdmin,
    people: users
      .map((u) => ({
        id: u.id,
        name: u.fullName,
        isAdmin: u.isAdmin,
        approve: u.isAdmin || has(u.id, 'payments_approve'),
        pay: u.isAdmin || has(u.id, 'payments_pay'),
        facilities: u.isAdmin
          ? 'Tất cả cơ sở'
          : assigned
              .filter((a) => a.userId === u.id)
              .map((a) => a.name)
              .join(', '),
        telegram: u.telegramUserId ? (u.telegramUsername ? `@${u.telegramUsername}` : 'Đã liên kết') : null,
      }))
      .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin)),
    groups: groups.filter((g) => g.isActive).map((g) => ({ id: g.id, label: destinationLabel(g) })),
    /** Nơi quy tắc Telegram "Yêu cầu thanh toán" đang gửi; rỗng khi chưa có quy tắc đang bật. */
    ruleTargets: rules
      .filter((r) => r.enabled)
      .map((r) => destinationLabel({ title: r.groupTitle, messageThreadId: r.groupThreadId }))
      .join(', '),
  }
}
export type ApprovalSettingsPage = Awaited<ReturnType<typeof getApprovalSettingsPage>>

const saveInput = z.object({
  settings: approvalSettingsSchema,
  /** Chỉ những người vừa đổi quyền. */
  people: z.array(z.object({ userId: z.uuid(), approve: z.boolean(), pay: z.boolean() })),
})

export async function saveApprovalSettings(db: DB, ctx: AccessContext, rawInput: unknown): Promise<void> {
  assertGlobalSettings(ctx)
  const parsed = saveInput.safeParse(rawInput)
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
  const { settings, people } = parsed.data
  if (people.length && !ctx.isAdmin) throw new ForbiddenError('Chỉ quản trị viên đổi được người duyệt, người chi')

  await writeAppSetting(db, ctx, KEY, settings, 'Sửa cài đặt duyệt chi')
  for (const person of people) {
    await setUserPermission(db, ctx, person.userId, 'payments_approve', person.approve)
    await setUserPermission(db, ctx, person.userId, 'payments_pay', person.pay)
  }
}
