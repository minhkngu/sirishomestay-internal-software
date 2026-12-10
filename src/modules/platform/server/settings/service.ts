import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { appSettings } from '@/db'
import type { DB } from '@/db/client'
import { assertGlobalSettings, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '../audit'

import type { BankAccount, DueRule } from '@/domain/types'
import { bankAccountSchema } from './schemas'

export const SETTINGS_DEFAULTS = {
  bankAccount: null as BankAccount | null,
  visaWarningDays: 30,
  contractWarningDays: 30,
  proration: 'actual_days' as 'days_30' | 'actual_days',
  dueRule: { kind: 'day_of_invoice_month', day: 5 } as DueRule,
  photoRetentionDays: 30,
  housekeepingMessageTemplate:
    'Chào {{guest_name}}, phòng {{room_code}} có lịch dọn phòng định kỳ vào ngày mai ({{cleaning_date}}). Anh/chị có cần dọn phòng không ạ?\n\nHi {{guest_name}}, room {{room_code}} is scheduled for housekeeping tomorrow ({{cleaning_date}}). Please let us know if you would like us to clean the room.',
  housekeepingReminderHour: 17,
}
export type Settings = typeof SETTINGS_DEFAULTS

const DAYS_MSG = 'Số ngày phải từ 1 đến 365'
const days = z.number({ error: DAYS_MSG }).int(DAYS_MSG).min(1, DAYS_MSG).max(365, DAYS_MSG)
export const dueRuleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('day_of_next_month'),
    day: z.number().int().min(1, 'Ngày phải từ 1 đến 31').max(31, 'Ngày phải từ 1 đến 31'),
  }),
  z.object({
    kind: z.literal('day_of_invoice_month'),
    day: z.number().int().min(1, 'Ngày phải từ 1 đến 31').max(31, 'Ngày phải từ 1 đến 31'),
  }),
  z.object({
    kind: z.literal('days_after_approval'),
    days: z.number().int().min(0, 'Số ngày phải từ 0 đến 90').max(90, 'Số ngày phải từ 0 đến 90'),
  }),
])
const settingsPatch = z.object({
  bankAccount: bankAccountSchema.nullable().optional(),
  visaWarningDays: days.optional(),
  contractWarningDays: days.optional(),
  photoRetentionDays: days.optional(),
  dueRule: dueRuleSchema.optional(),
  proration: z.enum(['days_30', 'actual_days']).optional(),
  housekeepingMessageTemplate: z.string().trim().min(1, 'Nhập mẫu tin nhắn').max(2000).optional(),
  housekeepingReminderHour: z
    .number({ error: 'Giờ nhắc phải từ 0 đến 23' })
    .int('Giờ nhắc phải từ 0 đến 23')
    .min(0, 'Giờ nhắc phải từ 0 đến 23')
    .max(23, 'Giờ nhắc phải từ 0 đến 23')
    .optional(),
})

export async function getSettings(db: Pick<DB, 'select'>): Promise<Settings> {
  const rows = await db.select().from(appSettings)
  const merged: Record<string, unknown> = { ...SETTINGS_DEFAULTS }
  for (const r of rows) if (r.key in SETTINGS_DEFAULTS) merged[r.key] = r.value
  return merged as Settings
}

export async function updateSettings(db: DB, ctx: AccessContext, partial: Partial<Settings>): Promise<Settings> {
  assertGlobalSettings(ctx)
  const parsed = settingsPatch.safeParse(partial)
  if (!parsed.success) {
    const key = String(parsed.error.issues[0].path[0] ?? '_')
    throw new ValidationError(parsed.error.issues[0].message, { [key]: parsed.error.issues[0].message })
  }
  return db.transaction(async (tx) => {
    const before = await getSettings(tx)
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value === undefined) continue
      await tx
        .insert(appSettings)
        .values({ key, value })
        .onConflictDoUpdate({ target: appSettings.key, set: { value } })
    }
    const after = await getSettings(tx)
    await recordAudit(tx, ctx, { action: 'update', entity: 'settings', summary: 'Sửa cài đặt chung', before, after })
    return after
  })
}

/** Cài đặt riêng của module khác: module đó tự kiểm dữ liệu, ở đây chỉ đọc ghi theo khoá. */
export async function readAppSetting(db: Pick<DB, 'select'>, key: string): Promise<unknown> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key))
  return row?.value
}

export async function writeAppSetting(db: DB, ctx: AccessContext, key: string, value: unknown, summary: string) {
  assertGlobalSettings(ctx)
  await db.transaction(async (tx) => {
    const before = await readAppSetting(tx, key)
    await tx.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } })
    await recordAudit(tx, ctx, { action: 'update', entity: 'settings', summary, before, after: value })
  })
}
