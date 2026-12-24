import { canManageAsMember, noMembers } from '@/domain/members'
import { PageHeader } from '@/components/list/page-header'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { assertCanView, can } from '@/domain/access'
import { IncidentList } from '@/modules/leasing/ui'
import { canDeleteIncident, incidentBoardExtras, listIncidentPlaces, listIncidents } from '@/modules/leasing'
import { formatDateVN, dayVN } from '@/domain/dates'
import { getAccessContext } from '@/modules/platform'
import { listFacilities, listRooms, roomCodesByIds } from '@/modules/facilities'

export default async function IncidentsPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'incidents')
  } catch {
    notFound()
  }
  // Nạp mọi sự cố trong quyền một lần; "Việc của tôi" và lọc toà làm ở trình duyệt
  const list = await listIncidents(db, ctx, {})
  const roomCodes = await roomCodesByIds(
    db,
    ctx,
    list.map((i) => i.roomId).filter((x): x is string => !!x),
  )
  const facilities = await listFacilities(db, ctx)
  const allRooms = await listRooms(db, ctx, {})
  const extras = await incidentBoardExtras(db, ctx, list)
  const placesOf = await listIncidentPlaces(
    db,
    list.map((i) => i.id),
  )
  const membersOf = (id: string) => extras.members.get(id) ?? noMembers()
  const manageable = list.filter((i) => can(ctx, 'incidents', i.facilityId) && canManageAsMember(ctx, membersOf(i.id)))
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <PageHeader
          title="Sự cố & sửa chữa"
          action={
            can(ctx, 'incidents') ? (
              <Link data-add href="/incidents/new" className={buttonVariants()}>
                Báo sự cố
              </Link>
            ) : undefined
          }
        />
        <p className="text-[13px] text-muted-foreground max-md:hidden">
          Theo dõi tiếp nhận, phân công xử lý và lịch sử sửa chữa tại các cơ sở.
        </p>
      </div>
      <IncidentList
        userId={ctx.userId}
        editableIds={manageable.map((i) => i.id)}
        deletableIds={manageable.filter((i) => canDeleteIncident(ctx, i, membersOf(i.id))).map((i) => i.id)}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        items={list
          .filter((i) => i.status !== 'cancelled')
          .map((i) => ({
            id: i.id,
            title: i.title,
            priority: i.priority,
            status: i.status,
            assigneeName:
              membersOf(i.id)
                .assignee.map((id) => extras.memberNames.get(id) ?? 'Người dùng đã xoá')
                .join(', ') || null,
            place: `${facilities.find((f) => f.id === i.facilityId)?.name ?? ''}${i.roomId ? ` · Phòng ${roomCodes.get(i.roomId) ?? ''}` : i.locationArea ? ` · ${i.locationArea}` : ''}`,
            facilityName: facilities.find((f) => f.id === i.facilityId)?.name ?? '',
            roomCode: i.roomId ? (roomCodes.get(i.roomId) ?? null) : null,
            roomId: i.roomId,
            locationArea: i.locationArea,
            places: (placesOf.get(i.id) ?? []).map((p) => ({ label: p.label, done: p.done })),
            facilityId: i.facilityId,
            assigneeIds: membersOf(i.id).assignee,
            assetLabel: (i.assetId ? extras.assetLabels.get(i.assetId) : undefined) ?? null,
            reportedOn: formatDateVN(dayVN(i.createdAt)),
            related: extras.related.get(i.id) ?? [],
            contacts: extras.contacts.get(i.id) ?? [],
            relatedCount: extras.related.get(i.id)?.length ?? 0,
          }))}
      />
    </div>
  )
}
