import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { canDelete, assertCanView, canView } from '@/domain/access'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { listPurchases } from '@/modules/purchasing'
import { PurchaseList } from '@/modules/purchasing/ui'

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'assets')
  } catch {
    notFound()
  }
  const { open } = await searchParams
  const [items, facilities, rooms, contacts] = await Promise.all([
    listPurchases(db, ctx, {}),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])
  return (
    <div className="space-y-4">
      <PageHeader title="Mua hàng" />
      <p className="-mt-2 text-sm text-muted-foreground">
        Món hàng tạo trước trong Tài sản. Chi tiền từ Quỹ tiền mặt gắn với món đó, rồi nhập kho và phân bổ.
      </p>
      <PurchaseList
        items={items}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
        canDelete={canDelete(ctx, 'assets')}
        initialOpenId={open}
      />
    </div>
  )
}
