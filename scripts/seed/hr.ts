import {
  hrAdjustments,
  hrAttendance,
  hrEmployees,
  hrEmploymentTerms,
  hrHolidays,
  hrSalaryAdvances,
  hrShifts,
  hrShiftTemplates,
  hrViolationRules,
} from '@/db'
import type { WeeklySchedule } from '@/db/schema/hr'
import type { SeedModule } from './types'

/** Cộng `days` ngày vào ngày YYYY-MM-DD. */
function addDaysTo(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Giờ Việt Nam (UTC+7) của ngày `day` lúc `hhmm`, cộng thêm `plusMinutes` phút. */
function at(day: string, hhmm: string, plusMinutes = 0): Date {
  return new Date(new Date(`${day}T${hhmm}:00+07:00`).getTime() + plusMinutes * 60000)
}

const CUSTOMER_SERVICE = [
  { name: 'Trần Thị Vy', start: '2026-02-02', userEmail: 'vy@siris.demo' },
  { name: 'Lê Minh Quân', start: '2026-03-16' },
  { name: 'Phạm Thu Trang', start: '2026-05-04' },
  { name: 'Đặng Hoàng Nam', start: '2026-08-10' },
]
const HOUSEKEEPING = [
  { name: 'Trần Thị Mai', start: '2026-01-05', sunday: true },
  { name: 'Lê Thị Hoa', start: '2026-01-19' },
  { name: 'Phạm Văn Tú', start: '2026-04-06' },
  { name: 'Võ Thị Cúc', start: '2026-06-01', sunday: true },
  { name: 'Đỗ Thị Nga', start: '2026-09-07' },
]
const BANKS = ['Vietcombank', 'Techcombank', 'ACB', 'MB Bank']

/** Dữ liệu nhân sự mẫu: nhân viên CSKH và buồng phòng, mức lương, mẫu ca, lịch ca, chấm công, nghỉ phép, ứng lương, thưởng/phạt. */
export const hrSeed: SeedModule = {
  name: 'hr',
  async isSeeded({ db }) {
    return (await db.select({ id: hrEmployees.id }).from(hrEmployees).limit(1)).length > 0
  },
  async run({ db, rng, today, state }) {
    const admin = state.userIds['admin@siris.demo'] ?? Object.values(state.userIds)[0]
    if (!admin) return

    const [morning, afternoon] = await db
      .insert(hrShiftTemplates)
      .values([
        { name: 'Ca sáng', startTime: '07:00', endTime: '15:00' },
        { name: 'Ca chiều', startTime: '15:00', endTime: '23:00' },
      ])
      .returning()
    const templates = [morning, afternoon]

    await db.insert(hrHolidays).values([
      { day: '2026-09-02', name: 'Quốc khánh', multiplier: '2' },
      { day: '2027-01-01', name: 'Tết Dương lịch', multiplier: '2' },
      { day: '2027-02-06', name: 'Mùng 1 Tết Âm lịch', multiplier: '3' },
    ])

    const [lateRule, complaintRule] = await db
      .insert(hrViolationRules)
      .values([
        { name: 'Đi trễ', penaltyType: 'level', amount: '50000', unit: 'lần', note: 'Trễ quá 15 phút' },
        { name: 'Khách phàn nàn', penaltyType: 'level', amount: '100000', unit: 'lần' },
        { name: 'Hư hỏng tài sản', penaltyType: 'actual', amount: '0', unit: 'lần', note: 'Nhập số tiền thực tế' },
      ])
      .returning()

    const bankFor = (i: number, name: string) => ({
      bankName: BANKS[i % BANKS.length],
      bankAccount: String(rng.int(1_000_000_000, 9_999_999_999)),
      bankAccountName: name
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .replace(/đ/gi, 'd')
        .toUpperCase(),
    })

    const csRows = await db
      .insert(hrEmployees)
      .values(
        CUSTOMER_SERVICE.map((e, i) => ({
          fullName: e.name,
          group: 'customer_service',
          startDate: e.start,
          userProfileId: e.userEmail ? (state.userIds[e.userEmail] ?? null) : null,
          ...bankFor(i, e.name),
        })),
      )
      .returning()
    const hkRows = await db
      .insert(hrEmployees)
      .values(
        HOUSEKEEPING.map((e, i) => ({
          fullName: e.name,
          group: 'housekeeping',
          startDate: e.start,
          ...bankFor(i + 1, e.name),
        })),
      )
      .returning()

    // Mức lương: CSKH tính theo giờ (đơn giá theo ca), buồng phòng tính lương tháng và lịch chuẩn.
    await db.insert(hrEmploymentTerms).values([
      ...csRows.map((e) => ({
        employeeId: e.id,
        effectiveDate: e.startDate,
        hourlyRate: '30000',
        shiftHourlyRates: { [morning.id]: '32000', [afternoon.id]: '35000' },
        overtimeRate: '45000',
        fixedAllowance: '800000',
        fixedAllowances: [
          { name: 'Xăng xe', amount: '300000' },
          { name: 'Ăn trưa', amount: '500000' },
        ],
        insuranceSalary: '8000000',
        socialInsurance: '640000',
      })),
      ...hkRows.map((e, i) => {
        const sunday = HOUSEKEEPING[i].sunday
        const day = { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' }
        const weeklySchedule: WeeklySchedule = Object.fromEntries(
          [0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), d === 0 && sunday ? null : day]),
        )
        return {
          employeeId: e.id,
          effectiveDate: e.startDate,
          monthlySalary: String(7_000_000 + (i % 3) * 500_000),
          overtimeRate: '40000',
          fixedAllowance: '200000',
          fixedAllowances: [{ name: 'Xăng xe', amount: '200000' }],
          insuranceSalary: '6000000',
          socialInsurance: '480000',
          weeklySchedule,
          monthlyDaysOff: sunday ? null : 4,
        }
      }),
    ])

    // Lịch ca CSKH: mỗi người nghỉ một ngày trong tuần, còn lại xen kẽ ca sáng, chiều.
    const from = addDaysTo(today, -30)
    const to = addDaysTo(today, 14)
    const shiftRows: (typeof hrShifts.$inferInsert & { id: string; startsAt: Date; endsAt: Date })[] = []
    const shiftDay = new Map<string, string>()
    const offDays = new Map<string, string[]>()
    for (const [i, e] of csRows.entries()) {
      for (let day = from; day <= to; day = addDaysTo(day, 1)) {
        if (day < e.startDate) continue
        const n = Math.round(
          (new Date(`${day}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000,
        )
        if ((n + i) % 7 === 0) {
          offDays.set(e.id, [...(offDays.get(e.id) ?? []), day])
          continue
        }
        const tpl = templates[(n + i) % 2]
        const id = rng.uuid()
        shiftDay.set(id, day)
        shiftRows.push({
          id,
          employeeId: e.id,
          templateId: tpl.id,
          startsAt: at(day, tpl.startTime),
          endsAt: at(day, tpl.endTime),
        })
      }
    }
    if (shiftRows.length) await db.insert(hrShifts).values(shiftRows)

    // Chấm công: ca đã qua (trừ hai ngày gần nhất để còn ca chưa chấm) và vài ngày nghỉ.
    const attendance: (typeof hrAttendance.$inferInsert)[] = []
    const lastLogged = addDaysTo(today, -2)
    for (const s of shiftRows) {
      const day = shiftDay.get(s.id)!
      if (day > lastLogged) continue
      attendance.push({
        employeeId: s.employeeId,
        shiftId: s.id,
        day,
        kind: 'shift',
        plannedStart: s.startsAt,
        plannedEnd: s.endsAt,
        actualStart: new Date(s.startsAt.getTime() + (rng.next() < 0.88 ? rng.int(-8, 0) : rng.int(10, 25)) * 60000),
        actualEnd: new Date(s.endsAt.getTime() + rng.int(0, 15) * 60000),
        createdBy: admin,
      })
    }
    for (const [i, e] of csRows.entries()) {
      const day = (offDays.get(e.id) ?? []).find((d) => d < lastLogged && d > from)
      if (day && i < 2)
        attendance.push({
          employeeId: e.id,
          day,
          kind: i === 0 ? 'unpaid_leave' : 'paid_leave',
          note: i === 0 ? 'Việc gia đình' : 'Nghỉ phép năm',
          createdBy: admin,
        })
    }
    // Buồng phòng mặc định đi làm: chỉ ghi ngày nghỉ và tăng ca.
    for (const [i, e] of hkRows.entries()) {
      const leaveDay = addDaysTo(today, -(6 + i * 3))
      attendance.push({
        employeeId: e.id,
        day: leaveDay,
        // Buồng phòng không có nghỉ có lương: chỉ nghỉ không lương.
        kind: 'unpaid_leave',
        note: i % 2 === 0 ? 'Việc riêng' : 'Nghỉ ốm',
        createdBy: admin,
      })
    }
    const otDay = addDaysTo(today, -4)
    attendance.push({
      employeeId: hkRows[0].id,
      day: otDay,
      kind: 'overtime',
      actualStart: at(otDay, '18:00'),
      actualEnd: at(otDay, '21:00'),
      note: 'Dọn phòng khách trả đột xuất',
      createdBy: admin,
    })
    if (attendance.length) await db.insert(hrAttendance).values(attendance)

    await db.insert(hrSalaryAdvances).values([
      {
        employeeId: csRows[0].id,
        paidOn: addDaysTo(today, -10),
        amount: '2000000',
        startMonth: today.slice(0, 7),
        method: 'transfer',
        status: 'paid',
        disbursedAt: new Date(`${addDaysTo(today, -10)}T09:00:00+07:00`),
        createdBy: admin,
      },
      {
        employeeId: hkRows[0].id,
        paidOn: addDaysTo(today, -8),
        amount: '1500000',
        startMonth: today.slice(0, 7),
        method: 'cash',
        status: 'pending',
        createdBy: admin,
      },
    ])

    await db.insert(hrAdjustments).values([
      {
        employeeId: csRows[1].id,
        day: addDaysTo(today, -12),
        kind: 'bonus',
        amount: '500000',
        description: 'Thưởng khách khen ngợi',
        createdBy: admin,
      },
      {
        employeeId: csRows[2].id,
        day: addDaysTo(today, -9),
        kind: 'violation',
        amount: lateRule.amount,
        description: `${lateRule.name} × 1`,
        ruleId: lateRule.id,
        ruleAmountSnapshot: lateRule.amount,
        createdBy: admin,
      },
      {
        employeeId: hkRows[2].id,
        day: addDaysTo(today, -5),
        kind: 'violation',
        amount: complaintRule.amount,
        description: `${complaintRule.name} × 1`,
        ruleId: complaintRule.id,
        ruleAmountSnapshot: complaintRule.amount,
        createdBy: admin,
      },
    ])
  },
}
