import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { can, canView, type UsePermission } from '@/domain/access'
import { getAccessContext } from './session'

/**
 * Hiện trang "Không tìm thấy" khi người dùng không đủ quyền (không lộ sự tồn tại của trang).
 * Mặc định là trang đọc: chấp nhận quyền Xem hoặc Sửa. Trang chủ yếu để thao tác truyền `edit` để đòi quyền Sửa.
 */
export async function RequirePermission({
  perm,
  facilityId,
  edit = false,
  children,
}: {
  perm: UsePermission
  facilityId?: string
  edit?: boolean
  children: ReactNode
}) {
  const ctx = await getAccessContext()
  if (!(edit ? can : canView)(ctx, perm, facilityId)) notFound()
  return <>{children}</>
}
