import { and, desc, eq, gt, inArray } from 'drizzle-orm'
import { maintenanceJobs, maintenanceLogs, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCanView, facilityScope, type AccessContext } from '@/domain/access'

export type PayableLog = {
  id: string
  jobId: string
  jobName: string
  facilityId: string
  doneOn: string
  cost: number
  note: string
  jobNote: string
  doneByName: string | null
  /** Phòng đã làm trong lần này; trống thì theo phòng của việc; trống cả hai là cả toà. */
  roomIds: string[]
}

/** Các lần bảo trì có ghi chi phí, mới nhất trước: dùng để lập đề nghị chi. */
/** `inRequest`: các khoản đã nằm trong phiếu chi người gọi được xem, không xét quyền Bảo trì. */
export async function listPayableLogs(db: DB, ctx: AccessContext, inRequest?: string[]): Promise<PayableLog[]> {
  if (!inRequest) assertCanView(ctx, 'maintenance')
  const scope = inRequest ? 'all' : facilityScope(ctx)
  if (scope !== 'all' && !scope.length) return []
  const rows = await db
    .select({
      id: maintenanceLogs.id,
      jobId: maintenanceJobs.id,
      jobName: maintenanceJobs.name,
      facilityId: maintenanceJobs.facilityId,
      doneOn: maintenanceLogs.doneOn,
      cost: maintenanceLogs.cost,
      note: maintenanceLogs.note,
      jobNote: maintenanceJobs.note,
      doneByName: userProfiles.fullName,
      roomIds: maintenanceLogs.roomIds,
      jobRoomId: maintenanceJobs.roomId,
      jobRoomIds: maintenanceJobs.roomIds,
    })
    .from(maintenanceLogs)
    .innerJoin(maintenanceJobs, eq(maintenanceJobs.id, maintenanceLogs.jobId))
    .leftJoin(userProfiles, eq(userProfiles.id, maintenanceLogs.doneByUserId))
    .where(
      and(
        gt(maintenanceLogs.cost, 0),
        inRequest ? inArray(maintenanceLogs.id, inRequest) : undefined,
        scope === 'all' ? undefined : inArray(maintenanceJobs.facilityId, scope),
      ),
    )
    .orderBy(desc(maintenanceLogs.doneOn))
    .limit(200)
  return rows.map(({ jobRoomId, jobRoomIds, roomIds, ...r }) => ({
    ...r,
    cost: r.cost ?? 0,
    roomIds: roomIds.length ? roomIds : jobRoomIds.length ? jobRoomIds : jobRoomId ? [jobRoomId] : [],
  }))
}
