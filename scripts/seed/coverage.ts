/**
 * Lấp các bảng mà những module seed khác không chạm tới, để màn nào cũng có dữ liệu thử.
 * Chỉ ghi vào bảng đang trống: chạy trên DB đã có dữ liệu thì không đụng dòng sẵn có.
 */
import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import {
  amenities,
  appSettings,
  assetCategories,
  assetModels,
  assetMoves,
  assets,
  auditLogs,
  contractVersions,
  customerLinkMap,
  customerMerges,
  customerReviewItems,
  expenses,
  feeDefaults,
  feeTypePrices,
  feeTypes,
  files,
  handovers,
  housekeepingSchedules,
  housekeepingTasks,
  hrAdvanceRecoveries,
  hrAttendanceRequestPrompts,
  hrAttendanceRequests,
  hrEmployees,
  hrPayrollCoordinator,
  hrPayrollDisbursementEvents,
  hrPayrollDisbursements,
  hrPayrollVersions,
  hrSalaryAdvancePrompts,
  hrSalaryAdvances,
  incidentComments,
  incidentLinks,
  incidentMembers,
  incidentPlaces,
  incidentThreadReads,
  incidents,
  invoiceFeeQuantities,
  invoices,
  leaseFeeMeters,
  leaseFeeSnapshots,
  leases,
  maintenanceJobs,
  maintenanceLogs,
  meterTypes,
  meters,
  paymentRequestSources,
  paymentRequests,
  paymentTelegramPrompts,
  pendingAdjustments,
  roles,
  roomAmenities,
  rooms,
  shortTermGuestCreditUsages,
  shortTermGuestCredits,
  shortTermGuests,
  shortTermStays,
  stockItems,
  stockMoves,
  taskComments,
  taskMembers,
  taskPlaces,
  tasks,
  telegramDeliveries,
  telegramGroups,
  telegramNotificationRules,
  tenantWalletEntries,
  tenants,
  userRoles,
} from '@/db'
import type { AccessContext } from '@/domain/access'
import { addDays, addMonths } from '@/domain/dates'
import { calculate, finalizePayroll } from '@/modules/hr-payroll/server/payroll/service'
import { saveDisbursement } from '@/modules/hr-payroll/server/payroll/disbursement'
import { captureContractVersion } from '@/modules/leasing/server/contracts/history'
import { recordAudit } from '@/modules/platform/server/audit'
import { mergeCustomers } from '@/modules/tenants/server/customers/review'
import type { SeedCtx, SeedModule } from './types'

/** Ảnh PNG 1×1 dùng làm tệp đính kèm mẫu. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/** Các bảng module này chịu trách nhiệm lấp. */
export const COVERAGE_TABLES: PgTable[] = [
  amenities,
  appSettings,
  assetCategories,
  assetModels,
  assetMoves,
  auditLogs,
  contractVersions,
  customerLinkMap,
  customerMerges,
  customerReviewItems,
  expenses,
  feeDefaults,
  feeTypePrices,
  files,
  housekeepingSchedules,
  housekeepingTasks,
  hrAdvanceRecoveries,
  hrAttendanceRequestPrompts,
  hrAttendanceRequests,
  hrPayrollCoordinator,
  hrPayrollDisbursementEvents,
  hrPayrollDisbursements,
  hrPayrollVersions,
  hrSalaryAdvancePrompts,
  incidentComments,
  incidentLinks,
  incidentMembers,
  incidentPlaces,
  incidentThreadReads,
  invoiceFeeQuantities,
  leaseFeeMeters,
  maintenanceLogs,
  meterTypes,
  paymentRequestSources,
  paymentTelegramPrompts,
  pendingAdjustments,
  roomAmenities,
  shortTermGuestCreditUsages,
  shortTermGuestCredits,
  shortTermGuests,
  shortTermStays,
  stockMoves,
  taskComments,
  taskMembers,
  taskPlaces,
  tasks,
  telegramDeliveries,
  telegramGroups,
  telegramNotificationRules,
  tenantWalletEntries,
  userRoles,
]

async function isEmpty({ db }: SeedCtx, table: PgTable): Promise<boolean> {
  return (await db.select().from(table).limit(1)).length === 0
}

export const coverageSeed: SeedModule = {
  name: 'coverage',
  async isSeeded(ctx) {
    for (const table of COVERAGE_TABLES) if (await isEmpty(ctx, table)) return false
    return true
  },
  async run(ctx) {
    const { db, today, state, storage } = ctx
    const adminId = state.userIds['admin@siris.demo']
    const facilityIds = Object.values(state.facilityIds)
    if (!adminId || !facilityIds.length) return
    const staffId = state.userIds['vy@siris.demo'] ?? adminId
    const admin: AccessContext = {
      userId: adminId,
      email: 'admin@siris.demo',
      fullName: 'Admin',
      isAdmin: true,
      permissions: new Set(),
      facilityIds: new Set(facilityIds),
    }
    const fill = async (table: PgTable, run: () => Promise<unknown>) => {
      if (await isEmpty(ctx, table)) await run()
    }

    const demoRooms = await db.select().from(rooms).where(eq(rooms.isDemo, true)).orderBy(asc(rooms.code)).limit(8)
    const demoLeases = await db
      .select()
      .from(leases)
      .where(and(eq(leases.isDemo, true), eq(leases.status, 'active')))
      .limit(3)
    const demoTenants = await db
      .select()
      .from(tenants)
      .where(and(eq(tenants.isDemo, true), isNull(tenants.archivedAt)))
      .limit(4)
    const [room] = demoRooms
    const facilityId = room?.facilityId ?? facilityIds[0]

    // Tiện ích phòng
    await fill(amenities, () =>
      db.insert(amenities).values(['Ban công', 'Bếp riêng', 'Máy giặt', 'Cửa sổ lớn'].map((name) => ({ name }))),
    )
    await fill(roomAmenities, async () => {
      const list = await db.select().from(amenities).limit(2)
      const rows = demoRooms.flatMap((r) => list.map((a) => ({ roomId: r.id, amenityId: a.id })))
      if (rows.length) await db.insert(roomAmenities).values(rows)
    })

    // Danh mục tài sản và lịch sử chuyển
    await fill(assetCategories, () =>
      db.insert(assetCategories).values([
        { name: 'Điện máy', group: 'asset', codePrefix: 'DM' },
        { name: 'Vật tư tiêu hao', group: 'stock', codePrefix: 'VT', sortOrder: 1 },
      ]),
    )
    await fill(assetModels, async () => {
      const [category] = await db.select().from(assetCategories).limit(1)
      if (!category) return
      await db.insert(assetModels).values([
        { categoryId: category.id, name: 'Máy lạnh 1HP', brand: 'Daikin', model: 'FTKB25', defaultPrice: 9_500_000 },
        { categoryId: category.id, name: 'Tủ lạnh 180L', brand: 'Aqua', model: 'AQR-T219', defaultPrice: 4_800_000 },
      ])
    })
    await fill(assetMoves, async () => {
      const list = await db.select().from(assets).where(eq(assets.isDemo, true)).limit(3)
      for (const a of list)
        await db.insert(assetMoves).values({
          assetId: a.id,
          fromKind: 'warehouse',
          fromId: a.facilityId,
          toKind: a.locationKind,
          toId: a.locationId,
          movedBy: adminId,
          reason: 'Lắp đặt ban đầu',
          isDemo: true,
        })
    })
    await fill(stockMoves, async () => {
      const list = await db.select().from(stockItems).limit(3)
      for (const item of list)
        await db.insert(stockMoves).values({
          itemId: item.id,
          toKind: 'warehouse',
          toId: facilityId,
          quantity: 5,
          movedBy: adminId,
          reason: 'Nhập kho mẫu',
        })
    })

    // Phí
    const demoFees = await db.select().from(feeTypes).where(eq(feeTypes.isDemo, true)).limit(3)
    await fill(feeTypePrices, async () => {
      const rows = facilityIds.flatMap((id) =>
        demoFees.map((f) => ({ feeTypeId: f.id, facilityId: id, price: f.defaultPrice })),
      )
      if (rows.length) await db.insert(feeTypePrices).values(rows)
    })
    await fill(feeDefaults, async () => {
      const rows = facilityIds.flatMap((id) => demoFees.slice(0, 2).map((f) => ({ feeTypeId: f.id, facilityId: id })))
      if (rows.length) await db.insert(feeDefaults).values(rows)
    })
    await fill(meterTypes, () => db.insert(meterTypes).values({ name: 'Gas', unit: 'm³' }))

    // Hợp đồng: khoản chờ cộng hoá đơn, số lượng phí, đồng hồ gắn phí, phiên bản, ví khách
    await fill(pendingAdjustments, async () => {
      for (const lease of demoLeases)
        await db.insert(pendingAdjustments).values({
          leaseId: lease.id,
          description: 'Bù chênh lệch phí gửi xe (mẫu)',
          amount: 50_000,
          sourceKey: `seed:adjustment:${lease.id}`,
          isDemo: true,
        })
    })
    await fill(leaseFeeMeters, async () => {
      const rows = await db
        .select({ leaseFeeId: leaseFeeSnapshots.id, meterId: meters.id })
        .from(leaseFeeSnapshots)
        .innerJoin(leases, eq(leases.id, leaseFeeSnapshots.leaseId))
        .innerJoin(meters, eq(meters.roomId, leases.roomId))
        .where(eq(leases.isDemo, true))
      const oncePerFee = [...new Map(rows.map((r) => [r.leaseFeeId, r])).values()].slice(0, 5)
      if (oncePerFee.length) await db.insert(leaseFeeMeters).values(oncePerFee)
    })
    await fill(invoiceFeeQuantities, async () => {
      const rows = await db
        .select({ invoiceId: invoices.id, leaseFeeId: leaseFeeSnapshots.id })
        .from(invoices)
        .innerJoin(leaseFeeSnapshots, eq(leaseFeeSnapshots.leaseId, invoices.leaseId))
        .limit(5)
      if (rows.length) await db.insert(invoiceFeeQuantities).values(rows.map((r) => ({ ...r, quantity: 1 })))
    })
    await fill(contractVersions, async () => {
      for (const lease of demoLeases) await captureContractVersion(db, admin, 'lease', lease.id, 'edit')
    })
    await fill(tenantWalletEntries, async () => {
      const [lease] = demoLeases
      if (!lease) return
      const [leaseRoom] = await db.select().from(rooms).where(eq(rooms.id, lease.roomId))
      await db.insert(tenantWalletEntries).values({
        tenantId: lease.tenantId,
        facilityId: leaseRoom.facilityId,
        amount: 100_000,
        kind: 'overpay',
        leaseId: lease.id,
        date: today,
        note: 'Khách chuyển thừa (mẫu)',
        sourceKey: `seed:wallet:${lease.id}`,
      })
    })

    // Sự cố
    const demoIncidents = await db.select().from(incidents).limit(3)
    const [incident, related] = demoIncidents
    await fill(incidentMembers, async () => {
      for (const i of demoIncidents)
        await db.insert(incidentMembers).values({ incidentId: i.id, userId: adminId, role: 'assignee' })
    })
    await fill(incidentPlaces, async () => {
      for (const i of demoIncidents)
        await db.insert(incidentPlaces).values({ incidentId: i.id, locationArea: 'Hành lang tầng 2' })
    })
    if (incident && related)
      await fill(incidentLinks, () =>
        db.insert(incidentLinks).values({ incidentId: incident.id, relatedIncidentId: related.id }),
      )
    if (incident) {
      await fill(incidentComments, () =>
        db.insert(incidentComments).values([
          { incidentId: incident.id, authorId: staffId, body: 'Đã kiểm tra tại chỗ, chờ thợ.' },
          { incidentId: incident.id, authorId: adminId, body: 'Gọi thợ trong chiều nay.' },
        ]),
      )
      await fill(incidentThreadReads, () =>
        db.insert(incidentThreadReads).values({ incidentId: incident.id, userId: adminId }),
      )
    }
    await fill(maintenanceLogs, async () => {
      const jobs = await db.select().from(maintenanceJobs).limit(3)
      for (const job of jobs)
        await db.insert(maintenanceLogs).values({
          jobId: job.id,
          doneOn: addDays(today, -14),
          doneByUserId: staffId,
          cost: 150_000,
          note: 'Đã làm định kỳ (mẫu)',
          createdBy: adminId,
        })
    })

    // Thu chi cũ và nguồn phiếu thanh toán
    await fill(expenses, () =>
      db.insert(expenses).values(
        [
          { category: 'repair', amount: 450_000, method: 'cash', note: 'Sửa khoá cửa' },
          { category: 'utility', amount: 1_250_000, method: 'transfer', note: 'Tiền nước khu chung' },
          { category: 'other', amount: 200_000, method: 'cash', note: 'Mua đồ lau dọn' },
        ].map((e) => ({ ...e, facilityId, date: addDays(today, -7), createdBy: adminId, isDemo: true })),
      ),
    )
    const [request] = await db.select().from(paymentRequests).limit(1)
    if (request) {
      await fill(paymentRequestSources, () =>
        db.insert(paymentRequestSources).values({ sourceKey: `seed:request:${request.id}`, requestId: request.id }),
      )
      await fill(paymentTelegramPrompts, () =>
        db
          .insert(paymentTelegramPrompts)
          .values({ chatId: 'seed', messageId: 1, requestId: request.id, userId: adminId, revision: 1 }),
      )
    }

    // Lượt ở cũ (trước khi gộp danh bạ), dọn phòng và tiền giữ hộ khách
    await fill(shortTermStays, () =>
      db.insert(shortTermStays).values(
        demoRooms.slice(0, 2).map((r, i) => ({
          facilityId: r.facilityId,
          roomId: r.id,
          checkInDate: addDays(today, -20 - i),
          checkOutDate: addDays(today, -15 - i),
          status: 'checked_out' as const,
          contactHandle: `0900 000 00${i}`,
          createdBy: adminId,
          isDemo: true,
        })),
      ),
    )
    const stays = await db.select().from(shortTermStays).limit(2)
    await fill(shortTermGuests, async () => {
      for (const [i, stay] of stays.entries()) {
        const tenant = demoTenants[i]
        if (!tenant) continue
        await db.insert(shortTermGuests).values({
          stayId: stay.id,
          isPrimary: true,
          tenantId: tenant.id,
          fullName: tenant.fullName ?? 'Khách mẫu',
          phone: tenant.phone ?? '',
        })
      }
    })
    await fill(customerLinkMap, async () => {
      const guests = await db.select().from(shortTermGuests).limit(2)
      const batchId = randomUUID()
      for (const g of guests)
        if (g.tenantId)
          await db.insert(customerLinkMap).values({
            sourceTable: 'short_term_guests',
            sourceId: g.id,
            tenantId: g.tenantId,
            method: 'existing_link',
            batchId,
          })
    })
    await fill(housekeepingSchedules, () =>
      db.insert(housekeepingSchedules).values(
        demoRooms.slice(0, 2).map((r) => ({
          facilityId: r.facilityId,
          roomId: r.id,
          kind: 'weekly' as const,
          weekdays: [1, 4],
          startDate: today,
          assignedTo: staffId,
          note: 'Khách ngại tiếng ồn, gõ cửa trước',
          createdBy: adminId,
        })),
      ),
    )
    await fill(housekeepingTasks, () =>
      db.insert(housekeepingTasks).values(
        demoRooms.slice(0, 4).map((r, i) => ({
          facilityId: r.facilityId,
          roomId: r.id,
          tenantId: demoTenants[i]?.id ?? null,
          scheduledDate: addDays(today, [0, 0, -1, 1][i]),
          sortOrder: i,
          source: 'manual' as const,
          status: i === 2 ? ('done' as const) : ('pending' as const),
          assignedTo: staffId,
          completedBy: i === 2 ? staffId : null,
          completedAt: i === 2 ? new Date(`${addDays(today, -1)}T10:00:00+07:00`) : null,
          note: i === 0 ? 'Khách dặn thay ga giường' : '',
          isDemo: true,
        })),
      ),
    )
    await fill(shortTermGuestCredits, async () => {
      const [tenant] = demoTenants
      if (!tenant) return
      await db.insert(shortTermGuestCredits).values({
        facilityId,
        tenantId: tenant.id,
        guestName: tenant.fullName ?? 'Khách mẫu',
        guestContact: tenant.phone ?? '',
        source: 'bank_transfer',
        originalAmount: 500_000,
        occurredOn: addDays(today, -5),
        note: 'Khách chuyển dư (mẫu)',
        recordedBy: adminId,
        isDemo: true,
      })
    })
    await fill(shortTermGuestCreditUsages, async () => {
      const [credit] = await db.select().from(shortTermGuestCredits).limit(1)
      if (!credit) return
      await db.insert(shortTermGuestCreditUsages).values({
        creditId: credit.id,
        kind: 'apply',
        amount: 200_000,
        usedOn: addDays(today, -2),
        note: 'Trừ vào tiền phòng (mẫu)',
        recordedBy: adminId,
      })
    })

    // Gộp hồ sơ khách: một cặp đã gộp và một cặp còn chờ đối chiếu
    const twin = async (name: string, phone: string) =>
      db
        .insert(tenants)
        .values(
          [name, `${name} (trùng)`].map((fullName) => ({
            kind: 'unclassified' as const,
            fullName,
            phone,
            profileStatus: 'needs_info' as const,
            homeFacilityId: facilityId,
            createdVia: 'import' as const,
            searchText: fullName.toLowerCase(),
            isDemo: true,
          })),
        )
        .returning()
    await fill(customerMerges, async () => {
      const [keep, drop] = await twin('Ngô Minh Đức', '+84911222333')
      await mergeCustomers(db, admin, { fromTenantId: drop.id, toTenantId: keep.id, note: 'Trùng số điện thoại (mẫu)' })
    })
    await fill(customerReviewItems, async () => {
      const [a, b] = await twin('Hoàng Thu Hà', '+84944555666')
      await db
        .insert(customerReviewItems)
        .values({ kind: 'possible_duplicate', tenantAId: a.id, tenantBId: b.id, evidence: { phone: '+84944555666' } })
    })

    // Công việc
    await fill(tasks, () =>
      db.insert(tasks).values([
        { title: 'Kiểm tra bình chữa cháy', assignerId: adminId, dueOn: addDays(today, 2), facilityId },
        {
          title: 'Thu dọn kho tầng trệt',
          assignerId: adminId,
          dueOn: addDays(today, -1),
          priority: 'high',
          facilityId,
        },
      ]),
    )
    const taskList = await db.select().from(tasks).limit(2)
    await fill(taskMembers, async () => {
      for (const t of taskList)
        await db.insert(taskMembers).values([
          { taskId: t.id, userId: staffId, role: 'assignee' },
          // Chỉ người có tên mới xem được việc.
          ...(adminId === staffId ? [] : [{ taskId: t.id, userId: adminId, role: 'follower' as const }]),
        ])
    })
    await fill(taskPlaces, async () => {
      for (const t of taskList) await db.insert(taskPlaces).values({ taskId: t.id, locationArea: 'Hành lang tầng 2' })
    })
    await fill(taskComments, async () => {
      for (const t of taskList)
        await db.insert(taskComments).values({ taskId: t.id, authorId: staffId, body: 'Đã nhận việc.' })
    })

    // Nhân sự: đơn sửa chấm công, chốt lương, thực chi
    const employees = await db.select().from(hrEmployees).limit(3)
    await fill(hrAttendanceRequests, async () => {
      for (const [i, employee] of employees.entries()) {
        const status = (['pending', 'approved', 'rejected'] as const)[i]
        const day = addDays(today, -4 - i)
        await db.insert(hrAttendanceRequests).values({
          employeeId: employee.id,
          createdBy: staffId,
          kind: 'missing',
          wrongDay: day,
          day,
          shiftLabel: 'Ca sáng',
          actualStart: new Date(`${day}T07:00:00+07:00`),
          actualEnd: new Date(`${day}T15:00:00+07:00`),
          reason: 'Quên chấm công (mẫu)',
          status,
          decidedBy: status === 'pending' ? null : adminId,
          decidedAt: status === 'pending' ? null : new Date(`${addDays(today, -1)}T09:00:00+07:00`),
          rejectReason: status === 'rejected' ? 'Không đúng lịch ca' : '',
        })
      }
    })
    await fill(hrAttendanceRequestPrompts, async () => {
      const [pending] = await db.select().from(hrAttendanceRequests).limit(1)
      if (pending)
        await db
          .insert(hrAttendanceRequestPrompts)
          .values({ chatId: 'seed', messageId: 1, requestId: pending.id, userId: adminId })
    })
    await fill(hrPayrollCoordinator, () => db.insert(hrPayrollCoordinator).values({ id: 1 }))

    const month = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)
    await fill(hrPayrollDisbursements, async () => {
      const draft = await calculate(db, month)
      for (const [i, employee] of draft.employees
        .filter((e) => e.payable > 0)
        .slice(0, 3)
        .entries())
        await saveDisbursement(db, admin, {
          employeeId: employee.employeeId,
          month,
          expectedPayrollAmount: employee.payable,
          expectedUpdatedAt: null,
          paidAmount: i === 0 ? employee.payable : Math.floor(employee.payable / 2),
          retainedAmount: 0,
          note: 'Chi lương mẫu',
        })
    })
    // Bảng sự kiện chỉ trống khi thực chi được nhập trước khi có lịch sử: thêm lại một mốc cho dòng đầu
    await fill(hrPayrollDisbursementEvents, async () => {
      const [record] = await db.select().from(hrPayrollDisbursements).limit(1)
      if (record)
        await db.insert(hrPayrollDisbursementEvents).values({
          disbursementId: record.id,
          paidAmount: record.paidAmount,
          retainedAmount: record.retainedAmount,
          note: 'Chi lương mẫu',
          createdBy: adminId,
        })
    })
    // Chốt kỳ cách hai tháng (chấm công mẫu kỳ đó đủ); kỳ ngay trước để còn thử nút Chốt lương
    const lockedMonth = addMonths(`${month}-01`, -1).slice(0, 7)
    await fill(hrPayrollVersions, async () => {
      const [employee] = employees
      if (!employee) return
      // Một khoản ứng trong kỳ chốt, để bảng lương có dòng thu hồi ứng
      await db.insert(hrSalaryAdvances).values({
        employeeId: employee.id,
        paidOn: `${lockedMonth}-10`,
        amount: '500000',
        startMonth: lockedMonth,
        status: 'paid',
        disbursedAt: new Date(`${lockedMonth}-10T09:00:00+07:00`),
        createdBy: adminId,
      })
      const draft = await calculate(db, lockedMonth)
      if (draft.employees.length && !draft.missing.length) await finalizePayroll(db, admin, lockedMonth)
    })
    const [advance] = await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.status, 'paid')).limit(1)
    if (advance)
      await fill(hrSalaryAdvancePrompts, () =>
        db
          .insert(hrSalaryAdvancePrompts)
          .values({ chatId: 'seed', messageId: 2, advanceId: advance.id, userId: adminId }),
      )

    // Telegram: nhóm giả và quy tắc TẮT để không gửi tin đi đâu
    await fill(telegramGroups, () =>
      db.insert(telegramGroups).values({ chatId: '-1000000000001', title: '[Mẫu] Nhóm vận hành' }),
    )
    const [group] = await db.select().from(telegramGroups).limit(1)
    await fill(telegramNotificationRules, () =>
      db.insert(telegramNotificationRules).values({
        name: '[Mẫu] Nhắc việc sáng',
        eventType: 'daily_reminders',
        groupId: group?.id ?? null,
        enabled: false,
      }),
    )
    await fill(telegramDeliveries, () =>
      db
        .insert(telegramDeliveries)
        .values({ eventType: 'daily_reminders', facilityId, attempted: 1, sent: 0, error: 'Nhóm mẫu, không gửi' }),
    )

    // Vai trò không kèm quyền: có dữ liệu mà không đổi quyền của ai
    await fill(userRoles, async () => {
      await db.insert(roles).values({ name: '[Mẫu] Không kèm quyền' }).onConflictDoNothing()
      const [role] = await db.select().from(roles).where(eq(roles.name, '[Mẫu] Không kèm quyền'))
      await db.insert(userRoles).values({ userId: staffId, roleId: role.id })
    })

    // Tệp đính kèm mẫu
    await fill(files, async () => {
      const [tenant] = demoTenants
      const [handover] = await db.select().from(handovers).limit(1)
      const [log] = await db.select().from(maintenanceLogs).limit(1)
      const owners = [
        tenant && { ownerType: 'tenant_document', ownerId: tenant.id, facilityId: tenant.homeFacilityId },
        incident && { ownerType: 'incident_photo', ownerId: incident.id, facilityId: incident.facilityId },
        handover && { ownerType: 'handover_photo', ownerId: handover.id, facilityId },
        log && { ownerType: 'maintenance_log_photo', ownerId: log.id, facilityId },
      ].filter((o) => !!o)
      for (const owner of owners) {
        const storageKey = `seed/${owner.ownerType}/${owner.ownerId}.png`
        await storage.write(storageKey, PIXEL, 'image/png')
        await db.insert(files).values({
          ...owner,
          storageKey,
          name: 'anh-mau.png',
          contentType: 'image/png',
          size: PIXEL.length,
          uploadedBy: adminId,
          confirmedAt: new Date(),
          isDemo: true,
        })
      }
    })

    // Cài đặt mang đúng giá trị mặc định, và vài dòng nhật ký
    await fill(appSettings, () =>
      db.insert(appSettings).values([
        { key: 'visaWarningDays', value: 30 },
        { key: 'contractWarningDays', value: 30 },
      ]),
    )
    await fill(auditLogs, () =>
      recordAudit(db, admin, { action: 'create', entity: 'seed', summary: 'Nạp dữ liệu mẫu', facilityId }),
    )
  },
}
