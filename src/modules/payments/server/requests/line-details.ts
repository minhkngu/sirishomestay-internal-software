import { eq } from 'drizzle-orm'
import { paymentRequests } from '@/db'
import type { DB } from '@/db/client'
import { canView, type AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError } from '@/domain/errors'
import { listContactLinks } from '@/modules/contacts'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import { getIncidentPeek } from '@/modules/leasing'
import { listPayableLogs } from '@/modules/maintenance'
import { listPurchases } from '@/modules/purchasing'
import { listAdvancesByIds } from '@/modules/short-term'
import { canSeeRequest, SOURCE_STATE_NOTES, type RequestLine } from '../../domain/payment-request'
import type { PaymentRequestRow } from './service'
import { getSourceStates } from './source-states'
import { advanceDetails, incidentDetails, logDetails, purchaseDetails, type SourceDetail } from './source-details'

/** Sự cố đã xoá hoặc người xem không được thấy thì bỏ qua, không làm hỏng cả ô xem nhanh. */
async function incidentOrNone(db: DB, ctx: AccessContext, id: string): Promise<SourceDetail[]> {
  try {
    return incidentDetails(await getIncidentPeek(db, ctx, id))
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof NotFoundError) return []
    throw error
  }
}

/**
 * Chi tiết khoản gốc của từng dòng trong phiếu, cùng thứ tự với `data.lines`.
 * Chỉ lấy được phần người xem có quyền; còn lại (và khoản nhập tay) chỉ có toà, phòng của dòng.
 */
export async function getRequestLineDetails(db: DB, ctx: AccessContext, id: string): Promise<SourceDetail[][]> {
  const [found] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  const row = found as PaymentRequestRow | undefined
  if (!row || !canSeeRequest(ctx, row)) throw new NotFoundError('Không tìm thấy phiếu')
  const { lines } = row.data
  const idsOf = (type: RequestLine['type']) => lines.flatMap((l) => (l.type === type && l.sourceId ? [l.sourceId] : []))

  const [facilities, logs, purchases, advances] = await Promise.all([
    listFacilities(db, ctx),
    idsOf('maintenance').length && canView(ctx, 'maintenance') ? listPayableLogs(db, ctx) : [],
    idsOf('purchase').length && canView(ctx, 'purchasing') ? listPurchases(db, ctx, {}) : [],
    listAdvancesByIds(db, ctx, idsOf('advance')),
  ])
  const usedLogs = logs.filter((l) => idsOf('maintenance').includes(l.id))
  const [jobContacts, logContacts, roomCodes] = await Promise.all([
    listContactLinks(
      db,
      'maintenance_job',
      usedLogs.map((l) => l.jobId),
    ),
    listContactLinks(
      db,
      'maintenance_log',
      usedLogs.map((l) => l.id),
    ),
    roomCodesByIds(db, ctx, [
      ...new Set([
        ...usedLogs.flatMap((l) => l.roomIds),
        ...advances.flatMap((a) => (a.roomId ? [a.roomId] : [])),
        ...lines.flatMap((l) => (l.roomId ? [l.roomId] : [])),
      ]),
    ]),
  ])
  const facilityName = (facilityId: string | null) => facilities.find((f) => f.id === facilityId)?.name ?? ''
  const codes = (ids: (string | null)[]) =>
    ids
      .flatMap((roomId) => (roomId ? (roomCodes.get(roomId) ?? []) : []))
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .join(', ')

  const sourceOf = async (line: RequestLine): Promise<SourceDetail[]> => {
    if (!line.sourceId) return []
    if (line.type === 'incident') return incidentOrNone(db, ctx, line.sourceId)
    if (line.type === 'maintenance') {
      const log = usedLogs.find((l) => l.id === line.sourceId)
      if (!log) return []
      return logDetails(log, {
        facility: facilityName(log.facilityId),
        rooms: codes(log.roomIds),
        workers: logContacts.get(log.id) ?? [],
        contacts: jobContacts.get(log.jobId) ?? [],
      })
    }
    if (line.type === 'purchase') {
      const purchase = purchases.find((p) => p.id === line.sourceId)
      return purchase ? purchaseDetails(purchase, facilityName(purchase.facilityId)) : []
    }
    const advance = advances.find((a) => a.id === line.sourceId)
    if (!advance) return []
    return advanceDetails(advance, { facility: facilityName(advance.facilityId), room: codes([advance.roomId]) })
  }

  const states = await getSourceStates(db, ctx, lines)
  return Promise.all(
    lines.map(async (line, index) => {
      if (states[index] === 'missing') return [['Khoản gốc', SOURCE_STATE_NOTES.missing] as SourceDetail]
      const details = await sourceOf(line)
      if (details.length) return details
      const place: SourceDetail[] = [
        ['Toà', facilityName(line.facilityId)],
        ['Phòng', codes([line.roomId])],
      ]
      return place.filter(([, value]) => value)
    }),
  )
}
