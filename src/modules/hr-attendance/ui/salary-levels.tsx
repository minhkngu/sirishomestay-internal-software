'use client'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { DeleteButton } from '@/components/delete-button'
import { Button } from '@/components/ui/button'
import { addDays, formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { deleteTermsAction } from '../actions'
import type { EmploymentTerms } from '../index'

/** Các mức lương tháng (buồng phòng): thấy ngay mỗi mức bao nhiêu, dùng từ ngày nào đến ngày nào. */
export function SalaryLevels({
  terms,
  selectedId,
  onSelect,
  onDeleted,
}: {
  terms: EmploymentTerms[]
  /** `''` là đang nhập mức mới. */
  selectedId: string
  onSelect: (id: string) => void
  onDeleted: () => void
}) {
  const rows = [...terms].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
  const today = todayVN()
  const currentId = rows.find((term) => term.effectiveDate <= today)?.id
  return (
    <div className="space-y-2">
      <ul aria-label="Các mức lương" className="divide-y rounded-lg border">
        {rows.map((term, index) => {
          // Mức dùng đến hết ngày trước khi mức mới hơn bắt đầu.
          const next = rows[index - 1]
          const period = next
            ? `${formatDateVN(term.effectiveDate)} – ${formatDateVN(addDays(next.effectiveDate, -1))}`
            : `Từ ${formatDateVN(term.effectiveDate)}`
          const selected = term.id === selectedId
          return (
            <li
              key={term.id}
              className={`flex items-center gap-2 pr-2 first:rounded-t-lg last:rounded-b-lg ${selected ? 'bg-primary/5' : ''}`}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(term.id)}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span
                  aria-hidden
                  className={`size-3 shrink-0 rounded-full border ${selected ? 'border-4 border-primary' : 'border-input'}`}
                />
                <span className="tabular-nums">{period}</span>
                {term.id === currentId && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 h-5.5 px-2 text-xs leading-none font-medium text-primary">
                    Đang áp dụng
                  </span>
                )}
                {term.effectiveDate > today && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-muted h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
                    Sắp áp dụng
                  </span>
                )}
                <span className="ml-auto font-semibold tabular-nums">
                  {term.monthlySalary ? `${formatVND(Number(term.monthlySalary))} ₫/tháng` : '—'}
                </span>
              </button>
              <DeleteButton
                label="Xoá mức lương"
                title="Xoá mức lương này?"
                description={`Mức áp dụng từ ${formatDateVN(term.effectiveDate)}.`}
                action={() => deleteTermsAction(term.id)}
                onDeleted={onDeleted}
              />
            </li>
          )
        })}
      </ul>
      <Button type="button" variant="outline" size="sm" aria-pressed={selectedId === ''} onClick={() => onSelect('')}>
        <Plus />
        Thêm mức mới
      </Button>
    </div>
  )
}
