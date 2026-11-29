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
