import { z } from 'zod'
import { addDays, todayVN } from '@/domain/dates'

/** Địa điểm chấm công đặt trên bản đồ. */
export const checkinLocationSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1, 'Nhập tên địa điểm').max(120, 'Tên tối đa 120 ký tự'),
  lat: z.number().min(-90, 'Vĩ độ không hợp lệ').max(90, 'Vĩ độ không hợp lệ'),
  lng: z.number().min(-180, 'Kinh độ không hợp lệ').max(180, 'Kinh độ không hợp lệ'),
  radiusM: z.number().int().min(20, 'Từ 20 đến 2000 m').max(2000, 'Từ 20 đến 2000 m').nullable().default(null),
  active: z.boolean().default(true),
})
export type CheckinLocation = z.infer<typeof checkinLocationSchema>
export const checkinLocationsSchema = z.array(checkinLocationSchema)

/** Khung giờ và bán kính mặc định cho chấm công theo vị trí (Cài đặt → Nhân sự). */
export const checkinTimingSchema = z.object({
  /** Cho bấm Vào ca sớm nhất bao nhiêu phút trước giờ bắt đầu ca. */
  earlyMinutes: z.number().int().min(0, 'Từ 0 đến 720 phút').max(720, 'Từ 0 đến 720 phút'),
  /** Cho bấm Vào ca, Ra ca muộn nhất bao nhiêu phút sau giờ kết thúc ca. */
  lateMinutes: z.number().int().min(0, 'Từ 0 đến 720 phút').max(720, 'Từ 0 đến 720 phút'),
  /** Bán kính mặc định (mét) cho địa điểm không đặt bán kính riêng. */
  defaultRadiusM: z.number().int().min(20, 'Từ 20 đến 2000 m').max(2000, 'Từ 20 đến 2000 m'),
})
export const checkinSettingsSchema = checkinTimingSchema.extend({
  locations: checkinLocationsSchema.default([]),
})
export type CheckinSettings = z.infer<typeof checkinSettingsSchema>
export const CHECKIN_DEFAULTS: CheckinSettings = {
  earlyMinutes: 120,
  lateMinutes: 240,
  defaultRadiusM: 100,
  locations: [],
}
/** GPS sai số hơn mức này (mét) thì không dùng để chấm công. */
export const MAX_ACCURACY_M = 150
/** Nguồn của bản ghi công do nhân viên tự bấm. */
export const CHECKIN_SOURCE = 'checkin'

export const checkinPointSchema = z.object({
  /** Ca chọn từ mẫu ca khi chưa được xếp ca; bỏ trống thì chấm công không theo ca. */
  templateId: z.string().uuid().optional(),
  /** Chọn một ca đã được phân (khi có nhiều ca trong khung). */
  shiftId: z.string().uuid().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100000),
})
export type CheckinPoint = z.infer<typeof checkinPointSchema>

const EARTH_RADIUS_M = 6371000
const rad = (deg: number) => (deg * Math.PI) / 180

/** Khoảng cách theo mặt cầu (haversine), đơn vị mét. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat),
    dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

export type SitePoint = { id: string; name: string; lat: number; lng: number; radiusM: number | null }
export type PlaceCheck =
  { ok: true; facilityId: string; facilityName: string; distanceM: number } | { ok: false; error: string }

/** Vị trí phải đủ chính xác và nằm trong bán kính của một địa điểm đang bật. Không hợp lệ thì nêu địa điểm gần nhất. */
export function checkPlace(point: CheckinPoint, sites: SitePoint[], defaultRadiusM: number): PlaceCheck {
  if (sites.length === 0)
    return { ok: false, error: 'Chưa có địa điểm chấm công nào được bật, nhờ quản trị viên thêm địa điểm' }
  if (point.accuracy > MAX_ACCURACY_M)
    return {
      ok: false,
      error: `Vị trí chưa đủ chính xác (sai số ${Math.round(point.accuracy)} m), hãy bật GPS và thử lại`,
    }
  const ranked = sites
    .map((site) => ({ site, distanceM: distanceMeters(point, site) }))
    .sort((a, b) => a.distanceM - b.distanceM)
  const best = ranked[0]
  const radius = best.site.radiusM ?? defaultRadiusM
  if (best.distanceM <= radius)
    return { ok: true, facilityId: best.site.id, facilityName: best.site.name, distanceM: Math.round(best.distanceM) }
  return {
    ok: false,
    error: `Bạn đang cách ${best.site.name} ${Math.round(best.distanceM)} m, cần trong ${radius} m`,
  }
}

export type ClockShift = { id: string; startsAt: Date; endsAt: Date; note: string }
/** Bản ghi công gắn với ca, chỉ giữ phần cần để quyết định nút. */
export type ClockRecord = { shiftId: string; kind: string; actualStart: Date | null; actualEnd: Date | null }
/** Bản ghi chấm công không có ca, đã vào mà chưa ra. */
export type OpenUnscheduled = { id: string; actualStart: Date }

/** Chấm công không có ca mở quá lâu thì coi là quên ra ca, không chặn lần vào ca mới. */
export const MAX_UNSCHEDULED_HOURS = 16
/** Ghi chú của ca do nhân viên tự chọn từ mẫu khi quản lý chưa xếp ca. */
export const SELF_PICKED_NOTE = 'Nhân viên tự chọn ca khi chấm công'

/**
 * `no_shift`: chưa có ca trong khung, vẫn được vào ca (ghi không theo ca, quản trị viên xếp ca sau).
 * `working` với `shift = null`: đang làm một bản ghi không theo ca.
 */
export type ClockState =
  | { kind: 'no_shift' }
  | { kind: 'ready'; shift: ClockShift }
  | { kind: 'working'; shift: ClockShift | null; since: Date }
  | { kind: 'done'; shift: ClockShift; start: Date; end: Date }

/** Ca nằm trong khung cho phép tại thời điểm `now`. */
export const inClockWindow = (shift: ClockShift, now: Date, s: Pick<CheckinSettings, 'earlyMinutes' | 'lateMinutes'>) =>
  now.getTime() >= shift.startsAt.getTime() - s.earlyMinutes * 60000 &&
  now.getTime() <= shift.endsAt.getTime() + s.lateMinutes * 60000

const recordOfShift = (records: ClockRecord[], shift: ClockShift) => records.find((r) => r.shiftId === shift.id)

/** Ca đã xếp trong khung mà chưa chấm. */
export function openShifts(
  shifts: ClockShift[],
  records: ClockRecord[],
  now: Date,
  settings: Pick<CheckinSettings, 'earlyMinutes' | 'lateMinutes'>,
): ClockShift[] {
  return shifts.filter((shift) => {
    if (!inClockWindow(shift, now, settings)) return false
    const r = recordOfShift(records, shift)
    return !r || (r.kind === 'shift' && !r.actualStart && !r.actualEnd)
  })
}

/**
 * Chọn việc nhân viên làm được lúc này: đang trong ca (đã vào, chưa ra) trước, rồi đang làm không theo ca,
 * rồi ca chưa chấm gần giờ hiện tại nhất, rồi ca vừa chấm xong. Ca đã có đủ giờ thì không chấm lại;
 * không còn gì thì vẫn vào ca được dưới dạng không theo ca.
 */
export function resolveClockState(
  shifts: ClockShift[],
  records: ClockRecord[],
  now: Date,
  settings: Pick<CheckinSettings, 'earlyMinutes' | 'lateMinutes'>,
  openUnscheduled: OpenUnscheduled | null = null,
): ClockState {
  const candidates = shifts.filter((shift) => inClockWindow(shift, now, settings))
  const recordOf = (shift: ClockShift) => recordOfShift(records, shift)
  const working = candidates.find((shift) => {
    const r = recordOf(shift)
    return r?.kind === 'shift' && r.actualStart && !r.actualEnd
  })
  if (working) return { kind: 'working', shift: working, since: recordOf(working)!.actualStart! }
  if (openUnscheduled) return { kind: 'working', shift: null, since: openUnscheduled.actualStart }
  const open = openShifts(shifts, records, now, settings).sort(
    (a, b) => Math.abs(a.startsAt.getTime() - now.getTime()) - Math.abs(b.startsAt.getTime() - now.getTime()),
  )[0]
  if (open) return { kind: 'ready', shift: open }
  const done = candidates
    .filter((shift) => {
      const r = recordOf(shift)
      return r?.kind === 'shift' && r.actualStart && r.actualEnd
    })
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0]
  if (done) {
    const r = recordOf(done)!
    return { kind: 'done', shift: done, start: r.actualStart!, end: r.actualEnd! }
  }
  return { kind: 'no_shift' }
}

export type ShiftTemplateRow = { id: string; name: string; startTime: string; endTime: string }
/** `open`: chấm được lúc này; `early`: chưa tới giờ; `late`: đã quá giờ. */
export type ClockAvailability = 'open' | 'early' | 'late'
/** Một lựa chọn lúc vào ca: ca đã được phân (`id` là ca) hoặc mẫu ca (`id` là mẫu). */
export type ClockChoice = {
  id: string
  name: string
  startsAt: Date
  endsAt: Date
  assigned: boolean
  availability: ClockAvailability
  /** Giờ sớm nhất bấm được Vào ca. */
  opensAt: Date
}

export function clockAvailability(
  shift: { startsAt: Date; endsAt: Date },
  now: Date,
  s: Pick<CheckinSettings, 'earlyMinutes' | 'lateMinutes'>,
): Pick<ClockChoice, 'availability' | 'opensAt'> {
  const opensAt = new Date(shift.startsAt.getTime() - s.earlyMinutes * 60000)
  const closesAt = shift.endsAt.getTime() + s.lateMinutes * 60000
  return { opensAt, availability: now < opensAt ? 'early' : now.getTime() > closesAt ? 'late' : 'open' }
}
/** Mẫu ca đã dựng thành giờ cụ thể của một ngày. */
export type TemplateChoice = ShiftTemplateRow & { startsAt: Date; endsAt: Date }

export const clockAt = (day: string, time: string) =>
  time === '24:00' ? new Date(`${addDays(day, 1)}T00:00:00+07:00`) : new Date(`${day}T${time}:00+07:00`)

/** Giờ bắt đầu, kết thúc của mẫu ca vào ngày `day`; giờ kết thúc không sau giờ bắt đầu thì ca qua đêm. */
export function templateShift(template: Pick<ShiftTemplateRow, 'startTime' | 'endTime'>, day: string) {
  const startsAt = clockAt(day, template.startTime)
  let endsAt = clockAt(day, template.endTime)
  if (endsAt.getTime() <= startsAt.getTime()) endsAt = clockAt(addDays(day, 1), template.endTime)
  return { startsAt, endsAt }
}

/**
 * Mẫu ca nhân viên tự chọn được lúc này: ca của hôm nay hoặc hôm qua (ca qua đêm) đang trong khung
 * chấm công. Mỗi mẫu một dòng, lấy ngày có giờ bắt đầu gần `now` nhất.
 */
export function selectableTemplates(
  templates: ShiftTemplateRow[],
  now: Date,
  settings: Pick<CheckinSettings, 'earlyMinutes' | 'lateMinutes'>,
): TemplateChoice[] {
  const today = todayVN(now)
  const choices: TemplateChoice[] = []
  for (const template of templates) {
    const fits = [addDays(today, -1), today]
      .map((day) => ({ ...template, ...templateShift(template, day) }))
      .filter((c) => inClockWindow({ id: c.id, startsAt: c.startsAt, endsAt: c.endsAt, note: '' }, now, settings))
      .sort((a, b) => Math.abs(a.startsAt.getTime() - now.getTime()) - Math.abs(b.startsAt.getTime() - now.getTime()))
    if (fits[0]) choices.push(fits[0])
  }
  return choices.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}

/** Dạng gửi xuống giao diện: thời gian là chuỗi ISO. */
export type ClockView = {
  kind: 'no_profile' | ClockState['kind']
  /** Ca chọn được lúc vào ca (trạng thái `ready` và `no_shift`). */
  options?: {
    id: string
    name: string
    startsAt: string
    endsAt: string
    assigned: boolean
    availability: ClockAvailability
    opensAt: string
  }[]
  /** Ca được chọn sẵn: ca đã phân gần giờ hiện tại nhất. */
  selected?: string
  shift?: { startsAt: string; endsAt: string; note: string }
  since?: string
  start?: string
  end?: string
}

export function toClockView(state: ClockState | { kind: 'no_profile' }, choices: ClockChoice[] = []): ClockView {
  const options = choices.map((c) => ({
    id: c.id,
    name: c.name,
    startsAt: c.startsAt.toISOString(),
    endsAt: c.endsAt.toISOString(),
    assigned: c.assigned,
    availability: c.availability,
    opensAt: c.opensAt.toISOString(),
  }))
  if (state.kind === 'no_shift') return { kind: 'no_shift', options }
  if (state.kind === 'no_profile') return { kind: state.kind }
  if (state.kind === 'working' && !state.shift) return { kind: 'working', since: state.since.toISOString() }
  const shift = {
    startsAt: state.shift!.startsAt.toISOString(),
    endsAt: state.shift!.endsAt.toISOString(),
    note: state.shift!.note,
  }
  if (state.kind === 'working') return { kind: 'working', shift, since: state.since.toISOString() }
  if (state.kind === 'done')
    return { kind: 'done', shift, start: state.start.toISOString(), end: state.end.toISOString() }
  return { kind: 'ready', shift, options, selected: state.shift!.id }
}
