'use client'

import { RowRemoveButton } from '@/components/row-actions'
import { useState } from 'react'
import { FunnelIcon as Filter, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { DateField } from '@/components/date-field'
import { OptionSelect } from '@/components/option-select'
import { toolbarSelect } from './toolbar-style'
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

/** `compact`: kiểu thanh công cụ như Lark Base — nút phẳng, cao 32px, đổi màu khi đang lọc. */
export function useTableFilter<T>(rows: T[], fields: FilterField<T>[], { compact = true }: { compact?: boolean } = {}) {
  const [conditions, setConditions] = useState<Condition[]>([])
  const [mode, setMode] = useState('all')
  const valid = conditions.filter((c) => c.operator === 'empty' || c.operator === 'notEmpty' || c.value.trim() !== '')
  const filtered = filterRows(rows, fields, valid, mode)
  /** Áp cùng bộ lọc cho tập dòng khác (vd. tổng tiền tính trên mọi trạng thái). */
  const apply = (items: T[]) => filterRows(items, fields, valid, mode)
  const controls = (
    <Popover>
      <PopoverTrigger
        render={
          compact ? (
            <Button
              variant="outline"
              data-filter-button
              data-active={valid.length > 0 || undefined}
              className={
                valid.length > 0
                  ? 'h-9 border-primary/40 bg-primary/10 text-[13px] font-normal text-primary hover:bg-primary/15'
                  : 'h-9 bg-card text-[13px] font-normal text-foreground hover:border-ring/50'
              }
            />
          ) : (
            <Button variant="outline" />
          )
        }
      >
        <Filter /> Bộ lọc{valid.length > 0 ? ` (${valid.length})` : ''}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(95vw,40rem)] gap-3 p-3">
        <div className="flex min-h-8 items-center justify-between gap-3 text-[13px] text-muted-foreground">
          {conditions.length === 0 ? (
            <span>Chưa có điều kiện lọc. Thêm điều kiện để thu hẹp danh sách.</span>
          ) : (
            <span className="flex items-center gap-2">
              Hiển thị dòng thỏa
              {conditions.length > 1 ? (
                <OptionSelect
                  ariaLabel="Kết hợp điều kiện"
                  className={`${toolbarSelect} border-border bg-card`}
                  value={mode}
                  onValueChange={setMode}
                  options={[
                    { value: 'all', label: 'tất cả' },
                    { value: 'any', label: 'một trong các' },
                  ]}
                />
              ) : (
                'điều kiện'
              )}
              {conditions.length > 1 && 'điều kiện sau'}
            </span>
          )}
          {conditions.length > 0 && (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setConditions([])}>
              Xóa tất cả
            </Button>
          )}
        </div>
        {conditions.map((condition, index) => {
          const field = fields.find((item) => item.id === condition.field) ?? fields[0]
          const update = (patch: Partial<Condition>) =>
            setConditions((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))
          const control = 'h-8 text-[13px]'
          return (
            <div key={index} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[3rem_1fr_7rem_1fr_auto]">
              <span className="text-[13px] text-muted-foreground">
                {index === 0 ? 'Khi' : mode === 'any' ? 'Hoặc' : 'Và'}
              </span>
              <OptionSelect
                ariaLabel={`Trường lọc ${index + 1}`}
                className={control}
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
                className={control}
                value={condition.operator}
                onValueChange={(operator) => update({ operator })}
                options={field.type === 'number' || field.type === 'date' ? orderedOperators : textOperators}
              />
              {condition.operator !== 'empty' && condition.operator !== 'notEmpty' ? (
                field.type === 'date' ? (
                  <DateField
                    id={`filter-date-${index}`}
                    ariaLabel={`Giá trị lọc ${index + 1}`}
                    placeholder="Chọn ngày"
                    value={condition.value}
                    onValueChange={(value) => update({ value })}
                    className="[&_button]:h-8"
                  />
                ) : (
                  <Input
                    aria-label={`Giá trị lọc ${index + 1}`}
                    className={control}
                    placeholder="Nhập giá trị"
                    type={field.type === 'number' ? 'number' : 'text'}
                    value={condition.value}
                    onChange={(e) => update({ value: e.target.value })}
                  />
                )
              ) : (
                <span />
              )}
              <RowRemoveButton
                label={`Xóa điều kiện ${index + 1}`}
                onClick={() => setConditions((current) => current.filter((_, i) => i !== index))}
              />
            </div>
          )
        })}
        <Button
          variant="ghost"
          size="sm"
          className="self-start text-primary hover:bg-primary/10 hover:text-primary"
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
  return { filtered, controls, active: valid.length > 0, filterKey: JSON.stringify([mode, valid]), apply }
}
