import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { listShortTermStays } from '@/modules/short-term'
import { StaysList } from '@/modules/short-term/ui'

export default async function ShortTermGuestsPage() {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'short_term_guests')
  } catch {
    notFound()
  }

  const [facilities, stays] = await Promise.all([listFacilities(db, ctx), listShortTermStays(db, ctx)])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Khách ngắn hạn"
        action={
          <Link href="/short-term-guests/new" className={buttonVariants()}>
            Thêm khách ngắn hạn
          </Link>
        }
      />
      <StaysList
        stays={stays}
        facilities={facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, name: f.name }))}
      />
    </div>
  )
}
