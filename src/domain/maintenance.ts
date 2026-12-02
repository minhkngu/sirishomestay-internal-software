/** Kiểu dùng chung cho bảo trì định kỳ (schema db chỉ import type từ src/domain). */
export type IntervalUnit = 'day' | 'week' | 'month' | 'year'
export type ScheduleMode = 'from_completion' | 'fixed'
