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

  it('việc gắn nhiều phòng có bản rút gọn ghi số phòng, vẫn giữ đủ phòng để lọc', () => {
    const many = {
      ...snapshot,
      maintenance: [{ ...snapshot.maintenance![0], roomCode: '101, 102, 103, 104' }],
    }
    const r = buildReminders(many, makeCtx(new Set(['maintenance'])), '2026-11-28', settings).find(
      (x) => x.kind === 'maintenance_due',
    )
    expect(r?.items[0].sub).toContain('Phòng 101, 102, 103, 104')
    expect(r?.items[0].brief).toMatch(/^4 phòng · /)
  })

  it('không có quyền Bảo trì thì không có thẻ', () => {
    const r = buildReminders(snapshot, makeCtx(new Set(['invoices'])), '2026-11-28', settings)
    expect(r.some((x) => x.kind === 'maintenance_due')).toBe(false)
  })
})

describe('nhắc việc khách ngắn hạn và quỹ tiền mặt', () => {
  const settings = { visaWarningDays: 30, contractWarningDays: 30 }
  const snap: Snapshot = {
    ...emptySnapshot,
    housekeepingTomorrowUnnotified: 0,
    cashAdvances: [
      { id: 'a1', label: 'Lan ứng', amount: 500000, occurredOn: '2026-11-01' },
      { id: 'a2', label: 'Hà ứng', amount: 200000, occurredOn: '2026-11-27' },
    ],
    cashPending: [
      { id: 'c1', label: 'Khách A', boxAmount: 1000000, changeDue: 0 },
      { id: 'c2', label: 'Khách B', boxAmount: 0, changeDue: 300000 },
    ],
    shortTermCheckouts: [
      {
        stayId: 's1',
        guestName: 'Khách C',
        roomCode: '101',
        roomId: 'r1',
        facilityId: 'f1',
        checkOutDate: '2026-11-28',
      },
      {
        stayId: 's2',
        guestName: 'Khách D',
        roomCode: '102',
        roomId: 'r2',
        facilityId: 'f1',
        checkOutDate: '2026-11-25',
      },
    ],
  }

  it('khoản ứng chờ hoàn: quá 14 ngày là khẩn, còn lại là sắp tới', () => {
    const r = buildReminders(snap, makeCtx(new Set(['short_term_cash'])), '2026-11-28', settings).find(
      (x) => x.kind === 'cash_advances_pending',
    )
    expect(r?.count).toBe(2)
    expect(r?.items[0].severity).toBe('danger')
    expect(r?.items[1].severity).toBe('warning')
  })

  it('tiền hộp: còn tiền thối khách là khẩn', () => {
    const r = buildReminders(snap, makeCtx(new Set(['short_term_cash'])), '2026-11-28', settings).find(
      (x) => x.kind === 'cash_box_pending',
    )
    expect(r?.count).toBe(2)
    expect(r?.items.find((i) => i.label === 'Khách B')?.severity).toBe('danger')
    expect(r?.items.find((i) => i.label === 'Khách A')?.severity).toBe('warning')
  })

  it('khách tới ngày trả phòng: quá hạn là khẩn, hôm nay là sắp tới', () => {
    const r = buildReminders(snap, makeCtx(new Set(['short_term_guests'])), '2026-11-28', settings).find(
      (x) => x.kind === 'short_term_checkout',
    )
    expect(r?.count).toBe(2)
    expect(r?.items[0].severity).toBe('danger')
    expect(r?.items[1].severity).toBe('warning')
    expect(r?.items[1].href).toBe('/short-term-guests/s1')
  })

  it('không có quyền thì không hiện các thẻ này', () => {
    const r = buildReminders(snap, makeCtx(new Set(['tenants'])), '2026-11-28', settings)
    expect(r.some((x) => ['cash_advances_pending', 'cash_box_pending', 'short_term_checkout'].includes(x.kind))).toBe(
      false,
    )
  })
})
