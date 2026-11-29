import { PageHeader } from '@/components/list/page-header'
import { listFacilities } from '@/modules/facilities'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { assertCan, canDelete } from '@/domain/access'
import { listInvoices } from '@/modules/leasing'
import { getAccessContext } from '@/modules/platform'
import { InvoiceList } from '@/modules/leasing/ui'

export default async function InvoicesPage() {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'invoices')
  } catch {
    notFound()
  }
  // Nạp mọi hoá đơn trong quyền một lần; lọc trạng thái, kỳ, cơ sở và phân trang làm ở trình duyệt
  const [facs, invoices] = await Promise.all([listFacilities(db, ctx), listInvoices(db, ctx, {})])
  return (
    <div className="space-y-5">
      <PageHeader
        title="Hoá đơn"
        action={
          <>
            <Link href="/invoices/new" className={buttonVariants({ variant: 'outline' })}>
              Tạo hoá đơn lẻ
            </Link>
            <Link href="/invoices/generate" className={buttonVariants({ variant: 'default' })}>
              Tạo hoá đơn hàng loạt
            </Link>
          </>
        }
      />
      <InvoiceList
        invoices={invoices}
        facilities={facs.map((f) => ({ id: f.id, name: f.name }))}
        deleteFacilityIds={facs.filter((f) => canDelete(ctx, 'invoices', f.id)).map((f) => f.id)}
      />
    </div>
  )
}
