import { PageHeader } from '@/components/list/page-header'
import { listFacilities, listRooms } from '@/modules/facilities'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { canDelete, assertCanView, can } from '@/domain/access'
import { listInvoices } from '@/modules/leasing'
import { getAccessContext } from '@/modules/platform'
import { InvoiceList } from '@/modules/leasing/ui'

export default async function InvoicesPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'invoices')
  } catch {
    notFound()
  }
  // Nạp mọi hoá đơn trong quyền một lần; lọc trạng thái, kỳ, cơ sở và phân trang làm ở trình duyệt
  const [facs, invoices, allRooms] = await Promise.all([
    listFacilities(db, ctx),
    listInvoices(db, ctx, {}),
    listRooms(db, ctx, {}),
  ])
  return (
    <div className="space-y-5">
      <PageHeader
        addMenu
        title="Hoá đơn"
        action={
          can(ctx, 'invoices') && (
            <>
              <Link prefetch={false} href="/invoices/new" className={buttonVariants({ variant: 'outline' })}>
                Tạo hoá đơn lẻ
              </Link>
              <Link prefetch={false} href="/invoices/generate" className={buttonVariants({ variant: 'default' })}>
                Tạo hoá đơn hàng loạt
              </Link>
            </>
          )
        }
      />
      <InvoiceList
        invoices={invoices}
        facilities={facs.map((f) => ({ id: f.id, name: f.name }))}
        rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        deleteFacilityIds={facs.filter((f) => canDelete(ctx, 'invoices', f.id)).map((f) => f.id)}
        canEdit={can(ctx, 'invoices')}
      />
    </div>
  )
}
