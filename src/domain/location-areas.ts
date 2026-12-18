/**
 * Vị trí khu chung đã khai của cơ sở (Tầng 1, Sân thượng…). Nơi lưu giữ loại "khu chung" kèm tên vị trí,
 * còn ô chọn mang cả hai trong một giá trị `commonArea:<cơ sở>:<tên>`.
 */
const AREA_PREFIX = 'commonArea:'

/** Gợi ý vị trí chi tiết ở khu chung khi cơ sở chưa khai vị trí riêng (ô "Vị trí chi tiết" của sự cố). */
export const COMMON_AREA_SUGGESTIONS = [
  'Hầm xe',
  'Sảnh',
  'Hành lang',
  'Thang máy',
  'Thang bộ',
  'Sân thượng',
  'Sân vườn',
  'Khu để rác',
  'Phòng kỹ thuật',
] as const

export const areaValue = (facilityId: string, area: string) => `${AREA_PREFIX}${facilityId}:${area}`

/** Các vị trí đã khai, rồi lựa chọn khu chung để gõ tay (đổi nhãn khi cơ sở đã có vị trí). */
export function commonAreaOptions(facilityId: string, areas: string[] = [], fallbackLabel = 'Khu chung') {
  return [
    ...areas.map((area) => ({ value: areaValue(facilityId, area), label: area })),
    { value: `common:${facilityId}`, label: areas.length ? 'Khu chung khác…' : fallbackLabel },
  ]
}

/** Tách giá trị ô vị trí; vị trí đã khai trả về loại `common` kèm tên trong `area`. */
export function parseLocationValue(value: string): { kind: string; id: string; area: string } {
  if (value.startsWith(AREA_PREFIX)) {
    const rest = value.slice(AREA_PREFIX.length)
    const at = rest.indexOf(':')
    return { kind: 'common', id: rest.slice(0, at), area: rest.slice(at + 1) }
  }
  const [kind = '', id = ''] = value.split(':')
  return { kind, id, area: '' }
}

/** Nhãn vị trí khi đọc: phòng, tên vị trí khu chung, hoặc "Khu chung". */
export const roomOrAreaLabel = (roomCode: string | null | undefined, area: string | null | undefined) =>
  roomCode ? `Phòng ${roomCode}` : area || 'Khu chung'
