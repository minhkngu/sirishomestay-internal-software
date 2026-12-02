'use client'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { deleteTermsAction } from '../actions'
import type { EmploymentTerms } from '../index'

/** Lịch sử thay đổi lương theo giờ (CSKH): mỗi dòng một ngày áp dụng, mới nhất ở trên. */
export function SalaryHistory({
  terms,
  onEdit,
  onDeleted,
}: {
  terms: EmploymentTerms[]
  /** Không truyền thì bảng chỉ để xem. */
  onEdit?: (term: EmploymentTerms) => void
  onDeleted?: (term: EmploymentTerms) => void
}) {
  if (terms.length === 0) return <p className="text-sm text-muted-foreground">Chưa có mức lương nào.</p>
  const rows = [...terms].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
  const today = todayVN()
  const currentId = rows.find((term) => term.effectiveDate <= today)?.id
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-[13px] text-muted-foreground [&>th]:p-2 [&>th]:font-medium">
            <th>Ngày áp dụng</th>
            <th className="text-right">Đơn giá giờ</th>
            {onEdit && <th aria-label="Thao tác" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((term) => (
            <tr key={term.id} className="border-b last:border-0 [&>td]:p-2">
              <td>
                {formatDateVN(term.effectiveDate)}
                {term.id === currentId && <span className="block text-xs text-primary">Đang áp dụng</span>}
                {term.effectiveDate > today && <span className="block text-xs text-muted-foreground">Sắp áp dụng</span>}
              </td>
              <td className="text-right font-semibold tabular-nums">
                {term.hourlyRate ? `${formatVND(Number(term.hourlyRate))} ₫` : '—'}
              </td>
              {onEdit && (
                <td className="w-px">
                  <RowActions>
                    <RowEditButton label="Sửa mức lương" onClick={() => onEdit(term)} />
                    <DeleteButton
                      label="Xoá mức lương"
                      title="Xoá mức lương này?"
                      description={`Mức áp dụng từ ${formatDateVN(term.effectiveDate)}.`}
                      action={() => deleteTermsAction(term.id)}
                      onDeleted={onDeleted && (() => onDeleted(term))}
                    />
                  </RowActions>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
