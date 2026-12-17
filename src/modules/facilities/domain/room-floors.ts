/** Các tầng đang dùng, không trùng, xếp theo số; làm danh sách chọn cho ô Tầng. */
export function sortedFloors(floors: (string | null | undefined)[]): string[] {
  return [...new Set(floors.filter((f): f is string => !!f))].sort((a, b) =>
    a.localeCompare(b, 'vi', { numeric: true }),
  )
}

/** Gắn vào phần sửa nhanh của mỗi phòng danh sách tầng đang có trong cùng cơ sở, để chọn thay vì gõ lại. */
export function withFloorOptions<
  T extends { floor: string | null; facilityId?: string; manage?: { floorOptions?: string[] } },
>(rooms: T[]): T[] {
  return rooms.map((room) => {
    if (!room.manage) return room
    const floorOptions = sortedFloors(rooms.filter((r) => r.facilityId === room.facilityId).map((r) => r.floor))
    return { ...room, manage: { ...room.manage, floorOptions } }
  })
}
