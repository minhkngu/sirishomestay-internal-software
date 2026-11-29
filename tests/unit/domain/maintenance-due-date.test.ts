import { describe, expect, it } from 'vitest'
import { addInterval, dueStatus, nextDueOn } from '@/modules/maintenance/domain/due-date'

const every3Months = { value: 3, unit: 'month' as const }

describe('addInterval', () => {
  it('tháng ngắn hơn thì lấy ngày cuối tháng', () => {
    expect(addInterval('2026-01-31', { value: 1, unit: 'month' })).toBe('2026-02-28')
    expect(addInterval('2024-01-31', { value: 1, unit: 'month' })).toBe('2024-02-29')
  })
  it('cộng tuần, ngày, năm', () => {
    expect(addInterval('2026-11-29', { value: 2, unit: 'week' })).toBe('2026-12-13')
    expect(addInterval('2026-11-29', { value: 10, unit: 'day' })).toBe('2026-12-09')
    expect(addInterval('2026-11-29', { value: 1, unit: 'year' })).toBe('2027-11-29')
  })
})

describe('nextDueOn tính từ ngày làm xong', () => {
  const job = { interval: every3Months, scheduleMode: 'from_completion' as const, anchorDate: '2026-12-05' }
  it('chưa làm lần nào thì hạn là ngày bắt đầu', () => {
    expect(nextDueOn(job, [])).toBe('2026-12-05')
  })
  it('hạn mới là ngày làm gần nhất cộng chu kỳ', () => {
    expect(nextDueOn(job, ['2026-06-01', '2026-09-02'])).toBe('2026-12-02')
  })
})

describe('nextDueOn lịch cố định', () => {
  const job = { interval: every3Months, scheduleMode: 'fixed' as const, anchorDate: '2026-03-02' }
  it('chưa làm thì hạn là mốc đầu', () => {
    expect(nextDueOn(job, [])).toBe('2026-03-02')
  })
  it('làm sớm vẫn tính xong mốc đang chờ', () => {
    expect(nextDueOn(job, ['2026-02-25'])).toBe('2026-06-02')
  })
  it('làm trễ không dồn nợ', () => {
    expect(nextDueOn(job, ['2026-03-10'])).toBe('2026-06-02')
    expect(nextDueOn(job, ['2026-12-20'])).toBe('2027-03-02')
  })
  it('hai lần làm trong cùng chu kỳ chỉ phủ một mốc', () => {
    expect(nextDueOn(job, ['2026-02-25', '2026-03-01'])).toBe('2026-06-02')
  })
  it('ngày cuối tháng không trôi qua các chu kỳ', () => {
    const monthly = {
      interval: { value: 1, unit: 'month' as const },
      scheduleMode: 'fixed' as const,
      anchorDate: '2026-01-31',
    }
    expect(nextDueOn(monthly, ['2026-01-31', '2026-02-28'])).toBe('2026-03-31')
  })
})

describe('dueStatus', () => {
  it('quá hạn, sắp đến hạn, còn xa', () => {
    expect(dueStatus('2026-12-02', '2026-12-05')).toBe('overdue')
    expect(dueStatus('2026-12-02', '2026-11-28')).toBe('soon')
    expect(dueStatus('2026-12-02', '2026-11-20')).toBe('ok')
    expect(dueStatus('2026-12-05', '2026-12-05')).toBe('soon')
  })
})
