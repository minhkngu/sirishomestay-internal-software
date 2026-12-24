import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { can } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { listReviewItems } from '@/modules/tenants'
import { CustomerReview } from '@/modules/tenants/ui'

export default async function CustomerReviewPage() {
  const ctx = await getAccessContext()
  // Chỉ người sửa được hồ sơ khách mới thấy hàng chờ; từng mục còn được lọc theo cơ sở liên quan.
  if (!can(ctx, 'tenants')) notFound()
  const items = await listReviewItems(db, ctx, { limit: 200 })
  const open = items.filter((i) => i.status === 'open')
  const done = items.filter((i) => i.status === 'resolved').slice(0, 30)
  return (
    <div className="space-y-4">
      <PageHeader
        title={`Cần đối chiếu (${open.length})`}
        action={
          <Link prefetch={false} href="/tenants" className={buttonVariants({ variant: 'outline' })}>
            Về danh sách khách
          </Link>
        }
      />
      <CustomerReview items={open} />
      {done.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Đã xử lý gần đây</h2>
          <CustomerReview items={done} />
        </section>
      )}
    </div>
  )
}
