/** Nhiều vị trí trong một toà (phòng, khu chung) của một sự cố hoặc công việc, mỗi vị trí tick xong riêng. */
import { z } from 'zod'

export const MAX_PLACES = 20

export const placeInputSchema = z.object({
  roomId: z.uuid().nullable().optional(),
  /** Vị trí khu chung; bỏ qua khi có phòng. */
  area: z.string().trim().max(200, 'Vị trí quá dài').default(''),
})
export const placesInputSchema = z.array(placeInputSchema).max(MAX_PLACES, `Chọn tối đa ${MAX_PLACES} vị trí`)

export type PlaceTarget = { roomId: string | null; area: string }

export type Place = {
  id: string
  roomId: string | null
  roomCode: string | null
  area: string
  /** "Phòng 301" hoặc tên vị trí khu chung. */
  label: string
  done: boolean
  doneAt: string | null
}

type PlaceRow = { id: string; roomId: string | null; locationArea: string; sortOrder: number; doneAt: Date | null }

const placeKey = (p: PlaceTarget) => (p.roomId ? `room:${p.roomId}` : `area:${p.area.toLowerCase()}`)
const keyOfRow = (p: PlaceRow) => placeKey({ roomId: p.roomId, area: p.locationArea })

/** Vị trí gắn kiểu cũ (một phòng hoặc một khu chung) thành danh sách. */
export function legacyPlace(roomId: string | null | undefined, area: string | null | undefined): PlaceTarget[] {
  if (roomId) return [{ roomId, area: '' }]
  const text = (area ?? '').trim()
  return text ? [{ roomId: null, area: text }] : []
}

/** Vị trí đầu tiên được chép sang cột `room_id` / `location_area` của bản ghi cho các nơi chỉ đọc một vị trí. */
export function mirrorOf(places: PlaceTarget[]): { roomId: string | null; locationArea: string } {
  const first = places[0]
  return { roomId: first?.roomId ?? null, locationArea: first && !first.roomId ? first.area : '' }
}

/** Bỏ vị trí trống và trùng, giữ thứ tự đã chọn. */
export function dedupePlaces(input: { roomId?: string | null; area?: string }[]): PlaceTarget[] {
  const seen = new Set<string>()
  const out: PlaceTarget[] = []
  for (const raw of input) {
    const place: PlaceTarget = raw.roomId
      ? { roomId: raw.roomId, area: '' }
      : { roomId: null, area: (raw.area ?? '').trim() }
    if (!place.roomId && !place.area) continue
    const key = placeKey(place)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(place)
  }
  return out
}

/** Việc cần làm để danh sách đã lưu khớp danh sách mới; vị trí còn giữ thì giữ nguyên trạng thái xong. */
export function planPlaces(existing: PlaceRow[], wanted: PlaceTarget[]) {
  const byKey = new Map(existing.map((p) => [keyOfRow(p), p]))
  const wantedKeys = new Set(wanted.map(placeKey))
  const drop = existing.filter((p) => !wantedKeys.has(keyOfRow(p))).map((p) => p.id)
  const move: { id: string; sortOrder: number }[] = []
  const add: { roomId: string | null; locationArea: string; sortOrder: number }[] = []
  for (const [sortOrder, place] of wanted.entries()) {
    const kept = byKey.get(placeKey(place))
    if (!kept) add.push({ roomId: place.roomId, locationArea: place.area, sortOrder })
    else if (kept.sortOrder !== sortOrder) move.push({ id: kept.id, sortOrder })
  }
  return { drop, move, add }
}

export function toPlace(row: PlaceRow, roomCode: string | null): Place {
  return {
    id: row.id,
    roomId: row.roomId,
    roomCode,
    area: row.locationArea,
    label: row.roomId ? `Phòng ${roomCode ?? ''}`.trim() : row.locationArea,
    done: !!row.doneAt,
    doneAt: row.doneAt?.toISOString() ?? null,
  }
}
