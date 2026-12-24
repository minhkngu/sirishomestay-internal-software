import { redirect } from 'next/navigation'
import { db } from '@/db/client'
import { getAccessContext } from '@/modules/platform'
import { findTenantOfLegacyStay } from '@/modules/tenants'

/** Link cũ tới một dòng danh bạ khách ngắn hạn: mở hồ sơ khách đã nối, chưa nối thì về danh sách Khách hàng. */
export default async function LegacyStayRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tenantId = await findTenantOfLegacyStay(db, await getAccessContext(), id)
  redirect(tenantId ? `/tenants/${tenantId}` : '/tenants')
}
