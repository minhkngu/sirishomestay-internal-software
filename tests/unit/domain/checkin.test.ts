import { describe, expect, it } from 'vitest'
import {
  checkPlace,
  distanceMeters,
  inClockWindow,
  resolveClockState,
  selectableTemplates,
  templateShift,
  type ClockRecord,
  type ClockShift,
  type SitePoint,
} from '@/modules/hr-attendance/domain/checkin'

const at = (time: string) => new Date(`2026-12-09T${time}:00+07:00`)
const shift = (id: string, start: string, end: string): ClockShift => ({
  id,
  startsAt: at(start),
  endsAt: at(end),
  note: '',
})
const window = { earlyMinutes: 120, lateMinutes: 240 }
const site: SitePoint = { id: 'f1', name: 'Thảo Điền', lat: 10.8, lng: 106.7, radiusM: null }

describe('khoảng cách và vị trí', () => {
  it('cùng một điểm cách 0 m, lệch 0,001 độ vĩ độ cách khoảng 111 m', () => {
    expect(distanceMeters(site, site)).toBe(0)
    expect(distanceMeters(site, { lat: 10.801, lng: 106.7 })).toBeGreaterThan(105)
    expect(distanceMeters(site, { lat: 10.801, lng: 106.7 })).toBeLessThan(115)
  })
  it('trong bán kính mặc định thì hợp lệ, ngoài thì nêu khoảng cách', () => {
    expect(checkPlace({ lat: 10.8003, lng: 106.7, accuracy: 10 }, [site], 100)).toMatchObject({
      ok: true,
      facilityId: 'f1',
    })
    const far = checkPlace({ lat: 10.801, lng: 106.7, accuracy: 10 }, [site], 100)
    expect(far).toMatchObject({ ok: false })
    expect(far.ok === false && far.error).toMatch(/cách Thảo Điền \d+ m, cần trong 100 m/)
  })
  it('bán kính riêng của cơ sở thắng bán kính mặc định', () => {
    const wide = { ...site, radiusM: 300 }
    expect(checkPlace({ lat: 10.801, lng: 106.7, accuracy: 10 }, [wide], 100).ok).toBe(true)
  })
  it('chọn cơ sở gần nhất; GPS sai số lớn hoặc chưa cài vị trí thì từ chối', () => {
    const other: SitePoint = { id: 'f2', name: 'Quận 7', lat: 10.73, lng: 106.72, radiusM: null }
    expect(checkPlace({ lat: 10.7301, lng: 106.72, accuracy: 5 }, [site, other], 100)).toMatchObject({
      ok: true,
      facilityId: 'f2',
    })
    expect(checkPlace({ lat: 10.8, lng: 106.7, accuracy: 400 }, [site], 100)).toMatchObject({ ok: false })
    expect(checkPlace({ lat: 10.8, lng: 106.7, accuracy: 5 }, [], 100)).toMatchObject({ ok: false })
  })
})

describe('chọn ca để chấm công', () => {
  it('khung giờ: sớm 120 phút, muộn 240 phút, đúng mốc vẫn được', () => {
    const s = shift('a', '08:00', '17:00')
    expect(inClockWindow(s, at('06:00'), window)).toBe(true)
    expect(inClockWindow(s, at('05:59'), window)).toBe(false)
    expect(inClockWindow(s, at('21:00'), window)).toBe(true)
    expect(inClockWindow(s, at('21:01'), window)).toBe(false)
  })
  it('không có ca trong khung thì vẫn vào ca được (không theo ca)', () => {
    expect(resolveClockState([shift('a', '08:00', '12:00')], [], at('20:00'), window).kind).toBe('no_shift')
    expect(resolveClockState([], [], at('08:00'), window).kind).toBe('no_shift')
  })
  it('ca chưa chấm thì sẵn sàng vào; đã vào chưa ra thì đang làm; đủ giờ thì xong', () => {
    const s = shift('a', '08:00', '17:00')
    expect(resolveClockState([s], [], at('08:05'), window).kind).toBe('ready')
    const open: ClockRecord = { shiftId: 'a', kind: 'shift', actualStart: at('08:01'), actualEnd: null }
    expect(resolveClockState([s], [open], at('12:00'), window)).toMatchObject({ kind: 'working', since: at('08:01') })
    const done = { ...open, actualEnd: at('17:02') }
    expect(resolveClockState([s], [done], at('17:10'), window)).toMatchObject({ kind: 'done' })
  })
  it('bản ghi công đã có giờ vào nhập tay thì Ra ca được, bản ghi nghỉ phép thì không chấm', () => {
    const s = shift('a', '08:00', '17:00')
    const manual: ClockRecord = { shiftId: 'a', kind: 'shift', actualStart: at('08:00'), actualEnd: null }
    expect(resolveClockState([s], [manual], at('17:00'), window).kind).toBe('working')
    const leave: ClockRecord = { shiftId: 'a', kind: 'paid_leave', actualStart: null, actualEnd: null }
    expect(resolveClockState([s], [leave], at('08:00'), window).kind).toBe('no_shift')
  })
  it('đang làm không theo ca thì ra ca trước, dù đã có ca khác trong khung', () => {
    const s = shift('a', '08:00', '17:00')
    const open = { id: 'r1', actualStart: at('05:00') }
    expect(resolveClockState([s], [], at('07:00'), window, open)).toMatchObject({ kind: 'working', shift: null })
    expect(resolveClockState([], [], at('07:00'), window, open)).toMatchObject({ kind: 'working', shift: null })
    expect(resolveClockState([], [], at('07:00'), window, null).kind).toBe('no_shift')
  })
  it('hai ca liền nhau: ca đang làm thắng, rồi ca gần giờ hiện tại hơn', () => {
    const morning = shift('m', '07:00', '12:00')
    const afternoon = shift('p', '13:00', '18:00')
    const doneMorning: ClockRecord = { shiftId: 'm', kind: 'shift', actualStart: at('07:00'), actualEnd: at('12:00') }
    expect(resolveClockState([morning, afternoon], [doneMorning], at('12:30'), window)).toMatchObject({
      kind: 'ready',
      shift: { id: 'p' },
    })
    expect(resolveClockState([morning, afternoon], [], at('12:50'), window)).toMatchObject({
      kind: 'ready',
      shift: { id: 'p' },
    })
  })
})

describe('chọn ca từ mẫu khi chưa được xếp ca', () => {
  const day = (time: string, d = '2026-12-09') => new Date(`${d}T${time}:00+07:00`)
  const sang = { id: 's', name: 'Ca sáng', startTime: '08:00', endTime: '12:00' }
  const dem = { id: 'd', name: 'Ca đêm', startTime: '22:00', endTime: '06:00' }
  const cuoi = { id: 'c', name: 'Ca cuối ngày', startTime: '18:00', endTime: '24:00' }

  it('dựng giờ ca từ mẫu: ca thường, qua đêm, kết thúc 24:00', () => {
    expect(templateShift(sang, '2026-12-09')).toEqual({ startsAt: day('08:00'), endsAt: day('12:00') })
    expect(templateShift(dem, '2026-12-09')).toEqual({ startsAt: day('22:00'), endsAt: day('06:00', '2026-12-10') })
    expect(templateShift(cuoi, '2026-12-09').endsAt).toEqual(day('00:00', '2026-12-10'))
  })
  it('chỉ liệt kê mẫu đang trong khung chấm công, kể cả ca đêm bắt đầu từ hôm qua', () => {
    const choices = selectableTemplates([sang, dem, cuoi], at('05:00'), window)
    expect(choices.map((c) => c.id)).toEqual(['d'])
    expect(choices[0].startsAt).toEqual(day('22:00', '2026-12-08'))
    expect(selectableTemplates([sang, dem, cuoi], at('08:00'), window).map((c) => c.id)).toEqual(['d', 's'])
    expect(selectableTemplates([sang, dem, cuoi], at('19:00'), window).map((c) => c.id)).toEqual(['c'])
    expect(selectableTemplates([sang, dem, cuoi], at('21:00'), window).map((c) => c.id)).toEqual(['c', 'd'])
  })
})
