import { facilities, roles, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { NAV_ITEMS, navHrefsFor } from '@/components/app-shell/nav'
import { NO_FACILITY, can, seesAllFacilities, type AccessContext, type Permission } from '@/domain/access'
import { loadAccessContext } from '@/modules/platform/server/load-context'

/** Hồ sơ thử dùng để chụp mốc quyền hiện hành (đầu việc 01 của kế hoạch đề án). */
type Profile = {
  key: string
  name: string
  note: string
  isAdmin?: boolean
  facilities: ('TD' | 'BT' | 'DONG')[]
  /** Quyền trong vai trò mẫu (nếu có) và quyền thực sự cấp riêng cho tài khoản. */
  role?: Permission[]
  perms: Permission[]
  linkedEmployee?: boolean
}

export const PROFILES: Profile[] = [
  { key: 'admin', name: 'Quản trị', note: 'Quản trị toàn hệ thống', isAdmin: true, facilities: [], perms: [] },
  {
    key: 'letan',
    name: 'Lễ tân một toà',
    note: 'Thảo Điền: khách thuê, hợp đồng, chỉ số, khách ngắn hạn',
    facilities: ['TD'],
    perms: ['tenants', 'contracts', 'meters', 'short_term_guests'],
  },
  {
    key: 'buongphong',
    name: 'Buồng phòng',
    note: 'Thảo Điền: dọn phòng và xem khách ngắn hạn',
    facilities: ['TD'],
    perms: ['housekeeping', 'short_term_guests_view'],
  },
  {
    key: 'ketoan_chi',
    name: 'Kế toán chỉ chi',
    note: 'Cả hai toà đang mở: chỉ có quyền Chi tiền',
    facilities: ['TD', 'BT'],
    perms: ['payments_pay'],
  },
  {
    key: 'nguoiduyet',
    name: 'Người duyệt',
    note: 'Thảo Điền: duyệt đề nghị chi',
    facilities: ['TD'],
    perms: ['payments', 'payments_approve'],
  },
  {
    key: 'chixem',
    name: 'Người chỉ xem',
    note: 'Thảo Điền: chỉ các quyền Xem',
    facilities: ['TD'],
    perms: ['tenants_view', 'contracts_view', 'invoices_view', 'cashbook_view', 'rooms_view'],
  },
  {
    key: 'chimau',
    name: 'Chỉ quản lý mẫu',
    note: 'Thảo Điền: chỉ có Danh mục (mẫu sản phẩm)',
    facilities: ['TD'],
    perms: ['catalog'],
  },
  {
    key: 'nhanvien',
    name: 'Nhân viên đã liên kết',
    note: 'Không quyền menu; có hồ sơ nhân sự nên thấy 6 trang Của tôi',
    facilities: ['TD'],
    perms: [],
    linkedEmployee: true,
  },
  {
    key: 'khongcoso',
    name: 'Không gắn cơ sở',
    note: 'Có quyền nghiệp vụ nhưng chưa được gán toà nào',
    facilities: [],
    perms: ['tenants', 'contracts', 'invoices', 'cashbook', 'purchasing'],
  },
  {
    key: 'rutquyen',
    name: 'Từng bị rút quyền',
    note: 'Vai trò Lễ tân có Chỉ số, nhưng đã rút riêng quyền Chỉ số khỏi tài khoản',
    facilities: ['TD'],
    role: ['tenants', 'contracts', 'meters'],
    perms: ['tenants', 'contracts'],
  },
  {
    key: 'quanly2',
    name: 'Quản lý hai toà mở',
    note: 'Gán Thảo Điền và Bình Thạnh; hệ thống còn một toà đã đóng',
    facilities: ['TD', 'BT'],
    perms: ['tenants', 'contracts', 'invoices', 'cashbook', 'purchasing', 'assets', 'short_term_cash', 'payments'],
  },
  {
    key: 'tatca',
    name: 'Quản lý đủ mọi toà',
    note: 'Gán cả ba toà (kể cả toà đã đóng) nên được tính là Tất cả cơ sở',
    facilities: ['TD', 'BT', 'DONG'],
    perms: ['tenants', 'contracts', 'invoices', 'cashbook', 'purchasing', 'assets', 'short_term_cash', 'payments'],
  },
]

/** Thao tác tiêu biểu để so sánh theo phạm vi bản ghi. */
export const BASELINE_ACTIONS: { perm: Permission; label: string }[] = [
  { perm: 'tenants', label: 'Sửa hồ sơ khách thuê' },
  { perm: 'contracts', label: 'Sửa hợp đồng' },
  { perm: 'invoices', label: 'Sửa hoá đơn' },
  { perm: 'cashbook', label: 'Ghi giao dịch khách dài hạn' },
  { perm: 'purchasing', label: 'Lập/sửa lô mua hàng' },
  { perm: 'assets', label: 'Sửa tài sản' },
  { perm: 'short_term_cash', label: 'Ghi quỹ tiền mặt vận hành' },
  { perm: 'payments_approve', label: 'Duyệt đề nghị chi' },
  { perm: 'payments_pay', label: 'Chi tiền' },
  { perm: 'hr_payroll', label: 'Sửa bảng lương' },
]

const SCOPES = [
  { key: 'TD', label: 'Thảo Điền' },
  { key: 'BT', label: 'Bình Thạnh' },
  { key: 'DONG', label: 'Toà đã đóng' },
  { key: 'CHUNG', label: 'Khoản Chung' },
  { key: 'MAT', label: 'Mất cơ sở' },
] as const

export type BaselineWorld = {
  ctx: Record<string, AccessContext>
  facilityIds: Record<'TD' | 'BT' | 'DONG', string>
}

/** Dựng toà, vai trò, tài khoản thử trong DB cô lập rồi đọc quyền hiệu lực bằng đúng hàm nạp quyền của ứng dụng. */
export async function buildBaselineWorld(db: DB): Promise<BaselineWorld> {
  const [td, bt, dong] = await db
    .insert(facilities)
    .values([
      { code: 'TD', name: 'Thảo Điền' },
      { code: 'BT', name: 'Bình Thạnh' },
      { code: 'DONG', name: 'Toà đã đóng', isActive: false },
    ])
    .returning()
  const facilityIds = { TD: td.id, BT: bt.id, DONG: dong.id }
  const [letanRole] = await db
    .insert(roles)
    .values({ name: 'Lễ tân (mẫu)', permissions: ['tenants', 'contracts', 'meters'] })
    .returning()

  const ids: Record<string, string> = {}
  for (const p of PROFILES) {
    const id = crypto.randomUUID()
    ids[p.key] = id
    await db.insert(userProfiles).values({
      id,
      email: `${p.key}@baseline.test`,
      fullName: p.name,
      isAdmin: p.isAdmin ?? false,
      roleId: p.role ? letanRole.id : null,
    })
    if (p.perms.length)
      await db.insert(userPermissions).values(p.perms.map((permission) => ({ userId: id, permission })))
    if (p.facilities.length)
      await db.insert(userFacilities).values(p.facilities.map((f) => ({ userId: id, facilityId: facilityIds[f] })))
  }

  const ctx: Record<string, AccessContext> = {}
  for (const p of PROFILES) {
    const loaded = await loadAccessContext(db, ids[p.key])
    if (!loaded) throw new Error(`Không nạp được quyền của ${p.key}`)
    ctx[p.key] = loaded
  }
  return { ctx, facilityIds }
}

function allowed(world: BaselineWorld, key: string, perm: Permission, scope: (typeof SCOPES)[number]['key']): boolean {
  const c = world.ctx[key]
  switch (scope) {
    case 'TD':
    case 'BT':
    case 'DONG':
      return can(c, perm, world.facilityIds[scope])
    case 'CHUNG':
      return seesAllFacilities(c) && can(c, perm)
    case 'MAT':
      return can(c, perm, NO_FACILITY)
  }
}

const tick = (v: boolean) => (v ? '✓' : '—')

/** Tài liệu mốc so sánh (markdown) từ chính logic quyền hiện hành. Khi đổi quyền, phần chênh lệch phải được giải thích. */
export function renderBaseline(world: BaselineWorld): string {
  const out: string[] = []
  out.push('<!-- no-html -->')
  out.push('# Mốc so sánh quyền hiện hành (đầu việc 01)')
  out.push('')
  out.push(
    'Tệp này sinh từ `tests/integration/baseline-access.test.ts` bằng đúng hàm nạp quyền và kiểm quyền của ứng dụng, trên DB thử cô lập. Khi đổi quyền ở các đầu việc 02–04, mọi dòng khác đi phải có giải thích đã duyệt; không sửa tay tệp này.',
  )
  out.push('')
  out.push('## 1. Hồ sơ thử')
  out.push('')
  out.push('| Mã | Hồ sơ | Toà được gán | Quyền cấp riêng | Ghi chú |')
  out.push('|---|---|---|---|---|')
  for (const p of PROFILES) {
    out.push(
      `| ${p.key} | ${p.name} | ${p.isAdmin ? 'Tất cả (quản trị)' : p.facilities.join(', ') || '—'} | ${
        p.isAdmin ? '—' : p.perms.join(', ') || '—'
      } | ${p.note} |`,
    )
  }
  out.push('')
  out.push(
    `Hệ thống thử có ${world.ctx.admin.facilityCount} toà (một toà đã đóng). Quyền "tất cả cơ sở" hiện được tính bằng số toà gán ≥ số toà đang có, kể cả toà đã đóng.`,
  )
  out.push('')
  out.push('## 2. Menu nhìn thấy theo hồ sơ')
  out.push('')
  out.push(`| Mục menu | Đường dẫn | ${PROFILES.map((p) => p.name).join(' | ')} |`)
  out.push(`|---|---|${PROFILES.map(() => ':-:').join('|')}|`)
  const hrefs = Object.fromEntries(
    PROFILES.map((p) => [p.key, new Set(navHrefsFor(world.ctx[p.key], p.linkedEmployee ?? false))]),
  )
  for (const item of NAV_ITEMS) {
    out.push(
      `| ${item.label} | \`${item.href}\` | ${PROFILES.map((p) => tick(hrefs[p.key].has(item.href))).join(' | ')} |`,
    )
  }
  out.push('')
  out.push('Số mục thấy: ' + PROFILES.map((p) => `${p.name} ${hrefs[p.key].size}`).join(' · '))
  out.push('')
  out.push('## 3. Thao tác theo phạm vi bản ghi')
  out.push('')
  out.push(
    'Ô ✓ khi `can()` cho phép trên toà đó; khoản Chung cần thêm `seesAllFacilities`; "Mất cơ sở" là hồ sơ không thuộc toà nào (chỉ quản trị). Mỗi service còn có điều kiện riêng (trạng thái, người gửi), được kiểm ở đầu việc 04.',
  )
  for (const a of BASELINE_ACTIONS) {
    out.push('')
    out.push(`### ${a.label} (\`${a.perm}\`)`)
    out.push('')
    out.push(`| Hồ sơ | ${SCOPES.map((s) => s.label).join(' | ')} |`)
    out.push(`|---|${SCOPES.map(() => ':-:').join('|')}|`)
    for (const p of PROFILES) {
      out.push(`| ${p.name} | ${SCOPES.map((s) => tick(allowed(world, p.key, a.perm, s.key))).join(' | ')} |`)
    }
  }
  out.push('')
  return out.join('\n')
}
