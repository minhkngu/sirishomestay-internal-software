import { describe, expect, it } from 'vitest'
import { createTestDb } from '../helpers/db'
import { buildBaselineWorld, renderBaseline, PROFILES } from '../helpers/baseline-access'

const BASELINE_FILE = '../../docs/superpowers/plans/2026-12-22-thuc-hien-de-an-siris-ma-tran-hien-trang.md'

describe('mốc quyền hiện hành (đầu việc 01)', () => {
  it('khớp tệp mốc đã lưu: mọi chênh lệch phải được giải thích', async () => {
    const db = await createTestDb()
    const world = await buildBaselineWorld(db)
    await expect(renderBaseline(world)).toMatchFileSnapshot(BASELINE_FILE)
  })

  it('dựng đủ hồ sơ và đọc đúng cơ sở, quyền từ DB', async () => {
    const db = await createTestDb()
    const world = await buildBaselineWorld(db)
    expect(Object.keys(world.ctx)).toHaveLength(PROFILES.length)
    expect(world.ctx.admin.isAdmin).toBe(true)
    expect(world.ctx.admin.facilityCount).toBe(3)
    // Người từng bị rút quyền chỉ giữ quyền cấp riêng, không lấy lại quyền của vai trò mẫu.
    expect([...world.ctx.rutquyen.permissions].sort()).toEqual(['contracts', 'tenants'])
  })
})
