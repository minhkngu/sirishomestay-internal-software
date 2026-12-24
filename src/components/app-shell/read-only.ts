import {
  can,
  canView,
  PERMISSION_DESCRIPTIONS,
  VIEW_PERMISSION_OF,
  type AccessContext,
  type UsePermission,
} from '@/domain/access'
import { NAV_ITEMS } from './nav'
import { SPACES } from './nav-routes'

export type ReadOnlyNotice = { href: string; message: string | null }

/** Câu giải thích khi tài khoản xem được mà không sửa được một mục; null nếu sửa được hoặc không thấy mục. */
export function readOnlyMessageOf(ctx: AccessContext, perm: UsePermission): string | null {
  const view = VIEW_PERMISSION_OF[perm]
  return view && canView(ctx, perm) && !can(ctx, perm) ? PERMISSION_DESCRIPTIONS[view] : null
}

/** Trang cần quyền: mục menu và các tab gộp dưới nó (quyền riêng của tab, không có thì theo mục menu). */
const GUARDED_PAGES = [
  ...NAV_ITEMS.map((item) => ({ href: item.href, requires: item.requires })),
  ...SPACES.flatMap((space) =>
    space.tabs.slice(1).map((tab) => ({
      href: tab.href,
      requires: tab.requires ?? NAV_ITEMS.find((item) => item.href === space.tabs[0].href)?.requires,
    })),
  ),
]

/** Mỗi trang cần quyền: thông báo chỉ xem (hoặc null) để trang con không nhận nhầm thông báo của mục cha. */
export function readOnlyNotices(ctx: AccessContext): ReadOnlyNotice[] {
  return GUARDED_PAGES.flatMap((page) => {
    if (!page.requires) return []
    const reqs = Array.isArray(page.requires) ? page.requires : [page.requires]
    const message = reqs.some((r) => can(ctx, r))
      ? null
      : (reqs.map((r) => readOnlyMessageOf(ctx, r)).find(Boolean) ?? null)
    return [{ href: page.href, message }]
  })
}

/** Thông báo của trang đang mở: mục menu có đường dẫn dài nhất khớp. */
export function noticeFor(notices: ReadOnlyNotice[], pathname: string): string | null {
  const match = notices
    .filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]
  return match?.message ?? null
}
