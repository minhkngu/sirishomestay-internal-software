import Link from 'next/link'
import { canManageAsMember, noMembers, roleIn } from '@/domain/members'
import { ArrowLeftIcon as ArrowLeft } from '@phosphor-icons/react/ssr'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { can } from '@/domain/access'
import { db } from '@/db/client'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { formatVND } from '@/domain/money'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { orNotFound } from '@/lib/or-not-found'
import { listFiles, getAccessContext } from '@/modules/platform'
import {
  getIncident,
  listIncidentPayments,
  listIncidentLinks,
  listIncidentMembers,
  toLinkCandidates,
} from '@/modules/leasing'
import { IncidentLinks, IncidentThread, paymentsText } from '@/modules/leasing/ui'
import { formatDateVN, dayVN } from '@/domain/dates'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import { userNamesByIds } from '@/modules/users'

const STATUS_BADGE: Record<string, string> = {
  in_progress: 'border-sky-200 bg-sky-50 text-sky-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

const PRIORITY_BADGE: Record<string, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-700',
  normal: 'border-border/80 bg-muted/60 text-muted-foreground',
  low: 'border-border/80 bg-muted/40 text-muted-foreground',
}

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const inc = await orNotFound(getIncident(db, ctx, id))
  const [photos, roomCodes, facilities, links, payments] = await Promise.all([
    listFiles(db, ctx, 'incident_photo', id),
    roomCodesByIds(db, ctx, inc.roomId ? [inc.roomId] : []),
    listFacilities(db, ctx),
    listIncidentLinks(db, ctx, id),
    listIncidentPayments(db, ctx, id),
  ])
  const roomCode = inc.roomId ? roomCodes.get(inc.roomId) : undefined
  const linked = await toLinkCandidates(db, ctx, links)
  const members = (await listIncidentMembers(db, [id])).get(id) ?? noMembers()
  const names = await userNamesByIds(db, ctx, [...members.assignee, ...members.follower])
  const nameList = (ids: string[]) => ids.map((x) => names.get(x) ?? 'Người dùng đã xoá').join(', ')
  // Người theo dõi chỉ xem và trao đổi.
  const canComment = !!roleIn(members, ctx.userId) && can(ctx, 'incidents', inc.facilityId)
  const canManage = canComment && canManageAsMember(ctx, members)
  return (
    <div className="max-w-3xl space-y-5">
      <div className="space-y-2">
        <Link
          prefetch={false}
          href="/incidents"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Sự cố &amp; sửa chữa
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{inc.title}</h1>
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium ${
              STATUS_BADGE[inc.status] ?? STATUS_BADGE.new
            }`}
          >
            {INCIDENT_STATUS_LABELS[inc.status as IncidentStatus] ?? inc.status}
          </span>
          {inc.priority !== 'normal' && (
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium ${
                PRIORITY_BADGE[inc.priority] ?? PRIORITY_BADGE.normal
              }`}
            >
              {INCIDENT_PRIORITY_LABELS[inc.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? inc.priority}
            </span>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-2xl border border-border/80 bg-card p-5 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Toà</dt>
          <dd className="mt-0.5 font-medium text-foreground">
            {facilities.find((f) => f.id === inc.facilityId)?.name ?? '—'}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Vị trí</dt>
          <dd className="mt-0.5 font-medium text-foreground">{roomOrAreaLabel(roomCode, inc.locationArea)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Người thực hiện</dt>
          <dd className="mt-0.5 font-medium text-foreground">{nameList(members.assignee) || 'Chưa giao'}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Người theo dõi</dt>
          <dd className="mt-0.5 font-medium text-foreground">{nameList(members.follower) || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Ngày báo</dt>
          <dd className="mt-0.5 font-medium text-foreground">{formatDateVN(dayVN(inc.createdAt))}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Hạn</dt>
          <dd className="mt-0.5 font-medium text-foreground">{inc.dueOn ? formatDateVN(inc.dueOn) : '—'}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Chi phí</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {inc.cost != null ? formatVND(inc.cost) : '—'}
          </dd>
        </div>
        {payments.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground">Đã trả</dt>
            <dd className="mt-0.5 whitespace-pre-line font-medium tabular-nums text-foreground">
              {paymentsText(payments)}
            </dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-muted-foreground">Mô tả</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-foreground">{inc.description || '—'}</dd>
        </div>
      </dl>

      <div className="rounded-2xl border border-border/80 bg-card p-5">
        <IncidentLinks incidentId={id} linked={linked} readOnly={!canManage} />
      </div>

      <div className="rounded-2xl border border-border/80 bg-card p-5">
        <IncidentThread incidentId={id} canPost={canComment} />
      </div>

      <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Ảnh đính kèm</h2>
        <AttachmentPhotos readOnly={!canManage} photos={photos.map(({ id, name }) => ({ id, name }))} />
        {canManage && <FileUpload ownerType="incident_photo" ownerId={id} capture multiple label="Chụp ảnh" />}
      </section>
    </div>
  )
}
