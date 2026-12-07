'use client'
import { CardLabels } from '@/components/table-cards'
import { useTableFilter } from '@/components/list/table-filter'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { formatDateVN, todayVN } from '@/domain/dates'
import { estimateSocialInsurance } from '@/domain/hr-insurance'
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
  const rows = [...terms].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
  const { filtered, controls } = useTableFilter(rows, [
    { id: 'date', label: 'Ngày áp dụng', type: 'date', value: (row) => row.effectiveDate },
    { id: 'rate', label: 'Đơn giá giờ', type: 'number', value: (row) => row.hourlyRate },
    { id: 'allowance', label: 'Phụ cấp', type: 'number', value: (row) => row.fixedAllowance },
    {
      id: 'insurance',
      label: 'BHXH',
      type: 'number',
      value: (row) =>
        row.insuranceSalary != null
          ? estimateSocialInsurance(row.insuranceSalary, row.socialInsuranceRate)
          : row.socialInsurance,
    },
  ])
  if (terms.length === 0) return <p className="text-sm text-muted-foreground">Chưa có mức lương nào.</p>
  const today = todayVN()
  const currentId = rows.find((term) => term.effectiveDate <= today)?.id
  return (
    <div className="space-y-3">
      {controls}
      <div className="overflow-x-auto rounded-md border">
        <table data-cards className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-[13px] text-muted-foreground [&>th]:p-2 [&>th]:font-medium">
              <th>Ngày áp dụng</th>
              <th className="text-right">Đơn giá giờ</th>
              <th className="text-right">Phụ cấp</th>
              <th className="text-right">BHXH</th>
              {onEdit && <th aria-label="Thao tác" />}
            </tr>
          </thead>
          <tbody>
            {filtered.map((term) => (
              <tr key={term.id} className="border-b last:border-0 [&>td]:p-2">
                <td>
                  {formatDateVN(term.effectiveDate)}
                  {term.id === currentId && <span className="block text-xs text-primary">Đang áp dụng</span>}
                  {term.effectiveDate > today && (
                    <span className="block text-xs text-muted-foreground">Sắp áp dụng</span>
                  )}
                </td>
                <td className="text-right font-semibold tabular-nums">
                  {term.hourlyRate ? `${formatVND(Number(term.hourlyRate))} ₫` : '—'}
                </td>
                <td className="text-right tabular-nums">
                  {term.fixedAllowance ? `${formatVND(Number(term.fixedAllowance))} ₫` : '—'}
                  {term.fixedAllowances?.map((item, index) => (
                    <span key={`${item.name}-${index}`} className="block text-xs text-muted-foreground">
                      {item.name}: {formatVND(Number(item.amount))} ₫
                    </span>
                  ))}
                </td>
                <td className="text-right tabular-nums">
                  {term.insuranceSalary != null
                    ? `${formatVND(estimateSocialInsurance(term.insuranceSalary, term.socialInsuranceRate))} ₫`
                    : term.socialInsurance
                      ? `${formatVND(Number(term.socialInsurance))} ₫`
                      : '—'}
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
        <CardLabels />
      </div>
    </div>
  )
}
