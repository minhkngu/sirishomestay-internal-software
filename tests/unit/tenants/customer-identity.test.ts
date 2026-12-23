import { describe, expect, it } from 'vitest'
import {
  classifyLegacyGuest,
  duplicateReasons,
  isVietnameseNationality,
  missingForContract,
  namesConsistent,
  nationalitiesConsistent,
  normalizeName,
  normalizeStrongId,
} from '@/modules/tenants/domain/customer-identity'

describe('chuẩn hoá', () => {
  it('tên bỏ dấu, chữ thường, gộp khoảng trắng', () => {
    expect(normalizeName('  Nguyễn   Văn  A ')).toBe('nguyen van a')
  })
  it('giấy tờ bỏ khoảng trắng và dấu chấm, chữ hoa', () => {
    expect(normalizeStrongId(' ab 12.3 ')).toBe('AB123')
  })
  it('nhận ra quốc tịch Việt Nam theo nhiều cách viết', () => {
    for (const v of ['Việt Nam', 'vietnam', 'VN', 'Vietnamese', 'viet nam'])
      expect(isVietnameseNationality(v)).toBe(true)
    expect(isVietnameseNationality('Korea')).toBe(false)
    expect(isVietnameseNationality('')).toBe(false)
  })
})

describe('nhất quán giữa hai bản ghi', () => {
  it('tên giống nhau bất kể dấu, hoa thường hay thứ tự từ', () => {
    expect(namesConsistent('Kim Min Jun', 'MIN JUN KIM')).toBe(true)
    expect(namesConsistent('Kim Min Jun', 'Kim Min Ho')).toBe(false)
    expect(namesConsistent('', 'Kim')).toBe(false)
  })
  it('quốc tịch: bằng nhau hoặc một bên trống; khác rõ ràng là mâu thuẫn', () => {
    expect(nationalitiesConsistent('Korea', 'korea')).toBe(true)
    expect(nationalitiesConsistent('', 'Korea')).toBe(true)
    expect(nationalitiesConsistent('Korea', 'Japan')).toBe(false)
    expect(nationalitiesConsistent('Việt Nam', 'vietnam')).toBe(true)
  })
})

describe('phân loại dòng khách ngắn hạn cũ', () => {
  it('CCCD ⇒ trong nước, khoá mạnh theo số CCCD', () => {
    expect(classifyLegacyGuest({ idType: 'cccd', idNumber: '012 345 678 901', nationality: '' })).toEqual({
      kind: 'vietnamese',
      strongKey: 'cccd:012345678901',
    })
  })
  it('hộ chiếu kèm quốc tịch khác Việt Nam ⇒ nước ngoài', () => {
    expect(classifyLegacyGuest({ idType: 'passport', idNumber: 'ab 123', nationality: 'Korea' })).toEqual({
      kind: 'foreign',
      strongKey: 'passport:AB123',
    })
  })
  it('hộ chiếu không rõ quốc tịch ⇒ chưa phân loại nhưng vẫn có khoá mạnh để đối chiếu', () => {
    expect(classifyLegacyGuest({ idType: 'passport', idNumber: 'AB123', nationality: '' })).toEqual({
      kind: 'unclassified',
      strongKey: 'passport:AB123',
    })
  })
  it('không suy ra quốc tịch từ loại giấy tờ mặc định khi chưa có số', () => {
    expect(classifyLegacyGuest({ idType: 'passport', idNumber: '', nationality: '' })).toEqual({
      kind: 'unclassified',
      strongKey: null,
    })
  })
  it('hộ chiếu của người mang quốc tịch Việt Nam không dùng làm khoá mạnh', () => {
    expect(classifyLegacyGuest({ idType: 'passport', idNumber: 'C1234567', nationality: 'Việt Nam' })).toEqual({
      kind: 'unclassified',
      strongKey: null,
    })
  })
  it('CCCD không có số thì không có khoá mạnh nhưng vẫn là trong nước', () => {
    expect(classifyLegacyGuest({ idType: 'cccd', idNumber: '', nationality: '' })).toEqual({
      kind: 'vietnamese',
      strongKey: null,
    })
  })
})

describe('gợi ý trùng', () => {
  it('trùng tên hoặc trùng điện thoại là gợi ý; khác hết thì không', () => {
    expect(duplicateReasons({ name: 'Anna Lee', phone: '+8490' }, { name: 'ANNA LEE', phone: '' })).toEqual(['name'])
    expect(duplicateReasons({ name: 'A', phone: '+8490' }, { name: 'B', phone: '+8490' })).toEqual(['phone'])
    expect(duplicateReasons({ name: 'A', phone: '' }, { name: 'B', phone: '' })).toEqual([])
  })
})

describe('đủ để ký hợp đồng', () => {
  it('nước ngoài cần tên, điện thoại, số hộ chiếu', () => {
    expect(missingForContract({ kind: 'foreign', fullName: 'A', phone: null, passportNumber: null })).toEqual([
      'phone',
      'passportNumber',
    ])
  })
  it('trong nước cần tên, điện thoại, CCCD đủ 12 số', () => {
    expect(missingForContract({ kind: 'vietnamese', fullName: 'A', phone: '+84901', idNumber: '123' })).toEqual([
      'idNumber',
    ])
  })
  it('doanh nghiệp cần tên công ty và mã số thuế', () => {
    expect(missingForContract({ kind: 'company', companyName: 'C', taxCode: null })).toEqual(['taxCode'])
  })
  it('chưa phân loại luôn thiếu loại khách', () => {
    expect(missingForContract({ kind: 'unclassified', fullName: 'A', phone: '+84901' })).toEqual(['kind'])
  })
  it('hồ sơ đủ thì không thiếu gì', () => {
    expect(missingForContract({ kind: 'foreign', fullName: 'A', phone: '+84901', passportNumber: 'P1' })).toEqual([])
  })
})
