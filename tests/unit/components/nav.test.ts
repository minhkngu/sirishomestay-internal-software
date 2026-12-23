import { describe, expect, it } from 'vitest'
import { NAV_ITEMS, NAV_SECTION_LABELS, NAV_SECTION_ORDER, MY_HR_PAGES, navHrefsFor } from '@/components/app-shell/nav'
import { NAV_ROUTES } from '@/components/app-shell/nav-routes'
import type { AccessContext, Permission } from '@/domain/access'

const ctxOf = (permissions: Permission[], isAdmin = false): AccessContext => ({
  userId: 'u',
  email: 'u@x.com',
  fullName: 'U',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin,
})

/** Nhóm hiện ra với một tài khoản: nhóm không có đích nào được phép mở thì không xuất hiện. */
const visibleGroups = (hrefs: string[]) =>
  NAV_SECTION_ORDER.filter((s) => NAV_ITEMS.some((i) => i.section === s && hrefs.includes(i.href)))

describe('khung tám nhóm điều hướng', () => {
  it('đúng tám nhóm theo đề án, theo thứ tự, mỗi nhóm có tên và ít nhất một mục', () => {
    expect(NAV_SECTION_ORDER.map((s) => NAV_SECTION_LABELS[s])).toEqual([
      'Hôm nay',
      'Phòng & cơ sở',
      'Khách & lưu trú',
      'Vận hành',
      'Tài chính',
      'Nhân sự',
      'Của tôi',
      'Quản trị',
    ])
    for (const section of NAV_SECTION_ORDER) expect(NAV_ITEMS.some((i) => i.section === section)).toBe(true)
  })

  it('mỗi mục có mã ổn định và đường dẫn không trùng; danh sách thuần NAV_ROUTES khớp từng mục', () => {
    const ids = NAV_ITEMS.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => /^[a-z][a-z_]*$/.test(id))).toBe(true)
    const hrefs = NAV_ITEMS.map((i) => i.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
    expect([...NAV_ROUTES.map((r) => r.href)].sort()).toEqual([...hrefs].sort())
    for (const r of NAV_ROUTES) expect(NAV_ITEMS.find((i) => i.href === r.href)?.label).toBe(r.label)
  })

  it('các mục cùng một nhóm đứng liền nhau', () => {
    const sequence = NAV_ITEMS.map((i) => i.section).filter((s, idx, all) => idx === 0 || all[idx - 1] !== s)
    expect(new Set(sequence).size).toBe(sequence.length)
    expect(sequence).toEqual(NAV_SECTION_ORDER)
  })

  it('tài khoản chưa có quyền nào chỉ thấy nhóm có đích mở được, và nhóm Phòng, Vận hành, Quản trị không hiện', () => {
    const hrefs = navHrefsFor(ctxOf([]), false)
    expect(hrefs).toEqual(expect.arrayContaining(['/', '/tasks', '/approvals', '/payments']))
    expect(visibleGroups(hrefs)).toEqual(['today', 'finance'])
  })

  it('có quyền thì nhóm xuất hiện đúng; sáu trang Của tôi chỉ hiện khi đã liên kết hồ sơ nhân viên', () => {
    const lettan = ctxOf(['rooms_view', 'tenants_view', 'contracts_view'])
    expect(visibleGroups(navHrefsFor(lettan, false))).toEqual(['today', 'rooms', 'guests', 'finance'])
    expect(visibleGroups(navHrefsFor(lettan, true))).toEqual(['today', 'rooms', 'guests', 'finance', 'self'])
    expect(navHrefsFor(lettan, false).some((h) => MY_HR_PAGES.includes(h))).toBe(false)
  })

  it('quản trị viên thấy đủ tám nhóm khi có hồ sơ nhân viên', () => {
    expect(visibleGroups(navHrefsFor(ctxOf([], true), true))).toEqual(NAV_SECTION_ORDER)
  })
})
