'use client'

import { OptionSelect } from '@/components/option-select'
import { cn } from '@/lib/utils'

const pad = (value: number) => String(value).padStart(2, '0')
const HOURS = Array.from({ length: 24 }, (_, i) => ({ value: pad(i), label: pad(i) }))
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ value: pad(i), label: pad(i) }))
/** Danh sách giờ, phút dài tới 24, 60 mục: chỉ cao khoảng 7 dòng rồi cuộn, mở ngay dưới ô thay vì phủ cả màn hình. */
const MENU = 'max-h-56 min-w-20'

/**
 * Ô giờ (HH:mm, 24 giờ) gồm hai menu chọn giờ và phút của app, thay `<input type="time">` theo hệ điều hành.
 * `value` rỗng là chưa chọn; chọn "—" ở ô giờ thì xoá cả giờ. `allowEndOfDay` thêm mốc 24:00 (nửa đêm kết thúc ngày).
 */
export function TimeField({
  id,
  ariaLabel,
  value,
  onValueChange,
  disabled,
  allowEndOfDay = false,
  className,
}: {
  id?: string
  ariaLabel: string
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  allowEndOfDay?: boolean
  className?: string
}) {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  const hour = match?.[1] ?? ''
  const minute = match?.[2] ?? ''
  const hours = [{ value: '', label: '—' }, ...HOURS, ...(allowEndOfDay ? [{ value: '24', label: '24' }] : [])]
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <OptionSelect
        id={id}
        ariaLabel={`${ariaLabel} (giờ)`}
        className="min-w-0 flex-1 tabular-nums"
        menuClassName={MENU}
        disabled={disabled}
        value={hour}
        options={hours}
        onValueChange={(next) => onValueChange(next ? `${next}:${next === '24' ? '00' : minute || '00'}` : '')}
      />
      <span aria-hidden className="text-muted-foreground">
        :
      </span>
      <OptionSelect
        ariaLabel={`${ariaLabel} (phút)`}
        className="min-w-0 flex-1 tabular-nums"
        menuClassName={MENU}
        disabled={disabled || hour === '24'}
        value={minute}
        options={MINUTES}
        placeholder="—"
        onValueChange={(next) => onValueChange(`${hour || '00'}:${next}`)}
      />
    </div>
  )
}
