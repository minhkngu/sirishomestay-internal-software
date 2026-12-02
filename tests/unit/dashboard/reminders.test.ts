import { describe, expect, it } from 'vitest'
import type { AccessContext } from '@/domain/access'
import { buildReminders, type Snapshot } from '@/modules/dashboard/domain/reminders'

const emptySnapshot: Snapshot = {
  invoices: [],
  visas: [],
  leases: [],
  metersMissing: [],
  facilities: [],
  incidents: [],
  pendingDeposits: [],
  photos: [],
  housekeepingTomorrowUnnotified: 3,
}

const makeCtx = (perms: AccessContext['permissions']): AccessContext => ({
  userId: 'u1',
  email: 'u1@siris.vn',
  fullName: 'User 1',
  permissions: perms,
  facilityIds: new Set(['f1']),
  isAdmin: false,
})

describe('nhắc việc lịch dọn ngày mai', () => {
  it('hiện thẻ nhắc việc khi có quyền housekeeping hoặc short_term_guests và còn phòng chưa báo', () => {
    const hkReminders = buildReminders(emptySnapshot, makeCtx(new Set(['housekeeping'])), '2026-11-28', {
      visaWarningDays: 30,
      contractWarningDays: 30,
    })
    expect(hkReminders.some((r) => r.kind === 'housekeeping_tomorrow' && r.count === 3)).toBe(true)

    const stReminders = buildReminders(emptySnapshot, makeCtx(new Set(['short_term_guests'])), '2026-11-28', {
      visaWarningDays: 30,
      contractWarningDays: 30,
    })
    expect(stReminders.some((r) => r.kind === 'housekeeping_tomorrow' && r.count === 3)).toBe(true)

    const billingReminders = buildReminders(emptySnapshot, makeCtx(new Set(['invoices'])), '2026-11-28', {
      visaWarningDays: 30,
      contractWarningDays: 30,
    })
    expect(billingReminders.some((r) => r.kind === 'housekeeping_tomorrow')).toBe(false)
  })
})

describe('nhắc việc bảo trì định kỳ', () => {
  const settings = { visaWarningDays: 30, contractWarningDays: 30 }
  const snapshot: Snapshot = {
    ...emptySnapshot,
    housekeepingTomorrowUnnotified: 0,
    facilities: [{ id: 'f1', name: 'Toà 1', expectedInvoiceDay: 5, leasesWithoutInvoice: 0 }],
    maintenance: [
      { jobId: 'j2', name: 'Cọ bồn nước', facilityId: 'f1', roomCode: null, nextDueOn: '2026-12-02', status: 'soon' },
      {
        jobId: 'j1',
        name: 'Vệ sinh máy lạnh',
        facilityId: 'f1',
        roomCode: '201',
        nextDueOn: '2026-11-25',
        status: 'overdue',
      },
      { jobId: 'j3', name: 'Cơ sở khác', facilityId: 'f2', roomCode: null, nextDueOn: '2026-11-20', status: 'overdue' },
    ],
  }

  it('gom việc quá hạn và sắp đến hạn, quá hạn xếp trước, chỉ trong cơ sở được phép', () => {
    const r = buildReminders(snapshot, makeCtx(new Set(['maintenance'])), '2026-11-28', settings).find(
      (x) => x.kind === 'maintenance_due',
    )
    expect(r?.count).toBe(2)
    expect(r?.items.map((i) => [i.label, i.severity])).toEqual([
      ['Vệ sinh máy lạnh', 'danger'],
      ['Cọ bồn nước', 'warning'],
    ])
    expect(r?.items[0].href).toBe('/maintenance?open=j1')
  })

  it('không có quyền Bảo trì thì không có thẻ', () => {
    const r = buildReminders(snapshot, makeCtx(new Set(['invoices'])), '2026-11-28', settings)
    expect(r.some((x) => x.kind === 'maintenance_due')).toBe(false)
  })
})
