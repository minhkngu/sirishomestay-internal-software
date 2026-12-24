import {
  ACTION_PERMISSIONS,
  applyPageLevel,
  DELETE_PERMISSION_OF,
  VIEW_PERMISSION_OF,
  type AccessTraceEntry,
  PERMISSION_CATALOG,
  PERMISSION_LABELS,
  pageLevelOf,
  type PageAccessLevel,
  type Permission,
  type UsePermission,
} from '@/domain/access'

const ORDER: PageAccessLevel[] = ['none', 'view', 'edit', 'delete']

export const LEVEL_LABELS: Record<PageAccessLevel, string> = {
  none: 'Không có',
  view: 'Chỉ xem',
  edit: 'Sửa',
  delete: 'Sửa & xoá',
}

export const atLeast = (a: PageAccessLevel, b: PageAccessLevel) => ORDER.indexOf(a) >= ORDER.indexOf(b)

const itemOf = (page: UsePermission) => PERMISSION_CATALOG.find((i) => i.id === page)!

/** Các mức chọn được của một trang. Mức đang có mà vượt trần (quyền cũ) vẫn hiện để không mất âm thầm. */
export function levelChoices(page: UsePermission, current: PageAccessLevel): PageAccessLevel[] {
  const item = itemOf(page)
  return ORDER.filter(
    (level) =>
      level === 'none' ||
      level === current ||
      (atLeast(item.maxLevel, level) && (level !== 'view' || item.viewPermission)),
  )
}

export function effectiveLevel(own: Permission[], inherited: Permission[], page: UsePermission): PageAccessLevel {
  return pageLevelOf(new Set([...own, ...inherited]), page)
}

/** Đặt mức một trang trong phần cấp riêng; không cao hơn vai trò thì phần cấp riêng của trang đó để trống. */
export function setOwnLevel(
  own: Permission[],
  inherited: Permission[],
  page: UsePermission,
  level: PageAccessLevel,
): Permission[] {
  const fromRoles = pageLevelOf(new Set(inherited), page)
  return [...applyPageLevel(new Set(own), page, atLeast(fromRoles, level) ? 'none' : level)]
}

export type AccessSummaryInput = {
  isAdmin: boolean
  allFacilities: boolean
  facilityNames: string[]
  permissions: Permission[]
  telegramLinked: boolean
  employeeName: string | null
}

/** Bốn dòng tóm tắt quyền hiệu lực bằng lời. */
export function summarizeAccess(input: AccessSummaryInput): { label: string; text: string }[] {
  const perms = new Set(input.permissions)
  const links = [
    input.telegramLinked ? 'Telegram đã liên kết' : 'Chưa liên kết Telegram',
    ...(input.employeeName ? [`Hồ sơ nhân viên: ${input.employeeName}`] : []),
  ]
  if (input.isAdmin) {
    return [
      { label: 'Phạm vi', text: 'Toàn hệ thống (quản trị viên)' },
      { label: 'Sửa được', text: 'Mọi trang, kể cả xoá' },
      { label: 'Chỉ xem', text: 'Không có' },
      { label: 'Duyệt và liên kết', text: ['Mọi quyền duyệt', ...links].join(' · ') },
    ]
  }
  const pages = PERMISSION_CATALOG.filter((i) => i.kind !== 'action').map((i) => ({
    label: i.label,
    level: pageLevelOf(perms, i.id),
  }))
  const join = (list: string[]) => list.join(', ') || 'Không có'
  const actions = ACTION_PERMISSIONS.filter((p) => perms.has(p)).map((p) => PERMISSION_LABELS[p])
  return [
    {
      label: 'Phạm vi',
      text: input.allFacilities
        ? 'Tất cả cơ sở, gồm cơ sở mở sau và khoản Chung'
        : input.facilityNames.length
          ? `${input.facilityNames.length} cơ sở: ${input.facilityNames.join(', ')}`
          : 'Chưa được cấp cơ sở nào',
    },
    {
      label: 'Sửa được',
      text: join(
        pages
          .filter((p) => p.level === 'edit' || p.level === 'delete')
          .map((p) => (p.level === 'delete' ? `${p.label} (xoá được)` : p.label)),
      ),
    },
    { label: 'Chỉ xem', text: join(pages.filter((p) => p.level === 'view').map((p) => p.label)) },
    { label: 'Duyệt và liên kết', text: [join(actions), ...links].join(' · ') },
  ]
}

/** Quyền và cơ sở chỉnh tạm sau khi "Bật thử" một dòng bị chặn: thêm đúng phần còn thiếu, không bớt gì. */
export function grantFromTrace(
  current: { permissions: Permission[]; facilityIds: string[] },
  entry: Pick<AccessTraceEntry, 'permission' | 'kind' | 'reason' | 'facilityId'>,
  allFacilityIds: string[],
): { permissions: Permission[]; facilityIds: string[]; allFacilities?: boolean } {
  const page = entry.permission as UsePermission
  const extra: (Permission | undefined)[] =
    entry.kind === 'view'
      ? [VIEW_PERMISSION_OF[page] ?? page]
      : entry.kind === 'delete'
        ? [page, DELETE_PERMISSION_OF[page]]
        : [entry.permission]
  const permissions = [...new Set([...current.permissions, ...extra.filter((p): p is Permission => !!p)])]
  if (entry.reason !== 'out_of_scope') return { permissions, facilityIds: current.facilityIds }
  if (entry.facilityId === null) return { permissions, facilityIds: allFacilityIds, allFacilities: true }
  const facilityIds = entry.facilityId ? [...new Set([...current.facilityIds, entry.facilityId])] : current.facilityIds
  return { permissions, facilityIds }
}
