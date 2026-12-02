import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { canDelete, assertCanView, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listContacts } from '@/modules/contacts'
import { listAssetCategories, listAssets } from '@/modules/assets'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listJobs, listJobStaff, maintenanceMonthStats } from '@/modules/maintenance'
import { JobList } from '@/modules/maintenance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'maintenance')
  } catch {
    notFound()
  }
  const { open } = await searchParams
  const [jobs, facilities, rooms, staff, contacts, stats, allAssets, assetCategories] = await Promise.all([
    listJobs(db, ctx, { tab: 'all' }),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    listJobStaff(db, ctx),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
    maintenanceMonthStats(db, ctx, todayVN()),
    canView(ctx, 'assets') ? listAssets(db, ctx, {}) : Promise.resolve([]),
    canView(ctx, 'assets') ? listAssetCategories(db, ctx, { includeInactive: true }) : Promise.resolve([]),
  ])
  const infraCategoryIds = new Set(assetCategories.filter((c) => c.group === 'infrastructure').map((c) => c.id))
  return (
    <div className="space-y-4">
      <PageHeader title="Bảo trì định kỳ" />
      <p className="-mt-2 text-sm text-muted-foreground">
        Việc bảo trì, vệ sinh lặp lại theo toà hoặc phòng. Ghi mỗi lần làm để biết ai làm và khi nào đến hạn tiếp.
      </p>
      <JobList
        jobs={jobs}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        assetOptions={allAssets
          .filter(
            (a) =>
              a.status !== 'disposed' &&
              (a.locationKind === 'common' || (a.categoryId ? infraCategoryIds.has(a.categoryId) : false)),
          )
          .map((a) => ({ id: a.id, code: a.code, name: a.name, facilityId: a.facilityId }))}
        staff={staff}
        contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
        userId={ctx.userId}
        canDelete={canDelete(ctx, 'maintenance')}
        initialOpenId={open}
        doneThisMonth={stats.done}
        costThisMonth={stats.cost}
      />
    </div>
  )
}
