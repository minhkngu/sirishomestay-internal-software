import { describe, expect, it } from 'vitest'
import {
  effectiveLevel,
  grantFromTrace,
  levelChoices,
  setOwnLevel,
  summarizeAccess,
} from '@/modules/users/domain/permission-matrix'

describe('ma trận quyền', () => {
  it('chỉ hiện mức mà nghiệp vụ hỗ trợ; giữ mức cũ vượt trần để không mất quyền âm thầm', () => {
    expect(levelChoices('rooms', 'none')).toEqual(['none', 'view', 'edit', 'delete'])
    expect(levelChoices('users', 'none')).toEqual(['none', 'view'])
    expect(levelChoices('users', 'edit')).toEqual(['none', 'view', 'edit'])
    expect(levelChoices('templates', 'none')).not.toContain('delete')
  })

  it('mức hiệu lực là mức cao hơn giữa cấp riêng và vai trò', () => {
    expect(effectiveLevel(['rooms_view'], ['rooms'], 'rooms')).toBe('edit')
    expect(effectiveLevel(['rooms', 'rooms_delete'], ['rooms_view'], 'rooms')).toBe('delete')
  })

  it('chọn mức bằng mức vai trò thì bỏ phần cấp riêng của trang đó, không đụng trang khác', () => {
    expect(setOwnLevel(['rooms', 'invoices'], ['rooms_view'], 'rooms', 'view')).toEqual(['invoices'])
    expect(new Set(setOwnLevel(['invoices'], ['rooms_view'], 'rooms', 'delete'))).toEqual(
      new Set(['invoices', 'rooms', 'rooms_delete']),
    )
    expect(setOwnLevel(['rooms'], [], 'rooms', 'none')).toEqual([])
  })

  it('thẻ quyền hiệu lực tóm tắt bốn dòng', () => {
    const lines = summarizeAccess({
      isAdmin: false,
      allFacilities: false,
      facilityNames: ['Bình Thạnh'],
      permissions: ['rooms', 'rooms_delete', 'invoices_view', 'payments_approve'],
      telegramLinked: true,
      employeeName: null,
    })
    expect(lines).toEqual([
      { label: 'Phạm vi', text: '1 cơ sở: Bình Thạnh' },
      { label: 'Sửa được', text: 'Phòng (xoá được)' },
      { label: 'Chỉ xem', text: 'Hoá đơn' },
      { label: 'Duyệt và liên kết', text: expect.stringContaining('Duyệt chi · Telegram đã liên kết') },
    ])
    expect(
      summarizeAccess({
        isAdmin: false,
        allFacilities: true,
        facilityNames: [],
        permissions: [],
        telegramLinked: false,
        employeeName: 'Vy',
      }).map((l) => l.text),
    ).toEqual([
      'Tất cả cơ sở, gồm cơ sở mở sau và khoản Chung',
      'Không có',
      'Không có',
      'Không có · Chưa liên kết Telegram · Hồ sơ nhân viên: Vy',
    ])
  })
})

describe('Bật thử từ Soi quyền', () => {
  const current = { permissions: ['invoices_view' as const], facilityIds: ['f1'] }
  const all = ['f1', 'f2']
  const entry = { permission: 'rooms' as const, allowed: false, sources: [] }

  it('thêm đúng quyền theo thao tác bị chặn', () => {
    expect(
      grantFromTrace(current, { ...entry, kind: 'view', reason: 'missing_permission' }, all).permissions,
    ).toContain('rooms_view')
    expect(
      grantFromTrace(current, { ...entry, kind: 'delete', reason: 'missing_permission' }, all).permissions,
    ).toEqual(expect.arrayContaining(['invoices_view', 'rooms', 'rooms_delete']))
  })

  it('ngoài phạm vi thì thêm cơ sở; bản ghi Chung thì bật tất cả cơ sở', () => {
    expect(
      grantFromTrace(current, { ...entry, kind: 'do', reason: 'out_of_scope', facilityId: 'f2' }, all),
    ).toMatchObject({ facilityIds: ['f1', 'f2'] })
    expect(
      grantFromTrace(current, { ...entry, kind: 'do', reason: 'out_of_scope', facilityId: null }, all),
    ).toMatchObject({ facilityIds: all, allFacilities: true })
  })
})
