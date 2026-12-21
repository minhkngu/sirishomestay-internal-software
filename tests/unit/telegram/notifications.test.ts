import { describe, expect, it } from 'vitest'
import {
  formatCustomScheduledMessage,
  formatExpenseAlertMessage,
  formatFinanceCashMessage,
  formatFinanceDailySummaryMessage,
  formatHousekeepingDigestMessage,
  formatIncidentAlertMessage,
  formatInvoicePaymentAlertMessage,
  formatLeaveChangeMessage,
  formatPayrollDisbursementAlertMessage,
  formatSchedulePublishedMessage,
  formatScheduleSummary,
  formatShortTermCashAlertMessage,
  formatSalaryAdvancePaidMessage,
  formatShortTermCashShiftReportMessage,
  isRuleDueNow,
  isScheduledEventType,
  renderSamplePreview,
  renderTelegramTemplate,
} from '@/lib/telegram/notifications'

describe('telegram notifications helpers', () => {
  it('isRuleDueNow kiểm tra đúng giờ hẹn và chống gửi trùng trong ngày', () => {
    expect(isRuleDueNow('07:30', null, '2026-12-07', '07:29')).toBe(false)
    expect(isRuleDueNow('07:30', null, '2026-12-07', '07:30')).toBe(true)
    expect(isRuleDueNow('07:30', '2026-12-06', '2026-12-07', '08:00')).toBe(true)
    expect(isRuleDueNow('07:30', '2026-12-07', '2026-12-07', '08:00')).toBe(false)
    expect(isScheduledEventType('housekeeping_today')).toBe(true)
    expect(isScheduledEventType('custom_scheduled')).toBe(true)
    expect(isScheduledEventType('incident_created')).toBe(false)

    // Theo thứ trong tuần (2026-12-07 là Thứ Hai = 1)
    expect(isRuleDueNow('09:00', null, '2026-12-07', '09:05', { scheduleDays: [1, 3, 5] })).toBe(true)
    expect(isRuleDueNow('09:00', null, '2026-12-08', '09:05', { scheduleDays: [1, 3, 5] })).toBe(false)

    // Một lần theo ngày cụ thể
    expect(isRuleDueNow('09:00', null, '2026-12-10', '09:00', { scheduleDate: '2026-12-10' })).toBe(true)
    expect(isRuleDueNow('09:00', null, '2026-12-11', '09:00', { scheduleDate: '2026-12-10' })).toBe(false)
  })

  it('formatCustomScheduledMessage & formatScheduleSummary hoạt động đúng', () => {
    expect(
      formatCustomScheduledMessage({ date: '2026-12-10', scheduleTime: '09:00', messageTemplate: '   ' }),
    ).toBeNull()
    const msg = formatCustomScheduledMessage({
      date: '2026-12-10',
      scheduleTime: '09:30',
      messageTemplate: '📢 Họp {{thu}} ({{ngay}}) lúc {{gio}}',
    })
    expect(msg?.text).toBe('📢 Họp Thứ Năm (10/12/2026) lúc 09:30')

    expect(formatScheduleSummary({ scheduleTime: '09:00' })).toBe('09:00 hàng ngày')
    expect(formatScheduleSummary({ scheduleTime: '09:00', scheduleDays: [5, 1, 3] })).toBe('09:00 · T2, T4, T6')
    expect(formatScheduleSummary({ scheduleTime: '09:00', scheduleDate: '2026-12-15' })).toBe(
      '09:00 ngày 15/12/2026 (1 lần)',
    )
  })

  it('formatIncidentAlertMessage escape HTML và tạo deep-link đúng', () => {
    const msg = formatIncidentAlertMessage({
      mode: 'created',
      id: 'inc-1',
      title: 'Rò nước <bồn rửa>',
      status: 'new',
      priority: 'high',
      facilityName: 'Thảo Điền',
      roomCode: '302',
      assigneeName: 'Kỹ thuật A',
      actorName: 'Admin',
      description: 'Cần xử lý gấp',
      botUsername: 'sirispms_bot',
    })
    expect(msg.text).toContain('SỰ CỐ MỚI')
    expect(msg.text).toContain('Rò nước &lt;bồn rửa&gt;')
    expect(msg.text).toContain('P.302')
    expect(JSON.stringify(msg.replyMarkup)).toContain('startapp=inc_inc-1')
    expect(msg.text).toContain('Người báo: Admin')
    expect(msg.text).not.toContain('Thực hiện')
  })

  it('formatIncidentAlertMessage ghi cả người xử lý bên ngoài, người bấm là người cập nhật', () => {
    const msg = formatIncidentAlertMessage({
      mode: 'updated',
      id: 'inc-2',
      title: 'Hỏng khoá',
      status: 'in_progress',
      priority: 'normal',
      assigneeName: 'Kỹ thuật A',
      contactNames: ['Thợ Hùng <X>'],
      actorName: 'Admin',
    })
    expect(msg.text).toContain('Người xử lý: Kỹ thuật A, Thợ Hùng &lt;X&gt; (bên ngoài)')
    expect(msg.text).toContain('Người cập nhật: Admin')
    expect(msg.variables.phu_trach).toBe('Kỹ thuật A, Thợ Hùng <X> (bên ngoài)')
    const onlyOutside = formatIncidentAlertMessage({
      mode: 'updated',
      id: 'inc-3',
      title: 'Hỏng khoá',
      status: 'in_progress',
      priority: 'normal',
      contactNames: ['Thợ Hùng'],
    })
    expect(onlyOutside.text).toContain('Người xử lý: Thợ Hùng (bên ngoài)')
  })

  it('format các thông báo tài chính và lịch dọn phòng gọn rõ', () => {
    const pay = formatInvoicePaymentAlertMessage({
      invoiceId: 'inv-1',
      invoiceCode: 'HD-302',
      roomCode: '302',
      facilityName: 'Thảo Điền',
      tenantName: 'Nguyễn Văn An',
      amount: 5000000,
      method: 'transfer',
      paidOn: '2026-12-07',
      remaining: 1200000,
      botUsername: 'sirispms_bot',
    })
    expect(pay.text).toContain('5.000.000')
    expect(pay.text).toContain('Chuyển khoản')
    expect(pay.text).toContain('1.200.000')

    const exp = formatExpenseAlertMessage({
      facilityName: 'Thảo Điền',
      category: 'Sửa chữa',
      amount: 350000,
      spentOn: '2026-12-07',
      note: 'Thay van nước',
    })
    expect(exp.text).toContain('PHIẾU CHI DÀI HẠN')
    expect(exp.text).toContain('350.000')

    const cash = formatShortTermCashAlertMessage({
      kindLabel: 'Thu hộp tiền mặt',
      facilityName: 'Thảo Điền',
      roomCode: '302',
      categoryName: 'Tiền phòng ngắn hạn',
      amount: 2000000,
      currentBalance: 18650000,
      occurredOn: '2026-12-07',
    })
    expect(cash.text).toContain('Thu hộp tiền mặt')
    expect(cash.text).toContain('P.302')
    expect(cash.text).toContain('18.650.000')
    expect(cash.variables.phong).toBe('P.302')
    expect(cash.variables.tong_quy_hien_tai).toContain('18.650.000')
    expect(renderSamplePreview('short_term_cash')).toContain('P.302')
    expect(renderSamplePreview('short_term_cash')).toContain('18.650.000')

    const hk = formatHousekeepingDigestMessage({
      dayLabel: 'hôm nay',
      date: '2026-12-07',
      tasks: [
        {
          roomCode: '201',
          facilityName: 'Thảo Điền',
          taskTypeLabel: 'Định kỳ',
          assigneeName: 'Cô Lan',
          statusLabel: 'Chờ dọn',
        },
      ],
    })
    expect(hk.text).toContain('P.201')
    expect(hk.text).toContain('Cô Lan')

    const summary = formatFinanceDailySummaryMessage({
      date: '2026-12-07',
      invoiceCollected: 12000000,
      invoicePaymentCount: 3,
      longTermExpense: 1500000,
      longTermExpenseCount: 2,
      shortTermIn: 3000000,
      shortTermOut: 500000,
      overdueDebt: 4000000,
    })
    expect(summary.text).toContain('12.000.000')
    expect(summary.text).toContain('4.000.000')

    const payrollMsg = formatPayrollDisbursementAlertMessage({
      month: '2026-12',
      employeeCount: 6,
      totalPayable: 58500000,
      sections: [{ label: 'Buồng phòng', count: 4, payable: 32000000 }],
      note: 'Đã chi đợt 1',
      actorName: 'Kế toán A',
      botUsername: 'sirispms_bot',
    })
    expect(payrollMsg.text).toContain('12/2026')
    expect(payrollMsg.text).toContain('58.500.000')
    expect(payrollMsg.text).toContain('Buồng phòng')
    expect(payrollMsg.text).toContain('Đã chi đợt 1')

    const payrollDetailedMsg = formatPayrollDisbursementAlertMessage({
      month: '2026-12',
      employeeCount: 2,
      totalPayable: 16500000,
      sections: [
        {
          label: 'Buồng phòng',
          count: 2,
          payable: 16500000,
          members: [
            { fullName: 'Nguyễn Thị <Lan>', payable: 8500000 },
            { fullName: 'Phạm Thị Mai', payable: 8000000 },
          ],
        },
      ],
      actorName: 'Kế toán A',
    })
    expect(payrollDetailedMsg.text).toContain('Danh sách chi tiết')
    expect(payrollDetailedMsg.text).toContain('Nguyễn Thị &lt;Lan&gt;: 8.500.000')
    expect(payrollDetailedMsg.text).toContain('Phạm Thị Mai: 8.000.000')
    expect(payrollDetailedMsg.variables.chi_tiet_nhan_vien).toContain('Nguyễn Thị <Lan>: 8.500.000')

    const custom = renderTelegramTemplate('Lương {{thang}}: <b>{{tong_chi}}</b> ({{nguoi_bao}})', {
      thang: '12/2026',
      tong_chi: '58.500.000 ₫',
      nguoi_bao: '<Admin>',
    })
    expect(custom).toBe('Lương 12/2026: <b>58.500.000 ₫</b> (&lt;Admin&gt;)')
    const samplePreview = renderSamplePreview('payroll_disbursed')
    expect(samplePreview).toContain('64.500.000')
    expect(samplePreview).toContain('Nguyễn Thị Lan')
  })

  it('formatShortTermCashShiftReportMessage báo khớp, thừa, thiếu so với sổ quỹ', () => {
    const base = { bookBalance: 18650000, inBoxTotal: 0, reportedAt: '21:30 07/12', actorName: 'Hân <A>' }
    const match = formatShortTermCashShiftReportMessage({ ...base, drawerCash: 18650000 })
    expect(match.text).toContain('BÁO QUỸ CUỐI CA')
    expect(match.text).toContain('Khớp sổ quỹ')
    expect(match.text).toContain('Hân &lt;A&gt;')
    expect(match.text).not.toContain('Tiền trong hộp')

    const short = formatShortTermCashShiftReportMessage({ ...base, drawerCash: 18150000, inBoxTotal: 2400000 })
    expect(short.text).toContain('Thiếu so với sổ')
    expect(short.text).toContain('500.000')
    expect(short.text).toContain('Tiền trong hộp')
    expect(short.variables.tien_trong_ket).toContain('18.150.000')

    const over = formatShortTermCashShiftReportMessage({ ...base, drawerCash: 18700000, note: '  Đã khoá két ' })
    expect(over.text).toContain('Thừa so với sổ')
    expect(over.text).toContain('Đã khoá két')
  })

  it('formatSalaryAdvancePaidMessage: kind request báo cần chi, kind paid báo đã chi', () => {
    const base = {
      month: '2026-12',
      items: [
        { date: '2026-12-05', fullName: 'Trần <Mai>', amount: 3000000, methodLabel: 'Tiền mặt' },
        { date: '2026-12-08', fullName: 'Lê Thị Hoa', amount: 2000000, methodLabel: 'Chuyển khoản' },
      ],
      note: ' Chi trước ngày 10 ',
      actorName: 'Admin',
    }
    const request = formatSalaryAdvancePaidMessage({ ...base, kind: 'request' })
    expect(request.text).toContain('ỨNG LƯƠNG THÁNG 12/2026 · CẦN CHI')
    expect(request.text).toContain('Tổng cần chi')
    expect(request.text).toContain('Trần &lt;Mai&gt;')
    expect(request.text).toContain('Chi trước ngày 10')
    expect(request.variables.so_khoan).toBe('2')
    expect(request.variables.tong_chi).toContain('5.000.000')

    const paid = formatSalaryAdvancePaidMessage({ ...base, kind: 'paid', items: base.items.slice(0, 1) })
    expect(paid.text).toContain('ĐÃ CHI ỨNG LƯƠNG THÁNG 12/2026')
    expect(paid.text).toContain('Tổng đã chi')
    expect(paid.variables.tong_chi).toContain('3.000.000')

    expect(renderSamplePreview('salary_advance_paid')).toContain('5.000.000')
  })

  it('formatSchedulePublishedMessage tóm tắt số ca từng người, escape tên và cắt danh sách dài', () => {
    const msg = formatSchedulePublishedMessage({
      month: '2026-12',
      employees: [
        { fullName: 'An <A>', shiftCount: 26 },
        { fullName: 'Bình', shiftCount: 24 },
      ],
      note: 'Đổi ca báo trước 25',
      actorName: 'Admin',
    })
    expect(msg.text).toContain('LỊCH LÀM VIỆC THÁNG 12/2026 ĐÃ XẾP XONG')
    expect(msg.text).toContain('<b>2</b> người · <b>50</b> ca')
    expect(msg.text).toContain('• An &lt;A&gt;: 26 ca')
    expect(msg.variables).toMatchObject({ thang: '12/2026', so_nhan_su: '2', so_ca: '50', nguoi_bao: 'Admin' })
    expect(msg.variables.danh_sach).toContain('An <A>: 26 ca')

    const many = formatSchedulePublishedMessage({
      month: '2026-12',
      employees: Array.from({ length: 65 }, (_, i) => ({ fullName: `NV ${i}`, shiftCount: 1 })),
    })
    expect(many.text).toContain('… và 5 nhân sự khác')
    expect(renderSamplePreview('schedule_published')).toContain('LỊCH LÀM VIỆC THÁNG 12/2026')
  })

  it('formatLeaveChangeMessage tách tin thêm và tin xoá ngày nghỉ, escape tên', () => {
    const created = formatLeaveChangeMessage({
      mode: 'created',
      employeeName: 'Lan <A>',
      kind: 'unpaid_leave',
      noNotice: true,
      day: '2026-12-12',
      shiftLabel: '08:00–16:00',
      note: 'Việc gia đình',
      actorName: 'Admin',
    })
    expect(created.eventType).toBe('leave_created')
    expect(created.text).toContain('Đã thêm ngày nghỉ cho Lan &lt;A&gt;')
    expect(created.text).toContain('Ngày nghỉ: <b>12/12/2026</b>')
    expect(created.text).toContain('Nghỉ không lương, không báo trước')
    expect(created.text).toContain('Ghi chú: Việc gia đình')
    expect(created.text).toContain('Người ghi: Admin')
    expect(created.text).toContain('08:00–16:00')
    expect(created.variables.ngay).toBe('12/12/2026')

    const deleted = formatLeaveChangeMessage({
      mode: 'deleted',
      employeeName: 'Lan',
      kind: 'paid_leave',
      day: '2026-12-12',
      note: 'Không hiện khi xoá',
      actorName: 'Admin',
    })
    expect(deleted.eventType).toBe('leave_deleted')
    expect(deleted.text).toContain('Đã xoá ngày nghỉ của Lan')
    expect(deleted.text).toContain('Ngày đã xoá: <b>12/12/2026</b>')
    expect(deleted.text).toContain('Nghỉ có lương')
    expect(deleted.text).toContain('Người xoá: Admin')
    expect(deleted.text).toContain('không còn tính là ngày nghỉ')
    expect(deleted.text).not.toContain('Ca:')
    expect(deleted.text).not.toContain('Ghi chú')
    expect(deleted.variables.ca).toBe('—')

    expect(renderSamplePreview('leave_created')).toContain('Đã thêm ngày nghỉ cho Nguyễn Thị Lan')
    expect(renderSamplePreview('leave_deleted')).toContain('Đã xoá ngày nghỉ của Nguyễn Thị Lan')
  })
  it('formatFinanceCashMessage báo nạp, rút và xoá dòng của quỹ kế toán', () => {
    const added = formatFinanceCashMessage({
      action: 'added',
      kind: 'topup',
      amount: 10_000_000,
      occurredOn: '2026-12-07',
      balance: 28_500_000,
      actorName: 'Kế toán Lan',
      note: 'Nạp quỹ đầu tháng',
    })
    expect(added.text).toContain('QUỸ KẾ TOÁN · NẠP TIỀN VÀO')
    expect(added.text).toContain('10.000.000')
    expect(added.text).toContain('28.500.000')
    expect(added.variables.loai_giao_dich).toBe('Nạp tiền vào')

    const removed = formatFinanceCashMessage({
      action: 'deleted',
      kind: 'withdraw',
      amount: 3_000_000,
      occurredOn: '2026-12-07',
      balance: 25_500_000,
    })
    expect(removed.variables.loai_giao_dich).toBe('Xoá dòng rút tiền')
    expect(removed.variables.nguoi_thuc_hien).toBe('—')
  })
})
