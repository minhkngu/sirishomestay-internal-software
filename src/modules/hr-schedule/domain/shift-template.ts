import { addDays } from '@/domain/dates'

export type ShiftTemplateOption = { id: string; name: string; startTime: string; endTime: string }

export function shiftTemplateName(startTime: string, endTime: string) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!time.test(startTime) || !(time.test(endTime) || endTime === '24:00')) return ''
  return `Ca ${startTime}–${endTime}`
}

/** Chỉ điền sẵn giờ; chỉnh hoặc ngừng dùng mẫu không thay đổi ca đã tạo. */
export function templateDateTimes(day: string, template: Pick<ShiftTemplateOption, 'startTime' | 'endTime'>) {
  const endDay = template.endTime !== '24:00' && template.endTime <= template.startTime ? addDays(day, 1) : day
  return { start: `${day}T${template.startTime}`, end: `${endDay}T${template.endTime}` }
}
