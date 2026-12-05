'use client'

import { useState } from 'react'
import { Filter, Plus, Trash2 } from 'lucide-react'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

import { filterRows, type Condition, type FilterField } from './table-filter-model'

const textOperators = [
  { value: 'contains', label: 'chứa' },
  { value: 'notContains', label: 'không chứa' },
  { value: 'equals', label: 'bằng' },
  { value: 'notEquals', label: 'không bằng' },
  { value: 'empty', label: 'trống' },
  { value: 'notEmpty', label: 'không trống' },
]
const orderedOperators = [
  { value: 'equals', label: 'bằng' },
  { value: 'notEquals', label: 'không bằng' },
  { value: 'gte', label: 'từ' },
  { value: 'lte', label: 'đến' },
  { value: 'empty', label: 'trống' },
  { value: 'notEmpty', label: 'không trống' },
]

export function useTableFilter<T>(rows: T[], fields: FilterField<T>[]) {
  const [conditions, setConditions] = useState<Condition[]>([])
  const [mode, setMode] = useState('all')
  const valid = conditions.filter((c) => c.operator === 'empty' || c.operator === 'notEmpty' || c.value.trim() !== '')
  const filtered = filterRows(rows, fields, valid, mode)
  const controls = (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        <Filter /> Bộ lọc{valid.length > 0 ? ` (${valid.length})` : ''}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(95vw,38rem)] p-4">
        <div className="flex items-center justify-between gap-3">
          <strong>Bộ lọc</strong>
          {conditions.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setConditions([])}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
        {conditions.length > 1 && (
          <OptionSelect
            ariaLabel="Kết hợp điều kiện"
            value={mode}
            onValueChange={setMode}
            options={[
              { value: 'all', label: 'Thỏa tất cả điều kiện' },
              { value: 'any', label: 'Thỏa một trong các điều kiện' },
            ]}
          />
        )}
        {conditions.map((condition, index) => {
          const field = fields.find((item) => item.id === condition.field) ?? fields[0]
          const update = (patch: Partial<Condition>) =>
            setConditions((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))
          return (
            <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <OptionSelect
                ariaLabel={`Trường lọc ${index + 1}`}
                value={condition.field}
                onValueChange={(value) => {
                  const next = fields.find((f) => f.id === value)
                  update({
                    field: value,
                    operator: next?.type === 'number' || next?.type === 'date' ? 'equals' : 'contains',
                    value: '',
                  })
                }}
                options={fields.map((f) => ({ value: f.id, label: f.label }))}
              />
              <OptionSelect
                ariaLabel={`Điều kiện ${index + 1}`}
                value={condition.operator}
                onValueChange={(operator) => update({ operator })}
                options={field.type === 'number' || field.type === 'date' ? orderedOperators : textOperators}
              />
              {condition.operator !== 'empty' && condition.operator !== 'notEmpty' ? (
                <Input
                  aria-label={`Giá trị lọc ${index + 1}`}
                  type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                  value={condition.value}
                  onChange={(e) => update({ value: e.target.value })}
                />
              ) : (
                <span />
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Xóa điều kiện ${index + 1}`}
                onClick={() => setConditions((current) => current.filter((_, i) => i !== index))}
              >
                <Trash2 />
              </Button>
            </div>
          )
        })}
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() =>
            setConditions((current) => [
              ...current,
              {
                field: fields[0].id,
                operator: fields[0].type === 'number' || fields[0].type === 'date' ? 'equals' : 'contains',
                value: '',
              },
            ])
          }
        >
          <Plus /> Thêm điều kiện
        </Button>
      </PopoverContent>
    </Popover>
  )
  return { filtered, controls, active: valid.length > 0, filterKey: JSON.stringify([mode, valid]) }
}
