import { asc, eq, inArray } from 'drizzle-orm'
import { incidentPlaces, rooms } from '@/db'
import type { DB } from '@/db/client'
import { ValidationError } from '@/domain/errors'
import { dedupePlaces, planPlaces, toPlace, type Place, type PlaceTarget } from '@/domain/places'

export { legacyPlace, mirrorOf, placeInputSchema, placesInputSchema, type PlaceTarget } from '@/domain/places'
export type IncidentPlace = Place

/** Bỏ vị trí trống và trùng; mọi phòng phải thuộc toà của sự cố. */
export async function normalizePlaces(
  tx: Pick<DB, 'select'>,
  facilityId: string,
  input: { roomId?: string | null; area?: string }[],
): Promise<PlaceTarget[]> {
  const out = dedupePlaces(input)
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
  const { drop, move, add } = planPlaces(existing, wanted)
  if (drop.length) await tx.delete(incidentPlaces).where(inArray(incidentPlaces.id, drop))
  for (const { id, sortOrder } of move)
    await tx.update(incidentPlaces).set({ sortOrder }).where(eq(incidentPlaces.id, id))
  if (add.length) await tx.insert(incidentPlaces).values(add.map((place) => ({ incidentId, ...place })))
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
    list.push(toPlace(place, roomCode ?? null))
    out.set(place.incidentId, list)
  }
  return out
}
