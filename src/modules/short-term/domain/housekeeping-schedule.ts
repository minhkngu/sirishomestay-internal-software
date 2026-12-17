import { addDays, formatDateVN } from '@/domain/dates'
import { HOUSEKEEPING_INTERVAL_DAYS, type HousekeepingStatus } from './constants'

/** Trả về ngày đầu (Thứ 2) và ngày cuối (Chủ nhật) của lưới 42 ô lịch tháng `YYYY-MM`. */
export function monthGridRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const startDow = (first.getUTCDay() + 6) % 7 // T2 = 0 .. CN = 6
  const startDt = new Date(Date.UTC(y, m - 1, 1 - startDow))
  const endDt = new Date(startDt.getTime() + 41 * 86400000)
  return {
    start: startDt.toISOString().slice(0, 10),
    end: endDt.toISOString().slice(0, 10),
  }
}

/** Sinh các ngày dọn phòng định kỳ (mỗi 4 ngày từ check-in, không tạo vào ngày check-out). */
export function generateInitialCleaningDates(checkInDate: string, checkOutDate: string): string[] {
  const dates: string[] = []
  let cursor = addDays(checkInDate, HOUSEKEEPING_INTERVAL_DAYS)
  while (cursor < checkOutDate) {
    dates.push(cursor)
    cursor = addDays(cursor, HOUSEKEEPING_INTERVAL_DAYS)
  }
  return dates
}

/**
 * Sinh thêm các ngày dọn phòng khi gia hạn.
 * Lấy ngày dọn gần nhất (kể cả lượt đã dời ngày); nếu chưa có lượt nào thì lấy `checkInDate`.
 */
export function generateExtensionCleaningDates(
  existingDates: string[],
  checkInDate: string,
  newCheckOutDate: string,
): string[] {
  const anchor = existingDates.length > 0 ? existingDates.reduce((max, d) => (d > max ? d : max)) : checkInDate
  const dates: string[] = []
  let cursor = addDays(anchor, HOUSEKEEPING_INTERVAL_DAYS)
  while (cursor < newCheckOutDate) {
    dates.push(cursor)
    cursor = addDays(cursor, HOUSEKEEPING_INTERVAL_DAYS)
  }
  return dates
}

/** Điền biến phòng, tên khách và ngày dọn vào mẫu tin nhắn báo lịch dọn. */
export function renderHousekeepingMessage(
  template: string,
  vars: { roomCode: string; guestName: string; cleaningDate: string },
): string {
  return template
    .replaceAll('{{room_code}}', vars.roomCode)
    .replaceAll('{{guest_name}}', vars.guestName || 'Quý khách')
    .replaceAll('{{cleaning_date}}', formatDateVN(vars.cleaningDate))
}

export type StaleCheckTask = {
  id: string
  facilityId: string
  roomId: string
  stayId: string | null
  status: HousekeepingStatus
}

export type StaleCheckStay = {
  id: string
  facilityId: string
  roomId: string
  roomCode: string
  checkInDate: string
  checkOutDate: string
  contactHandle: string
  createdAt: string
  primaryGuest: { fullName: string; idNumber: string } | null
}

export type StaleRoomChangeWarning = { newRoomCode: string; newStayId: string }

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

function sameGuestIdentity(a: StaleCheckStay, b: StaleCheckStay): boolean {
  const aId = a.primaryGuest?.idNumber ? normalize(a.primaryGuest.idNumber) : ''
  const bId = b.primaryGuest?.idNumber ? normalize(b.primaryGuest.idNumber) : ''
  if (aId && bId && aId === bId) return true

  const aHandle = normalize(a.contactHandle)
  const bHandle = normalize(b.contactHandle)
  if (aHandle && bHandle && aHandle === bHandle) return true

  const aName = a.primaryGuest?.fullName ? normalize(a.primaryGuest.fullName) : ''
  const bName = b.primaryGuest?.fullName ? normalize(b.primaryGuest.fullName) : ''
  return Boolean(aName && bName && aName === bName)
}

function datesOverlap(a: StaleCheckStay, b: StaleCheckStay): boolean {
  return a.checkInDate < b.checkOutDate && b.checkInDate < a.checkOutDate
}

/**
 * Phát hiện lượt dọn `pending` bị sót ở phòng cũ khi khách đã đổi phòng:
 * 1) Lượt dọn vẫn nằm ở `roomId` cũ sau khi `stay.roomId` đã đổi.
 * 2) Khách có lượt `checked_in` mới hơn ở phòng khác trong cùng cơ sở có khoảng ngày giao nhau.
 */
export function detectStaleRoomChangeTasks(
  tasks: StaleCheckTask[],
  activeStays: StaleCheckStay[],
): Map<string, StaleRoomChangeWarning> {
  const warnings = new Map<string, StaleRoomChangeWarning>()
  const stayById = new Map(activeStays.map((s) => [s.id, s]))

  for (const task of tasks) {
    if (task.status !== 'pending' || !task.stayId) continue
    const stay = stayById.get(task.stayId)
    if (!stay) continue

    if (task.roomId !== stay.roomId) {
      warnings.set(task.id, { newRoomCode: stay.roomCode, newStayId: stay.id })
      continue
    }

    const newerStay = activeStays
      .filter(
        (other) =>
          other.id !== stay.id &&
          other.facilityId === stay.facilityId &&
          other.roomId !== stay.roomId &&
          datesOverlap(stay, other) &&
          (other.checkInDate > stay.checkInDate ||
            (other.checkInDate === stay.checkInDate && other.createdAt > stay.createdAt)) &&
          sameGuestIdentity(stay, other),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]

    if (newerStay) {
      warnings.set(task.id, { newRoomCode: newerStay.roomCode, newStayId: newerStay.id })
    }
  }

  return warnings
}
