import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { parseInput } from '@/lib/zod-errors'
import { readAppSetting, writeAppSetting } from '@/modules/platform'
import {
  CORRECTION_NOTICE_DEFAULTS,
  CORRECTION_NOTICE_KEY,
  correctionNoticeSchema,
  type CorrectionNotice,
} from '../../domain/correction-notice'

/** Chưa lưu lần nào, hoặc dữ liệu cũ không còn hợp lệ, thì dùng mẫu mặc định. */
export async function getCorrectionNotice(db: Pick<DB, 'select'>): Promise<CorrectionNotice> {
  const parsed = correctionNoticeSchema.safeParse(await readAppSetting(db, CORRECTION_NOTICE_KEY))
  return parsed.success ? parsed.data : CORRECTION_NOTICE_DEFAULTS
}

export async function saveCorrectionNotice(db: DB, ctx: AccessContext, input: unknown): Promise<CorrectionNotice> {
  const next = parseInput(correctionNoticeSchema, input)
  await writeAppSetting(db, ctx, CORRECTION_NOTICE_KEY, next, 'Sửa mẫu tin duyệt sửa chấm công')
  return next
}
