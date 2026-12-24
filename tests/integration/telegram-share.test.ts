import { beforeEach, describe, expect, it } from 'vitest'
import { telegramGroups, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import {
  getTelegramShareSettings,
  listEntityAuditLogs,
  listShareDestinations,
  recordAudit,
  saveTelegramShareSettings,
  shareRecordToTelegram,
} from '@/modules/platform'
import { createTestDb } from '../helpers/db'

describe('chia sẻ nhanh bản ghi qua Telegram', () => {
  let db: DB
  let staff: AccessContext

  beforeEach(async () => {
    db = await createTestDb()
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({
      id: userId,
      email: 'staff@test.invalid',
      fullName: 'Nhân viên A',
      telegramUserId: '111111',
      telegramUsername: 'nv_a',
      isActive: true,
    })
    staff = {
      userId,
      email: 'staff@test.invalid',
      fullName: 'Nhân viên A',
      permissions: new Set(),
      facilityIds: new Set(),
      isAdmin: false,
    }
  })

  it('chỉ liệt kê nhóm đang bật và thành viên đang hoạt động có liên kết Telegram', async () => {
    await db.insert(telegramGroups).values([
      {
        botUsername: 'sirispms_bot',
        chatId: '-1001',
        title: 'Nhóm Vận Hành',
        chatType: 'supergroup',
        isActive: true,
      },
      {
        botUsername: 'sirispms_bot',
        chatId: '-1002',
        title: 'Nhóm Đã Tắt',
        chatType: 'supergroup',
        isActive: false,
      },
      {
        botUsername: 'other_bot',
        chatId: '-1003',
        title: 'Nhóm Bot Khác',
        chatType: 'supergroup',
        isActive: true,
      },
    ])
    await db.insert(userProfiles).values([
      {
        id: crypto.randomUUID(),
        email: 'nolink@test.invalid',
        fullName: 'Chưa liên kết',
        isActive: true,
      },
      {
        id: crypto.randomUUID(),
        email: 'inactive@test.invalid',
        fullName: 'Đã nghỉ việc',
        telegramUserId: '222222',
        isActive: false,
      },
    ])

    const dest = await listShareDestinations(db, staff)
    expect(dest.groups.map((g) => g.title)).toEqual(['Nhóm Vận Hành'])
    expect(dest.users.map((u) => u.fullName)).toEqual(['Nhân viên A'])
  })

  it('từ chối khi không chọn nơi nhận, đường dẫn ngoài hoặc nhóm không hợp lệ', async () => {
    await expect(
      shareRecordToTelegram(db, staff, {
        groupIds: [],
        userIds: [],
        title: 'Hoá đơn HD-01',
      }),
    ).rejects.toThrow('Chọn ít nhất một nhóm hoặc người nhận')

    await expect(
      shareRecordToTelegram(db, staff, {
        groupIds: [crypto.randomUUID()],
        userIds: [],
        title: 'Hoá đơn HD-01',
        href: '//evil.example/phish',
      }),
    ).rejects.toThrow('Đường dẫn không hợp lệ')

    await expect(
      shareRecordToTelegram(db, staff, {
        groupIds: [crypto.randomUUID()],
        userIds: [],
        title: 'Hoá đơn HD-01',
      }),
    ).rejects.toThrow('Người nhận không có quyền xem mục này hoặc không hợp lệ')
  })

  it('chỉ liệt kê và cho phép gửi tới người có quyền xem tối thiểu mục đang chia sẻ', async () => {
    const viewerId = crypto.randomUUID()
    const adminId = crypto.randomUUID()
    await db.insert(userProfiles).values([
      {
        id: viewerId,
        email: 'viewer@test.invalid',
        fullName: 'Nhân viên Kho',
        telegramUserId: '333333',
        isActive: true,
      },
      {
        id: adminId,
        email: 'boss@test.invalid',
        fullName: 'Quản trị',
        telegramUserId: '444444',
        isActive: true,
        isAdmin: true,
      },
    ])
    await db.insert(userPermissions).values({ userId: viewerId, permission: 'catalog_view' })

    const dest = await listShareDestinations(db, staff, '/catalog')
    expect(dest.users.map((u) => u.fullName)).toEqual(['Nhân viên Kho', 'Quản trị'])
    // Tab Mẫu trong trang Tài sản xét theo quyền mẫu, không theo quyền Tài sản.
    const tab = await listShareDestinations(db, staff, '/assets?tab=models&focus=1')
    expect(tab.users.map((u) => u.fullName)).toEqual(['Nhân viên Kho', 'Quản trị'])

    await expect(
      shareRecordToTelegram(db, staff, {
        groupIds: [],
        userIds: [staff.userId],
        title: 'Danh mục tài sản',
        href: '/catalog',
      }),
    ).rejects.toThrow('Người nhận không có quyền xem mục này hoặc không hợp lệ')
  })

  it('lưu cài đặt chia sẻ trong Cài đặt: bật/tắt và giới hạn nhóm được phép', async () => {
    const [g1, g2] = await db
      .insert(telegramGroups)
      .values([
        { botUsername: 'sirispms_bot', chatId: '-2001', title: 'Nhóm A', chatType: 'supergroup', isActive: true },
        { botUsername: 'sirispms_bot', chatId: '-2002', title: 'Nhóm B', chatType: 'supergroup', isActive: true },
      ])
      .returning()

    const adminCtx: AccessContext = { ...staff, isAdmin: true }
    const saved = await saveTelegramShareSettings(db, adminCtx, {
      enabled: true,
      template: '📤 {link} · {nguoi_gui}',
      allowedGroupIds: [g1.id],
    })
    expect(saved.allowedGroupIds).toEqual([g1.id])

    const loaded = await getTelegramShareSettings(db)
    expect(loaded.template).toBe('📤 {link} · {nguoi_gui}')

    const dest = await listShareDestinations(db, staff)
    expect(dest.groups.map((g) => g.id)).toEqual([g1.id])
    expect(dest.groups.map((g) => g.id)).not.toContain(g2.id)

    await saveTelegramShareSettings(db, adminCtx, {
      enabled: false,
      template: saved.template,
      allowedGroupIds: [],
    })
    await expect(
      shareRecordToTelegram(db, staff, {
        groupIds: [g1.id],
        userIds: [],
        title: 'Mua hàng',
      }),
    ).rejects.toThrow('đang tắt trong Cài đặt')
  })

  it('xem lịch sử chỉnh sửa (audit log) theo dòng và kiểm tra quyền xem', async () => {
    const entityId = crypto.randomUUID()
    await recordAudit(db, staff, {
      action: 'create',
      entity: 'asset_model',
      entityId,
      summary: 'Tạo sản phẩm PCCC',
      after: { name: 'Bình PCCC', defaultPrice: 500000 },
    })
    await recordAudit(db, staff, {
      action: 'update',
      entity: 'asset_model',
      entityId,
      summary: 'Sửa giá sản phẩm PCCC',
      before: { name: 'Bình PCCC', defaultPrice: 500000 },
      after: { name: 'Bình PCCC', defaultPrice: 600000 },
    })

    await expect(listEntityAuditLogs(db, staff, entityId, '/catalog')).rejects.toThrow('không có quyền xem lịch sử')

    const viewerId = crypto.randomUUID()
    await db.insert(userProfiles).values({
      id: viewerId,
      email: 'asset-viewer@test.invalid',
      fullName: 'Người xem tài sản',
      isActive: true,
    })
    await db.insert(userPermissions).values({ userId: viewerId, permission: 'catalog_view' })
    const viewerCtx: AccessContext = {
      userId: viewerId,
      email: 'asset-viewer@test.invalid',
      fullName: 'Người xem tài sản',
      permissions: new Set(['catalog_view']),
      facilityIds: new Set(),
      isAdmin: false,
    }

    const history = await listEntityAuditLogs(db, viewerCtx, entityId, '/catalog')
    expect(history).toHaveLength(2)
    expect(history[0].action).toBe('update')
    expect(history[0].changes).toEqual([{ field: 'Giá tham khảo', before: '500.000', after: '600.000' }])
  })
})
