'use client'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export type ShiftChoiceItem = {
  value: string
  name: string
  /** Giờ dạng HH:mm; giờ ra không sau giờ vào thì là ca qua đêm. */
  start: string
  end: string
  assigned: boolean
  /** Có giá trị thì ca chưa chọn được, ghi rõ lý do. */
  blocked?: string
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Dòng phụ: tên ca (bỏ nếu chỉ lặp lại giờ), số giờ làm và ca qua đêm. */
function detail({ name, start, end }: ShiftChoiceItem) {
  const length = (minutes(end) - minutes(start) + 1440) % 1440 || 1440
  const rest = length % 60
  const duration = `${Math.floor(length / 60)} giờ${rest ? ` ${rest} phút` : ''}`
  const label = name.includes(start) || name === 'Ca được phân' ? '' : name
  return [label, duration, end <= start ? 'qua đêm' : ''].filter(Boolean).join(', ')
}

/** Ca đã phân lên đầu, rồi ca chọn được, cuối cùng là ca đang khoá; trong mỗi nhóm giữ thứ tự giờ. */
const rank = (item: ShiftChoiceItem) => (item.assigned ? 0 : item.blocked ? 2 : 1)

const time = ({ start, end }: ShiftChoiceItem) => `${start} – ${end}`

const AssignedTag = () => (
  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary h-5.5 px-2 text-xs leading-none font-medium text-primary-foreground">
    Đã phân
  </span>
)

/** Danh sách thả xuống để chọn ca; ca quản lý đã xếp có nhãn "Đã phân", ca đang khoá ghi rõ lý do. */
export function ShiftChoices({
  items,
  value,
  onChange,
  disabled,
}: {
  items: ShiftChoiceItem[]
  value: string | null
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const sorted = [...items].sort((a, b) => rank(a) - rank(b))
  const current = sorted.find((item) => item.value === value)
  return (
    <Select value={current?.value ?? null} onValueChange={(next) => next && onChange(String(next))} disabled={disabled}>
      <SelectTrigger aria-label="Ca làm" className="w-full justify-between data-[size=default]:h-11">
        <SelectValue placeholder="Chọn ca">
          {current && (
            <span className="flex items-center gap-2 text-base font-semibold tabular-nums">
              {time(current)}
              {current.assigned && <AssignedTag />}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {sorted.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={!!item.blocked} className="min-h-12 py-2">
            <span className="flex flex-col">
              <span className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                {time(item)}
                {item.assigned && <AssignedTag />}
              </span>
              <span className="text-xs text-muted-foreground">
                {[detail(item), item.blocked].filter(Boolean).join(' · ')}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
