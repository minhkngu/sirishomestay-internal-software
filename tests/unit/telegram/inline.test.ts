import { describe, expect, it } from 'vitest'
import {
  buildTelegramDeepLink,
  formatIncidentDetailCard,
  formatIncidentInlineResult,
  formatInvoiceDetailCard,
  formatLeaseDetailCard,
  formatLeaseInlineResult,
  formatRoomDetailCard,
  formatTenantDetailCard,
  formatTenantInlineResult,
  parseInlineQuery,
} from '@/lib/telegram/inline'

describe('telegram inline helpers', () => {
  it('parseInlineQuery tách đúng prefix hd / kh / sc', () => {
    expect(parseInlineQuery('hd 302')).toEqual({ scope: 'contracts', q: '302' })
    expect(parseInlineQuery('KH an')).toEqual({ scope: 'tenants', q: 'an' })
    expect(parseInlineQuery('sc')).toEqual({ scope: 'incidents', q: '' })
    expect(parseInlineQuery('302')).toEqual({ scope: 'all', q: '302' })
  })

  it('buildTelegramDeepLink tạo URL t.me chuẩn', () => {
    expect(buildTelegramDeepLink('@siris_bot', 'con_123')).toBe('https://t.me/siris_bot?startapp=con_123')
    expect(buildTelegramDeepLink(null, 'con_123')).toBeNull()
  })

  it('format kết quả an toàn HTML và không lộ thông tin nhạy cảm', () => {
    const lease = formatLeaseInlineResult(
      {
        id: '11111111-1111-4111-8111-111111111111',
        code: 'HD-01',
        roomCode: '302',
        tenantName: 'Nguyen <A>',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        signStatus: 'signed',
      },
      'siris_bot',
    )
    expect(lease.input_message_content.message_text).toContain('Nguyen &lt;A&gt;')
    expect(lease.reply_markup?.inline_keyboard[0][0].url).toBe(
      'https://t.me/siris_bot?startapp=con_11111111-1111-4111-8111-111111111111',
    )

    const tenant = formatTenantInlineResult(
      {
        id: '22222222-2222-4222-8222-222222222222',
        kind: 'foreign',
        displayName: 'John Doe',
        phone: '0901234567',
        visaExpiry: '2026-12-15',
      },
      'siris_bot',
    )
    expect(tenant.input_message_content.message_text).toContain('John Doe')
    expect(tenant.input_message_content.message_text).not.toContain('CCCD')

    const incident = formatIncidentInlineResult(
      {
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Hỏng điều hoà',
        status: 'open',
        priority: 'high',
        roomCode: '302',
      },
      'siris_bot',
    )
    expect(incident.id).toBe('inc_33333333-3333-4333-8333-333333333333')
  })

  it('format 5 thẻ chi tiết hiển thị đầy đủ nghiệp vụ và không lộ CCCD/Passport', () => {
    const leaseCard = formatLeaseDetailCard({
      code: 'HD-302',
      legacyCode: 'OLD-302',
      roomCode: '302',
      facilityName: 'Thảo Điền',
      tenantName: 'Nguyễn Văn An',
      occupantNames: ['Trần Bình'],
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      billingCycleMonths: 3,
      monthlyRent: 8500000,
      depositAmount: 8500000,
      signStatus: 'signed',
      status: 'active',
      fees: [{ name: 'Điện', unit: 'kWh', unitPrice: 3800, quantity: 1, quantitySource: 'meter' }],
      note: 'Thanh toán đầu kỳ',
    })
    expect(leaseCard).toContain('Biểu phí hợp đồng')
    expect(leaseCard).toContain('3.800')
    expect(leaseCard).toContain('Trần Bình')
    expect(leaseCard).toContain('3 tháng/lần')

    const tenantCard = formatTenantDetailCard({
      kind: 'foreign',
      displayName: 'John Smith',
      phone: '0901234567',
      email: 'john@example.com',
      dateOfBirth: '1992-05-10',
      nationality: 'Anh',
      visaType: 'LD2',
      visaExpiry: '2027-01-15',
      passportExpiry: '2030-08-20',
      permanentAddress: 'London, UK',
      activeRoom: {
        roomCode: '302',
        facilityName: 'Thảo Điền',
        leaseCode: 'HD-302',
        endDate: '2026-12-31',
        monthlyRent: 8500000,
      },
    })
    expect(tenantCard).toContain('LD2')
    expect(tenantCard).toContain('Hạn hộ chiếu')
    expect(tenantCard).toContain('London, UK')
    expect(tenantCard).not.toContain('CCCD')

    const invoiceCard = formatInvoiceDetailCard({
      code: 'INV-001',
      kind: 'monthly',
      roomCode: '302',
      facilityName: 'Thảo Điền',
      tenantName: 'Nguyễn Văn An',
      leaseCode: 'HD-302',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      issueDate: '2026-11-05',
      dueDate: '2026-11-10',
      total: 9500000,
      paid: 5000000,
      stateLabel: 'Thu một phần',
      lines: [
        { description: 'Tiền phòng', quantity: 1, unitPrice: 8500000, amount: 8500000 },
        { description: 'Điện', quantity: 250, unitPrice: 4000, amount: 1000000 },
      ],
      payments: [{ paidOn: '2026-11-06', amount: 5000000, method: 'transfer' }],
    })
    expect(invoiceCard).toContain('Chi tiết khoản thu')
    expect(invoiceCard).toContain('Lịch sử thanh toán')
    expect(invoiceCard).toContain('Chuyển khoản')
    expect(invoiceCard).toContain('4.500.000')

    const roomCard = formatRoomDetailCard({
      code: '302',
      facilityName: 'Thảo Điền',
      status: 'occupied',
      floor: '3',
      roomType: '1PN',
      areaM2: 45,
      capacity: 2,
      beds: 1,
      monthlyRent: 8500000,
      leaseCode: 'HD-302',
      tenantName: 'Nguyễn Văn An',
      occupants: ['Trần Bình'],
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2026-12-31',
      depositBalance: 8500000,
      amenities: ['Máy lạnh', 'Ban công'],
    })
    expect(roomCard).toContain('Tầng 3 · 1PN · 45 m²')
    expect(roomCard).toContain('Máy lạnh, Ban công')
    expect(roomCard).toContain('HD-302')

    const incidentCard = formatIncidentDetailCard({
      title: 'Rò nước điều hoà',
      status: 'in_progress',
      priority: 'high',
      facilityName: 'Thảo Điền',
      roomCode: '302',
      assigneeName: 'Kỹ thuật A',
      cost: 500000,
      chargeToTenant: true,
      createdAt: '2026-11-25T10:00:00Z',
      description: 'Ống thoát nước bị nghẹt cần thông lại.',
    })
    expect(incidentCard).toContain('Tính phí khách thuê')
    expect(incidentCard).toContain('25/11/2026')
  })
})
