import { describe, expect, it } from 'vitest'
import {
  detectStaleRoomChangeTasks,
  generateExtensionCleaningDates,
  generateInitialCleaningDates,
  monthGridRange,
  renderHousekeepingMessage,
} from '@/modules/short-term/domain/housekeeping-schedule'

describe('lịch dọn phòng chu kỳ 4 ngày', () => {
  it('không tạo lượt dọn vào ngày check-out khi ở <= 4 đêm', () => {
    expect(generateInitialCleaningDates('2026-11-01', '2026-11-05')).toEqual([])
    expect(generateInitialCleaningDates('2026-11-01', '2026-11-03')).toEqual([])
  })

  it('sinh lịch dọn mỗi 4 ngày trước ngày check-out', () => {
    expect(generateInitialCleaningDates('2026-11-01', '2026-11-10')).toEqual(['2026-11-05', '2026-11-09'])
  })

  it('gia hạn từ <= 4 đêm lên 7 đêm lấy mốc checkInDate để sinh D+4', () => {
    expect(generateExtensionCleaningDates([], '2026-11-01', '2026-11-08')).toEqual(['2026-11-05'])
  })

  it('gia hạn cộng tiếp +4 từ ngày dọn gần nhất (kể cả lượt đã dời ngày)', () => {
    expect(generateExtensionCleaningDates(['2026-11-05', '2026-11-06'], '2026-11-01', '2026-11-12')).toEqual([
      '2026-11-10',
    ])
  })
})

describe('cảnh báo lịch cũ khi khách đổi phòng', () => {
  it('phát hiện lượt pending có roomId khác với roomId hiện tại của lượt lưu trú', () => {
    const warnings = detectStaleRoomChangeTasks(
      [
        {
          id: 't1',
          facilityId: 'f1',
          roomId: 'r1',
          stayId: 's1',
          status: 'pending',
        },
        {
          id: 't2',
          facilityId: 'f1',
          roomId: 'r1',
          stayId: 's1',
          status: 'done',
        },
      ],
      [
        {
          id: 's1',
          facilityId: 'f1',
          roomId: 'r2',
          roomCode: '202',
          checkInDate: '2026-11-01',
          checkOutDate: '2026-11-10',
          contactHandle: '0901234567',
          createdAt: '2026-11-01T00:00:00Z',
          primaryGuest: { fullName: 'Nguyen Van A', idNumber: 'P123' },
        },
      ],
    )
    expect(warnings.get('t1')).toEqual({ newRoomCode: '202', newStayId: 's1' })
    expect(warnings.has('t2')).toBe(false)
  })

  it('phát hiện lượt pending thuộc lượt cũ khi khách có lượt mới giao ngày ở phòng khác', () => {
    const warnings = detectStaleRoomChangeTasks(
      [
        { id: 't-old', facilityId: 'f1', roomId: 'r1', stayId: 's-old', status: 'pending' },
        { id: 't-done', facilityId: 'f1', roomId: 'r1', stayId: 's-old', status: 'declined' },
      ],
      [
        {
          id: 's-old',
          facilityId: 'f1',
          roomId: 'r1',
          roomCode: '101',
          checkInDate: '2026-11-01',
          checkOutDate: '2026-11-10',
          contactHandle: 'zalo-123',
          createdAt: '2026-11-01T00:00:00Z',
          primaryGuest: { fullName: 'John Doe', idNumber: '' },
        },
        {
          id: 's-new',
          facilityId: 'f1',
          roomId: 'r2',
          roomCode: '205',
          checkInDate: '2026-11-03',
          checkOutDate: '2026-11-12',
          contactHandle: 'zalo-123',
          createdAt: '2026-11-03T00:00:00Z',
          primaryGuest: { fullName: 'John Doe', idNumber: '' },
        },
      ],
    )
    expect(warnings.get('t-old')).toEqual({ newRoomCode: '205', newStayId: 's-new' })
    expect(warnings.has('t-done')).toBe(false)
  })

  it('không cảnh báo nếu khách ở hai lượt không giao ngày nhau', () => {
    const warnings = detectStaleRoomChangeTasks(
      [{ id: 't1', facilityId: 'f1', roomId: 'r1', stayId: 's1', status: 'pending' }],
      [
        {
          id: 's1',
          facilityId: 'f1',
          roomId: 'r1',
          roomCode: '101',
          checkInDate: '2026-11-01',
          checkOutDate: '2026-11-05',
          contactHandle: 'zalo-123',
          createdAt: '2026-11-01T00:00:00Z',
          primaryGuest: { fullName: 'John Doe', idNumber: '' },
        },
        {
          id: 's2',
          facilityId: 'f1',
          roomId: 'r2',
          roomCode: '205',
          checkInDate: '2026-11-10',
          checkOutDate: '2026-11-15',
          contactHandle: 'zalo-123',
          createdAt: '2026-11-10T00:00:00Z',
          primaryGuest: { fullName: 'John Doe', idNumber: '' },
        },
      ],
    )
    expect(warnings.size).toBe(0)
  })
})

describe('mẫu tin nhắn báo lịch dọn', () => {
  it('thay thế biến phòng, tên khách và ngày dọn dd/mm/yyyy', () => {
    const msg = renderHousekeepingMessage('Phòng {{room_code}} - {{guest_name}} ngày {{cleaning_date}}', {
      roomCode: '201',
      guestName: 'Minh',
      cleaningDate: '2026-11-29',
    })
    expect(msg).toBe('Phòng 201 - Minh ngày 29/11/2026')
  })
})

describe('lưới lịch tháng', () => {
  it('trả về đủ ngày đầu/cuối tuần chứa ngày 1 và ngày cuối tháng', () => {
    expect(monthGridRange('2026-11')).toEqual({ start: '2026-10-26', end: '2026-12-06' })
  })
})
