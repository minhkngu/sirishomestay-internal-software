import Link from 'next/link'
import { can } from '@/domain/access'
import { db } from '@/db/client'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { formatVND } from '@/domain/money'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { orNotFound } from '@/lib/or-not-found'
import { listFiles, getAccessContext } from '@/modules/platform'
import { getIncident, listIncidents, listIncidentLinks } from '@/modules/leasing'
import { IncidentLinks } from '@/modules/leasing/ui'
import { formatDateVN } from '@/domain/dates'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import { userNamesByIds } from '@/modules/users'

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const inc = await orNotFound(getIncident(db, ctx, id))
  const photos = await listFiles(db, ctx, 'incident_photo', id)
  const roomCode = inc.roomId ? (await roomCodesByIds(db, ctx, [inc.roomId])).get(inc.roomId) : undefined
  const [facilities, all, links] = await Promise.all([
    listFacilities(db, ctx),
    listIncidents(db, ctx, {}),
    listIncidentLinks(db, ctx, id),
  ])
  const roomCodes = await roomCodesByIds(
    db,
    ctx,
    all.map((i) => i.roomId).filter((x): x is string => !!x),
  )
  const candidates = all
    .filter((i) => i.id !== id)
    .slice(0, 300)
    .map((i) => ({
      id: i.id,
      title: i.title,
      status: INCIDENT_STATUS_LABELS[i.status as IncidentStatus] ?? i.status,
      place: [
        facilities.find((f) => f.id === i.facilityId)?.name,
        i.roomId ? `Phòng ${roomCodes.get(i.roomId) ?? ''}` : undefined,
        formatDateVN(i.createdAt.toISOString().slice(0, 10)),
      ]
        .filter(Boolean)
        .join(' · '),
    }))
  // Sự cố đã gắn nhưng nằm ngoài 300 sự cố gần nhất vẫn phải hiện đúng trong danh sách
  for (const l of links)
    if (!candidates.some((c) => c.id === l.id))
      candidates.push({
        id: l.id,
        title: l.title,
        status: INCIDENT_STATUS_LABELS[l.status as IncidentStatus] ?? l.status,
        place: [
          facilities.find((f) => f.id === l.facilityId)?.name,
          l.roomId ? `Phòng ${roomCodes.get(l.roomId) ?? ''}` : undefined,
          formatDateVN(l.createdAt.toISOString().slice(0, 10)),
        ]
          .filter(Boolean)
          .join(' · '),
      })
  const assigneeName = inc.assigneeId
    ? (await userNamesByIds(db, ctx, [inc.assigneeId])).get(inc.assigneeId)
    : undefined
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/incidents" className="text-sm underline">
        ← Sự cố
      </Link>
      <h1 className="text-xl font-semibold">{inc.title}</h1>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 text-sm">
        <dt className="text-muted-foreground">Trạng thái</dt>
        <dd>{INCIDENT_STATUS_LABELS[inc.status as IncidentStatus]}</dd>
        <dt className="text-muted-foreground">Toà</dt>
        <dd>{facilities.find((f) => f.id === inc.facilityId)?.name ?? '—'}</dd>
        <dt className="text-muted-foreground">Phòng</dt>
        <dd>{roomCode ?? '—'}</dd>
        <dt className="text-muted-foreground">Người xử lý</dt>
        <dd>{assigneeName ?? 'Chưa giao'}</dd>
        <dt className="text-muted-foreground">Chi phí</dt>
        <dd>
          {inc.cost != null ? formatVND(inc.cost) : '—'}
          {inc.chargeToTenant ? ' · tính cho khách' : ''}
        </dd>
        <dt className="text-muted-foreground">Mô tả</dt>
        <dd>{inc.description || '—'}</dd>
      </dl>
      <IncidentLinks
        incidentId={id}
        linkedIds={links.map((l) => l.id)}
        candidates={candidates}
        readOnly={!can(ctx, 'incidents', inc.facilityId)}
      />
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Ảnh đính kèm</h2>
        <AttachmentPhotos
          readOnly={!can(ctx, 'incidents', inc.facilityId)}
          photos={photos.map(({ id, name }) => ({ id, name }))}
        />
        {can(ctx, 'incidents', inc.facilityId) && (
          <FileUpload ownerType="incident_photo" ownerId={id} capture multiple label="Chụp ảnh" />
        )}
      </section>
    </div>
  )
}
