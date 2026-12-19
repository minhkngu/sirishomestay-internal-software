import { asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { incidentPlaces, rooms } from '@/db'
import type { DB } from '@/db/client'
import { ValidationError } from '@/domain/errors'

/** Số vị trí tối đa của một sự cố. */
export const MAX_INCIDENT_PLACES = 20

export const placeInputSchema = z.object({
  roomId: z.uuid().nullable().optional(),
  /** Vị trí khu chung; bỏ qua khi có phòng. */
  area: z.string().trim().max(200, 'Vị trí quá dài').default(''),
})
export const placesInputSchema = z
  .array(placeInputSchema)
  .max(MAX_INCIDENT_PLACES, `Chọn tối đa ${MAX_INCIDENT_PLACES} vị trí`)

export type PlaceTarget = { roomId: string | null; area: string }

export type IncidentPlace = {
  id: string
  roomId: string | null
  roomCode: string | null
  area: string
  /** "Phòng 301" hoặc tên vị trí khu chung. */
  label: string
  done: boolean
  doneAt: string | null
}

const keyOf = (p: PlaceTarget) => (p.roomId ? `room:${p.roomId}` : `area:${p.area.toLowerCase()}`)

/** Vị trí gắn kiểu cũ (một phòng hoặc một khu chung) thành danh sách. */
export function legacyPlace(roomId: string | null | undefined, area: string | null | undefined): PlaceTarget[] {
  if (roomId) return [{ roomId, area: '' }]
  const text = (area ?? '').trim()
  return text ? [{ roomId: null, area: text }] : []
}

/** Vị trí đầu tiên được chép sang `incidents.room_id` / `location_area` cho các nơi cũ. */
export function mirrorOf(places: PlaceTarget[]): { roomId: string | null; locationArea: string } {
  const first = places[0]
  return { roomId: first?.roomId ?? null, locationArea: first && !first.roomId ? first.area : '' }
}

/** Bỏ vị trí trống và trùng; mọi phòng phải thuộc toà của sự cố. */
export async function normalizePlaces(
  tx: Pick<DB, 'select'>,
  facilityId: string,
  input: { roomId?: string | null; area?: string }[],
): Promise<PlaceTarget[]> {
  const seen = new Set<string>()
  const out: PlaceTarget[] = []
  for (const raw of input) {
    const place: PlaceTarget = raw.roomId
      ? { roomId: raw.roomId, area: '' }
      : { roomId: null, area: (raw.area ?? '').trim() }
    if (!place.roomId && !place.area) continue
    const key = keyOf(place)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(place)
  }
  const roomIds = out.flatMap((p) => (p.roomId ? [p.roomId] : []))
  if (roomIds.length) {
    const found = await tx
      .select({ id: rooms.id, facilityId: rooms.facilityId })
      .from(rooms)
      .where(inArray(rooms.id, roomIds))
    if (found.length !== roomIds.length || found.some((r) => r.facilityId !== facilityId))
      throw new ValidationError('Phòng phải thuộc toà đã chọn', { places: 'Phòng phải thuộc toà đã chọn' })
  }
  return out
}

/** Đặt danh sách vị trí của sự cố; vị trí còn giữ lại thì giữ nguyên trạng thái xong. */
export async function writePlaces(
  tx: Pick<DB, 'select' | 'insert' | 'update' | 'delete'>,
  incidentId: string,
  wanted: PlaceTarget[],
) {
  const existing = await tx.select().from(incidentPlaces).where(eq(incidentPlaces.incidentId, incidentId))
  const byKey = new Map(existing.map((p) => [keyOf({ roomId: p.roomId, area: p.locationArea }), p]))
  const wantedKeys = new Set(wanted.map(keyOf))
  const drop = existing
    .filter((p) => !wantedKeys.has(keyOf({ roomId: p.roomId, area: p.locationArea })))
    .map((p) => p.id)
  if (drop.length) await tx.delete(incidentPlaces).where(inArray(incidentPlaces.id, drop))
  for (const [index, place] of wanted.entries()) {
    const kept = byKey.get(keyOf(place))
    if (kept) {
      if (kept.sortOrder !== index)
        await tx.update(incidentPlaces).set({ sortOrder: index }).where(eq(incidentPlaces.id, kept.id))
    } else {
      await tx
        .insert(incidentPlaces)
        .values({ incidentId, roomId: place.roomId, locationArea: place.area, sortOrder: index })
    }
  }
}

/** Vị trí của nhiều sự cố cùng lúc, theo thứ tự đã chọn. */
export async function loadPlaces(db: Pick<DB, 'select'>, incidentIds: string[]): Promise<Map<string, IncidentPlace[]>> {
  const out = new Map<string, IncidentPlace[]>()
  if (!incidentIds.length) return out
  const rows = await db
    .select({ place: incidentPlaces, roomCode: rooms.code })
    .from(incidentPlaces)
    .leftJoin(rooms, eq(rooms.id, incidentPlaces.roomId))
    .where(inArray(incidentPlaces.incidentId, incidentIds))
    .orderBy(asc(incidentPlaces.sortOrder), asc(incidentPlaces.createdAt))
  for (const { place, roomCode } of rows) {
    const list = out.get(place.incidentId) ?? []
    list.push({
      id: place.id,
      roomId: place.roomId,
      roomCode: roomCode ?? null,
      area: place.locationArea,
      label: place.roomId ? `Phòng ${roomCode ?? ''}`.trim() : place.locationArea,
      done: !!place.doneAt,
      doneAt: place.doneAt?.toISOString() ?? null,
    })
    out.set(place.incidentId, list)
  }
  return out
}
