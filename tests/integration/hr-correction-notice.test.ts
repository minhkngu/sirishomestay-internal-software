import { beforeEach, describe, expect, it } from 'vitest'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { getCorrectionNotice } from '@/modules/hr-attendance'
import { saveCorrectionNotice } from '@/modules/hr-attendance/server/corrections/notice'
import { createTestDb } from '../helpers/db'

const person = (permissions: Permission[], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: `${crypto.randomUUID()}@example.com`,
  fullName: 'Người dùng',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin,
})

describe('mẫu tin duyệt sửa chấm công', () => {
  let db: DB
  const boss = person([], true)

  beforeEach(async () => {
    db = await createTestDb()
  })

  it('chưa lưu thì dùng mẫu mặc định (rỗng)', async () => {
    expect(await getCorrectionNotice(db)).toEqual({ template: '' })
  })

  it('lưu rồi đọc lại; lưu rỗng là quay về mẫu mặc định', async () => {
    await saveCorrectionNotice(db, boss, { template: '🕒 <b>{{nhan_vien}}</b> xin sửa công: {{ly_do}}' })
    expect((await getCorrectionNotice(db)).template).toBe('🕒 <b>{{nhan_vien}}</b> xin sửa công: {{ly_do}}')
    await saveCorrectionNotice(db, boss, { template: '' })
    expect(await getCorrectionNotice(db)).toEqual({ template: '' })
  })

  it('thẻ lạ hoặc thẻ không đóng bị từ chối, vì Telegram sẽ bỏ cả tin', async () => {
    await expect(saveCorrectionNotice(db, boss, { template: '<b>{{nhan_vien}}' })).rejects.toThrow(ValidationError)
    await expect(saveCorrectionNotice(db, boss, { template: '<script>x</script>' })).rejects.toThrow(ValidationError)
    expect(await getCorrectionNotice(db)).toEqual({ template: '' })
  })

  it('chỉ người có quyền cài đặt chung được sửa mẫu', async () => {
    await expect(saveCorrectionNotice(db, person(['hr_attendance']), { template: 'x' })).rejects.toThrow(ForbiddenError)
  })
})
