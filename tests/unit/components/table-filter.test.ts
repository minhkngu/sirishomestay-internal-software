import { describe, expect, it } from 'vitest'
import { filterRows } from '@/components/list/table-filter-model'

const rows = [
  { name: 'An', amount: 0, day: '2026-12-01', note: null },
  { name: 'Bình', amount: 100, day: '2026-12-05', note: 'đã chi' },
]
const fields = [
  { id: 'name', label: 'Tên', value: (row: (typeof rows)[number]) => row.name },
  { id: 'amount', label: 'Số tiền', type: 'number' as const, value: (row: (typeof rows)[number]) => row.amount },
  { id: 'day', label: 'Ngày', type: 'date' as const, value: (row: (typeof rows)[number]) => row.day },
  { id: 'note', label: 'Ghi chú', value: (row: (typeof rows)[number]) => row.note },
]

describe('lọc bảng theo điều kiện', () => {
  it('kết hợp điều kiện theo tất cả hoặc một trong các điều kiện', () => {
    const conditions = [
      { field: 'name', operator: 'contains', value: 'an' },
      { field: 'amount', operator: 'gte', value: '50' },
    ]
    expect(filterRows(rows, fields, conditions, 'all')).toEqual([])
    expect(filterRows(rows, fields, conditions, 'any')).toEqual(rows)
  })
  it('hỗ trợ điều kiện phủ định', () => {
    expect(filterRows(rows, fields, [{ field: 'name', operator: 'notContains', value: 'an' }], 'all')).toEqual([
      rows[1],
    ])
    expect(filterRows(rows, fields, [{ field: 'amount', operator: 'notEquals', value: '0' }], 'all')).toEqual([rows[1]])
  })
  it('phân biệt số 0 với giá trị trống và so sánh ngày', () => {
    expect(filterRows(rows, fields, [{ field: 'amount', operator: 'empty', value: '' }], 'all')).toEqual([])
    expect(filterRows(rows, fields, [{ field: 'note', operator: 'empty', value: '' }], 'all')).toEqual([rows[0]])
    expect(filterRows(rows, fields, [{ field: 'day', operator: 'gte', value: '2026-12-03' }], 'all')).toEqual([rows[1]])
  })
})
