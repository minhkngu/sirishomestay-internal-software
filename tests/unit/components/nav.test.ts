import { describe, expect, it } from 'vitest'
import {
  NAV_ITEMS,
  NAV_SECTION_LABELS,
  NAV_SECTION_ORDER,
  MY_HR_PAGES,
  navHrefsFor,
  spaceTabHrefs,
} from '@/components/app-shell/nav'
import { LEGACY_ROUTES, NAV_ROUTES, currentHref, menuPathOf } from '@/components/app-shell/nav-routes'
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
      'Khách & hợp đồng',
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
    // quyền Khách hàng cũng mở Dọn phòng nên nhóm Vận hành hiện
    expect(visibleGroups(navHrefsFor(lettan, false))).toEqual(['today', 'rooms', 'guests', 'operations', 'finance'])
    expect(visibleGroups(navHrefsFor(lettan, true))).toEqual([
      'today',
      'rooms',
      'guests',
      'operations',
      'finance',
      'self',
    ])
    expect(navHrefsFor(lettan, false).some((h) => MY_HR_PAGES.includes(h))).toBe(false)
  })

  it('quản trị viên thấy đủ tám nhóm khi có hồ sơ nhân viên', () => {
    expect(visibleGroups(navHrefsFor(ctxOf([], true), true))).toEqual(NAV_SECTION_ORDER)
  })

  it('P09B: nhóm Khách & hợp đồng có đúng bốn mục, Khách hàng chỉ một mục và không có tab lưu trú thứ hai', () => {
    expect(NAV_SECTION_LABELS.guests).toBe('Khách & hợp đồng')
    expect(NAV_ITEMS.filter((i) => i.section === 'guests').map((i) => i.label)).toEqual([
      'Khách hàng',
      'Hợp đồng',
      'Chỉ số',
      'Hoá đơn',
    ])
    const customers = NAV_ITEMS.filter((i) => i.id === 'customers')
    expect(customers).toHaveLength(1)
    expect(customers[0]).toMatchObject({ href: '/tenants', label: 'Khách hàng', requires: 'tenants' })
    // không còn mục nào dùng nhãn cũ cho danh bạ
    expect(NAV_ITEMS.filter((i) => ['Khách thuê', 'Khách ngắn hạn'].includes(i.label))).toEqual([])
    expect(NAV_ROUTES.filter((r) => ['Khách thuê', 'Khách ngắn hạn'].includes(r.label))).toEqual([])
  })

  it('08: không còn mục Lượt ở ngắn hạn riêng; đường cũ /short-term-guests quy về Khách hàng, giữ bộ lọc', () => {
    expect(NAV_ITEMS.some((i) => i.id === 'stays' || i.href === '/short-term-guests')).toBe(false)
    expect(NAV_ROUTES.map((r) => r.href as string)).not.toContain('/short-term-guests')
    expect(LEGACY_ROUTES[0]).toEqual({ href: '/short-term-guests', to: '/tenants' })
    expect(currentHref('/short-term-guests')).toBe('/tenants')
    expect(currentHref('/rooms')).toBe('/rooms')
    // đích mới có mặt trong menu nên đường cũ luôn đến được một mục có thật
    expect(NAV_ITEMS.some((i) => i.href === LEGACY_ROUTES[0].to)).toBe(true)
  })

  it('09: Nhân sự và Của tôi còn ba không gian; trang con là tab, ghim cũ quy về mục cha', () => {
    const hr = NAV_ITEMS.filter((i) => i.section === 'hr').map((i) => i.href)
    expect(hr).toEqual(['/hr', '/hr/timesheet', '/hr/payroll'])
    const self = NAV_ITEMS.filter((i) => i.section === 'self').map((i) => i.href)
    expect(self).toEqual(['/my-schedule', '/my-payroll', '/my-advances'])
    expect(currentHref('/hr/violations')).toBe('/hr/payroll')
    expect(currentHref('/my-overtime')).toBe('/my-schedule')
    expect(menuPathOf('/hr/leaves')).toBe('/hr/timesheet')
    expect(menuPathOf('/hr/123')).toBe('/hr/123')
  })

  it('09: người chỉ có quyền lịch không thấy tab Ngày nghỉ, Tăng ca', () => {
    const scheduler = ctxOf(['hr_schedule'])
    expect(spaceTabHrefs(scheduler, navHrefsFor(scheduler, false))).toEqual(['/hr/timesheet'])
    const payroll = ctxOf(['hr_payroll_view'])
    expect(spaceTabHrefs(payroll, navHrefsFor(payroll, false))).toContain('/hr/violations')
  })

  it('07: Danh mục gộp vào Tài sản; người chỉ quản lý mẫu vẫn mở được, đường cũ quy về Tài sản', () => {
    expect(NAV_ITEMS.some((i) => i.href === '/catalog')).toBe(false)
    expect(currentHref('/catalog')).toBe('/assets')
    expect(navHrefsFor(ctxOf(['catalog_view']), false)).toContain('/assets')
    expect(navHrefsFor(ctxOf(['purchasing']), false)).not.toContain('/assets')
  })

  it('08: một quyền Khách hàng mở một mục; người chỉ có Dọn phòng không thấy hồ sơ, người có Khách hàng vẫn mở được Dọn phòng', () => {
    const onlyTenants = navHrefsFor(ctxOf(['tenants_view']), false)
    expect(onlyTenants).toContain('/tenants')
    expect(onlyTenants).toContain('/housekeeping')
    expect(onlyTenants).not.toContain('/short-term-guests')
    const onlyHousekeeping = navHrefsFor(ctxOf(['housekeeping']), false)
    expect(onlyHousekeeping).toContain('/housekeeping')
    expect(onlyHousekeeping).not.toContain('/tenants')
    const onlyMeters = navHrefsFor(ctxOf(['meters_view']), false)
    expect(onlyMeters).toContain('/meters')
    expect(onlyMeters).not.toContain('/tenants')
  })
})
