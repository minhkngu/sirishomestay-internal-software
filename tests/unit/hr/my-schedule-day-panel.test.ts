import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { todayVN } from '@/domain/dates'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/my-schedule',
  useSearchParams: () => new URLSearchParams(),
}))

const { MonthCalendar } = await import('@/modules/hr-schedule/ui/month-calendar')

const today = todayVN()
const render = (personal: boolean) =>
  renderToStaticMarkup(
    createElement(MonthCalendar, {
      month: today.slice(0, 7),
      shifts: [],
      personal,
      employment: { startDate: '2020-01-01', endDate: null },
      leaves: [],
      actuals: [
        {
          id: 'a1',
          day: today,
          actualStart: `${today}T01:00:00.000Z`,
          actualEnd: `${today}T09:00:00.000Z`,
        },
      ],
    }),
  )

describe('lịch của tôi: chi tiết ngày đang chọn', () => {
  it('lịch cá nhân có khung chi tiết ngày với giờ chấm công, chỉ hiện trên điện thoại', () => {
    const html = render(true)
    expect(html).toContain(`Ngày ${today.slice(8)}/${today.slice(5, 7)}/${today.slice(0, 4)}`)
    expect(html).toContain('Chấm công: ')
    expect(html).toMatch(/class="[^"]*md:hidden[^"]*"><div class="flex flex-wrap items-center justify-between/)
  })

  it('lịch quản lý vẫn hiện khung chi tiết ở mọi cỡ màn hình', () => {
    const html = render(false)
    expect(html).toContain('Ngày ')
    expect(html).not.toMatch(/rounded-2xl border border-border\/70 bg-card p-4 md:hidden/)
  })
})
