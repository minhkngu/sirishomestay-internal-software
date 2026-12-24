import type { DB } from '@/db/client'
import { dayVN, formatDateVN } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import type { AccessContext } from '@/domain/access'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import { listIncidents } from './service'

type Row = {
  id: string
  title: string
  status: string
  facilityId: string
  roomId: string | null
  locationArea: string
  createdAt: Date
}

/** Đổi sự cố thành dòng chọn trong hộp "Gắn sự cố cũ". */
export async function toLinkCandidates(db: DB, ctx: AccessContext, rows: Row[]) {
  const [facilities, roomCodes] = await Promise.all([
    listFacilities(db, ctx),
    roomCodesByIds(
      db,
      ctx,
      rows.map((i) => i.roomId).filter((x): x is string => !!x),
    ),
  ])
  return rows.map((i) => ({
    id: i.id,
    title: i.title,
    status: INCIDENT_STATUS_LABELS[i.status as IncidentStatus] ?? i.status,
    place: [
      facilities.find((f) => f.id === i.facilityId)?.name,
      i.roomId ? `Phòng ${roomCodes.get(i.roomId) ?? ''}` : i.locationArea,
      formatDateVN(dayVN(i.createdAt)),
    ]
      .filter(Boolean)
      .join(' · '),
  }))
}

/** 300 sự cố gần nhất chọn được để gắn vào sự cố `id`. */
export async function listLinkCandidates(db: DB, ctx: AccessContext, id: string) {
  const all = await listIncidents(db, ctx, {})
  return toLinkCandidates(db, ctx, all.filter((i) => i.id !== id).slice(0, 300))
}
