import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { hrShiftTemplates } from '@/db'
import type { DB } from '@/db/client'
import { assertCanView, assertGlobalSettings, NotFoundError, type AccessContext } from '@/domain/access'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Nhập giờ theo dạng 00:00–23:59')
const endTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Giờ kết thúc không hợp lệ')
const templateSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Nhập tên ca').max(100),
  startTime: time,
  endTime,
  active: z.boolean().default(true),
})
export type ShiftTemplate = typeof hrShiftTemplates.$inferSelect

export async function listShiftTemplatesForSettings(db: DB, ctx: AccessContext): Promise<ShiftTemplate[]> {
  assertCanView(ctx, 'settings')
  return db.select().from(hrShiftTemplates).orderBy(asc(hrShiftTemplates.name), asc(hrShiftTemplates.id))
}
export async function listShiftTemplateOptions(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'hr_schedule')
  return db
    .select({
      id: hrShiftTemplates.id,
      name: hrShiftTemplates.name,
      startTime: hrShiftTemplates.startTime,
      endTime: hrShiftTemplates.endTime,
    })
    .from(hrShiftTemplates)
    .where(eq(hrShiftTemplates.active, true))
    .orderBy(asc(hrShiftTemplates.name), asc(hrShiftTemplates.id))
}
export async function listShiftTemplatesForEmployees(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'hr')
  return db
    .select({
      id: hrShiftTemplates.id,
      name: hrShiftTemplates.name,
      startTime: hrShiftTemplates.startTime,
      endTime: hrShiftTemplates.endTime,
      active: hrShiftTemplates.active,
    })
    .from(hrShiftTemplates)
    .orderBy(asc(hrShiftTemplates.name), asc(hrShiftTemplates.id))
}
export async function saveShiftTemplate(db: DB, ctx: AccessContext, input: unknown): Promise<ShiftTemplate> {
  assertGlobalSettings(ctx)
  const { id, ...data } = parseInput(templateSchema, input)
  return db.transaction(async (tx) => {
    const [before] = id ? await tx.select().from(hrShiftTemplates).where(eq(hrShiftTemplates.id, id)).for('update') : []
    if (id && !before) throw new NotFoundError()
    const [row] = id
      ? await tx
          .update(hrShiftTemplates)
          .set({ ...data, updatedAt: new Date() })
          .where(eq(hrShiftTemplates.id, id))
          .returning()
      : await tx.insert(hrShiftTemplates).values(data).returning()
    await recordAudit(tx, ctx, {
      action: id ? 'update' : 'create',
      entity: 'hr_shift_template',
      entityId: row.id,
      summary: `${id ? 'Sửa' : 'Thêm'} mẫu ca ${row.name}`,
      before,
      after: row,
    })
    return row
  })
}
